import { beforeEach, describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js';
import { abrirDb, type Db } from '../src/lib/db/db';
import { aCsv, decodificar, detectarSeparador, parsearCsv } from '../src/lib/importar/csv';
import { adivinarMapeo, exportarFilas, fecha, importar, plantilla, prepararFila, type Opciones } from '../src/lib/importar/importacion';
import { cargarFicha, listarEdiciones, listarEjemplares } from '../src/lib/repo/fichas';
import { arbolMaterias, listarPersonas } from '../src/lib/repo/registros';

let db: Db;
beforeEach(async () => { db = abrirDb(await initSqlJs()); });
const op: Opciones = { isbnRepetido: 'ejemplar', parecido: 'importar', materiasNuevas: 'crear', marcarPendientes: false };

function cargar(texto: string, o = op) {
  const filas = parsearCsv(texto);
  const mapeo = adivinarMapeo(filas[0]);
  return { mapeo, inf: importar(db, filas.slice(1).map((f, i) => prepararFila(f, mapeo, i + 2)), o) };
}

describe('CSV', () => {
  it('detecta el separador y respeta comillas y saltos de línea', () => {
    const t = 'Título;Autor\n"Uno; con punto y coma";"Pérez, Ana"\n"Dos ""citado""";"Línea\nnueva"\n';
    expect(detectarSeparador(t)).toBe(';');
    expect(parsearCsv(t)).toEqual([['Título', 'Autor'], ['Uno; con punto y coma', 'Pérez, Ana'], ['Dos "citado"', 'Línea\nnueva']]);
    expect(detectarSeparador('a,b,c\n1,2,3')).toBe(',');
  });
  it('lee archivos de Excel en Windows-1252', () => {
    const bytes = new Uint8Array([0x54, 0xed, 0x74, 0x75, 0x6c, 0x6f]); // "Título" en Windows-1252
    expect(decodificar(bytes)).toEqual({ texto: 'Título', codificacion: 'Windows-1252 (Excel)' });
  });
  it('reconoce los encabezados habituales', () => {
    expect(adivinarMapeo(['ISBN', 'Título', 'Autor/es', 'Editorial', 'Año', 'Nº páginas', 'Ubicación', 'Materia', 'Precio', 'Otra cosa']))
      .toEqual(['isbn', 'titulo', 'autores', 'editorial', 'anio', 'paginas', 'ubicacion', 'materias', 'precio', null]);
  });
  it('interpreta fechas en formato español', () => {
    expect(fecha('15/03/2021')).toBe('2021-03-15');
    expect(fecha('2021-3-5')).toBe('2021-03-05');
    expect(fecha('1/2/98')).toBe('1998-02-01');
    expect(fecha('marzo')).toBeNull();
  });
});

describe('importación', () => {
  const csv = [
    'ISBN;Título;Autor;Editorial;Año;Páginas;Colección;Nº colección;Materia;Ubicación;Ejemplares;Precio;Fecha de compra;Leído',
    '978-0-306-40615-7;Introducción al cristianismo;Joseph Ratzinger;Sígueme;2005;360;Verdad e Imagen;16;Teología;Despacho > Estantería 1;2;18,50 €;15/03/2021;sí',
    ';Diario de un cura rural;Georges Bernanos;Encuentro;s.f.;;;;"Literatura; Novela católica";Despacho > Estantería 2;;;;no',
    '9780306406157;Introducción al cristianismo (otro);Ratzinger, Joseph;Sígueme;2005;;;;;Salón;1;;;',
    ';;Sin título;;;;;;;;;;;',
    '1234567890;Con ISBN malo;Alguien;;1990;;;;;;;;;'
  ].join('\n');

  it('importa fichas, ejemplares, ubicaciones, materias y lectura', () => {
    const { inf } = cargar(csv);
    expect(inf.creados).toBe(3);
    expect(inf.ejemplaresAnadidos).toBe(1); // fila 4: mismo ISBN → ejemplar
    expect(inf.errores).toEqual([{ n: 5, motivo: 'Falta el título' }]);
    expect(inf.ubicacionesCreadas).toEqual(['Despacho', 'Despacho › Estantería 1', 'Despacho › Estantería 2', 'Salón']);
    expect(inf.materiasCreadas).toEqual(['Novela católica']);
    expect(inf.avisos.map((a) => a.n)).toEqual(expect.arrayContaining([3, 6]));

    const e = listarEdiciones(db).find((x) => x.isbn13 === '9780306406157')!;
    expect(e.ejemplares).toBe(3);
    const f = cargarFicha(db, e.id);
    expect(f.colecciones[0]).toMatchObject({ titulo: 'Verdad e Imagen', numero: '16' });
    expect(listarEjemplares(db, e.id)[0].adq_precio).toBe(18.5);
    expect(listarEjemplares(db, e.id)[0].adq_fecha).toBe('2021-03-15');
    expect(db.value(`SELECT estado FROM lectura WHERE obra_id = ?`, [f.obraId!])).toBe('leido');
    expect(listarPersonas(db).filter((p) => p.nombre === 'Ratzinger, Joseph')).toHaveLength(1);
    const malo = listarEdiciones(db).find((x) => x.titulo === 'Con ISBN malo')!;
    expect(cargarFicha(db, malo.id).edicion.observaciones).toContain('1234567890');
    const teo = arbolMaterias(db).find((a) => a.nombre === 'Teología')!;
    expect(teo.cuenta).toBe(1);
  });

  it('omite ISBN repetidos si se pide, y una reimportación no duplica', () => {
    cargar(csv);
    const { inf } = cargar(csv, { ...op, isbnRepetido: 'omitir', parecido: 'omitir' });
    expect(inf.creados).toBe(0);
    expect(listarEdiciones(db)).toHaveLength(3);
  });

  it('exporta con las mismas columnas y el archivo vuelve a importarse igual', async () => {
    cargar(csv);
    const texto = aCsv(exportarFilas(db));
    const otra = abrirDb(await initSqlJs());
    const filas = parsearCsv(decodificar(new TextEncoder().encode(texto)).texto);
    const mapeo = adivinarMapeo(filas[0]);
    expect(mapeo.every(Boolean)).toBe(true); // todas las columnas exportadas se reconocen
    const inf = importar(otra, filas.slice(1).map((f, i) => prepararFila(f, mapeo, i + 2)), op);
    expect(inf.creados).toBe(3);
    expect(listarEdiciones(otra).map((e) => [e.titulo, e.ejemplares])).toEqual(listarEdiciones(db).map((e) => [e.titulo, e.ejemplares]));
  });

  it('la plantilla se reconoce entera', () => {
    expect(adivinarMapeo(plantilla()[0]).every(Boolean)).toBe(true);
  });
});
