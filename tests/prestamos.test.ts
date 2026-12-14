import { beforeEach, describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js';
import { abrirDb, type Db } from '../src/lib/db/db';
import { ejemplarVacio, fichaVacia, guardarFicha, guardarEjemplar, listarEjemplares } from '../src/lib/repo/fichas';
import { devolver, ejemplaresDisponibles, guardarLectura, guardarPrestatario, leerLectura, listarPrestamos, prestar, resumenPrestamos } from '../src/lib/repo/prestamos';
import { consultar, filtrosVacios } from '../src/lib/repo/consulta';
import { arbolMaterias, guardarMateria, guardarUbicacion } from '../src/lib/repo/registros';

let db: Db;
beforeEach(async () => { db = abrirDb(await initSqlJs()); });

function libro(titulo: string, extra: (f: ReturnType<typeof fichaVacia>) => void = () => {}) {
  const f = fichaVacia(); f.edicion.titulo = titulo; extra(f);
  const r = guardarFicha(db, f, ejemplarVacio());
  return { ...r, ejemplar: listarEjemplares(db, r.edicionId)[0].id as string };
}

describe('préstamos', () => {
  it('presta, impide prestar dos veces, devuelve y vuelve a prestar', () => {
    const { ejemplar } = libro('El libro');
    const ana = guardarPrestatario(db, { nombre: 'Ana', telefono: '600', correo: null, notas: null });
    const luis = guardarPrestatario(db, { nombre: 'Luis', telefono: null, correo: null, notas: null });
    const p1 = prestar(db, { ejemplarId: ejemplar, prestatarioId: ana, fecha: '2026-01-10', prevista: '2026-02-10', observaciones: null });
    expect(() => prestar(db, { ejemplarId: ejemplar, prestatarioId: luis, fecha: '2026-01-11', prevista: null, observaciones: null }))
      .toThrow(/ya está prestado a Ana/);
    expect(ejemplaresDisponibles(db)).toHaveLength(0);
    expect(resumenPrestamos(db).vencidos).toBe(1); // 2026-02-10 ya pasó
    expect(listarPrestamos(db, { activos: true })[0].situacion).toBe('retrasado');
    devolver(db, p1, '2026-02-15', 'devuelto');
    expect(ejemplaresDisponibles(db)).toHaveLength(1);
    prestar(db, { ejemplarId: ejemplar, prestatarioId: luis, fecha: '2026-03-01', prevista: null, observaciones: null });
    expect(listarPrestamos(db, { prestatarioId: ana })[0].situacion).toBe('devuelto');
  });

  it('un libro dañado o extraviado no se puede prestar', () => {
    const { ejemplar } = libro('Frágil');
    const ana = guardarPrestatario(db, { nombre: 'Ana', telefono: null, correo: null, notas: null });
    const p = prestar(db, { ejemplarId: ejemplar, prestatarioId: ana, fecha: '2026-01-01', prevista: null, observaciones: null });
    devolver(db, p, '2026-01-05', 'danado', 'Tapa rota');
    expect(() => prestar(db, { ejemplarId: ejemplar, prestatarioId: ana, fecha: '2026-01-06', prevista: null, observaciones: null })).toThrow(/Dañado/);
    expect(() => devolver(db, p, '2026-01-07', 'devuelto')).toThrow(/cerrado/);
  });

  it('valida fechas', () => {
    const { ejemplar } = libro('Fechas');
    const ana = guardarPrestatario(db, { nombre: 'Ana', telefono: null, correo: null, notas: null });
    expect(() => prestar(db, { ejemplarId: ejemplar, prestatarioId: ana, fecha: '2026-05-01', prevista: '2026-04-01', observaciones: null })).toThrow(/anterior/);
  });
});

describe('consulta avanzada', () => {
  it('combina materia (con subramas), años, lectura, ubicación y préstamo', () => {
    const teo = arbolMaterias(db).find((a) => a.nombre === 'Teología')!;
    guardarMateria(db, { nombre: 'Dogmática', tipo: 'materia', padre_id: teo.id, cdu: null });
    const dog = arbolMaterias(db).find((a) => a.nombre === 'Teología')!.hijos[0];
    guardarUbicacion(db, { nombre: 'Despacho', tipo: 'biblioteca', padre_id: null });
    const desp = db.value<string>(`SELECT id FROM ubicacion`)!;
    const a = libro('Teo 1970', (f) => { f.edicion.anio_publicacion = 1970; f.materias = [{ id: dog.id, principal: true }]; });
    libro('Teo 2010', (f) => { f.edicion.anio_publicacion = 2010; f.materias = [{ id: teo.id, principal: true }]; });
    libro('Otro 1970', (f) => { f.edicion.anio_publicacion = 1970; });
    guardarEjemplar(db, a.edicionId, { ...ejemplarVacio(), ubicacion_id: desp });
    guardarLectura(db, a.obraId, { ...leerLectura(db, a.obraId), estado: 'leido' });

    const q = (x: Partial<ReturnType<typeof filtrosVacios>>) => consultar(db, { ...filtrosVacios(), ...x }).map((r) => r.titulo).sort();
    expect(q({ materia: teo.id })).toEqual(['Teo 1970', 'Teo 2010']);
    expect(q({ materia: teo.id, desde: 1960, hasta: 1990 })).toEqual(['Teo 1970']);
    expect(q({ materia: teo.id, ubicacion: desp })).toEqual(['Teo 1970']);
    expect(q({ lectura: 'leido' })).toEqual(['Teo 1970']);
    expect(q({ lectura: 'pendiente' })).toEqual(['Otro 1970', 'Teo 2010']);
    const ana = guardarPrestatario(db, { nombre: 'Ana', telefono: null, correo: null, notas: null });
    prestar(db, { ejemplarId: a.ejemplar, prestatarioId: ana, fecha: '2026-01-01', prevista: null, observaciones: null });
    expect(q({ prestamo: 'prestados' })).toEqual(['Teo 1970']);
    expect(q({ texto: 'otro', desde: 1900 })).toEqual(['Otro 1970']);
  });
});
