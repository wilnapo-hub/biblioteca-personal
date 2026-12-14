import type { Db } from '../db/db';
import { ahora, uuid } from '../db/db';

/**
 * Grandes áreas de partida (editables). La CDU indicada es la clase o división general;
 * las subdivisiones más finas las decide el usuario (no se rellenan por suposición).
 */
export const AREAS_INICIALES: { nombre: string; cdu: string | null }[] = [
  { nombre: 'Filosofía', cdu: '1' },
  { nombre: 'Teología', cdu: '2' },
  { nombre: 'Ciencias religiosas', cdu: '2' },
  { nombre: 'Sagrada Escritura', cdu: '2' },
  { nombre: 'Patrística', cdu: '2' },
  { nombre: 'Historia de la Iglesia', cdu: '2' },
  { nombre: 'Derecho canónico', cdu: '348' },
  { nombre: 'Liturgia', cdu: '2' },
  { nombre: 'Espiritualidad', cdu: '2' },
  { nombre: 'Moral y bioética', cdu: '17' },
  { nombre: 'Pastoral', cdu: '2' },
  { nombre: 'Pastoral de la Salud', cdu: '2' },
  { nombre: 'Psicología', cdu: '159.9' },
  { nombre: 'Medicina y ciencias de la salud', cdu: '61' },
  { nombre: 'Sociología', cdu: '316' },
  { nombre: 'Pedagogía y educación', cdu: '37' },
  { nombre: 'Historia', cdu: '94' },
  { nombre: 'Geografía', cdu: '91' },
  { nombre: 'Literatura', cdu: '82' },
  { nombre: 'Arte', cdu: '7' },
  { nombre: 'Ciencias sociales', cdu: '3' },
  { nombre: 'Ciencias naturales', cdu: '5' },
  { nombre: 'Tecnología', cdu: '6' },
  { nombre: 'Economía', cdu: '33' },
  { nombre: 'Política', cdu: '32' },
  { nombre: 'Lenguas y lingüística', cdu: '81' }
];

export function sembrarClasificacion(db: Db) {
  const t = ahora();
  AREAS_INICIALES.forEach((a, i) => {
    db.run(
      `INSERT INTO materia (id, creado, modificado, nombre, tipo, padre_id, cdu, orden)
       VALUES (?, ?, ?, ?, 'area', NULL, ?, ?)`,
      [uuid(), t, t, a.nombre, a.cdu, i]
    );
  });
  db.run(`INSERT OR REPLACE INTO configuracion (clave, valor) VALUES ('creada', ?)`, [t]);
}
