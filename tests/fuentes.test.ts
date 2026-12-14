import { describe, expect, it } from 'vitest';
import { opcionesCampo, parsearBusquedaOL, parsearGoogle, parsearOpenLibrary } from '../src/lib/metadata/fuentes';
import { fichaDesdeCandidatos } from '../src/lib/borrador.svelte';

// Respuestas de ejemplo con la estructura documentada de cada API.
const ol = {
  'ISBN:9780306406157': {
    title: 'Ejemplo', subtitle: 'Un subtítulo', authors: [{ name: 'Ana Pérez' }], publishers: [{ name: 'Sígueme' }],
    publish_places: [{ name: 'Salamanca' }], publish_date: '2004', number_of_pages: 320,
    subjects: [{ name: 'Teología' }], identifiers: { isbn_13: ['9780306406157'] }, cover: { large: 'https://covers/x-L.jpg' }
  }
};
const google = {
  items: [
    { volumeInfo: { title: 'Ejemplo', authors: ['Ana Pérez'], publisher: 'Ediciones Sígueme', publishedDate: '2004-03-01',
      language: 'es', pageCount: 318, description: 'Sinopsis.', industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780306406157' }] } },
    { volumeInfo: { title: 'Otro libro', industryIdentifiers: [{ type: 'ISBN_13', identifier: '9781111111111' }] } }
  ]
};

describe('fuentes bibliográficas', () => {
  it('interpreta Open Library', () => {
    const c = parsearOpenLibrary(ol, '9780306406157')!;
    expect(c.campos).toMatchObject({ titulo: 'Ejemplo', autores: ['Ana Pérez'], editorial: 'Sígueme', lugar: 'Salamanca', anio: 2004, paginas: 320 });
    expect(parsearOpenLibrary({}, '9780306406157')).toBeNull();
  });
  it('en Google Books solo acepta el volumen cuyo ISBN coincide', () => {
    const c = parsearGoogle(google, '9780306406157');
    expect(c).toHaveLength(1);
    expect(c[0].campos).toMatchObject({ idioma: 'Español', paginas: 318, anio: 2004 });
  });
  it('muestra las discrepancias entre fuentes', () => {
    const cands = [parsearOpenLibrary(ol, '9780306406157')!, ...parsearGoogle(google, '9780306406157')];
    expect(opcionesCampo(cands, 'paginas').map((o) => o.valor)).toEqual([320, 318]);
    expect(opcionesCampo(cands, 'titulo')).toHaveLength(1);
  });
  it('la ficha propuesta no inventa campos que ninguna fuente trae', () => {
    const f = fichaDesdeCandidatos([parsearOpenLibrary(ol, '9780306406157')!], '9780306406157');
    expect(f.edicion.titulo).toBe('Ejemplo');
    expect(f.edicion.idioma).toBeNull(); // Open Library no lo trajo
    expect(f.edicion.cdu).toBeNull();
    expect(f.fuentes.titulo).toBe('Open Library');
    expect(fichaDesdeCandidatos([], '9780306406157').edicion.pendiente_completar).toBe(1);
  });
  it('interpreta la búsqueda de Open Library', () => {
    const r = parsearBusquedaOL({ docs: [{ title: 'T', author_name: ['A'], isbn: ['0306406152'], language: ['spa'] }] });
    expect(r[0].campos).toMatchObject({ isbn13: '9780306406157', idioma: 'Español' });
  });
});

import { rellenarHuecos } from '../src/lib/metadata/completar';
import { fichaVacia } from '../src/lib/repo/fichas';
describe('completar fichas', () => {
  it('rellena solo los campos vacíos y anota la fuente', () => {
    const f = fichaVacia();
    f.edicion.titulo = 'Mi título';
    f.edicion.paginas = 300; // ya escrito: no se toca
    f.editorial = 'Mi editorial';
    f.edicion.pendiente_completar = 1;
    const cands = [parsearOpenLibrary(ol, '9780306406157')!, ...parsearGoogle(google, '9780306406157')];
    const hechos = rellenarHuecos(f, cands);
    expect(f.edicion.paginas).toBe(300);
    expect(f.editorial).toBe('Mi editorial');
    expect(f.edicion.titulo).toBe('Mi título');
    expect(f.edicion.anio_publicacion).toBe(2004);
    expect(f.edicion.idioma).toBe('Español');
    expect(f.fuentes.idioma).toBe('Google Books');
    expect(f.responsables).toEqual([{ nombre: 'Ana Pérez', funcion: 'autor' }]);
    expect(f.palabrasClave).toEqual(['Teología']);
    expect(hechos).toEqual(expect.arrayContaining(['autores', 'año', 'idioma', 'sinopsis']));
    expect(f.edicion.pendiente_completar).toBe(0);
  });
});
