/** Normaliza un texto para comparar: sin tildes, minúsculas, sin signos ni artículos iniciales. */
export function normalizar(s: string | null | undefined): string {
  if (!s) return '';
  let t = s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  t = t.replace(/^(el|la|los|las|lo|un|una|unos|unas|the|a|an|le|les|il|lo|gli|der|die|das) /, '');
  return t;
}

/**
 * "Joseph Ratzinger" → "Ratzinger, Joseph". Solo se invierte cuando hay exactamente dos palabras:
 * con tres o más ("José Luis Martín Descalzo", "Hans Urs von Balthasar") no se puede saber con
 * seguridad dónde empiezan los apellidos, así que se deja como está para que lo revise el usuario.
 * La clave de comparación (clavePersona) no depende del orden, de modo que no se crean duplicados.
 */
export function formaCatalogo(nombre: string): string {
  const n = nombre.trim().replace(/\s+/g, ' ');
  if (!n || n.includes(',')) return n;
  const partes = n.split(' ');
  return partes.length === 2 ? `${partes[1]}, ${partes[0]}` : n;
}

/** Clave de comparación de personas independiente del orden "Nombre Apellido" / "Apellido, Nombre". */
export function clavePersona(nombre: string): string {
  return normalizar(nombre.replace(',', ' ')).split(' ').filter(Boolean).sort().join(' ');
}

/** Extrae un año de 4 cifras de textos como "1998", "March 2004", "2004-05-01". */
export function anio(s: string | number | null | undefined): number | null {
  if (s == null) return null;
  const m = String(s).match(/\b(1[4-9]\d\d|20\d\d)\b/);
  return m ? Number(m[1]) : null;
}
