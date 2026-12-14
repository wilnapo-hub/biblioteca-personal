import { fichaVacia, type Ficha } from './repo/fichas';
import type { Campos, Candidato } from './metadata/fuentes';
import { analizar } from './domain/isbn';

/** Ficha en preparación que pasa de "Añadir" al editor, con los candidatos de cada fuente. */
export const borrador = $state({
  ficha: null as Ficha | null,
  candidatos: [] as Candidato[],
  errores: [] as { fuente: string; mensaje: string }[]
});

const CAMPOS: [keyof Campos, (f: Ficha, v: never) => void][] = [
  ['titulo', (f, v: string) => { f.edicion.titulo = v; f.obra.titulo = v; }],
  ['subtitulo', (f, v: string) => (f.edicion.subtitulo = v)],
  ['autores', (f, v: string[]) => (f.responsables = v.map((nombre) => ({ nombre, funcion: 'autor' as const })))],
  ['editorial', (f, v: string) => (f.editorial = v)],
  ['lugar', (f, v: string) => (f.edicion.lugar_publicacion = v)],
  ['anio', (f, v: number) => (f.edicion.anio_publicacion = v)],
  ['paginas', (f, v: number) => (f.edicion.paginas = v)],
  ['idioma', (f, v: string) => (f.edicion.idioma = v)],
  ['sinopsis', (f, v: string) => (f.edicion.sinopsis = v)]
];

export function aplicarCampo(f: Ficha, campo: keyof Campos, valor: unknown, fuente: string) {
  const def = CAMPOS.find(([c]) => c === campo);
  if (!def) return;
  def[1](f, valor as never);
  f.fuentes[campo] = fuente;
}

/** Primera propuesta: para cada campo, el valor de la primera fuente que lo trae. Nada se inventa. */
export function fichaDesdeCandidatos(candidatos: Candidato[], isbn?: string | null): Ficha {
  const f = fichaVacia();
  if (isbn) {
    const i = analizar(isbn);
    f.edicion.isbn13 = i.isbn13;
    f.edicion.isbn10 = i.isbn10;
  }
  for (const [campo] of CAMPOS) {
    const c = candidatos.find((x) => x.campos[campo] !== undefined);
    if (c) aplicarCampo(f, campo, c.campos[campo], c.fuente);
  }
  if (!candidatos.length) f.edicion.pendiente_completar = 1;
  return f;
}

export function prepararBorrador(ficha: Ficha, candidatos: Candidato[] = [], errores: Borrador['errores'] = []) {
  borrador.ficha = ficha;
  borrador.candidatos = candidatos;
  borrador.errores = errores;
}

type Borrador = typeof borrador;
