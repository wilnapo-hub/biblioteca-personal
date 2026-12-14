/**
 * Fusión de dos copias de la biblioteca (la de este dispositivo y la de Drive).
 * Regla: de cada registro gana la versión modificada más recientemente. Los borrados son lógicos
 * (borrado = 1, con fecha), así que también se propagan. Las relaciones que se reescriben enteras al
 * guardar una ficha (autores, colecciones, materias, términos, fuentes) se toman en bloque del lado
 * cuya obra o edición es más reciente.
 */
import type { Db, Row } from '../db/db';

/** Tablas con id + modificado, en orden de dependencias (padres antes que hijos). */
const TABLAS = [
  'obra', 'editorial', 'edicion', 'ubicacion', 'ejemplar', 'persona', 'coleccion', 'materia', 'termino', 'periodo',
  'prestatario', 'prestamo', 'adquisicion', 'lectura', 'deseo', 'archivo'
];
/** Tablas que solo crecen: se unen por id. */
const SOLO_ANADIR = ['historial', 'copia_seguridad'];

export type ResultadoFusion = { traidos: number; conflictos: string[] };

function columnas(db: Db, tabla: string): string[] {
  return db.all<{ name: string }>(`PRAGMA table_info(${tabla})`).map((c) => c.name);
}

function escribir(local: Db, tabla: string, fila: Row, existe: boolean) {
  const cols = Object.keys(fila);
  const vals = cols.map((c) => fila[c]);
  if (existe) local.run(`UPDATE ${tabla} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...vals, fila.id]);
  else local.run(`INSERT INTO ${tabla} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, vals);
}

export function fusionar(local: Db, remota: Db): ResultadoFusion {
  const res: ResultadoFusion = { traidos: 0, conflictos: [] };
  local.raw.run('PRAGMA foreign_keys = OFF');
  try {
    local.tx(() => {
      // Qué lado manda en cada obra y en cada edición (para sus relaciones)
      const obraRemotaGana = new Set<string>();
      const edicionRemotaGana = new Set<string>();

      for (const tabla of TABLAS) {
        const cols = columnas(local, tabla).filter((c) => columnas(remota, tabla).includes(c));
        const loc = new Map(local.all<{ id: string; modificado: string }>(`SELECT id, modificado FROM ${tabla}`).map((r) => [r.id, r.modificado]));
        for (const fila of remota.all<Row>(`SELECT ${cols.join(', ')} FROM ${tabla}`)) {
          const id = fila.id as string;
          const mLocal = loc.get(id);
          if (mLocal !== undefined && mLocal >= (fila.modificado as string)) continue;
          try {
            local.raw.run('SAVEPOINT f');
            escribir(local, tabla, fila, mLocal !== undefined);
            local.raw.run('RELEASE f');
            res.traidos++;
            if (tabla === 'obra') obraRemotaGana.add(id);
            if (tabla === 'edicion') edicionRemotaGana.add(id);
          } catch (e) {
            local.raw.run('ROLLBACK TO f');
            if (tabla === 'edicion' && String(e).includes('UNIQUE') && fila.isbn13) {
              const isbnRepetido = fila.isbn13;
              // El mismo ISBN se dio de alta en dos dispositivos. Regla determinista (igual en todos):
              // conserva el ISBN la ficha con el id menor; la otra lo pasa a Observaciones para revisarla.
              const otra = local.get<{ id: string }>(`SELECT id FROM edicion WHERE isbn13 = ? AND borrado = 0`, [fila.isbn13])!;
              const nota = (o: unknown) => [o, `ISBN ${fila.isbn13} repetido al sincronizar: revisar si es la misma edición.`].filter(Boolean).join('\n');
              const ahoraIso = new Date().toISOString();
              if (otra.id < id) {
                fila.observaciones = nota(fila.observaciones);
                fila.isbn13 = null; fila.isbn10 = null; fila.modificado = ahoraIso;
              } else {
                const o = local.value(`SELECT observaciones FROM edicion WHERE id = ?`, [otra.id]);
                local.run(`UPDATE edicion SET isbn13 = NULL, isbn10 = NULL, observaciones = ?, modificado = ? WHERE id = ?`, [nota(o), ahoraIso, otra.id]);
              }
              escribir(local, tabla, fila, mLocal !== undefined);
              local.raw.run('RELEASE f');
              res.traidos++;
              edicionRemotaGana.add(id);
              res.conflictos.push(`ISBN ${isbnRepetido} repetido en dos dispositivos: marcado para revisar`);
              continue;
            }
            local.raw.run('RELEASE f');
            res.conflictos.push(`${tabla} ${fila.titulo ?? fila.nombre ?? id}: ${(e as Error).message}`);
          }
        }
      }

      // Relaciones que dependen de la obra o la edición
      const copiarBloque = (tabla: string, campo: string, ids: Set<string>) => {
        if (!ids.size) return;
        const cols = columnas(local, tabla);
        for (const id of ids) {
          local.run(`DELETE FROM ${tabla} WHERE ${campo} = ?`, [id]);
          for (const f of remota.all<Row>(`SELECT ${cols.join(', ')} FROM ${tabla} WHERE ${campo} = ?`, [id]))
            local.run(`INSERT OR REPLACE INTO ${tabla} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => f[c]));
        }
      };
      copiarBloque('responsabilidad', 'obra_id', obraRemotaGana);
      copiarBloque('responsabilidad', 'edicion_id', edicionRemotaGana);
      copiarBloque('obra_materia', 'obra_id', obraRemotaGana);
      copiarBloque('obra_termino', 'obra_id', obraRemotaGana);
      copiarBloque('obra_periodo', 'obra_id', obraRemotaGana);
      copiarBloque('edicion_coleccion', 'edicion_id', edicionRemotaGana);
      copiarBloque('fuente_dato', 'edicion_id', edicionRemotaGana);

      for (const tabla of SOLO_ANADIR) {
        const cols = columnas(local, tabla);
        for (const f of remota.all<Row>(`SELECT ${cols.join(', ')} FROM ${tabla}`))
          local.run(`INSERT OR IGNORE INTO ${tabla} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => f[c]));
      }
    });
  } finally {
    local.raw.run('PRAGMA foreign_keys = ON');
  }
  return res;
}

/** Huella del contenido (para saber si hay cambios que subir). */
export function huella(db: Db): string {
  const partes = TABLAS.map((t) => db.value<string>(`SELECT count(*) || ':' || coalesce(max(modificado), '') FROM ${t}`));
  partes.push(String(db.value(`SELECT count(*) FROM historial`)));
  return partes.join('|');
}
