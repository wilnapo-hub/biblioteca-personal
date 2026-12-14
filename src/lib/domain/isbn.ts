/** Utilidades ISBN: limpieza, validación del dígito de control y conversión 10 ↔ 13. */

export function limpiar(s: string): string {
  return s.toUpperCase().replace(/[^0-9X]/g, '');
}

export function esIsbn10(s: string): boolean {
  const c = limpiar(s);
  if (!/^\d{9}[\dX]$/.test(c)) return false;
  let suma = 0;
  for (let i = 0; i < 10; i++) {
    const d = c[i] === 'X' ? 10 : Number(c[i]);
    suma += d * (10 - i);
  }
  return suma % 11 === 0;
}

export function esIsbn13(s: string): boolean {
  const c = limpiar(s);
  if (!/^97[89]\d{10}$/.test(c)) return false;
  let suma = 0;
  for (let i = 0; i < 13; i++) suma += Number(c[i]) * (i % 2 === 0 ? 1 : 3);
  return suma % 10 === 0;
}

export function aIsbn13(s: string): string | null {
  const c = limpiar(s);
  if (esIsbn13(c)) return c;
  if (!esIsbn10(c)) return null;
  const base = '978' + c.slice(0, 9);
  let suma = 0;
  for (let i = 0; i < 12; i++) suma += Number(base[i]) * (i % 2 === 0 ? 1 : 3);
  return base + ((10 - (suma % 10)) % 10);
}

export function aIsbn10(s: string): string | null {
  const c = limpiar(s);
  if (esIsbn10(c)) return c;
  if (!esIsbn13(c) || !c.startsWith('978')) return null; // los 979 no tienen ISBN-10
  const base = c.slice(3, 12);
  let suma = 0;
  for (let i = 0; i < 9; i++) suma += Number(base[i]) * (10 - i);
  const r = (11 - (suma % 11)) % 11;
  return base + (r === 10 ? 'X' : String(r));
}

export type IsbnInfo = { valido: boolean; isbn13: string | null; isbn10: string | null };

export function analizar(s: string): IsbnInfo {
  const isbn13 = aIsbn13(s);
  return { valido: !!isbn13, isbn13, isbn10: isbn13 ? aIsbn10(isbn13) : null };
}

/** Un código de barras EAN-13 de libro empieza por 978 o 979 (Bookland). */
export function esEanLibro(s: string): boolean {
  return esIsbn13(s);
}
