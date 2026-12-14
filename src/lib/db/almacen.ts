/**
 * Almacenamiento en el dispositivo (navegador / WebView): IndexedDB.
 *  - "db": la base de datos SQLite completa (un único valor binario).
 *  - "archivos": portadas, contraportadas y documentos (Blob por id).
 */
const NOMBRE = 'biblioteca-personal';
const VERSION = 1;

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(NOMBRE, VERSION);
    r.onupgradeneeded = () => {
      const idb = r.result;
      if (!idb.objectStoreNames.contains('db')) idb.createObjectStore('db');
      if (!idb.objectStoreNames.contains('archivos')) idb.createObjectStore('archivos');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}

let conexion: Promise<IDBDatabase> | null = null;
const idb = () => (conexion ??= abrir());

async function op<T>(almacen: string, modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await idb();
  return new Promise((ok, mal) => {
    const tx = d.transaction(almacen, modo);
    const req = fn(tx.objectStore(almacen));
    tx.oncomplete = () => ok(req.result);
    tx.onerror = () => mal(tx.error);
    tx.onabort = () => mal(tx.error);
  });
}

export const leerDb = () => op<Uint8Array | undefined>('db', 'readonly', (s) => s.get('principal'));
export const escribirDb = (bytes: Uint8Array) => op('db', 'readwrite', (s) => s.put(bytes, 'principal'));

export const leerArchivo = (id: string) => op<Blob | undefined>('archivos', 'readonly', (s) => s.get(id));
export const escribirArchivo = (id: string, b: Blob) => op('archivos', 'readwrite', (s) => s.put(b, id));
export const borrarArchivo = (id: string) => op('archivos', 'readwrite', (s) => s.delete(id));

/** Pide al sistema que no libere este almacenamiento. Devuelve si se concedió. */
export async function pedirPersistencia(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export async function espacio(): Promise<{ usado: number; cuota: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { usado: e.usage ?? 0, cuota: e.quota ?? 0 } : null;
  } catch {
    return null;
  }
}
