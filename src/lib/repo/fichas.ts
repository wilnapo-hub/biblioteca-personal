import type { Db, Row } from '../db/db';
import { ahora, uuid } from '../db/db';
import { analizar } from '../domain/isbn';
import { clavePersona, formaCatalogo, normalizar } from '../domain/texto';

export const FUNCIONES = [
  'autor', 'coautor', 'director', 'coordinador', 'editor', 'traductor', 'ilustrador', 'prologuista', 'otro'
] as const;
export type Funcion = (typeof FUNCIONES)[number];
export const NOMBRE_FUNCION: Record<Funcion, string> = {
  autor: 'Autor', coautor: 'Coautor', director: 'Director', coordinador: 'Coordinador',
  editor: 'Editor literario', traductor: 'Traductor', ilustrador: 'Ilustrador',
  prologuista: 'Prologuista', otro: 'Otro colaborador'
};
/** Las funciones de autoría intelectual van a la obra; el resto, a la edición concreta. */
const FUNCION_DE_OBRA = new Set<Funcion>(['autor', 'coautor', 'director', 'coordinador']);

export type DatosObra = {
  titulo: string;
  titulo_original: string | null;
  idioma_original: string | null;
  resumen: string | null;
  genero: string | null;
};

export type DatosEdicion = {
  isbn10: string | null;
  isbn13: string | null;
  titulo: string;
  subtitulo: string | null;
  numero_edicion: string | null;
  anio_publicacion: number | null;
  anio_edicion: number | null;
  lugar_publicacion: string | null;
  pais: string | null;
  idioma: string | null;
  paginas: number | null;
  formato: string | null;
  encuadernacion: string | null;
  cdu: string | null;
  dewey: string | null;
  codigo_propio: string | null;
  sinopsis: string | null;
  indice: string | null;
  observaciones: string | null;
  pendiente_completar: number;
};

export type DatosEjemplar = {
  id?: string;
  ubicacion_id: string | null;
  ubicacion_detalle: string | null;
  codigo_barras: string | null;
  conservacion: string | null;
  notas_privadas: string | null;
  adq_fecha: string | null;
  adq_procedencia: string | null;
  adq_precio: number | null;
};

export type Ficha = {
  obraId?: string;
  edicionId?: string;
  obra: DatosObra;
  edicion: DatosEdicion;
  editorial: string;
  responsables: { nombre: string; funcion: Funcion }[];
  colecciones: { titulo: string; numero: string | null; volumen: string | null }[];
  materias: { id: string; principal: boolean }[];
  palabrasClave: string[];
  etiquetas: string[];
  /** Procedencia de los datos traídos de fuentes externas: campo → fuente. */
  fuentes: Record<string, string>;
};

export function fichaVacia(): Ficha {
  return {
    obra: { titulo: '', titulo_original: null, idioma_original: null, resumen: null, genero: null },
    edicion: {
      isbn10: null, isbn13: null, titulo: '', subtitulo: null, numero_edicion: null,
      anio_publicacion: null, anio_edicion: null, lugar_publicacion: null, pais: null, idioma: null,
      paginas: null, formato: null, encuadernacion: null, cdu: null, dewey: null, codigo_propio: null,
      sinopsis: null, indice: null, observaciones: null, pendiente_completar: 0
    },
    editorial: '',
    responsables: [],
    colecciones: [],
    materias: [],
    palabrasClave: [],
    etiquetas: [],
    fuentes: {}
  };
}

export function ejemplarVacio(): DatosEjemplar {
  return {
    ubicacion_id: null, ubicacion_detalle: null, codigo_barras: null, conservacion: null,
    notas_privadas: null, adq_fecha: null, adq_procedencia: null, adq_precio: null
  };
}

const vacioANull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v ?? null);

function limpiarDatos<T extends Record<string, unknown>>(d: T): T {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) o[k] = typeof v === 'string' ? (vacioANull(v.trim()) as string | null) : v ?? null;
  return o as T;
}

function registrarCambios(db: Db, tabla: string, id: string, antes: Row | undefined, despues: Record<string, unknown>) {
  if (!antes) return;
  const t = ahora();
  for (const [campo, nuevo] of Object.entries(despues)) {
    const viejo = antes[campo] ?? null;
    if (String(viejo ?? '') !== String(nuevo ?? '')) {
      db.run(
        `INSERT INTO historial (id, tabla, registro_id, campo, antes, despues, fecha) VALUES (?,?,?,?,?,?,?)`,
        [uuid(), tabla, id, campo, viejo == null ? null : String(viejo), nuevo == null ? null : String(nuevo), t]
      );
    }
  }
}

function upsert(db: Db, tabla: string, id: string | undefined, datos: Record<string, unknown>): string {
  const t = ahora();
  const cols = Object.keys(datos);
  const vals = cols.map((c) => datos[c] as never);
  if (id) {
    const antes = db.get(`SELECT * FROM ${tabla} WHERE id = ?`, [id]);
    registrarCambios(db, tabla, id, antes, datos);
    db.run(`UPDATE ${tabla} SET ${cols.map((c) => `${c} = ?`).join(', ')}, modificado = ? WHERE id = ?`, [...vals, t, id]);
    return id;
  }
  const nuevo = uuid();
  db.run(
    `INSERT INTO ${tabla} (id, creado, modificado, ${cols.join(', ')}) VALUES (?, ?, ?, ${cols.map(() => '?').join(', ')})`,
    [nuevo, t, t, ...vals]
  );
  return nuevo;
}

// ---------- Entidades con registro único ----------

export function personaPorNombre(db: Db, nombre: string): string {
  const forma = formaCatalogo(nombre);
  const clave = clavePersona(forma);
  const existente = db.get<{ id: string }>(`SELECT id FROM persona WHERE nombre_norm = ? AND borrado = 0`, [clave]);
  if (existente) return existente.id;
  return upsert(db, 'persona', undefined, { nombre: forma, nombre_norm: clave });
}

export function editorialPorNombre(db: Db, nombre: string): string | null {
  const n = nombre.trim();
  if (!n) return null;
  const norm = normalizar(n);
  const e = db.get<{ id: string }>(`SELECT id FROM editorial WHERE nombre_norm = ? AND borrado = 0`, [norm]);
  return e ? e.id : upsert(db, 'editorial', undefined, { nombre: n, nombre_norm: norm });
}

function coleccionPorTitulo(db: Db, titulo: string, editorialId: string | null): string {
  const norm = normalizar(titulo);
  const c = db.get<{ id: string }>(`SELECT id FROM coleccion WHERE titulo_norm = ? AND borrado = 0`, [norm]);
  return c ? c.id : upsert(db, 'coleccion', undefined, { titulo: titulo.trim(), titulo_norm: norm, editorial_id: editorialId });
}

function terminoPorTexto(db: Db, texto: string, clase: 'palabra_clave' | 'etiqueta'): string {
  const norm = normalizar(texto);
  const t = db.get<{ id: string }>(`SELECT id FROM termino WHERE clase = ? AND texto_norm = ? AND borrado = 0`, [clase, norm]);
  return t ? t.id : upsert(db, 'termino', undefined, { texto: texto.trim(), texto_norm: norm, clase });
}

// ---------- Duplicados ----------

export type Duplicados = {
  porIsbn: { edicionId: string; titulo: string } | null;
  parecidos: { edicionId: string; titulo: string; autores: string; anio: number | null }[];
};

export function buscarDuplicados(db: Db, isbn: string | null, titulo: string, autores: string[], excluirEdicion?: string): Duplicados {
  let porIsbn: Duplicados['porIsbn'] = null;
  const info = isbn ? analizar(isbn) : null;
  if (info?.isbn13) {
    const r = db.get<{ id: string; titulo: string }>(
      `SELECT id, titulo FROM edicion WHERE isbn13 = ? AND borrado = 0 AND id IS NOT ?`, [info.isbn13, excluirEdicion ?? null]
    );
    if (r) porIsbn = { edicionId: r.id, titulo: r.titulo };
  }
  const tn = normalizar(titulo);
  const claves = new Set(autores.map((a) => clavePersona(formaCatalogo(a))).filter(Boolean));
  const parecidos: Duplicados['parecidos'] = [];
  if (tn) {
    for (const e of listarEdiciones(db)) {
      if (e.id === excluirEdicion || e.id === porIsbn?.edicionId) continue;
      if (normalizar(e.titulo) !== tn) continue;
      const mismasPersonas = claves.size === 0 || e.claves_autores.some((k) => claves.has(k));
      if (mismasPersonas) parecidos.push({ edicionId: e.id, titulo: e.titulo, autores: e.autores, anio: e.anio_publicacion });
    }
  }
  return { porIsbn, parecidos };
}

// ---------- Guardar y cargar ----------

export function guardarFicha(db: Db, f: Ficha, ejemplarInicial?: DatosEjemplar | null): { obraId: string; edicionId: string } {
  const ed = limpiarDatos(f.edicion);
  if (!ed.titulo) throw new Error('El título es obligatorio.');
  // ISBN: se guarda normalizado y se completan 10/13 a partir del válido.
  const fuenteIsbn = ed.isbn13 || ed.isbn10;
  if (fuenteIsbn) {
    const info = analizar(fuenteIsbn);
    if (!info.valido) throw new Error('El ISBN no es válido (falla el dígito de control).');
    ed.isbn13 = info.isbn13;
    ed.isbn10 = info.isbn10;
  }
  const obraDatos = limpiarDatos({ ...f.obra, titulo: f.obra.titulo?.trim() || ed.titulo });

  return db.tx(() => {
    const obraId = upsert(db, 'obra', f.obraId, obraDatos);
    const editorialId = editorialPorNombre(db, f.editorial ?? '');
    let edicionId: string;
    try {
      edicionId = upsert(db, 'edicion', f.edicionId, { ...ed, obra_id: obraId, editorial_id: editorialId });
    } catch (e) {
      if (String(e).includes('UNIQUE') && String(e).includes('isbn13'))
        throw new Error('Ya existe una edición con ese ISBN. Añade un ejemplar a esa ficha en lugar de duplicarla.');
      throw e;
    }

    // Responsabilidades: se reescriben completas.
    db.run(`DELETE FROM responsabilidad WHERE obra_id = ? OR edicion_id = ?`, [obraId, edicionId]);
    f.responsables
      .filter((r) => r.nombre.trim())
      .forEach((r, i) => {
        const pid = personaPorNombre(db, r.nombre);
        const deObra = FUNCION_DE_OBRA.has(r.funcion);
        upsert(db, 'responsabilidad', undefined, {
          persona_id: pid,
          obra_id: deObra ? obraId : null,
          edicion_id: deObra ? null : edicionId,
          funcion: r.funcion,
          orden: i
        });
      });

    db.run(`DELETE FROM edicion_coleccion WHERE edicion_id = ?`, [edicionId]);
    for (const c of f.colecciones.filter((c) => c.titulo.trim())) {
      const cid = coleccionPorTitulo(db, c.titulo, editorialId);
      db.run(`INSERT OR REPLACE INTO edicion_coleccion (edicion_id, coleccion_id, numero, volumen) VALUES (?,?,?,?)`,
        [edicionId, cid, vacioANull(c.numero) as string | null, vacioANull(c.volumen) as string | null]);
    }

    db.run(`DELETE FROM obra_materia WHERE obra_id = ?`, [obraId]);
    for (const m of f.materias)
      db.run(`INSERT OR REPLACE INTO obra_materia (obra_id, materia_id, principal) VALUES (?,?,?)`, [obraId, m.id, m.principal ? 1 : 0]);

    db.run(`DELETE FROM obra_termino WHERE obra_id = ?`, [obraId]);
    const terminos = [
      ...f.palabrasClave.map((t) => [t, 'palabra_clave'] as const),
      ...f.etiquetas.map((t) => [t, 'etiqueta'] as const)
    ];
    for (const [texto, clase] of terminos) {
      if (!texto.trim()) continue;
      db.run(`INSERT OR IGNORE INTO obra_termino (obra_id, termino_id) VALUES (?,?)`, [obraId, terminoPorTexto(db, texto, clase)]);
    }

    const t = ahora();
    for (const [campo, fuente] of Object.entries(f.fuentes)) {
      db.run(`DELETE FROM fuente_dato WHERE edicion_id = ? AND campo = ?`, [edicionId, campo]);
      db.run(`INSERT INTO fuente_dato (id, edicion_id, campo, fuente, consultado) VALUES (?,?,?,?,?)`, [uuid(), edicionId, campo, fuente, t]);
    }

    if (!f.edicionId && ejemplarInicial) guardarEjemplar(db, edicionId, ejemplarInicial);
    return { obraId, edicionId };
  });
}

export function guardarEjemplar(db: Db, edicionId: string, e: DatosEjemplar): string {
  const d = limpiarDatos(e);
  return db.tx(() => {
    const id = upsert(db, 'ejemplar', e.id, {
      edicion_id: edicionId,
      ubicacion_id: d.ubicacion_id,
      ubicacion_detalle: d.ubicacion_detalle,
      codigo_barras: d.codigo_barras,
      conservacion: d.conservacion,
      notas_privadas: d.notas_privadas
    });
    const adq = db.get<{ id: string }>(`SELECT id FROM adquisicion WHERE ejemplar_id = ? AND borrado = 0`, [id]);
    if (adq || d.adq_fecha || d.adq_procedencia || d.adq_precio != null) {
      upsert(db, 'adquisicion', adq?.id, {
        ejemplar_id: id, fecha: d.adq_fecha, procedencia: d.adq_procedencia,
        precio: d.adq_precio == null || (d.adq_precio as unknown) === '' ? null : Number(d.adq_precio)
      });
    }
    return id;
  });
}

export function borrarEjemplar(db: Db, id: string) {
  const abierto = db.value(`SELECT COUNT(*) FROM prestamo WHERE ejemplar_id = ? AND estado = 'prestado' AND borrado = 0`, [id]);
  if (Number(abierto) > 0) throw new Error('Este ejemplar está prestado. Registra antes la devolución.');
  db.run(`UPDATE ejemplar SET borrado = 1, modificado = ? WHERE id = ?`, [ahora(), id]);
}

export function borrarEdicion(db: Db, edicionId: string) {
  db.tx(() => {
    const ejs = db.all<{ id: string }>(`SELECT id FROM ejemplar WHERE edicion_id = ? AND borrado = 0`, [edicionId]);
    for (const e of ejs) borrarEjemplar(db, e.id);
    const t = ahora();
    db.run(`UPDATE edicion SET borrado = 1, modificado = ? WHERE id = ?`, [t, edicionId]);
    const obraId = db.value<string>(`SELECT obra_id FROM edicion WHERE id = ?`, [edicionId]);
    const quedan = Number(db.value(`SELECT COUNT(*) FROM edicion WHERE obra_id = ? AND borrado = 0`, [obraId ?? null]));
    if (quedan === 0) db.run(`UPDATE obra SET borrado = 1, modificado = ? WHERE id = ?`, [t, obraId ?? null]);
  });
}

export function cargarFicha(db: Db, edicionId: string): Ficha {
  const ed = db.get<Row>(`SELECT * FROM edicion WHERE id = ?`, [edicionId]);
  if (!ed) throw new Error('Ficha no encontrada');
  const obra = db.get<Row>(`SELECT * FROM obra WHERE id = ?`, [ed.obra_id])!;
  const f = fichaVacia();
  f.obraId = obra.id as string;
  f.edicionId = edicionId;
  for (const k of Object.keys(f.obra)) (f.obra as Record<string, unknown>)[k] = obra[k];
  for (const k of Object.keys(f.edicion)) (f.edicion as Record<string, unknown>)[k] = ed[k];
  f.editorial = (db.value<string>(`SELECT nombre FROM editorial WHERE id = ?`, [ed.editorial_id]) ?? '') as string;
  f.responsables = db.all<{ nombre: string; funcion: Funcion }>(
    `SELECT p.nombre, r.funcion FROM responsabilidad r JOIN persona p ON p.id = r.persona_id
     WHERE r.borrado = 0 AND (r.obra_id = ? OR r.edicion_id = ?) ORDER BY r.orden`, [f.obraId!, edicionId]);
  f.colecciones = db.all(
    `SELECT c.titulo, ec.numero, ec.volumen FROM edicion_coleccion ec JOIN coleccion c ON c.id = ec.coleccion_id WHERE ec.edicion_id = ?`,
    [edicionId]);
  f.materias = db.all<{ id: string; principal: number }>(
    `SELECT materia_id AS id, principal FROM obra_materia WHERE obra_id = ?`, [f.obraId]
  ).map((m) => ({ id: m.id, principal: !!m.principal }));
  const terms = db.all<{ texto: string; clase: string }>(
    `SELECT t.texto, t.clase FROM obra_termino ot JOIN termino t ON t.id = ot.termino_id WHERE ot.obra_id = ? ORDER BY t.texto`, [f.obraId]);
  f.palabrasClave = terms.filter((t) => t.clase === 'palabra_clave').map((t) => t.texto);
  f.etiquetas = terms.filter((t) => t.clase === 'etiqueta').map((t) => t.texto);
  for (const r of db.all<{ campo: string; fuente: string }>(`SELECT campo, fuente FROM fuente_dato WHERE edicion_id = ?`, [edicionId]))
    f.fuentes[r.campo] = r.fuente;
  return f;
}

export function listarEjemplares(db: Db, edicionId: string) {
  return db.all<Row>(
    `SELECT e.*, a.fecha AS adq_fecha, a.procedencia AS adq_procedencia, a.precio AS adq_precio
     FROM ejemplar e LEFT JOIN adquisicion a ON a.ejemplar_id = e.id AND a.borrado = 0
     WHERE e.edicion_id = ? AND e.borrado = 0 ORDER BY e.creado`, [edicionId]);
}

// ---------- Listado del catálogo ----------

export type FilaCatalogo = {
  id: string;
  obra_id: string;
  titulo: string;
  subtitulo: string | null;
  isbn13: string | null;
  isbn10: string | null;
  anio_publicacion: number | null;
  idioma: string | null;
  editorial: string | null;
  autores: string;
  claves_autores: string[];
  ejemplares: number;
  pendiente_completar: number;
  creado: string;
  portada_id: string | null;
  texto: string; // texto normalizado para la búsqueda rápida
};

export function listarEdiciones(db: Db): FilaCatalogo[] {
  const filas = db.all<Row>(`
    SELECT e.id, e.obra_id, e.creado, e.titulo, e.subtitulo, e.isbn13, e.isbn10, e.anio_publicacion, e.idioma, e.cdu, e.dewey,
           e.codigo_propio, e.pendiente_completar, ed.nombre AS editorial,
           (SELECT COUNT(*) FROM ejemplar x WHERE x.edicion_id = e.id AND x.borrado = 0) AS ejemplares,
           (SELECT a.id FROM archivo a WHERE a.edicion_id = e.id AND a.clase = 'portada' AND a.borrado = 0 ORDER BY a.creado DESC LIMIT 1) AS portada_id,
           (SELECT group_concat(p.nombre, '; ') FROM responsabilidad r JOIN persona p ON p.id = r.persona_id
              WHERE r.borrado = 0 AND (r.obra_id = e.obra_id OR r.edicion_id = e.id) ORDER BY r.orden) AS personas,
           (SELECT group_concat(p.nombre, '; ') FROM responsabilidad r JOIN persona p ON p.id = r.persona_id
              WHERE r.borrado = 0 AND r.obra_id = e.obra_id AND r.funcion IN ('autor','coautor','director','coordinador')) AS autores,
           (SELECT group_concat(c.titulo, ' ') FROM edicion_coleccion ec JOIN coleccion c ON c.id = ec.coleccion_id WHERE ec.edicion_id = e.id) AS colecciones,
           (SELECT group_concat(m.nombre, ' ') FROM obra_materia om JOIN materia m ON m.id = om.materia_id WHERE om.obra_id = e.obra_id) AS materias,
           (SELECT group_concat(t.texto, ' ') FROM obra_termino ot JOIN termino t ON t.id = ot.termino_id WHERE ot.obra_id = e.obra_id) AS terminos,
           (SELECT group_concat(u.nombre || ' ' || coalesce(x.ubicacion_detalle,''), ' ') FROM ejemplar x LEFT JOIN ubicacion u ON u.id = x.ubicacion_id
              WHERE x.edicion_id = e.id AND x.borrado = 0) AS ubicaciones
    FROM edicion e LEFT JOIN editorial ed ON ed.id = e.editorial_id
    WHERE e.borrado = 0
    ORDER BY e.titulo COLLATE NOCASE`);
  return filas.map((r) => {
    const autores = (r.autores as string | null) ?? '';
    return {
      id: r.id as string,
      obra_id: r.obra_id as string,
      titulo: r.titulo as string,
      subtitulo: r.subtitulo as string | null,
      isbn13: r.isbn13 as string | null,
      isbn10: r.isbn10 as string | null,
      anio_publicacion: r.anio_publicacion as number | null,
      idioma: r.idioma as string | null,
      editorial: r.editorial as string | null,
      autores,
      claves_autores: autores ? autores.split('; ').map(clavePersona) : [],
      ejemplares: Number(r.ejemplares),
      pendiente_completar: Number(r.pendiente_completar),
      creado: r.creado as string,
      portada_id: r.portada_id as string | null,
      texto: normalizar(
        [r.titulo, r.subtitulo, r.isbn13, r.isbn10, r.personas, r.editorial, r.colecciones, r.materias,
         r.terminos, r.ubicaciones, r.anio_publicacion, r.idioma, r.cdu, r.dewey, r.codigo_propio]
          .filter(Boolean).join(' ')
      ) + ' ' + [r.isbn13, r.isbn10].filter(Boolean).join(' ')
    };
  });
}

export function filtrarCatalogo(filas: FilaCatalogo[], consulta: string): FilaCatalogo[] {
  const q = consulta.trim();
  if (!q) return filas;
  const isbn = analizar(q);
  if (isbn.valido) return filas.filter((f) => f.isbn13 === isbn.isbn13);
  const palabras = normalizar(q).split(' ').filter(Boolean);
  return filas.filter((f) => palabras.every((p) => f.texto.includes(p)));
}

export function historialDe(db: Db, edicionId: string) {
  const obraId = db.value<string>(`SELECT obra_id FROM edicion WHERE id = ?`, [edicionId]);
  return db.all<Row>(
    `SELECT tabla, campo, antes, despues, fecha FROM historial WHERE registro_id IN (?, ?) ORDER BY fecha DESC LIMIT 200`,
    [edicionId, obraId ?? null]);
}
