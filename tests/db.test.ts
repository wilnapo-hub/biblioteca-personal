import { beforeEach, describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js';
import { abrirDb, ahora, uuid, type Db } from '../src/lib/db/db';
import { AREAS_INICIALES } from '../src/lib/domain/semilla';
import {
  borrarEdicion, borrarEjemplar, buscarDuplicados, cargarFicha, ejemplarVacio, fichaVacia, filtrarCatalogo,
  guardarEjemplar, guardarFicha, historialDe, listarEdiciones, listarEjemplares
} from '../src/lib/repo/fichas';
import {
  arbolMaterias, edicionesDeMateria, edicionesDeUbicacion, fusionarPersonas, guardarMateria, guardarUbicacion,
  listarPersonas, obrasDePersona
} from '../src/lib/repo/registros';

let db: Db;
beforeEach(async () => {
  const SQL = await initSqlJs();
  db = abrirDb(SQL);
});

function ficha(titulo: string, autores: string[], isbn?: string) {
  const f = fichaVacia();
  f.edicion.titulo = titulo;
  f.edicion.isbn13 = isbn ?? null;
  f.responsables = autores.map((nombre) => ({ nombre, funcion: 'autor' as const }));
  return f;
}

describe('base de datos', () => {
  it('crea el esquema y siembra las 26 áreas con su CDU', () => {
    const areas = arbolMaterias(db);
    expect(areas).toHaveLength(26);
    expect(AREAS_INICIALES).toHaveLength(26);
    expect(areas.find((a) => a.nombre === 'Psicología')?.cdu).toBe('159.9');
  });

  it('guarda obra, edición, ejemplar, autores, editorial, colección y materias', () => {
    const f = ficha('Introducción al cristianismo', ['Joseph Ratzinger'], '978-0-306-40615-7');
    f.editorial = 'Sígueme';
    f.colecciones = [{ titulo: 'Verdad e Imagen', numero: '16', volumen: null }];
    const teologia = arbolMaterias(db).find((a) => a.nombre === 'Teología')!;
    f.materias = [{ id: teologia.id, principal: true }];
    f.palabrasClave = ['Credo', 'Fe'];
    f.responsables.push({ nombre: 'José Luis Domínguez Villar', funcion: 'traductor' });
    const ej = { ...ejemplarVacio(), adq_precio: 22.5, adq_procedencia: 'Compra' };
    const { edicionId } = guardarFicha(db, f, ej);

    const c = cargarFicha(db, edicionId);
    expect(c.edicion.isbn10).toBe('0306406152'); // calculado del ISBN-13
    expect(c.editorial).toBe('Sígueme');
    expect(c.responsables.map((r) => [r.nombre, r.funcion])).toEqual([
      ['Ratzinger, Joseph', 'autor'], ['José Luis Domínguez Villar', 'traductor']
    ]);
    expect(c.colecciones[0]).toMatchObject({ titulo: 'Verdad e Imagen', numero: '16' });
    expect(c.palabrasClave).toEqual(['Credo', 'Fe']);
    expect(listarEjemplares(db, edicionId)[0].adq_precio).toBe(22.5);
    expect(edicionesDeMateria(db, teologia.id)).toHaveLength(1);
  });

  it('no duplica autores escritos de dos formas', () => {
    guardarFicha(db, ficha('Libro A', ['Joseph Ratzinger']));
    guardarFicha(db, ficha('Libro B', ['Ratzinger, Joseph']));
    const p = listarPersonas(db);
    expect(p).toHaveLength(1);
    expect(p[0].obras).toBe(2);
  });

  it('rechaza un ISBN repetido y uno inválido', () => {
    guardarFicha(db, ficha('A', [], '9780306406157'));
    expect(() => guardarFicha(db, ficha('B', [], '0306406152'))).toThrow(/Ya existe/);
    expect(() => guardarFicha(db, ficha('C', [], '9780306406158'))).toThrow(/no es válido/);
    expect(listarEdiciones(db)).toHaveLength(1); // la transacción fallida no deja restos
  });

  it('detecta posibles duplicados por título y autor', () => {
    guardarFicha(db, ficha('El Señor de los Anillos', ['J. R. R. Tolkien']));
    const d = buscarDuplicados(db, null, 'el señor de los anillos', ['Tolkien, J. R. R.']);
    expect(d.parecidos).toHaveLength(1);
    expect(buscarDuplicados(db, null, 'El Hobbit', ['Tolkien, J. R. R.']).parecidos).toHaveLength(0);
  });

  it('busca por varias palabras en cualquier campo y por ISBN', () => {
    const f = ficha('Pastoral de la salud', ['José Carlos Bermejo'], '9780306406157');
    f.editorial = 'Sal Terrae';
    guardarFicha(db, f);
    guardarFicha(db, ficha('Otro libro', ['Alguien Distinto']));
    const filas = listarEdiciones(db);
    expect(filtrarCatalogo(filas, 'bermejo salud')).toHaveLength(1);
    expect(filtrarCatalogo(filas, 'sal terrae')).toHaveLength(1);
    expect(filtrarCatalogo(filas, '0-306-40615-2')).toHaveLength(1);
    expect(filtrarCatalogo(filas, 'inexistente')).toHaveLength(0);
  });

  it('registra el historial de modificaciones', () => {
    const { obraId, edicionId } = guardarFicha(db, ficha('Titulo inicial', []));
    const f = cargarFicha(db, edicionId);
    f.edicion.titulo = 'Título corregido';
    f.edicion.paginas = 320;
    guardarFicha(db, f);
    const h = historialDe(db, edicionId);
    expect(h.map((x) => x.campo)).toEqual(expect.arrayContaining(['titulo', 'paginas']));
    expect(obraId).toBeTruthy();
  });

  it('ubicaciones jerárquicas y libros por estantería', () => {
    guardarUbicacion(db, { nombre: 'Despacho', tipo: 'biblioteca', padre_id: null });
    const desp = db.get<{ id: string }>(`SELECT id FROM ubicacion`)!.id;
    guardarUbicacion(db, { nombre: 'Estantería A', tipo: 'estanteria', padre_id: desp });
    const est = db.get<{ id: string }>(`SELECT id FROM ubicacion WHERE nombre = 'Estantería A'`)!.id;
    guardarFicha(db, ficha('Libro en A', []), { ...ejemplarVacio(), ubicacion_id: est });
    expect(edicionesDeUbicacion(db, desp)).toHaveLength(1); // incluye subespacios
  });

  it('impide dos préstamos abiertos del mismo ejemplar y dar de baja uno prestado', () => {
    const { edicionId } = guardarFicha(db, ficha('Prestado', []), ejemplarVacio());
    const ej = listarEjemplares(db, edicionId)[0].id as string;
    const t = ahora();
    const pid = uuid();
    db.run(`INSERT INTO prestatario (id, creado, modificado, nombre) VALUES (?,?,?,?)`, [pid, t, t, 'Ana']);
    const prestar = () => db.run(`INSERT INTO prestamo (id, creado, modificado, ejemplar_id, prestatario_id, fecha_prestamo) VALUES (?,?,?,?,?,?)`,
      [uuid(), t, t, ej, pid, t]);
    prestar();
    expect(prestar).toThrow(/UNIQUE/);
    expect(() => borrarEjemplar(db, ej)).toThrow(/prestado/);
  });

  it('une personas duplicadas', () => {
    guardarFicha(db, ficha('X', ['Juan de la Cruz']));
    guardarFicha(db, ficha('Y', ['San Juan de la Cruz']));
    const [a, b] = listarPersonas(db);
    fusionarPersonas(db, a.id, b.id);
    expect(listarPersonas(db)).toHaveLength(1);
    expect(obrasDePersona(db, a.id)).toHaveLength(2);
  });

  it('borra una ficha (borrado lógico) y conserva el resto', () => {
    const { edicionId } = guardarFicha(db, ficha('Para borrar', []), ejemplarVacio());
    guardarFicha(db, ficha('Se queda', []));
    borrarEdicion(db, edicionId);
    expect(listarEdiciones(db).map((e) => e.titulo)).toEqual(['Se queda']);
  });

  it('crea materias jerárquicas y persiste tras exportar y reabrir', async () => {
    const area = arbolMaterias(db).find((a) => a.nombre === 'Moral y bioética')!;
    guardarMateria(db, { nombre: 'Final de la vida', tipo: 'materia', padre_id: area.id, cdu: null });
    guardarEjemplar(db, guardarFicha(db, ficha('Z', [])).edicionId, ejemplarVacio());
    const SQL = await initSqlJs();
    const otra = abrirDb(SQL, db.export());
    expect(arbolMaterias(otra).find((a) => a.nombre === 'Moral y bioética')!.hijos[0].nombre).toBe('Final de la vida');
    expect(listarEdiciones(otra)).toHaveLength(1);
    expect(arbolMaterias(otra)).toHaveLength(26); // no se vuelve a sembrar
  });
});
