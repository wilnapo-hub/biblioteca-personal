import { describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js';
import { abrirDb, type Db } from '../src/lib/db/db';
import { cargarFicha, fichaVacia, guardarFicha, listarEdiciones, borrarEdicion } from '../src/lib/repo/fichas';
import { fusionar, huella } from '../src/lib/sync/fusion';
import { aleatorio, cifrar, derivarClave, descifrar } from '../src/lib/sync/cripto';

const nueva = async () => abrirDb(await initSqlJs());
const copia = async (d: Db) => abrirDb(await initSqlJs(), d.export());
const espera = () => new Promise((r) => setTimeout(r, 5)); // para que las fechas de modificación difieran
function ficha(titulo: string, autor?: string) {
  const f = fichaVacia(); f.edicion.titulo = titulo;
  if (autor) f.responsables = [{ nombre: autor, funcion: 'autor' }];
  return f;
}

describe('cifrado', () => {
  it('cifra y descifra; la contraseña equivocada falla', async () => {
    const sal = aleatorio(16);
    const k = await derivarClave('una contraseña larga', sal, 1000);
    const datos = new TextEncoder().encode('biblioteca');
    const c = await cifrar(k, datos);
    expect(new TextDecoder().decode(await descifrar(k, c))).toBe('biblioteca');
    await expect(descifrar(await derivarClave('otra', sal, 1000), c)).rejects.toThrow(/contraseña/);
  });
});

describe('fusión entre dispositivos', () => {
  it('une libros creados en dos dispositivos y gana la edición más reciente', async () => {
    const movil = await nueva();
    const { edicionId } = guardarFicha(movil, ficha('Común', 'Ana Pérez'));
    const pc = await copia(movil);
    await espera();
    guardarFicha(movil, ficha('Solo en el móvil'));
    guardarFicha(pc, ficha('Solo en el PC'));
    await espera();
    const f = cargarFicha(pc, edicionId);
    f.edicion.titulo = 'Común (corregido en el PC)';
    f.responsables = [{ nombre: 'Luis Gómez', funcion: 'autor' }];
    guardarFicha(pc, f);

    fusionar(movil, pc);
    expect(listarEdiciones(movil).map((e) => e.titulo).sort()).toEqual(['Común (corregido en el PC)', 'Solo en el PC', 'Solo en el móvil']);
    expect(cargarFicha(movil, edicionId).responsables.map((r) => r.nombre)).toEqual(['Gómez, Luis']);
    // y al revés queda igual
    fusionar(pc, movil);
    expect(huella(pc)).toBe(huella(movil));
  });

  it('propaga los borrados y no resucita lo borrado', async () => {
    const a = await nueva();
    const { edicionId } = guardarFicha(a, ficha('Se borra'));
    const b = await copia(a);
    await espera();
    borrarEdicion(b, edicionId);
    fusionar(a, b);
    expect(listarEdiciones(a)).toHaveLength(0);
    fusionar(b, a);
    expect(listarEdiciones(b)).toHaveLength(0);
  });

  it('el mismo ISBN añadido en dos dispositivos no rompe la fusión', async () => {
    const a = await nueva();
    const b = await copia(a);
    const fa = ficha('Libro A'); fa.edicion.isbn13 = '9780306406157'; guardarFicha(a, fa);
    const fb = ficha('Libro A bis'); fb.edicion.isbn13 = '9780306406157'; guardarFicha(b, fb);
    fusionar(a, b);
    fusionar(b, a);
    // Las dos fichas se conservan, solo una con el ISBN, y ambos dispositivos quedan iguales
    expect(listarEdiciones(a)).toHaveLength(2);
    expect(listarEdiciones(a).filter((e) => e.isbn13)).toHaveLength(1);
    expect(huella(a)).toBe(huella(b));
  });
});
