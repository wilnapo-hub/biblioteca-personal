/**
 * Sincronización con la carpeta privada de la app en Google Drive del usuario.
 *  - biblioteca.enc: la base de datos SQLite completa, cifrada.
 *  - archivo-<id>.enc: cada portada, contraportada o documento, cifrado.
 * Cada dispositivo trabaja con su copia local (funciona sin conexión) y, al sincronizar,
 * fusiona la de Drive con la suya y sube el resultado.
 */
import { abrirDb } from '../db/db';
import { app, avisar, db, guardarPendiente, obtenerSQL, oyentesCambio, retornoGoogle } from '../app.svelte';
import { borrarAjuste, escribirAjuste, escribirArchivo, leerAjuste, leerArchivo } from '../db/almacen';
import { aBase64, aleatorio, cifrar, deBase64, derivarClave, descifrar, ITERACIONES } from './cripto';
import { fusionar, huella } from './fusion';
import { SinAutorizacion, descargar, iniciarSesion, listar, olvidarToken, subir, tokenGuardado, type ArchivoDrive } from './drive';
import { CLIENTE_ID } from './config';

const NOMBRE_DB = 'biblioteca.enc';

type Config = { activo: boolean; clienteId: string };
type Estado = 'apagado' | 'sin-sesion' | 'sin-clave' | 'sincronizando' | 'al-dia' | 'sin-conexion' | 'error';

export const sync = $state({
  config: leerConfig(),
  estado: 'apagado' as Estado,
  mensaje: '',
  ultima: null as string | null,
  /** Tras conectar: ¿ya hay una biblioteca en Drive? (decide si pedir contraseña nueva o la existente) */
  hayRemota: null as boolean | null
});

function leerConfig(): Config {
  try {
    const c = JSON.parse(localStorage.getItem('bp.sync') ?? 'null');
    return { activo: !!c?.activo, clienteId: c?.clienteId || CLIENTE_ID };
  } catch {
    return { activo: false, clienteId: CLIENTE_ID };
  }
}
export function guardarConfig() {
  localStorage.setItem('bp.sync', JSON.stringify(sync.config));
}

let clave: CryptoKey | null = null;
let enMarcha: Promise<void> | null = null;
let pendiente = false;

// ---------- Arranque ----------

const retorno = retornoGoogle;

export async function iniciarSync() {
  clave = (await leerAjuste<CryptoKey>('sync.clave')) ?? null;
  sync.ultima = (await leerAjuste<string>('sync.ultima')) ?? null;
  if (retorno === 'cancelado') avisar('No se concedió el acceso a Google Drive.', 'error');

  const conectando = sessionStorage.getItem('bp.conectando') === '1';
  if (!sync.config.activo && !conectando) return;

  if (!tokenGuardado()) {
    // Reconexión silenciosa una vez por sesión; si Google pide confirmar, se muestra el botón.
    if (retorno === null && sync.config.activo && !sessionStorage.getItem('bp.silencioso') && navigator.onLine) {
      sessionStorage.setItem('bp.silencioso', '1');
      iniciarSesion(sync.config.clienteId, true);
      return;
    }
    sync.estado = 'sin-sesion';
    return;
  }
  sessionStorage.removeItem('bp.conectando');
  if (!clave) {
    sync.estado = 'sin-clave';
    await comprobarRemota();
    return;
  }
  sync.config.activo = true;
  guardarConfig();
  programar(500);
}

let temporizador: ReturnType<typeof setTimeout> | null = null;
function programar(ms = 8000) {
  if (!sync.config.activo || !clave) return;
  if (temporizador) clearTimeout(temporizador);
  temporizador = setTimeout(() => sincronizar(), ms);
}
oyentesCambio.add(() => programar());
window.addEventListener('online', () => programar(1000));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') programar(1000); });

// ---------- Acciones del usuario ----------

/** Paso 1: autorizar en Google (sale de la app y vuelve). */
export async function conectar() {
  if (!sync.config.clienteId.trim()) { avisar('Falta el identificador de cliente de Google.', 'error'); return; }
  guardarConfig();
  await guardarPendiente();
  sessionStorage.setItem('bp.conectando', '1');
  iniciarSesion(sync.config.clienteId.trim(), false);
}

export async function reconectar() {
  await guardarPendiente();
  sessionStorage.removeItem('bp.silencioso');
  iniciarSesion(sync.config.clienteId, false);
}

export async function comprobarRemota() {
  sync.mensaje = '';
  try {
    const t = tokenGuardado();
    if (!t) { sync.estado = 'sin-sesion'; return; }
    sync.hayRemota = (await listar(t)).some((f) => f.name === NOMBRE_DB);
  } catch (e) {
    if (e instanceof SinAutorizacion) sync.estado = 'sin-sesion';
    sync.mensaje = navigator.onLine ? (e as Error).message : 'Sin conexión a Internet.';
  }
}

/** Paso 2: contraseña de sincronización (nueva o la que ya se usó en otro dispositivo). */
export async function establecerContrasena(contrasena: string) {
  const t = tokenGuardado();
  if (!t) { sync.estado = 'sin-sesion'; return; }
  sync.estado = 'sincronizando';
  sync.mensaje = 'Comprobando…';
  try {
    const remota = (await listar(t)).find((f) => f.name === NOMBRE_DB);
    let k: CryptoKey;
    if (remota) {
      const p = remota.appProperties ?? {};
      k = await derivarClave(contrasena, deBase64(p.sal), Number(p.iter || ITERACIONES));
      await descifrar(k, await descargar(t, remota.id)); // si la contraseña no es la buena, falla aquí
    } else {
      const sal = aleatorio(16);
      await escribirAjuste('sync.sal', aBase64(sal));
      k = await derivarClave(contrasena, sal);
    }
    clave = k;
    await escribirAjuste('sync.clave', k);
    sync.config.activo = true;
    guardarConfig();
    await sincronizar();
  } catch (e) {
    sync.estado = 'sin-clave';
    sync.mensaje = (e as Error).message;
  }
}

export async function desactivar() {
  sync.config.activo = false;
  guardarConfig();
  clave = null;
  await borrarAjuste('sync.clave');
  await borrarAjuste('sync.version');
  await borrarAjuste('sync.huella');
  olvidarToken();
  sync.estado = 'apagado';
  sync.mensaje = '';
}

// ---------- Sincronización ----------

export function sincronizar(): Promise<void> {
  if (enMarcha) { pendiente = true; return enMarcha; }
  enMarcha = ejecutar().finally(() => {
    enMarcha = null;
    if (pendiente) { pendiente = false; programar(2000); }
  });
  return enMarcha;
}

async function ejecutar() {
  if (!sync.config.activo || !clave || !app.db) return;
  if (!navigator.onLine) { sync.estado = 'sin-conexion'; return; }
  const t = tokenGuardado();
  if (!t) { sync.estado = 'sin-sesion'; return; }
  sync.estado = 'sincronizando';
  sync.mensaje = '';
  try {
    await guardarPendiente();
    const archivos = await listar(t);
    const remota = archivos.find((f) => f.name === NOMBRE_DB);
    const versionVista = await leerAjuste<string>('sync.version');
    let huellaRemota: string | null = (await leerAjuste<string>('sync.huella')) ?? null;
    let sal = remota?.appProperties?.sal ?? (await leerAjuste<string>('sync.sal'));

    if (remota && remota.appProperties?.version !== versionVista) {
      const otra = abrirDb(await obtenerSQL(), await descifrar(clave, await descargar(t, remota.id)));
      huellaRemota = huella(otra);
      const r = fusionar(db(), otra);
      if (r.conflictos.length) sync.mensaje = `${r.conflictos.length} registros no se pudieron fusionar (se conservó la versión de este dispositivo).`;
      await escribirAjuste('sync.version', remota.appProperties?.version);
    }

    if (!remota || huella(db()) !== huellaRemota) {
      if (!sal) { sal = aBase64(aleatorio(16)); await escribirAjuste('sync.sal', sal); }
      const version = `${Date.now()}`;
      await subir(t, NOMBRE_DB, await cifrar(clave, db().export()), { sal, iter: String(ITERACIONES), version }, remota?.id);
      await escribirAjuste('sync.version', version);
    }
    await escribirAjuste('sync.huella', huella(db()));

    await sincronizarArchivos(t, archivos);

    sync.ultima = new Date().toISOString();
    await escribirAjuste('sync.ultima', sync.ultima);
    sync.estado = 'al-dia';
  } catch (e) {
    if (e instanceof SinAutorizacion) sync.estado = 'sin-sesion';
    else if (!navigator.onLine) sync.estado = 'sin-conexion';
    else { sync.estado = 'error'; sync.mensaje = (e as Error).message; }
  }
}

async function sincronizarArchivos(t: string, remotos: ArchivoDrive[]) {
  const enDrive = new Map(remotos.filter((f) => f.name.startsWith('archivo-')).map((f) => [f.name, f.id]));
  const filas = db().all<{ id: string; mime: string }>(`SELECT id, mime FROM archivo WHERE borrado = 0`);
  for (const a of filas) {
    const nombre = `archivo-${a.id}.enc`;
    const local = await leerArchivo(a.id);
    if (local && !enDrive.has(nombre)) {
      await subir(t, nombre, await cifrar(clave!, new Uint8Array(await local.arrayBuffer())), { mime: a.mime });
    } else if (!local && enDrive.has(nombre)) {
      const datos = await descifrar(clave!, await descargar(t, enDrive.get(nombre)!));
      await escribirArchivo(a.id, new Blob([datos as BlobPart], { type: a.mime }));
      app.version++; // refresca las portadas en pantalla
    }
  }
}
