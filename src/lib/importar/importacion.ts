/** Importación de libros desde una tabla (CSV): correspondencia de columnas, validación e importación. */
import type { Db } from '../db/db';
import { ahora, uuid } from '../db/db';
import { analizar } from '../domain/isbn';
import { anio, normalizar } from '../domain/texto';
import {
  buscarDuplicados, ejemplarVacio, fichaVacia, guardarEjemplar, guardarFicha, listarEdiciones,
  type DatosEjemplar, type Ficha, type Funcion
} from '../repo/fichas';

export type Campo = { clave: string; nombre: string; grupo: string; alias: string[]; ayuda?: string };

export const CAMPOS: Campo[] = [
  { clave: 'isbn', nombre: 'ISBN (10 o 13)', grupo: 'Identificación', alias: ['isbn', 'isbn13', 'isbn 13', 'isbn-13', 'isbn10', 'isbn 10', 'isbn-10', 'ean', 'codigo de barras', 'código de barras'] },
  { clave: 'titulo', nombre: 'Título', grupo: 'Identificación', alias: ['titulo', 'título', 'title', 'nombre del libro', 'obra', 'libro'] },
  { clave: 'subtitulo', nombre: 'Subtítulo', grupo: 'Identificación', alias: ['subtitulo', 'subtítulo', 'subtitle'] },
  { clave: 'titulo_original', nombre: 'Título original', grupo: 'Identificación', alias: ['titulo original', 'título original', 'original title'] },
  { clave: 'numero_edicion', nombre: 'Número de edición', grupo: 'Identificación', alias: ['edicion', 'edición', 'n edicion', 'numero de edicion', 'número de edición', 'edition'] },
  { clave: 'anio', nombre: 'Año de publicación', grupo: 'Identificación', alias: ['año', 'ano', 'anio', 'año de publicacion', 'año de publicación', 'fecha de publicacion', 'fecha publicación', 'year', 'publicado'] },
  { clave: 'autores', nombre: 'Autor/es', grupo: 'Autoría', alias: ['autor', 'autores', 'autor principal', 'author', 'authors', 'autor/es'], ayuda: 'Varios separados por ; o /' },
  { clave: 'coautores', nombre: 'Coautores', grupo: 'Autoría', alias: ['coautor', 'coautores'] },
  { clave: 'director', nombre: 'Director', grupo: 'Autoría', alias: ['director', 'dirección', 'direccion'] },
  { clave: 'coordinador', nombre: 'Coordinador', grupo: 'Autoría', alias: ['coordinador', 'coordinadores', 'coord'] },
  { clave: 'editor', nombre: 'Editor literario', grupo: 'Autoría', alias: ['editor literario', 'ed. literario', 'editor'] },
  { clave: 'traductor', nombre: 'Traductor', grupo: 'Autoría', alias: ['traductor', 'traduccion', 'traducción', 'translator'] },
  { clave: 'ilustrador', nombre: 'Ilustrador', grupo: 'Autoría', alias: ['ilustrador', 'ilustraciones', 'illustrator'] },
  { clave: 'prologuista', nombre: 'Prologuista', grupo: 'Autoría', alias: ['prologuista', 'prologo', 'prólogo'] },
  { clave: 'editorial', nombre: 'Editorial', grupo: 'Edición', alias: ['editorial', 'publisher', 'casa editorial', 'sello'] },
  { clave: 'lugar', nombre: 'Lugar de publicación', grupo: 'Edición', alias: ['lugar', 'lugar de publicacion', 'lugar de publicación', 'ciudad', 'place'] },
  { clave: 'pais', nombre: 'País', grupo: 'Edición', alias: ['pais', 'país', 'country'] },
  { clave: 'idioma', nombre: 'Idioma', grupo: 'Edición', alias: ['idioma', 'lengua', 'language'] },
  { clave: 'paginas', nombre: 'Páginas', grupo: 'Edición', alias: ['paginas', 'páginas', 'pags', 'págs', 'pág', 'pages', 'n paginas', 'nº páginas'] },
  { clave: 'formato', nombre: 'Formato', grupo: 'Edición', alias: ['formato', 'format'] },
  { clave: 'encuadernacion', nombre: 'Encuadernación', grupo: 'Edición', alias: ['encuadernacion', 'encuadernación', 'binding'] },
  { clave: 'coleccion', nombre: 'Colección', grupo: 'Edición', alias: ['coleccion', 'colección', 'serie', 'series', 'collection'] },
  { clave: 'numero_coleccion', nombre: 'Número en la colección', grupo: 'Edición', alias: ['numero coleccion', 'número colección', 'n coleccion', 'nº colección', 'numero en la coleccion', 'número en la colección', 'volumen', 'vol'] },
  { clave: 'materias', nombre: 'Áreas / materias / temas', grupo: 'Clasificación', alias: ['materia', 'materias', 'tema', 'temas', 'area', 'área', 'categoria', 'categoría', 'categorias', 'subject', 'subjects', 'disciplina'], ayuda: 'Varias separadas por ; — se buscan en tu clasificación' },
  { clave: 'palabras_clave', nombre: 'Palabras clave', grupo: 'Clasificación', alias: ['palabras clave', 'keywords', 'descriptores'] },
  { clave: 'etiquetas', nombre: 'Etiquetas', grupo: 'Clasificación', alias: ['etiquetas', 'etiqueta', 'tags'] },
  { clave: 'genero', nombre: 'Género literario', grupo: 'Clasificación', alias: ['genero', 'género', 'genre'] },
  { clave: 'cdu', nombre: 'CDU', grupo: 'Clasificación', alias: ['cdu', 'udc'] },
  { clave: 'dewey', nombre: 'Dewey', grupo: 'Clasificación', alias: ['dewey', 'ddc'] },
  { clave: 'codigo_propio', nombre: 'Código propio / signatura', grupo: 'Clasificación', alias: ['signatura', 'codigo', 'código', 'codigo propio', 'código propio', 'registro', 'n registro', 'nº registro', 'referencia'] },
  { clave: 'sinopsis', nombre: 'Sinopsis', grupo: 'Contenido', alias: ['sinopsis', 'descripcion', 'descripción', 'description'] },
  { clave: 'resumen', nombre: 'Resumen', grupo: 'Contenido', alias: ['resumen', 'summary'] },
  { clave: 'indice', nombre: 'Índice', grupo: 'Contenido', alias: ['indice', 'índice', 'sumario', 'contents'] },
  { clave: 'observaciones', nombre: 'Observaciones', grupo: 'Contenido', alias: ['observaciones', 'notas', 'nota', 'comentarios', 'notes'] },
  { clave: 'ubicacion', nombre: 'Ubicación', grupo: 'Ejemplar', alias: ['ubicacion', 'ubicación', 'localizacion', 'localización', 'estanteria', 'estantería', 'lugar fisico', 'location', 'shelf'], ayuda: 'Por niveles con «>»: Despacho > Estantería 2 > Balda 3' },
  { clave: 'ubicacion_detalle', nombre: 'Ubicación específica', grupo: 'Ejemplar', alias: ['ubicacion especifica', 'ubicación específica', 'posicion', 'posición', 'balda', 'caja'] },
  { clave: 'ejemplares', nombre: 'Número de ejemplares', grupo: 'Ejemplar', alias: ['ejemplares', 'copias', 'cantidad', 'n ejemplares', 'nº ejemplares', 'copies'] },
  { clave: 'conservacion', nombre: 'Estado de conservación', grupo: 'Ejemplar', alias: ['conservacion', 'conservación', 'estado de conservacion', 'estado de conservación', 'condition'] },
  { clave: 'fecha_adquisicion', nombre: 'Fecha de adquisición', grupo: 'Ejemplar', alias: ['fecha de adquisicion', 'fecha de adquisición', 'adquirido', 'fecha compra', 'fecha de compra', 'date acquired'] },
  { clave: 'procedencia', nombre: 'Procedencia', grupo: 'Ejemplar', alias: ['procedencia', 'origen', 'adquisicion', 'adquisición', 'donado por'] },
  { clave: 'precio', nombre: 'Precio de compra', grupo: 'Ejemplar', alias: ['precio', 'coste', 'costo', 'importe', 'price'] },
  { clave: 'notas_privadas', nombre: 'Notas privadas', grupo: 'Ejemplar', alias: ['notas privadas', 'nota privada', 'private notes'] },
  { clave: 'estado_lectura', nombre: 'Estado de lectura', grupo: 'Lectura', alias: ['estado de lectura', 'leido', 'leído', 'lectura', 'read', 'estado'] },
  { clave: 'valoracion', nombre: 'Valoración (1–5)', grupo: 'Lectura', alias: ['valoracion', 'valoración', 'puntuacion', 'puntuación', 'nota personal', 'rating'] },
  { clave: 'resena', nombre: 'Reseña personal', grupo: 'Lectura', alias: ['reseña', 'resena', 'reseña personal', 'review'] }
];

export const CAMPO = Object.fromEntries(CAMPOS.map((c) => [c.clave, c]));

/** Propone a qué campo corresponde cada columna, por su encabezado. */
export function adivinarMapeo(encabezados: string[]): (string | null)[] {
  const usados = new Set<string>();
  return encabezados.map((h) => {
    const n = normalizar(h).replace(/\b(n|no|num|nº)\b/g, 'n');
    if (!n) return null;
    let mejor: string | null = null;
    // Coincidencia exacta primero; después, la columna contiene el alias.
    for (const c of CAMPOS) if (!usados.has(c.clave) && c.alias.some((a) => normalizar(a) === n)) { mejor = c.clave; break; }
    if (!mejor)
      for (const c of CAMPOS)
        if (!usados.has(c.clave) && c.alias.some((a) => normalizar(a).length > 3 && n.includes(normalizar(a)))) { mejor = c.clave; break; }
    if (mejor) usados.add(mejor);
    return mejor;
  });
}

const lista = (s: string) => s.split(/\s*[;|/]\s*|\s+y\s+(?=[A-ZÁÉÍÓÚ])/).map((x) => x.trim()).filter(Boolean);

function entero(s: string): number | null {
  const m = s.replace(/\./g, '').match(/\d+/);
  return m ? Number(m[0]) : null;
}

function precio(s: string): number | null {
  const t = s.replace(/[^\d,.-]/g, '');
  if (!t) return null;
  // "1.234,50" → 1234.50 ; "12,5" → 12.5 ; "12.50" → 12.5
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const v = Number(norm);
  return Number.isFinite(v) ? v : null;
}

/** dd/mm/aaaa, d-m-aa, aaaa-mm-dd o solo aaaa → aaaa-mm-dd (o null). */
export function fecha(s: string): string | null {
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const a = m[3].length === 2 ? (Number(m[3]) > 50 ? '19' : '20') + m[3] : m[3];
    return `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  m = t.match(/^(\d{4})$/);
  return m ? `${m[1]}-01-01` : null;
}

function estadoLectura(s: string): string | null {
  const n = normalizar(s);
  if (!n) return null;
  if (/^(si|s|x|leido|leida|read|terminado|1)$/.test(n)) return 'leido';
  if (/^(no|n|pendiente|por leer|sin leer|to read|0)$/.test(n)) return 'pendiente';
  if (/leyendo|reading|en curso/.test(n)) return 'leyendo';
  if (/abandon/.test(n)) return 'abandonado';
  if (/consulta/.test(n)) return 'consulta';
  return null;
}

export type FilaPreparada = {
  n: number; // número de fila en el archivo (1 = encabezado)
  ficha: Ficha;
  ejemplar: DatosEjemplar;
  ubicacionRuta: string[];
  ejemplares: number;
  materiasTexto: string[];
  lectura: { estado: string | null; valoracion: number | null; resena: string | null };
  avisos: string[];
  error: string | null;
};

export function prepararFila(valores: string[], mapeo: (string | null)[], n: number): FilaPreparada {
  const v: Record<string, string> = {};
  mapeo.forEach((clave, i) => {
    if (!clave) return;
    const x = (valores[i] ?? '').trim();
    if (x) v[clave] = v[clave] ? `${v[clave]}; ${x}` : x;
  });
  const f = fichaVacia();
  const avisos: string[] = [];
  let error: string | null = null;

  if (v.isbn) {
    const i = analizar(v.isbn);
    if (i.valido) { f.edicion.isbn13 = i.isbn13; f.edicion.isbn10 = i.isbn10; }
    else avisos.push(`ISBN «${v.isbn}» no válido: se ha guardado en Observaciones`);
    if (!i.valido) v.observaciones = [v.observaciones, `ISBN según el archivo: ${v.isbn}`].filter(Boolean).join('\n');
  }
  f.edicion.titulo = v.titulo ?? '';
  if (!f.edicion.titulo) error = 'Falta el título';
  f.obra.titulo = f.edicion.titulo;
  f.edicion.subtitulo = v.subtitulo ?? null;
  f.obra.titulo_original = v.titulo_original ?? null;
  f.edicion.numero_edicion = v.numero_edicion ?? null;
  if (v.anio) {
    f.edicion.anio_publicacion = anio(v.anio);
    if (!f.edicion.anio_publicacion) avisos.push(`Año «${v.anio}» no reconocido`);
  }
  const funciones: [string, Funcion][] = [
    ['autores', 'autor'], ['coautores', 'coautor'], ['director', 'director'], ['coordinador', 'coordinador'],
    ['editor', 'editor'], ['traductor', 'traductor'], ['ilustrador', 'ilustrador'], ['prologuista', 'prologuista']
  ];
  for (const [clave, funcion] of funciones)
    if (v[clave]) for (const nombre of lista(v[clave])) f.responsables.push({ nombre, funcion });
  f.editorial = v.editorial ?? '';
  f.edicion.lugar_publicacion = v.lugar ?? null;
  f.edicion.pais = v.pais ?? null;
  f.edicion.idioma = v.idioma ?? null;
  if (v.paginas) f.edicion.paginas = entero(v.paginas);
  f.edicion.formato = v.formato ?? null;
  f.edicion.encuadernacion = v.encuadernacion ?? null;
  if (v.coleccion) f.colecciones = [{ titulo: v.coleccion, numero: v.numero_coleccion ?? null, volumen: null }];
  f.palabrasClave = v.palabras_clave ? lista(v.palabras_clave) : [];
  f.etiquetas = v.etiquetas ? lista(v.etiquetas) : [];
  f.obra.genero = v.genero ?? null;
  f.edicion.cdu = v.cdu ?? null;
  f.edicion.dewey = v.dewey ?? null;
  f.edicion.codigo_propio = v.codigo_propio ?? null;
  f.edicion.sinopsis = v.sinopsis ?? null;
  f.obra.resumen = v.resumen ?? null;
  f.edicion.indice = v.indice ?? null;
  f.edicion.observaciones = v.observaciones ?? null;

  const ej = ejemplarVacio();
  ej.ubicacion_detalle = v.ubicacion_detalle ?? null;
  ej.conservacion = v.conservacion ?? null;
  ej.notas_privadas = v.notas_privadas ?? null;
  ej.adq_procedencia = v.procedencia ?? null;
  if (v.fecha_adquisicion) {
    ej.adq_fecha = fecha(v.fecha_adquisicion);
    if (!ej.adq_fecha) avisos.push(`Fecha «${v.fecha_adquisicion}» no reconocida`);
  }
  if (v.precio) ej.adq_precio = precio(v.precio);

  let valoracion = v.valoracion ? entero(v.valoracion) : null;
  if (valoracion != null && (valoracion < 1 || valoracion > 5)) { avisos.push(`Valoración «${v.valoracion}» fuera de 1–5: no se importa`); valoracion = null; }

  return {
    n, ficha: f, ejemplar: ej,
    ubicacionRuta: v.ubicacion ? v.ubicacion.split(/\s*[>›\\]\s*/).filter(Boolean) : [],
    ejemplares: Math.min(Math.max(v.ejemplares ? entero(v.ejemplares) ?? 1 : 1, 1), 50),
    materiasTexto: v.materias ? lista(v.materias) : [],
    lectura: { estado: v.estado_lectura ? estadoLectura(v.estado_lectura) : null, valoracion, resena: v.resena ?? null },
    avisos, error
  };
}

// ---------- Importación ----------

export type Opciones = {
  /** Qué hacer si el ISBN ya existe: omitir la fila o añadir sus ejemplares a la ficha existente. */
  isbnRepetido: 'omitir' | 'ejemplar';
  /** Qué hacer con un posible duplicado por título y autor (sin ISBN que lo confirme). */
  parecido: 'importar' | 'omitir';
  /** Materias que no existen en la clasificación: crearlas o pasarlas a palabras clave. */
  materiasNuevas: 'crear' | 'palabras_clave';
  marcarPendientes: boolean;
};

export type Informe = {
  creados: number;
  ejemplaresAnadidos: number;
  omitidos: { n: number; motivo: string }[];
  errores: { n: number; motivo: string }[];
  avisos: { n: number; texto: string }[];
  materiasCreadas: string[];
  ubicacionesCreadas: string[];
  /** Ediciones creadas en esta importación (para completarlas después). */
  edicionesCreadas: string[];
};

function idUbicacion(db: Db, ruta: string[], creadas: string[]): string | null {
  const tipos = ['biblioteca', 'estanteria', 'modulo', 'balda', 'caja'];
  let padre: string | null = null;
  ruta.forEach((nombre, i) => {
    const e: { id: string } | undefined = db.get<{ id: string }>(
      `SELECT id FROM ubicacion WHERE borrado = 0 AND lower(nombre) = lower(?) AND padre_id IS ?`, [nombre, padre]);
    if (e) padre = e.id;
    else {
      const id = uuid(), t = ahora();
      db.run(`INSERT INTO ubicacion (id, creado, modificado, nombre, tipo, padre_id) VALUES (?,?,?,?,?,?)`,
        [id, t, t, nombre, tipos[Math.min(i, tipos.length - 1)], padre]);
      creadas.push(ruta.slice(0, i + 1).join(' › '));
      padre = id;
    }
  });
  return padre;
}

function idMateria(db: Db, texto: string, crear: boolean, creadas: string[]): string | null {
  // "Teología > Dogmática" busca la rama; "Dogmática" busca el nombre en todo el árbol.
  const partes = texto.split(/\s*[>›]\s*/).filter(Boolean);
  const todas = db.all<{ id: string; nombre: string; padre_id: string | null }>(`SELECT id, nombre, padre_id FROM materia WHERE borrado = 0`);
  let padre: string | null = null;
  for (let i = 0; i < partes.length; i++) {
    const nn = normalizar(partes[i]);
    const candidatas = todas.filter((m) => normalizar(m.nombre) === nn && (i === 0 && partes.length === 1 ? true : m.padre_id === padre));
    if (candidatas.length) { padre = candidatas[0].id; continue; }
    if (!crear) return null;
    const id = uuid(), t = ahora();
    const tipo = ['area', 'ciencia', 'materia', 'tema', 'subtema'][Math.min(padre ? i : 0, 4)];
    const orden = Number(db.value(`SELECT coalesce(MAX(orden), 0) + 1 FROM materia`));
    db.run(`INSERT INTO materia (id, creado, modificado, nombre, tipo, padre_id, orden) VALUES (?,?,?,?,?,?,?)`,
      [id, t, t, partes[i], tipo, padre, orden]);
    todas.push({ id, nombre: partes[i], padre_id: padre });
    creadas.push(partes.slice(0, i + 1).join(' › '));
    padre = id;
  }
  return padre;
}

export function importar(db: Db, filas: FilaPreparada[], op: Opciones, alAvanzar?: (hechas: number) => void): Informe {
  const inf: Informe = { creados: 0, ejemplaresAnadidos: 0, omitidos: [], errores: [], avisos: [], materiasCreadas: [], ubicacionesCreadas: [], edicionesCreadas: [] };
  // Índice de ISBN existentes y de los que se van creando en esta importación
  const isbnAEdicion = new Map(listarEdiciones(db).filter((e) => e.isbn13).map((e) => [e.isbn13!, e.id]));

  db.tx(() => {
    filas.forEach((p, k) => {
      if (k % 50 === 0) alAvanzar?.(k);
      if (p.error) { inf.errores.push({ n: p.n, motivo: p.error }); return; }
      db.raw.run('SAVEPOINT fila');
      try {
        const f = structuredClone(p.ficha);
        const ej = structuredClone(p.ejemplar);
        if (p.ubicacionRuta.length) ej.ubicacion_id = idUbicacion(db, p.ubicacionRuta, inf.ubicacionesCreadas);

        const existente = f.edicion.isbn13 ? isbnAEdicion.get(f.edicion.isbn13) : undefined;
        if (existente) {
          if (op.isbnRepetido === 'omitir') {
            inf.omitidos.push({ n: p.n, motivo: `ISBN ${f.edicion.isbn13} ya está en la biblioteca` });
          } else {
            for (let i = 0; i < p.ejemplares; i++) guardarEjemplar(db, existente, { ...ej });
            inf.ejemplaresAnadidos += p.ejemplares;
          }
          db.raw.run('RELEASE fila');
          return;
        }
        if (!f.edicion.isbn13 && op.parecido === 'omitir') {
          const d = buscarDuplicados(db, null, f.edicion.titulo, f.responsables.filter((r) => r.funcion === 'autor').map((r) => r.nombre));
          if (d.parecidos.length) {
            inf.omitidos.push({ n: p.n, motivo: `Posible duplicado de «${d.parecidos[0].titulo}»` });
            db.raw.run('RELEASE fila');
            return;
          }
        }
        for (const m of p.materiasTexto) {
          const id = idMateria(db, m, op.materiasNuevas === 'crear', inf.materiasCreadas);
          if (id) { if (!f.materias.some((x) => x.id === id)) f.materias.push({ id, principal: f.materias.length === 0 }); }
          else f.palabrasClave.push(m);
        }
        if (op.marcarPendientes) f.edicion.pendiente_completar = 1;
        f.fuentes = Object.fromEntries(['titulo'].map((c) => [c, 'Importación CSV']));
        const { obraId, edicionId } = guardarFicha(db, f, ej);
        for (let i = 1; i < p.ejemplares; i++) guardarEjemplar(db, edicionId, { ...ej });
        if (f.edicion.isbn13) isbnAEdicion.set(f.edicion.isbn13, edicionId);
        if (p.lectura.estado || p.lectura.valoracion || p.lectura.resena) {
          const t = ahora();
          db.run(`INSERT OR REPLACE INTO lectura (id, creado, modificado, obra_id, estado, valoracion, resena) VALUES (?,?,?,?,?,?,?)`,
            [uuid(), t, t, obraId, p.lectura.estado ?? 'pendiente', p.lectura.valoracion, p.lectura.resena]);
        }
        inf.creados++;
        inf.edicionesCreadas.push(edicionId);
        for (const a of p.avisos) inf.avisos.push({ n: p.n, texto: a });
        db.raw.run('RELEASE fila');
      } catch (e) {
        db.raw.run('ROLLBACK TO fila');
        db.raw.run('RELEASE fila');
        inf.errores.push({ n: p.n, motivo: (e as Error).message });
      }
    });
    const t = ahora();
    db.run(`INSERT INTO copia_seguridad (id, fecha, tipo, detalle) VALUES (?, ?, 'importacion-csv', ?)`,
      [uuid(), t, `${inf.creados} fichas, ${inf.ejemplaresAnadidos} ejemplares añadidos, ${inf.errores.length} errores`]);
  });
  alAvanzar?.(filas.length);
  return inf;
}

/** Plantilla con todas las columnas reconocidas y un ejemplo. */
export function plantilla(): string[][] {
  const cab = CAMPOS.map((c) => c.nombre);
  const ej: Record<string, string> = {
    isbn: '9780306406157', titulo: 'Título del libro', autores: 'Apellido, Nombre; Otro Apellido, Otro Nombre',
    editorial: 'Sígueme', lugar: 'Salamanca', anio: '2010', idioma: 'Español', paginas: '320',
    coleccion: 'Verdad e Imagen', numero_coleccion: '16', materias: 'Teología; Espiritualidad',
    ubicacion: 'Despacho > Estantería 2 > Balda 3', ejemplares: '1', fecha_adquisicion: '15/03/2021',
    procedencia: 'Compra', precio: '18,50', estado_lectura: 'leído', valoracion: '4'
  };
  return [cab, CAMPOS.map((c) => ej[c.clave] ?? '')];
}

/** Catálogo completo en filas con los mismos encabezados que la importación (ida y vuelta). */
export function exportarFilas(db: Db): string[][] {
  const cab = CAMPOS.map((c) => c.nombre);
  const filas: string[][] = [cab];
  const rutaUbic = (id: string | null) => {
    const p: string[] = [];
    let a = id;
    for (let i = 0; a && i < 10; i++) {
      const u: { nombre: string; padre_id: string | null } | undefined = db.get(`SELECT nombre, padre_id FROM ubicacion WHERE id = ?`, [a]);
      if (!u) break;
      p.unshift(u.nombre);
      a = u.padre_id;
    }
    return p.join(' > ');
  };
  const rutaMat = (id: string) => {
    const p: string[] = [];
    let a: string | null = id;
    for (let i = 0; a && i < 10; i++) {
      const m: { nombre: string; padre_id: string | null } | undefined = db.get(`SELECT nombre, padre_id FROM materia WHERE id = ?`, [a]);
      if (!m) break;
      p.unshift(m.nombre);
      a = m.padre_id;
    }
    return p.join(' > ');
  };
  for (const e of db.all<Record<string, string | number | null>>(`
      SELECT e.*, o.titulo_original, o.genero, o.resumen, ed.nombre AS editorial
      FROM edicion e JOIN obra o ON o.id = e.obra_id LEFT JOIN editorial ed ON ed.id = e.editorial_id
      WHERE e.borrado = 0 ORDER BY e.titulo COLLATE NOCASE`)) {
    const resp = db.all<{ nombre: string; funcion: string }>(
      `SELECT p.nombre, r.funcion FROM responsabilidad r JOIN persona p ON p.id = r.persona_id
       WHERE r.borrado = 0 AND (r.obra_id = ? OR r.edicion_id = ?) ORDER BY r.orden`, [e.obra_id, e.id]);
    const por = (f: string) => resp.filter((r) => r.funcion === f).map((r) => r.nombre).join('; ');
    const col = db.get<{ titulo: string; numero: string | null }>(
      `SELECT c.titulo, ec.numero FROM edicion_coleccion ec JOIN coleccion c ON c.id = ec.coleccion_id WHERE ec.edicion_id = ?`, [e.id]);
    const mats = db.all<{ materia_id: string }>(`SELECT materia_id FROM obra_materia WHERE obra_id = ? ORDER BY principal DESC`, [e.obra_id]);
    const terms = db.all<{ texto: string; clase: string }>(
      `SELECT t.texto, t.clase FROM obra_termino ot JOIN termino t ON t.id = ot.termino_id WHERE ot.obra_id = ?`, [e.obra_id]);
    const ejs = db.all<Record<string, string | number | null>>(
      `SELECT x.*, a.fecha, a.procedencia, a.precio FROM ejemplar x LEFT JOIN adquisicion a ON a.ejemplar_id = x.id AND a.borrado = 0
       WHERE x.edicion_id = ? AND x.borrado = 0 ORDER BY x.creado`, [e.id]);
    const x = ejs[0] ?? {};
    const lec = db.get<Record<string, string | number | null>>(`SELECT * FROM lectura WHERE obra_id = ?`, [e.obra_id]);
    const v: Record<string, string | number | null | undefined> = {
      isbn: e.isbn13 ?? e.isbn10, titulo: e.titulo, subtitulo: e.subtitulo, titulo_original: e.titulo_original,
      numero_edicion: e.numero_edicion, anio: e.anio_publicacion, autores: por('autor'), coautores: por('coautor'),
      director: por('director'), coordinador: por('coordinador'), editor: por('editor'), traductor: por('traductor'),
      ilustrador: por('ilustrador'), prologuista: por('prologuista'), editorial: e.editorial, lugar: e.lugar_publicacion,
      pais: e.pais, idioma: e.idioma, paginas: e.paginas, formato: e.formato, encuadernacion: e.encuadernacion,
      coleccion: col?.titulo, numero_coleccion: col?.numero, materias: mats.map((m) => rutaMat(m.materia_id)).join('; '),
      palabras_clave: terms.filter((t) => t.clase === 'palabra_clave').map((t) => t.texto).join('; '),
      etiquetas: terms.filter((t) => t.clase === 'etiqueta').map((t) => t.texto).join('; '),
      genero: e.genero, cdu: e.cdu, dewey: e.dewey, codigo_propio: e.codigo_propio, sinopsis: e.sinopsis,
      resumen: e.resumen, indice: e.indice, observaciones: e.observaciones,
      ubicacion: rutaUbic(x.ubicacion_id as string | null), ubicacion_detalle: x.ubicacion_detalle, ejemplares: ejs.length,
      conservacion: x.conservacion, fecha_adquisicion: x.fecha, procedencia: x.procedencia,
      precio: x.precio == null ? '' : String(x.precio).replace('.', ','), notas_privadas: x.notas_privadas,
      estado_lectura: lec?.estado, valoracion: lec?.valoracion, resena: lec?.resena
    };
    filas.push(CAMPOS.map((c) => (v[c.clave] == null ? '' : String(v[c.clave]))));
  }
  return filas;
}
