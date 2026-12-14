import { describe, expect, it } from 'vitest';
import { anio, clavePersona, formaCatalogo, normalizar } from '../src/lib/domain/texto';

describe('texto', () => {
  it('normaliza tildes, mayúsculas y artículos iniciales', () => {
    expect(normalizar('El Señor de los Anillos')).toBe('señor de los anillos'.normalize('NFD').replace(/[̀-ͯ]/g, ''));
    expect(normalizar('  La  Teología, hoy ')).toBe('teologia hoy');
  });
  it('forma de catálogo y clave de persona independiente del orden', () => {
    expect(formaCatalogo('Joseph Ratzinger')).toBe('Ratzinger, Joseph');
    expect(formaCatalogo('Hans Urs von Balthasar')).toBe('Hans Urs von Balthasar'); // ambiguo: no se toca
    expect(formaCatalogo('Ratzinger, Joseph')).toBe('Ratzinger, Joseph');
    expect(clavePersona('Ratzinger, Joseph')).toBe(clavePersona('Joseph Ratzinger'));
  });
  it('extrae años', () => {
    expect(anio('March 2004')).toBe(2004);
    expect(anio('1998-05-01')).toBe(1998);
    expect(anio('s.f.')).toBeNull();
  });
});
