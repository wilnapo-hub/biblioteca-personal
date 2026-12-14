/**
 * Acceso a Google Drive sin servidor propio: OAuth 2.0 (flujo implícito por redirección, que funciona
 * también en la app instalada del iPhone) y la API REST de Drive. Permiso: drive.appdata, es decir,
 * solo una carpeta oculta reservada a esta app; la app no puede ver el resto de tu Drive.
 */
export const ALCANCE = 'https://www.googleapis.com/auth/drive.appdata';
const CLAVE_TOKEN = 'bp.drive.token';
const CLAVE_ESTADO = 'bp.drive.estado';

type Token = { valor: string; caduca: number };

export function tokenGuardado(): string | null {
  try {
    const t = JSON.parse(localStorage.getItem(CLAVE_TOKEN) ?? 'null') as Token | null;
    return t && t.caduca > Date.now() + 60_000 ? t.valor : null;
  } catch {
    return null;
  }
}

export function olvidarToken() {
  try { localStorage.removeItem(CLAVE_TOKEN); } catch {}
}

export function urlRetorno(): string {
  return location.origin + location.pathname; // p. ej. https://wilnapo-hub.github.io/biblioteca-personal/
}

/** Lleva a la página de Google para autorizar. `silencioso` intenta sin mostrar nada si ya se autorizó antes. */
export function iniciarSesion(clienteId: string, silencioso = false, correo?: string | null) {
  const estado = crypto.randomUUID();
  sessionStorage.setItem(CLAVE_ESTADO, JSON.stringify({ estado, volverA: location.hash, silencioso }));
  const p = new URLSearchParams({
    client_id: clienteId,
    redirect_uri: urlRetorno(),
    response_type: 'token',
    scope: ALCANCE,
    include_granted_scopes: 'true',
    state: estado
  });
  if (silencioso) p.set('prompt', 'none');
  if (correo) p.set('login_hint', correo);
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + p);
}

/**
 * Al arrancar: si venimos de Google con un token en la dirección, lo guarda y limpia la URL.
 * Devuelve 'ok', 'cancelado', 'requiere-interaccion' o null si no venía de Google.
 */
export function recogerRetorno(): 'ok' | 'cancelado' | 'requiere-interaccion' | null {
  const h = location.hash.replace(/^#/, '');
  if (!/(access_token|error)=/.test(h)) return null;
  const p = new URLSearchParams(h);
  let guardado: { estado: string; volverA: string } | null = null;
  try { guardado = JSON.parse(sessionStorage.getItem(CLAVE_ESTADO) ?? 'null'); } catch {}
  sessionStorage.removeItem(CLAVE_ESTADO);
  history.replaceState(null, '', location.pathname + (guardado?.volverA || '#/datos'));
  if (!guardado || p.get('state') !== guardado.estado) return null; // respuesta que no pedimos: se ignora
  const error = p.get('error');
  if (error) return error === 'interaction_required' || error === 'login_required' || error === 'consent_required' ? 'requiere-interaccion' : 'cancelado';
  const valor = p.get('access_token');
  if (!valor) return 'cancelado';
  const t: Token = { valor, caduca: Date.now() + Number(p.get('expires_in') ?? 3600) * 1000 };
  localStorage.setItem(CLAVE_TOKEN, JSON.stringify(t));
  return 'ok';
}

export class SinAutorizacion extends Error {}

async function api(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
  if (r.status === 401) { olvidarToken(); throw new SinAutorizacion('La sesión de Google ha caducado.'); }
  if (!r.ok) throw new Error(`Google Drive respondió ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r;
}

export type ArchivoDrive = { id: string; name: string; modifiedTime: string; size?: string; appProperties?: Record<string, string> };

export async function listar(token: string): Promise<ArchivoDrive[]> {
  const out: ArchivoDrive[] = [];
  let pagina: string | undefined;
  do {
    const p = new URLSearchParams({
      spaces: 'appDataFolder', pageSize: '1000',
      fields: 'nextPageToken, files(id, name, modifiedTime, size, appProperties)'
    });
    if (pagina) p.set('pageToken', pagina);
    const j = await (await api(token, 'https://www.googleapis.com/drive/v3/files?' + p)).json();
    out.push(...j.files);
    pagina = j.nextPageToken;
  } while (pagina);
  return out;
}

export async function descargar(token: string, id: string): Promise<Uint8Array> {
  const r = await api(token, `https://www.googleapis.com/drive/v3/files/${id}?alt=media`);
  return new Uint8Array(await r.arrayBuffer());
}

/** Crea (sin id) o reemplaza (con id) un archivo de la carpeta de la app. */
export async function subir(token: string, nombre: string, datos: Uint8Array, props: Record<string, string> = {}, id?: string): Promise<ArchivoDrive> {
  const meta: Record<string, unknown> = { name: nombre, appProperties: props };
  if (!id) meta.parents = ['appDataFolder'];
  const limite = 'bp' + crypto.randomUUID().replace(/-/g, '');
  const cuerpo = new Blob([
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
    `--${limite}\r\nContent-Type: application/octet-stream\r\n\r\n`,
    datos as BlobPart,
    `\r\n--${limite}--`
  ]);
  const url = id
    ? `https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=multipart&fields=id,name,modifiedTime,appProperties`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,appProperties`;
  const r = await api(token, url, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${limite}` }, body: cuerpo });
  return r.json();
}

export async function borrarDeDrive(token: string, id: string) {
  await api(token, `https://www.googleapis.com/drive/v3/files/${id}`, { method: 'DELETE' });
}
