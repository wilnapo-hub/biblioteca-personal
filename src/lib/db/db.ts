import type { Database, SqlJsStatic, SqlValue } from 'sql.js';
import { SCHEMA_V1, SCHEMA_VERSION } from './schema';
import { sembrarClasificacion } from '../domain/semilla';

export type Params = SqlValue[] | Record<string, SqlValue>;
export type Row = Record<string, SqlValue>;

export const ahora = () => new Date().toISOString();
export const uuid = () => crypto.randomUUID();

/** Envoltorio fino sobre sql.js con transacciones y aviso de cambios. */
export class Db {
  private listeners = new Set<() => void>();
  private depth = 0;

  constructor(public raw: Database) {}

  run(sql: string, params: Params = []): void {
    this.raw.run(sql, params);
    if (this.depth === 0) this.changed();
  }

  all<T = Row>(sql: string, params: Params = []): T[] {
    const st = this.raw.prepare(sql);
    try {
      st.bind(params);
      const out: T[] = [];
      while (st.step()) out.push(st.getAsObject() as T);
      return out;
    } finally {
      st.free();
    }
  }

  get<T = Row>(sql: string, params: Params = []): T | undefined {
    return this.all<T>(sql, params)[0];
  }

  value<T = SqlValue>(sql: string, params: Params = []): T | undefined {
    const r = this.get(sql, params);
    return r ? (Object.values(r)[0] as T) : undefined;
  }

  /** Ejecuta fn en una transacción; si falla, no queda nada a medias. */
  tx<T>(fn: () => T): T {
    if (this.depth > 0) {
      this.depth++;
      try { return fn(); } finally { this.depth--; }
    }
    this.raw.run('BEGIN');
    this.depth = 1;
    try {
      const r = fn();
      this.raw.run('COMMIT');
      return r;
    } catch (e) {
      this.raw.run('ROLLBACK');
      throw e;
    } finally {
      this.depth = 0;
      this.changed();
    }
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed() {
    for (const l of this.listeners) l();
  }

  export(): Uint8Array {
    return this.raw.export();
  }
}

/** Abre (o crea) la base de datos y aplica el esquema y las migraciones. */
export function abrirDb(SQL: SqlJsStatic, bytes?: Uint8Array | null): Db {
  const raw = bytes && bytes.length ? new SQL.Database(bytes) : new SQL.Database();
  const db = new Db(raw);
  raw.run('PRAGMA foreign_keys = ON;');
  const version = Number(
    (raw.exec('PRAGMA user_version')[0]?.values[0]?.[0] as number | undefined) ?? 0
  );
  if (version < 1) {
    raw.exec(SCHEMA_V1);
    raw.run(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    db.tx(() => sembrarClasificacion(db));
  }
  // Migraciones futuras: if (version < 2) { ... }
  return db;
}
