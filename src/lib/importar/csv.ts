/** Lectura de archivos CSV: codificación, separador y comillas (RFC 4180). */

/** UTF-8 si es válido; si no, Windows-1252 (lo que suele guardar Excel en español). */
export function decodificar(bytes: Uint8Array): { texto: string; codificacion: string } {
  let b = bytes;
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  try {
    return { texto: new TextDecoder('utf-8', { fatal: true }).decode(b), codificacion: 'UTF-8' };
  } catch {
    return { texto: new TextDecoder('windows-1252').decode(b), codificacion: 'Windows-1252 (Excel)' };
  }
}

/** Elige el separador más probable mirando las primeras líneas (fuera de comillas). */
export function detectarSeparador(texto: string): string {
  const muestra = texto.split(/\r?\n/).slice(0, 10);
  let mejor = ',', mejorPuntos = -1;
  for (const sep of [';', ',', '\t', '|']) {
    const cuentas = muestra.filter((l) => l.trim()).map((l) => contarFuera(l, sep));
    if (!cuentas.length || cuentas[0] === 0) continue;
    const constantes = cuentas.filter((c) => c === cuentas[0]).length;
    const puntos = constantes * 100 + cuentas[0];
    if (puntos > mejorPuntos) { mejor = sep; mejorPuntos = puntos; }
  }
  return mejor;
}

function contarFuera(linea: string, sep: string) {
  let n = 0, dentro = false;
  for (const c of linea) {
    if (c === '"') dentro = !dentro;
    else if (c === sep && !dentro) n++;
  }
  return n;
}

export function parsearCsv(texto: string, sep = detectarSeparador(texto)): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [], campo = '', dentro = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (dentro) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; } else dentro = false;
      } else campo += c;
    } else if (c === '"') dentro = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); campo = '';
      if (fila.some((x) => x.trim() !== '')) filas.push(fila);
      fila = [];
    } else campo += c;
  }
  fila.push(campo);
  if (fila.some((x) => x.trim() !== '')) filas.push(fila);
  return filas.map((f) => f.map((x) => x.trim()));
}

export function aCsv(filas: (string | number | null | undefined)[][], sep = ';'): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v);
    return /["\n\r;,\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // BOM para que Excel reconozca las tildes
  return '﻿' + filas.map((f) => f.map(esc).join(sep)).join('\r\n') + '\r\n';
}
