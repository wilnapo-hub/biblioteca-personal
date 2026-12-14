/** Consulta avanzada: filtros combinables sobre el catálogo. */
import type { Db } from '../db/db';
import { filtrarCatalogo, listarEdiciones, type FilaCatalogo } from './fichas';
import { hoy } from './prestamos';

export type Filtros = {
  texto: string;
  autor: string | null;       // persona_id
  editorial: string | null;   // editorial_id
  coleccion: string | null;   // coleccion_id
  materia: string | null;     // materia_id (incluye sus subramas)
  ubicacion: string | null;   // ubicacion_id (incluye lo que hay dentro)
  idioma: string | null;
  desde: number | null;
  hasta: number | null;
  lectura: string | null;     // pendiente | leyendo | leido | abandonado | consulta | sin-dato
  prestamo: string | null;    // prestados | vencidos | disponibles
  termino: string | null;     // termino_id (palabra clave o etiqueta)
  pendientes: boolean;
  sinIsbn: boolean;
};

export const filtrosVacios = (): Filtros => ({
  texto: '', autor: null, editorial: null, coleccion: null, materia: null, ubicacion: null, idioma: null,
  desde: null, hasta: null, lectura: null, prestamo: null, termino: null, pendientes: false, sinIsbn: false
});

export function hayFiltros(f: Filtros) {
  return Object.entries(f).some(([k, v]) => (k === 'texto' ? !!String(v).trim() : v !== null && v !== false && v !== ''));
}

export function consultar(db: Db, f: Filtros): FilaCatalogo[] {
  const cond: string[] = ['e.borrado = 0'];
  const p: (string | number)[] = [];
  const ctes: string[] = [];

  if (f.autor) {
    cond.push(`EXISTS (SELECT 1 FROM responsabilidad r WHERE r.borrado = 0 AND r.persona_id = ? AND (r.obra_id = e.obra_id OR r.edicion_id = e.id))`);
    p.push(f.autor);
  }
  if (f.editorial) { cond.push('e.editorial_id = ?'); p.push(f.editorial); }
  if (f.coleccion) { cond.push('EXISTS (SELECT 1 FROM edicion_coleccion ec WHERE ec.edicion_id = e.id AND ec.coleccion_id = ?)'); p.push(f.coleccion); }
  if (f.materia) {
    ctes.push(`mat(id) AS (SELECT ? UNION ALL SELECT m.id FROM materia m JOIN mat ON m.padre_id = mat.id WHERE m.borrado = 0)`);
    p.unshift(f.materia);
    cond.push('EXISTS (SELECT 1 FROM obra_materia om WHERE om.obra_id = e.obra_id AND om.materia_id IN (SELECT id FROM mat))');
  }
  if (f.ubicacion) {
    ctes.push(`ubi(id) AS (SELECT ? UNION ALL SELECT u.id FROM ubicacion u JOIN ubi ON u.padre_id = ubi.id WHERE u.borrado = 0)`);
    // el parámetro del CTE va tras el de materia (si lo hay), antes que los del WHERE
    p.splice(f.materia ? 1 : 0, 0, f.ubicacion);
    cond.push('EXISTS (SELECT 1 FROM ejemplar x WHERE x.edicion_id = e.id AND x.borrado = 0 AND x.ubicacion_id IN (SELECT id FROM ubi))');
  }
  if (f.idioma) { cond.push('lower(e.idioma) = lower(?)'); p.push(f.idioma); }
  if (f.desde) { cond.push('e.anio_publicacion >= ?'); p.push(f.desde); }
  if (f.hasta) { cond.push('e.anio_publicacion <= ?'); p.push(f.hasta); }
  if (f.lectura === 'sin-dato') cond.push('NOT EXISTS (SELECT 1 FROM lectura l WHERE l.obra_id = e.obra_id AND l.borrado = 0)');
  else if (f.lectura === 'pendiente')
    cond.push(`(NOT EXISTS (SELECT 1 FROM lectura l WHERE l.obra_id = e.obra_id AND l.borrado = 0) OR EXISTS (SELECT 1 FROM lectura l WHERE l.obra_id = e.obra_id AND l.borrado = 0 AND l.estado = 'pendiente'))`);
  else if (f.lectura) { cond.push('EXISTS (SELECT 1 FROM lectura l WHERE l.obra_id = e.obra_id AND l.borrado = 0 AND l.estado = ?)'); p.push(f.lectura); }
  if (f.prestamo === 'prestados')
    cond.push(`EXISTS (SELECT 1 FROM prestamo x JOIN ejemplar j ON j.id = x.ejemplar_id WHERE j.edicion_id = e.id AND x.estado = 'prestado' AND x.borrado = 0)`);
  if (f.prestamo === 'vencidos') {
    cond.push(`EXISTS (SELECT 1 FROM prestamo x JOIN ejemplar j ON j.id = x.ejemplar_id WHERE j.edicion_id = e.id AND x.estado = 'prestado' AND x.borrado = 0 AND x.fecha_prevista < ?)`);
    p.push(hoy());
  }
  if (f.prestamo === 'disponibles')
    cond.push(`EXISTS (SELECT 1 FROM ejemplar j WHERE j.edicion_id = e.id AND j.borrado = 0 AND j.disponibilidad = 'disponible')`);
  if (f.termino) { cond.push('EXISTS (SELECT 1 FROM obra_termino ot WHERE ot.obra_id = e.obra_id AND ot.termino_id = ?)'); p.push(f.termino); }
  if (f.pendientes) cond.push('e.pendiente_completar = 1');
  if (f.sinIsbn) cond.push('e.isbn13 IS NULL');

  const sql = `${ctes.length ? 'WITH RECURSIVE ' + ctes.join(', ') : ''} SELECT e.id FROM edicion e WHERE ${cond.join(' AND ')}`;
  const ids = new Set(db.all<{ id: string }>(sql, p).map((r) => r.id));
  return filtrarCatalogo(listarEdiciones(db).filter((r) => ids.has(r.id)), f.texto);
}

/** Valores para los desplegables de la consulta. */
export function opcionesConsulta(db: Db) {
  return {
    autores: db.all<{ id: string; nombre: string }>(`SELECT id, nombre FROM persona WHERE borrado = 0 ORDER BY nombre COLLATE NOCASE`),
    editoriales: db.all<{ id: string; nombre: string }>(`SELECT id, nombre FROM editorial WHERE borrado = 0 ORDER BY nombre COLLATE NOCASE`),
    colecciones: db.all<{ id: string; nombre: string }>(`SELECT id, titulo AS nombre FROM coleccion WHERE borrado = 0 ORDER BY titulo COLLATE NOCASE`),
    idiomas: db.all<{ idioma: string }>(`SELECT DISTINCT idioma FROM edicion WHERE borrado = 0 AND idioma IS NOT NULL ORDER BY idioma`).map((r) => r.idioma),
    terminos: db.all<{ id: string; nombre: string; clase: string }>(`SELECT id, texto AS nombre, clase FROM termino WHERE borrado = 0 ORDER BY texto COLLATE NOCASE`)
  };
}
