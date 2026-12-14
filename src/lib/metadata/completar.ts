/**
 * Completa fichas con datos de Open Library y Google Books, por ISBN.
 * Solo rellena campos VACÍOS: nunca sustituye lo que ya hay. Cada dato añadido queda anotado
 * con su fuente y en el historial de la ficha. Sin ISBN no se completa nada, porque buscar por
 * título podría traer los datos de otra edición.
 */
import type { Db } from '../db/db';
import { cargarFicha, guardarFicha, type Ficha } from '../repo/fichas';
import { descargarImagen, guardarImagen } from '../repo/archivos';
import { consultarIsbn, type Candidato, type Campos } from './fuentes';

export type ResultadoCompletar = { edicionId: string; titulo: string; campos: string[]; portada: boolean; error?: string };

const NOMBRES: Record<string, string> = {
  subtitulo: 'subtítulo', autores: 'autores', editorial: 'editorial', lugar: 'lugar', anio: 'año',
  paginas: 'páginas', idioma: 'idioma', sinopsis: 'sinopsis', materias: 'palabras clave', isbn10: 'ISBN-10'
};

const primero = <K extends keyof Campos>(c: Candidato[], k: K) => {
  const x = c.find((y) => y.campos[k] !== undefined);
  return x ? { valor: x.campos[k]!, fuente: x.fuente } : null;
};

/** Aplica a la ficha los datos que falten. Devuelve los campos añadidos. Función pura (sin red). */
export function rellenarHuecos(f: Ficha, cands: Candidato[], conMaterias = true): string[] {
  const hechos: string[] = [];
  const poner = (campo: string, vacio: boolean, k: keyof Campos, aplicar: (v: never) => void) => {
    if (!vacio) return;
    const p = primero(cands, k);
    if (!p) return;
    aplicar(p.valor as never);
    f.fuentes[campo] = p.fuente;
    hechos.push(NOMBRES[campo] ?? campo);
  };
  const e = f.edicion;
  poner('subtitulo', !e.subtitulo, 'subtitulo', (v: string) => (e.subtitulo = v));
  poner('autores', !f.responsables.some((r) => r.nombre.trim()), 'autores',
    (v: string[]) => (f.responsables = v.map((nombre) => ({ nombre, funcion: 'autor' as const }))));
  poner('editorial', !f.editorial?.trim(), 'editorial', (v: string) => (f.editorial = v));
  poner('lugar', !e.lugar_publicacion, 'lugar', (v: string) => (e.lugar_publicacion = v));
  poner('anio', !e.anio_publicacion, 'anio', (v: number) => (e.anio_publicacion = v));
  poner('paginas', !e.paginas, 'paginas', (v: number) => (e.paginas = v));
  poner('idioma', !e.idioma, 'idioma', (v: string) => (e.idioma = v));
  poner('sinopsis', !e.sinopsis, 'sinopsis', (v: string) => (e.sinopsis = v));
  if (conMaterias)
    poner('materias', f.palabrasClave.length === 0 && f.materias.length === 0, 'materias', (v: string[]) => (f.palabrasClave = v.slice(0, 8)));
  // Ficha suficientemente completa: se quita la marca de pendiente
  if (hechos.length && e.pendiente_completar && f.responsables.length && f.editorial && e.anio_publicacion) e.pendiente_completar = 0;
  return hechos;
}

export function tienePortada(db: Db, edicionId: string) {
  return !!db.value(`SELECT 1 FROM archivo WHERE edicion_id = ? AND clase = 'portada' AND borrado = 0`, [edicionId]);
}

/** Fichas con ISBN a las que les falta algún dato principal o la portada. */
export function fichasIncompletas(db: Db): string[] {
  return db.all<{ id: string }>(`
    SELECT e.id FROM edicion e
    WHERE e.borrado = 0 AND e.isbn13 IS NOT NULL AND (
      e.pendiente_completar = 1 OR e.editorial_id IS NULL OR e.anio_publicacion IS NULL OR e.paginas IS NULL
      OR e.sinopsis IS NULL OR e.idioma IS NULL
      OR NOT EXISTS (SELECT 1 FROM archivo a WHERE a.edicion_id = e.id AND a.clase = 'portada' AND a.borrado = 0)
      OR NOT EXISTS (SELECT 1 FROM responsabilidad r WHERE r.borrado = 0 AND (r.obra_id = e.obra_id OR r.edicion_id = e.id))
    ) ORDER BY e.titulo COLLATE NOCASE`).map((r) => r.id);
}

export async function completarUna(db: Db, edicionId: string, opciones = { portadas: true, materias: true }): Promise<ResultadoCompletar> {
  const f = cargarFicha(db, edicionId);
  const r: ResultadoCompletar = { edicionId, titulo: f.edicion.titulo, campos: [], portada: false };
  if (!f.edicion.isbn13) { r.error = 'sin ISBN'; return r; }
  try {
    const { candidatos, errores } = await consultarIsbn(f.edicion.isbn13);
    if (!candidatos.length) { r.error = errores.length === 2 ? 'las fuentes no respondieron' : 'no encontrado en las fuentes'; return r; }
    r.campos = rellenarHuecos(f, candidatos, opciones.materias);
    if (r.campos.length) guardarFicha(db, f);
    if (opciones.portadas && !tienePortada(db, edicionId)) {
      for (const c of candidatos.filter((x) => x.campos.portadaUrl)) {
        const b = await descargarImagen(c.campos.portadaUrl!);
        if (b) { await guardarImagen(db, edicionId, 'portada', b); r.portada = true; break; }
      }
    }
  } catch (e) {
    r.error = (e as Error).message;
  }
  return r;
}

export async function completarVarias(
  db: Db, ids: string[], alAvanzar: (hechas: number, ultimo: ResultadoCompletar) => void, cancelar: () => boolean,
  opciones = { portadas: true, materias: true }
): Promise<ResultadoCompletar[]> {
  const out: ResultadoCompletar[] = [];
  for (const id of ids) {
    if (cancelar()) break;
    const r = await completarUna(db, id, opciones);
    out.push(r);
    alAvanzar(out.length, r);
    await new Promise((ok) => setTimeout(ok, 250)); // pausa de cortesía con los servicios gratuitos
  }
  return out;
}
