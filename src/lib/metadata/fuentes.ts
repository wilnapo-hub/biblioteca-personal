/**
 * Consulta de metadatos en fuentes abiertas. La consulta es siempre complementaria:
 * devuelve candidatos con su fuente; nunca rellena por suposición.
 * Solo se envía al exterior el ISBN o los términos de búsqueda escritos por el usuario.
 */
import { aIsbn10, aIsbn13, analizar } from '../domain/isbn';
import { anio } from '../domain/texto';

export type Campos = {
  titulo?: string;
  subtitulo?: string;
  autores?: string[];
  editorial?: string;
  lugar?: string;
  anio?: number;
  paginas?: number;
  idioma?: string;
  sinopsis?: string;
  materias?: string[];
  isbn13?: string;
  isbn10?: string;
  portadaUrl?: string;
};

export type Candidato = { fuente: string; campos: Campos };
export type Resultado = { candidatos: Candidato[]; errores: { fuente: string; mensaje: string }[] };

const IDIOMAS: Record<string, string> = {
  es: 'Español', spa: 'Español', en: 'Inglés', eng: 'Inglés', fr: 'Francés', fre: 'Francés', fra: 'Francés',
  it: 'Italiano', ita: 'Italiano', de: 'Alemán', ger: 'Alemán', deu: 'Alemán', pt: 'Portugués', por: 'Portugués',
  la: 'Latín', lat: 'Latín', ca: 'Catalán', cat: 'Catalán', gl: 'Gallego', glg: 'Gallego', eu: 'Euskera',
  baq: 'Euskera', eus: 'Euskera', el: 'Griego', gre: 'Griego', grc: 'Griego antiguo', he: 'Hebreo', heb: 'Hebreo'
};
export const nombreIdioma = (c?: string | null) => (c ? IDIOMAS[c.toLowerCase()] ?? c : undefined);

const limpio = <T extends Record<string, unknown>>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length))) as T;

async function json(url: string, ms = 9000): Promise<unknown> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`respuesta ${r.status}`);
    return await r.json();
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('no respondió a tiempo');
    throw new Error((e as Error).message || 'sin conexión');
  } finally {
    clearTimeout(t);
  }
}

// ---------- Open Library ----------

type OLData = {
  title?: string; subtitle?: string; authors?: { name: string }[]; publishers?: { name: string }[];
  publish_places?: { name: string }[]; publish_date?: string; number_of_pages?: number;
  subjects?: { name: string }[]; cover?: { medium?: string; large?: string };
  identifiers?: { isbn_10?: string[]; isbn_13?: string[] }; excerpts?: { text: string }[];
};

export function parsearOpenLibrary(data: unknown, isbn13: string): Candidato | null {
  const d = (data as Record<string, OLData>)[`ISBN:${isbn13}`];
  if (!d || !d.title) return null;
  return {
    fuente: 'Open Library',
    campos: limpio({
      titulo: d.title,
      subtitulo: d.subtitle,
      autores: d.authors?.map((a) => a.name),
      editorial: d.publishers?.[0]?.name,
      lugar: d.publish_places?.[0]?.name,
      anio: anio(d.publish_date) ?? undefined,
      paginas: d.number_of_pages,
      materias: d.subjects?.slice(0, 12).map((s) => s.name),
      isbn13: d.identifiers?.isbn_13?.[0] ?? isbn13,
      isbn10: d.identifiers?.isbn_10?.[0],
      portadaUrl: d.cover?.large ?? d.cover?.medium
    })
  };
}

// ---------- Google Books ----------

type GVol = {
  volumeInfo?: {
    title?: string; subtitle?: string; authors?: string[]; publisher?: string; publishedDate?: string;
    description?: string; pageCount?: number; categories?: string[]; language?: string;
    industryIdentifiers?: { type: string; identifier: string }[]; imageLinks?: { thumbnail?: string; small?: string };
  };
};

function campoGoogle(v: GVol): Campos {
  const i = v.volumeInfo ?? {};
  const ids = i.industryIdentifiers ?? [];
  const portada = i.imageLinks?.small ?? i.imageLinks?.thumbnail;
  return limpio({
    titulo: i.title,
    subtitulo: i.subtitle,
    autores: i.authors,
    editorial: i.publisher,
    anio: anio(i.publishedDate) ?? undefined,
    paginas: i.pageCount || undefined,
    idioma: nombreIdioma(i.language),
    sinopsis: i.description,
    materias: i.categories,
    isbn13: ids.find((x) => x.type === 'ISBN_13')?.identifier,
    isbn10: ids.find((x) => x.type === 'ISBN_10')?.identifier,
    portadaUrl: portada?.replace(/^http:/, 'https:')
  });
}

export function parsearGoogle(data: unknown, isbn13?: string): Candidato[] {
  const items = ((data as { items?: GVol[] })?.items ?? []).map(campoGoogle);
  // Por ISBN, solo se aceptan resultados cuyo identificador coincide de verdad.
  const filtrados = isbn13
    ? items.filter((c) => aIsbn13(c.isbn13 ?? c.isbn10 ?? '') === isbn13)
    : items;
  return filtrados.filter((c) => c.titulo).map((campos) => ({ fuente: 'Google Books', campos }));
}

// ---------- API pública ----------

export async function consultarIsbn(isbn: string): Promise<Resultado> {
  const info = analizar(isbn);
  if (!info.valido || !info.isbn13) throw new Error('ISBN no válido');
  const i13 = info.isbn13;
  const res: Resultado = { candidatos: [], errores: [] };
  await Promise.all([
    json(`https://openlibrary.org/api/books?bibkeys=ISBN:${i13}&format=json&jscmd=data`)
      .then((d) => { const c = parsearOpenLibrary(d, i13); if (c) res.candidatos.push(c); })
      .catch((e) => res.errores.push({ fuente: 'Open Library', mensaje: (e as Error).message })),
    json(`https://www.googleapis.com/books/v1/volumes?q=isbn:${i13}`)
      .then((d) => res.candidatos.push(...parsearGoogle(d, i13).slice(0, 1)))
      .catch((e) => res.errores.push({ fuente: 'Google Books', mensaje: (e as Error).message }))
  ]);
  // Completa el ISBN-10/13 calculado (cálculo exacto, no una suposición).
  for (const c of res.candidatos) {
    c.campos.isbn13 = i13;
    c.campos.isbn10 = c.campos.isbn10 ?? aIsbn10(i13) ?? undefined;
  }
  return res;
}

type OLDoc = {
  title?: string; subtitle?: string; author_name?: string[]; publisher?: string[]; first_publish_year?: number;
  isbn?: string[]; language?: string[]; number_of_pages_median?: number; cover_i?: number;
};

export function parsearBusquedaOL(data: unknown): Candidato[] {
  const docs = (data as { docs?: OLDoc[] })?.docs ?? [];
  return docs.filter((d) => d.title).map((d) => {
    const isbn = d.isbn?.map(aIsbn13).find(Boolean) ?? undefined;
    return {
      fuente: 'Open Library',
      campos: limpio({
        titulo: d.title,
        subtitulo: d.subtitle,
        autores: d.author_name,
        editorial: d.publisher?.[0],
        anio: d.first_publish_year,
        idioma: nombreIdioma(d.language?.[0]),
        paginas: d.number_of_pages_median,
        isbn13: isbn,
        portadaUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : undefined
      })
    };
  });
}

export async function buscar(q: { titulo?: string; autor?: string; editorial?: string }): Promise<Resultado> {
  const res: Resultado = { candidatos: [], errores: [] };
  const ol = new URLSearchParams({ limit: '10', fields: 'title,subtitle,author_name,publisher,first_publish_year,isbn,language,number_of_pages_median,cover_i' });
  if (q.titulo) ol.set('title', q.titulo);
  if (q.autor) ol.set('author', q.autor);
  if (q.editorial) ol.set('publisher', q.editorial);
  const g = [q.titulo && `intitle:${q.titulo}`, q.autor && `inauthor:${q.autor}`, q.editorial && `inpublisher:${q.editorial}`]
    .filter(Boolean).join('+');
  if (!g) return res;
  await Promise.all([
    json(`https://openlibrary.org/search.json?${ol}`)
      .then((d) => res.candidatos.push(...parsearBusquedaOL(d)))
      .catch((e) => res.errores.push({ fuente: 'Open Library', mensaje: (e as Error).message })),
    json(`https://www.googleapis.com/books/v1/volumes?maxResults=10&q=${encodeURIComponent(g)}`)
      .then((d) => res.candidatos.push(...parsearGoogle(d)))
      .catch((e) => res.errores.push({ fuente: 'Google Books', mensaje: (e as Error).message }))
  ]);
  return res;
}

/** Valores distintos de un campo entre candidatos, con sus fuentes (para mostrar discrepancias). */
export function opcionesCampo(candidatos: Candidato[], campo: keyof Campos) {
  const mapa = new Map<string, { valor: unknown; fuentes: string[] }>();
  for (const c of candidatos) {
    const v = c.campos[campo];
    if (v === undefined) continue;
    const clave = JSON.stringify(v).toLowerCase();
    const e = mapa.get(clave);
    if (e) e.fuentes.push(c.fuente);
    else mapa.set(clave, { valor: v, fuentes: [c.fuente] });
  }
  return [...mapa.values()];
}
