import type { Db } from './db/db';
import { arbolUbicaciones, type Nodo } from './repo/registros';

export function ubicacionesPlanas(db: Db) {
  const out: { id: string; ruta: string }[] = [];
  const rec = (ns: Nodo[], ruta: string[]) => {
    for (const n of ns) {
      const r = [...ruta, n.nombre];
      out.push({ id: n.id, ruta: r.join(' › ') });
      rec(n.hijos, r);
    }
  };
  rec(arbolUbicaciones(db), []);
  return out;
}

export const nombresPersonas = (db: Db) =>
  db.all<{ nombre: string }>(`SELECT nombre FROM persona WHERE borrado = 0 ORDER BY nombre COLLATE NOCASE`).map((r) => r.nombre);
export const nombresEditoriales = (db: Db) =>
  db.all<{ nombre: string }>(`SELECT nombre FROM editorial WHERE borrado = 0 ORDER BY nombre COLLATE NOCASE`).map((r) => r.nombre);
export const nombresColecciones = (db: Db) =>
  db.all<{ titulo: string }>(`SELECT titulo FROM coleccion WHERE borrado = 0 ORDER BY titulo COLLATE NOCASE`).map((r) => r.titulo);
export const terminosUsados = (db: Db, clase: 'palabra_clave' | 'etiqueta') =>
  db.all<{ texto: string }>(`SELECT texto FROM termino WHERE borrado = 0 AND clase = ? ORDER BY texto COLLATE NOCASE`, [clase]).map((r) => r.texto);

export const CONSERVACION = ['Nuevo', 'Muy bueno', 'Bueno', 'Aceptable', 'Deteriorado'];
export const FORMATOS = ['Libro impreso', 'Libro de bolsillo', 'Folleto', 'Revista', 'Libro electrónico', 'Audiolibro', 'Otro'];
export const ENCUADERNACIONES = ['Rústica', 'Tapa dura', 'Cartoné', 'Espiral', 'Grapada', 'Piel', 'Otra'];
