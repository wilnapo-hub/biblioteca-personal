import { describe, expect, it } from 'vitest';
import { aIsbn10, aIsbn13, analizar, esIsbn10, esIsbn13 } from '../src/lib/domain/isbn';

describe('ISBN', () => {
  it('valida ISBN-13 e ISBN-10 por su dígito de control', () => {
    expect(esIsbn13('978-0-306-40615-7')).toBe(true);
    expect(esIsbn13('978-0-306-40615-8')).toBe(false);
    expect(esIsbn10('0-306-40615-2')).toBe(true);
    expect(esIsbn10('0-8044-2957-X')).toBe(true);
    expect(esIsbn10('0-306-40615-3')).toBe(false);
  });
  it('convierte entre 10 y 13', () => {
    expect(aIsbn13('0306406152')).toBe('9780306406157');
    expect(aIsbn10('9780306406157')).toBe('0306406152');
    expect(aIsbn10('9780804429573')).toBe('080442957X');
    expect(aIsbn10('9791032305690')).toBeNull(); // los 979 no tienen ISBN-10
  });
  it('analiza entradas con guiones y espacios', () => {
    expect(analizar(' 978 0 306 40615 7 ')).toEqual({ valido: true, isbn13: '9780306406157', isbn10: '0306406152' });
    expect(analizar('12345').valido).toBe(false);
  });
});
