import type { Db, Row } from '../db/db';
import { ahora, uuid } from '../db/db';
import { clavePersona, normalizar } from '../domain/texto';

// ---------- Personas (autores y colaboradores) ----------

export function listarPersonas(db: Db) {
  return db.all<{ id: string; nombre: string; fechas: string | null; obras: number }>(`
    SELECT p.id, p.nombre, p.fechas,
      (SELECT COUNT(DISTINCT coalesce(r.obra_id, e.obra_id)) FROM responsabilidad r
         LEFT JOIN edicion e ON e.id = r.edicion_id
         WHERE r.persona_id = p.id AND r.borrado = 0) AS obras
    FROM persona p WHERE p.borrado = 0 ORDER BY p.nombre COLLATE NOCASE`);
}

export function obrasDePersona(db: Db, personaId: string) {
  return db.all<{ edicion_id: string; titulo: string; anio: number | null; funcion: string }>(`
    SELECT e.id AS edicion_id, e.titulo, e.anio_publicacion AS anio, r.funcion
    FROM responsabilidad r
    JOIN edicion e ON (e.obra_id = r.obra_id OR e.id = r.edicion_id) AND e.borrado = 0
    WHERE r.persona_id = ? AND r.borrado = 0
    GROUP BY e.id, r.funcion ORDER BY e.titulo COLLATE NOCASE`, [personaId]);
}

export function editarPersona(db: Db, id: string, datos: { nombre: string; fechas: string | null; variantes: string | null; notas: string | null }) {
  const nombre = datos.nombre.trim();
  if (!nombre) throw new Error('El nombre es obligatorio.');
  db.run(`UPDATE persona SET nombre = ?, nombre_norm = ?, fechas = ?, variantes = ?, notas = ?, modificado = ? WHERE id = ?`,
    [nombre, clavePersona(nombre), datos.fechas, datos.variantes, datos.notas, ahora(), id]);
}

/** Une dos registros de la misma persona: todas las obras pasan a `conservar`. */
export function fusionarPersonas(db: Db, conservar: string, eliminar: string) {
  if (conservar === eliminar) return;
  db.tx(() => {
    const t = ahora();
    db.run(`UPDATE responsabilidad SET persona_id = ?, modificado = ? WHERE persona_id = ?`, [conservar, t, eliminar]);
    const v = db.get<{ nombre: string; variantes: string | null }>(`SELECT nombre, variantes FROM persona WHERE id = ?`, [eliminar]);
    const k = db.value<string | null>(`SELECT variantes FROM persona WHERE id = ?`, [conservar]);
    const variantes = [k, v?.nombre, v?.variantes].filter(Boolean).join('; ');
    db.run(`UPDATE persona SET variantes = ?, modificado = ? WHERE id = ?`, [variantes || null, t, conservar]);
    db.run(`UPDATE persona SET borrado = 1, modificado = ? WHERE id = ?`, [t, eliminar]);
  });
}

// ---------- Editoriales ----------

export function listarEditoriales(db: Db) {
  return db.all<{ id: string; nombre: string; lugar: string | null; ediciones: number }>(`
    SELECT ed.id, ed.nombre, ed.lugar,
      (SELECT COUNT(*) FROM edicion e WHERE e.editorial_id = ed.id AND e.borrado = 0) AS ediciones
    FROM editorial ed WHERE ed.borrado = 0 ORDER BY ed.nombre COLLATE NOCASE`);
}

export function edicionesDeEditorial(db: Db, id: string) {
  return db.all<{ edicion_id: string; titulo: string; anio: number | null }>(
    `SELECT id AS edicion_id, titulo, anio_publicacion AS anio FROM edicion WHERE editorial_id = ? AND borrado = 0 ORDER BY titulo COLLATE NOCASE`, [id]);
}

export function editarEditorial(db: Db, id: string, nombre: string, lugar: string | null) {
  if (!nombre.trim()) throw new Error('El nombre es obligatorio.');
  db.run(`UPDATE editorial SET nombre = ?, nombre_norm = ?, lugar = ?, modificado = ? WHERE id = ?`,
    [nombre.trim(), normalizar(nombre), lugar, ahora(), id]);
}

export function fusionarEditoriales(db: Db, conservar: string, eliminar: string) {
  if (conservar === eliminar) return;
  db.tx(() => {
    const t = ahora();
    db.run(`UPDATE edicion SET editorial_id = ?, modificado = ? WHERE editorial_id = ?`, [conservar, t, eliminar]);
    db.run(`UPDATE coleccion SET editorial_id = ?, modificado = ? WHERE editorial_id = ?`, [conservar, t, eliminar]);
    db.run(`UPDATE editorial SET borrado = 1, modificado = ? WHERE id = ?`, [t, eliminar]);
  });
}

// ---------- Colecciones ----------

export function listarColecciones(db: Db) {
  return db.all<{ id: string; titulo: string; serie: string | null; editorial: string | null; ediciones: number }>(`
    SELECT c.id, c.titulo, c.serie, ed.nombre AS editorial,
      (SELECT COUNT(*) FROM edicion_coleccion ec JOIN edicion e ON e.id = ec.edicion_id AND e.borrado = 0 WHERE ec.coleccion_id = c.id) AS ediciones
    FROM coleccion c LEFT JOIN editorial ed ON ed.id = c.editorial_id
    WHERE c.borrado = 0 ORDER BY c.titulo COLLATE NOCASE`);
}

export function edicionesDeColeccion(db: Db, id: string) {
  return db.all<{ edicion_id: string; titulo: string; anio: number | null; numero: string | null }>(`
    SELECT e.id AS edicion_id, e.titulo, e.anio_publicacion AS anio, ec.numero
    FROM edicion_coleccion ec JOIN edicion e ON e.id = ec.edicion_id AND e.borrado = 0
    WHERE ec.coleccion_id = ? ORDER BY CAST(ec.numero AS INTEGER), e.titulo`, [id]);
}

export function editarColeccion(db: Db, id: string, titulo: string, serie: string | null) {
  if (!titulo.trim()) throw new Error('El título es obligatorio.');
  db.run(`UPDATE coleccion SET titulo = ?, titulo_norm = ?, serie = ?, modificado = ? WHERE id = ?`,
    [titulo.trim(), normalizar(titulo), serie, ahora(), id]);
}

export function fusionarColecciones(db: Db, conservar: string, eliminar: string) {
  if (conservar === eliminar) return;
  db.tx(() => {
    db.run(`UPDATE OR IGNORE edicion_coleccion SET coleccion_id = ? WHERE coleccion_id = ?`, [conservar, eliminar]);
    db.run(`DELETE FROM edicion_coleccion WHERE coleccion_id = ?`, [eliminar]);
    db.run(`UPDATE coleccion SET borrado = 1, modificado = ? WHERE id = ?`, [ahora(), eliminar]);
  });
}

// ---------- Árboles: ubicaciones y materias ----------

export type Nodo = { id: string; nombre: string; tipo: string; padre_id: string | null; cdu?: string | null; hijos: Nodo[]; cuenta: number };

function arbol(filas: Row[], cuentas: Map<string, number>): Nodo[] {
  const nodos = new Map<string, Nodo>();
  for (const f of filas)
    nodos.set(f.id as string, {
      id: f.id as string, nombre: f.nombre as string, tipo: f.tipo as string,
      padre_id: f.padre_id as string | null, cdu: f.cdu as string | null, hijos: [], cuenta: cuentas.get(f.id as string) ?? 0
    });
  const raices: Nodo[] = [];
  for (const n of nodos.values()) {
    const p = n.padre_id ? nodos.get(n.padre_id) : undefined;
    (p ? p.hijos : raices).push(n);
  }
  return raices;
}

export const TIPOS_UBICACION = ['biblioteca', 'estanteria', 'modulo', 'balda', 'caja', 'otra'] as const;
export const NOMBRE_TIPO_UBICACION: Record<string, string> = {
  biblioteca: 'Biblioteca', estanteria: 'Estantería', modulo: 'Módulo', balda: 'Balda', caja: 'Caja', otra: 'Otro espacio'
};

export function arbolUbicaciones(db: Db): Nodo[] {
  const filas = db.all(`SELECT id, nombre, tipo, padre_id FROM ubicacion WHERE borrado = 0 ORDER BY nombre COLLATE NOCASE`);
  const cuentas = new Map(db.all<{ id: string; n: number }>(
    `SELECT ubicacion_id AS id, COUNT(*) AS n FROM ejemplar WHERE borrado = 0 AND ubicacion_id IS NOT NULL GROUP BY ubicacion_id`
  ).map((r) => [r.id, Number(r.n)]));
  return arbol(filas, cuentas);
}

export function rutaUbicacion(db: Db, id: string | null): string {
  const partes: string[] = [];
  let actual = id;
  for (let i = 0; actual && i < 10; i++) {
    const u = db.get<{ nombre: string; padre_id: string | null }>(`SELECT nombre, padre_id FROM ubicacion WHERE id = ?`, [actual]);
    if (!u) break;
    partes.unshift(u.nombre);
    actual = u.padre_id;
  }
  return partes.join(' › ');
}

export function guardarUbicacion(db: Db, d: { id?: string; nombre: string; tipo: string; padre_id: string | null }) {
  if (!d.nombre.trim()) throw new Error('El nombre es obligatorio.');
  const t = ahora();
  if (d.id) db.run(`UPDATE ubicacion SET nombre = ?, tipo = ?, padre_id = ?, modificado = ? WHERE id = ?`, [d.nombre.trim(), d.tipo, d.padre_id, t, d.id]);
  else db.run(`INSERT INTO ubicacion (id, creado, modificado, nombre, tipo, padre_id) VALUES (?,?,?,?,?,?)`, [uuid(), t, t, d.nombre.trim(), d.tipo, d.padre_id]);
}

export function borrarUbicacion(db: Db, id: string) {
  const hijos = Number(db.value(`SELECT COUNT(*) FROM ubicacion WHERE padre_id = ? AND borrado = 0`, [id]));
  const ejs = Number(db.value(`SELECT COUNT(*) FROM ejemplar WHERE ubicacion_id = ? AND borrado = 0`, [id]));
  if (hijos || ejs) throw new Error('No se puede borrar: contiene otros espacios o ejemplares.');
  db.run(`UPDATE ubicacion SET borrado = 1, modificado = ? WHERE id = ?`, [ahora(), id]);
}

export const TIPOS_MATERIA = ['area', 'ciencia', 'materia', 'tema', 'subtema'] as const;
export const NOMBRE_TIPO_MATERIA: Record<string, string> = {
  area: 'Área', ciencia: 'Ciencia o disciplina', materia: 'Materia', tema: 'Tema', subtema: 'Subtema'
};

export function arbolMaterias(db: Db): Nodo[] {
  const filas = db.all(`SELECT id, nombre, tipo, padre_id, cdu FROM materia WHERE borrado = 0 ORDER BY orden, nombre COLLATE NOCASE`);
  const cuentas = new Map(db.all<{ id: string; n: number }>(
    `SELECT om.materia_id AS id, COUNT(*) AS n FROM obra_materia om JOIN obra o ON o.id = om.obra_id AND o.borrado = 0 GROUP BY om.materia_id`
  ).map((r) => [r.id, Number(r.n)]));
  return arbol(filas, cuentas);
}

export function listaPlanaMaterias(db: Db) {
  const out: { id: string; nombre: string; ruta: string; nivel: number }[] = [];
  const recorrer = (ns: Nodo[], ruta: string[], nivel: number) => {
    for (const n of ns) {
      const r = [...ruta, n.nombre];
      out.push({ id: n.id, nombre: n.nombre, ruta: r.join(' › '), nivel });
      recorrer(n.hijos, r, nivel + 1);
    }
  };
  recorrer(arbolMaterias(db), [], 0);
  return out;
}

export function guardarMateria(db: Db, d: { id?: string; nombre: string; tipo: string; padre_id: string | null; cdu: string | null }) {
  if (!d.nombre.trim()) throw new Error('El nombre es obligatorio.');
  const t = ahora();
  const cdu = d.cdu?.trim() || null;
  if (d.id) db.run(`UPDATE materia SET nombre = ?, tipo = ?, padre_id = ?, cdu = ?, modificado = ? WHERE id = ?`, [d.nombre.trim(), d.tipo, d.padre_id, cdu, t, d.id]);
  else {
    const orden = Number(db.value(`SELECT coalesce(MAX(orden), 0) + 1 FROM materia`));
    db.run(`INSERT INTO materia (id, creado, modificado, nombre, tipo, padre_id, cdu, orden) VALUES (?,?,?,?,?,?,?,?)`,
      [uuid(), t, t, d.nombre.trim(), d.tipo, d.padre_id, cdu, orden]);
  }
}

export function borrarMateria(db: Db, id: string) {
  const hijos = Number(db.value(`SELECT COUNT(*) FROM materia WHERE padre_id = ? AND borrado = 0`, [id]));
  const usos = Number(db.value(`SELECT COUNT(*) FROM obra_materia WHERE materia_id = ?`, [id]));
  if (hijos || usos) throw new Error('No se puede borrar: tiene submaterias o libros asignados.');
  db.run(`UPDATE materia SET borrado = 1, modificado = ? WHERE id = ?`, [ahora(), id]);
}

export function edicionesDeMateria(db: Db, id: string) {
  // Incluye las materias descendientes.
  return db.all<{ edicion_id: string; titulo: string; anio: number | null }>(`
    WITH RECURSIVE sub(id) AS (SELECT ? UNION ALL SELECT m.id FROM materia m JOIN sub ON m.padre_id = sub.id WHERE m.borrado = 0)
    SELECT DISTINCT e.id AS edicion_id, e.titulo, e.anio_publicacion AS anio
    FROM obra_materia om JOIN edicion e ON e.obra_id = om.obra_id AND e.borrado = 0
    WHERE om.materia_id IN (SELECT id FROM sub) ORDER BY e.titulo COLLATE NOCASE`, [id]);
}

export function edicionesDeUbicacion(db: Db, id: string) {
  return db.all<{ edicion_id: string; titulo: string; anio: number | null }>(`
    WITH RECURSIVE sub(id) AS (SELECT ? UNION ALL SELECT u.id FROM ubicacion u JOIN sub ON u.padre_id = sub.id WHERE u.borrado = 0)
    SELECT DISTINCT e.id AS edicion_id, e.titulo, e.anio_publicacion AS anio
    FROM ejemplar x JOIN edicion e ON e.id = x.edicion_id AND e.borrado = 0
    WHERE x.borrado = 0 AND x.ubicacion_id IN (SELECT id FROM sub) ORDER BY e.titulo COLLATE NOCASE`, [id]);
}

export function contar(db: Db) {
  const n = (sql: string) => Number(db.value(sql));
  return {
    ediciones: n(`SELECT COUNT(*) FROM edicion WHERE borrado = 0`),
    ejemplares: n(`SELECT COUNT(*) FROM ejemplar WHERE borrado = 0`),
    personas: n(`SELECT COUNT(*) FROM persona WHERE borrado = 0`),
    editoriales: n(`SELECT COUNT(*) FROM editorial WHERE borrado = 0`),
    colecciones: n(`SELECT COUNT(*) FROM coleccion WHERE borrado = 0`),
    pendientes: n(`SELECT COUNT(*) FROM edicion WHERE borrado = 0 AND pendiente_completar = 1`)
  };
}
