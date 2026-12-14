/** Cifrado de lo que se sube a Google Drive: AES-256-GCM con clave derivada de la contraseña (PBKDF2-SHA256). */

export const ITERACIONES = 310_000;

export function aleatorio(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

export async function derivarClave(contrasena: string, sal: Uint8Array, iteraciones = ITERACIONES): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(contrasena), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: sal as BufferSource, iterations: iteraciones, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false, // la clave no se puede extraer del dispositivo
    ['encrypt', 'decrypt']
  );
}

const MAGIA = new TextEncoder().encode('BPENC1'); // cabecera de formato

export async function cifrar(clave: CryptoKey, datos: Uint8Array): Promise<Uint8Array> {
  const iv = aleatorio(12);
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, clave, datos as BufferSource));
  const out = new Uint8Array(MAGIA.length + iv.length + c.length);
  out.set(MAGIA, 0);
  out.set(iv, MAGIA.length);
  out.set(c, MAGIA.length + iv.length);
  return out;
}

export async function descifrar(clave: CryptoKey, datos: Uint8Array): Promise<Uint8Array> {
  const cab = new TextDecoder().decode(datos.subarray(0, MAGIA.length));
  if (cab !== 'BPENC1') throw new Error('El archivo de Drive no tiene el formato esperado.');
  const iv = datos.subarray(MAGIA.length, MAGIA.length + 12);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, clave, datos.subarray(MAGIA.length + 12) as BufferSource));
  } catch {
    throw new Error('La contraseña de sincronización no es correcta.');
  }
}

export const aBase64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
export const deBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
