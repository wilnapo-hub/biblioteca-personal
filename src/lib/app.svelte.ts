import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { abrirDb, type Db } from './db/db';
import { escribirDb, leerDb, pedirPersistencia } from './db/almacen';
import { recogerRetorno } from './sync/drive';

/** Si la app se abre al volver de autorizar en Google, se recoge el permiso antes de leer la ruta. */
export const retornoGoogle = recogerRetorno();

type Ruta = { vista: string; id: string | null; extra: string | null };

export const app = $state({
  db: null as Db | null,
  /** Se incrementa con cada cambio en la base de datos: las vistas lo leen para refrescarse. */
  version: 0,
  ruta: leerRuta() as Ruta,
  persistente: false,
  guardando: false,
  ultimoGuardado: null as Date | null,
  aviso: null as { texto: string; tipo: 'ok' | 'error' } | null,
  errorArranque: null as string | null
});

function leerRuta(): Ruta {
  const [vista = 'catalogo', id = null, extra = null] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return { vista: vista || 'catalogo', id: id || null, extra: extra || null };
}

export function ir(vista: string, id?: string | null, extra?: string | null) {
  const h = '#/' + [vista, id, extra].filter(Boolean).map((x) => encodeURIComponent(x!)).join('/');
  if (location.hash !== h) location.hash = h;
  else app.ruta = leerRuta();
}

window.addEventListener('hashchange', () => {
  app.ruta = leerRuta();
  window.scrollTo(0, 0);
});

let sqlPromesa: ReturnType<typeof initSqlJs> | null = null;
export const obtenerSQL = () => (sqlPromesa ??= initSqlJs({ locateFile: () => wasmUrl }));

let temporizador: ReturnType<typeof setTimeout> | null = null;

async function guardarAhora() {
  if (!app.db) return;
  temporizador = null;
  app.guardando = true;
  try {
    await escribirDb(app.db.export());
    app.ultimoGuardado = new Date();
  } catch (e) {
    avisar('No se pudo guardar en el dispositivo: ' + (e as Error).message, 'error');
  } finally {
    app.guardando = false;
  }
}

function programarGuardado() {
  if (temporizador) clearTimeout(temporizador);
  temporizador = setTimeout(guardarAhora, 400);
}

export async function guardarPendiente() {
  if (temporizador) {
    clearTimeout(temporizador);
    await guardarAhora();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') guardarPendiente();
});
window.addEventListener('pagehide', () => { guardarPendiente(); });

/** Funciones a avisar tras cada cambio en la base (p. ej. la sincronización). */
export const oyentesCambio = new Set<() => void>();

export async function arrancar() {
  try {
    const SQL = await obtenerSQL();
    const bytes = await leerDb();
    const db = abrirDb(SQL, bytes ?? null);
    db.onChange(() => {
      app.version++;
      programarGuardado();
      for (const f of oyentesCambio) f();
    });
    app.db = db;
    if (!bytes) await guardarAhora(); // primera vez: guarda la base recién creada
    app.persistente = await pedirPersistencia();
  } catch (e) {
    app.errorArranque = (e as Error).message;
  }
}

/** Sustituye la base de datos entera (restauración desde archivo .sqlite). */
export async function reemplazarDb(bytes: Uint8Array) {
  const SQL = await obtenerSQL();
  const nueva = abrirDb(SQL, bytes);
  nueva.onChange(() => {
    app.version++;
    programarGuardado();
    for (const f of oyentesCambio) f();
  });
  app.db = nueva;
  app.version++;
  await guardarAhora();
}

let avisoT: ReturnType<typeof setTimeout> | null = null;
export function avisar(texto: string, tipo: 'ok' | 'error' = 'ok') {
  app.aviso = { texto, tipo };
  if (avisoT) clearTimeout(avisoT);
  avisoT = setTimeout(() => (app.aviso = null), tipo === 'error' ? 7000 : 3500);
}

/** Ejecuta una acción mostrando el error al usuario si falla. */
export function intentar<T>(fn: () => T, ok?: string): T | undefined {
  try {
    const r = fn();
    if (ok) avisar(ok);
    return r;
  } catch (e) {
    avisar((e as Error).message, 'error');
    return undefined;
  }
}

export function db(): Db {
  if (!app.db) throw new Error('La base de datos aún no está abierta');
  return app.db;
}
