import type { Db } from '../db/db';
import { ahora, uuid } from '../db/db';
import { borrarArchivo, escribirArchivo, leerArchivo } from '../db/almacen';

export async function sha256(b: Blob): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', await b.arrayBuffer());
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Reduce una foto a un máximo de 1000 px de lado, en JPEG, para no llenar el dispositivo. */
export async function reducirImagen(b: Blob, max = 1000): Promise<Blob> {
  const bmp = await createImageBitmap(b);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return await new Promise((ok, mal) => c.toBlob((x) => (x ? ok(x) : mal(new Error('No se pudo procesar la imagen'))), 'image/jpeg', 0.82));
}

export async function guardarImagen(db: Db, edicionId: string, clase: 'portada' | 'contraportada', original: Blob, nombre?: string) {
  const b = await reducirImagen(original);
  const id = uuid();
  await escribirArchivo(id, b);
  const t = ahora();
  db.tx(() => {
    db.run(`UPDATE archivo SET borrado = 1, modificado = ? WHERE edicion_id = ? AND clase = ? AND borrado = 0`, [t, edicionId, clase]);
    db.run(`INSERT INTO archivo (id, creado, modificado, edicion_id, clase, nombre, mime, bytes, sha256) VALUES (?,?,?,?,?,?,?,?,?)`,
      [id, t, t, edicionId, clase, nombre ?? null, b.type, b.size, '']);
  });
  db.run(`UPDATE archivo SET sha256 = ? WHERE id = ?`, [await sha256(b), id]);
  return id;
}

export async function guardarDocumento(db: Db, edicionId: string, f: File) {
  const id = uuid();
  await escribirArchivo(id, f);
  const t = ahora();
  db.run(`INSERT INTO archivo (id, creado, modificado, edicion_id, clase, nombre, mime, bytes, sha256) VALUES (?,?,?,?,?,?,?,?,?)`,
    [id, t, t, edicionId, 'documento', f.name, f.type || 'application/octet-stream', f.size, await sha256(f)]);
  return id;
}

/** Descarga una portada de una fuente externa. Si la fuente no lo permite, devuelve null. */
export async function descargarImagen(url: string): Promise<Blob | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const b = await r.blob();
    if (!b.type.startsWith('image/') || b.size < 1500) return null; // evita imágenes vacías de relleno
    return b;
  } catch {
    return null;
  }
}

export function archivosDe(db: Db, edicionId: string) {
  return db.all<{ id: string; clase: string; nombre: string | null; mime: string; bytes: number }>(
    `SELECT id, clase, nombre, mime, bytes FROM archivo WHERE edicion_id = ? AND borrado = 0 ORDER BY clase, creado`, [edicionId]);
}

export async function eliminarArchivo(db: Db, id: string) {
  db.run(`UPDATE archivo SET borrado = 1, modificado = ? WHERE id = ?`, [ahora(), id]);
  await borrarArchivo(id);
}

const cache = new Map<string, string>();
export async function urlArchivo(id: string): Promise<string | null> {
  if (cache.has(id)) return cache.get(id)!;
  const b = await leerArchivo(id);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  cache.set(id, u);
  return u;
}
