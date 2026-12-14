/** Préstamos: personas prestatarias, préstamos y devoluciones. */
import type { Db } from '../db/db';
import { ahora, uuid } from '../db/db';

export const hoy = () => new Date().toISOString().slice(0, 10);

export type Prestatario = { id: string; nombre: string; telefono: string | null; correo: string | null; notas: string | null };

export function listarPrestatarios(db: Db) {
  return db.all<Prestatario & { activos: number; total: number; vencidos: number }>(`
    SELECT p.id, p.nombre, p.telefono, p.correo, p.notas,
      (SELECT COUNT(*) FROM prestamo x WHERE x.prestatario_id = p.id AND x.borrado = 0 AND x.estado = 'prestado') AS activos,
      (SELECT COUNT(*) FROM prestamo x WHERE x.prestatario_id = p.id AND x.borrado = 0) AS total,
      (SELECT COUNT(*) FROM prestamo x WHERE x.prestatario_id = p.id AND x.borrado = 0 AND x.estado = 'prestado'
         AND x.fecha_prevista IS NOT NULL AND x.fecha_prevista < ?) AS vencidos
    FROM prestatario p WHERE p.borrado = 0 ORDER BY p.nombre COLLATE NOCASE`, [hoy()]);
}

export function guardarPrestatario(db: Db, p: Omit<Prestatario, 'id'> & { id?: string }): string {
  const nombre = p.nombre.trim();
  if (!nombre) throw new Error('El nombre es obligatorio.');
  const t = ahora();
  const n = (s: string | null) => (s?.trim() ? s.trim() : null);
  if (p.id) {
    db.run(`UPDATE prestatario SET nombre = ?, telefono = ?, correo = ?, notas = ?, modificado = ? WHERE id = ?`,
      [nombre, n(p.telefono), n(p.correo), n(p.notas), t, p.id]);
    return p.id;
  }
  const id = uuid();
  db.run(`INSERT INTO prestatario (id, creado, modificado, nombre, telefono, correo, notas) VALUES (?,?,?,?,?,?,?)`,
    [id, t, t, nombre, n(p.telefono), n(p.correo), n(p.notas)]);
  return id;
}

export function borrarPrestatario(db: Db, id: string) {
  const activos = Number(db.value(`SELECT COUNT(*) FROM prestamo WHERE prestatario_id = ? AND estado = 'prestado' AND borrado = 0`, [id]));
  if (activos) throw new Error('Esta persona tiene libros prestados. Registra antes las devoluciones.');
  db.run(`UPDATE prestatario SET borrado = 1, modificado = ? WHERE id = ?`, [ahora(), id]);
}

export function prestar(db: Db, d: { ejemplarId: string; prestatarioId: string; fecha: string; prevista: string | null; observaciones: string | null }): string {
  return db.tx(() => {
    const ej = db.get<{ disponibilidad: string; borrado: number }>(`SELECT disponibilidad, borrado FROM ejemplar WHERE id = ?`, [d.ejemplarId]);
    if (!ej || ej.borrado) throw new Error('Ese ejemplar no existe.');
    const abierto = db.get<{ nombre: string }>(
      `SELECT p.nombre FROM prestamo x JOIN prestatario p ON p.id = x.prestatario_id WHERE x.ejemplar_id = ? AND x.estado = 'prestado' AND x.borrado = 0`,
      [d.ejemplarId]);
    if (abierto) throw new Error(`Este ejemplar ya está prestado a ${abierto.nombre}. Registra antes su devolución.`);
    if (ej.disponibilidad !== 'disponible') throw new Error(`Este ejemplar no está disponible (${ETIQUETA_DISPONIBILIDAD[ej.disponibilidad] ?? ej.disponibilidad}).`);
    if (d.prevista && d.prevista < d.fecha) throw new Error('La fecha prevista de devolución es anterior a la del préstamo.');
    const id = uuid(), t = ahora();
    db.run(`INSERT INTO prestamo (id, creado, modificado, ejemplar_id, prestatario_id, fecha_prestamo, fecha_prevista, estado, observaciones)
            VALUES (?,?,?,?,?,?,?, 'prestado', ?)`,
      [id, t, t, d.ejemplarId, d.prestatarioId, d.fecha, d.prevista, d.observaciones?.trim() || null]);
    db.run(`UPDATE ejemplar SET disponibilidad = 'prestado', modificado = ? WHERE id = ?`, [t, d.ejemplarId]);
    return id;
  });
}

export type FinPrestamo = 'devuelto' | 'danado' | 'extraviado';

export function devolver(db: Db, prestamoId: string, fecha: string, resultado: FinPrestamo, observaciones?: string | null) {
  db.tx(() => {
    const p = db.get<{ ejemplar_id: string; estado: string; fecha_prestamo: string; observaciones: string | null }>(
      `SELECT ejemplar_id, estado, fecha_prestamo, observaciones FROM prestamo WHERE id = ?`, [prestamoId]);
    if (!p) throw new Error('Préstamo no encontrado.');
    if (p.estado !== 'prestado') throw new Error('Este préstamo ya estaba cerrado.');
    if (fecha < p.fecha_prestamo) throw new Error('La fecha de devolución es anterior a la del préstamo.');
    const t = ahora();
    const obs = [p.observaciones, observaciones?.trim()].filter(Boolean).join('\n') || null;
    db.run(`UPDATE prestamo SET estado = ?, fecha_devolucion = ?, observaciones = ?, modificado = ? WHERE id = ?`,
      [resultado, fecha, obs, t, prestamoId]);
    db.run(`UPDATE ejemplar SET disponibilidad = ?, modificado = ? WHERE id = ?`,
      [resultado === 'devuelto' ? 'disponible' : resultado, t, p.ejemplar_id]);
  });
}

/** Un ejemplar dañado o extraviado puede volver a estar disponible (reparado, encontrado). */
export function marcarDisponible(db: Db, ejemplarId: string) {
  db.run(`UPDATE ejemplar SET disponibilidad = 'disponible', modificado = ? WHERE id = ? AND disponibilidad IN ('danado','extraviado')`, [ahora(), ejemplarId]);
}

export const ETIQUETA_DISPONIBILIDAD: Record<string, string> = {
  disponible: 'Disponible', prestado: 'Prestado', extraviado: 'Extraviado', danado: 'Dañado', baja: 'Baja'
};

export type FilaPrestamo = {
  id: string; ejemplar_id: string; edicion_id: string; titulo: string; autores: string | null; prestatario_id: string;
  prestatario: string; telefono: string | null; correo: string | null; fecha_prestamo: string; fecha_prevista: string | null;
  fecha_devolucion: string | null; estado: string; observaciones: string | null; n_ejemplar: number;
  /** Estado mostrado: prestado, retrasado, devuelto, dañado, extraviado */
  situacion: string; dias: number | null;
};

export function listarPrestamos(db: Db, filtro: { activos?: boolean; prestatarioId?: string; edicionId?: string } = {}): FilaPrestamo[] {
  const cond = ['x.borrado = 0'];
  const params: string[] = [];
  if (filtro.activos) cond.push(`x.estado = 'prestado'`);
  if (filtro.prestatarioId) { cond.push('x.prestatario_id = ?'); params.push(filtro.prestatarioId); }
  if (filtro.edicionId) { cond.push('e.edicion_id = ?'); params.push(filtro.edicionId); }
  const d = hoy();
  return db.all<FilaPrestamo>(`
    SELECT x.id, x.ejemplar_id, e.edicion_id, ed.titulo,
      (SELECT group_concat(pe.nombre, '; ') FROM responsabilidad r JOIN persona pe ON pe.id = r.persona_id
        WHERE r.borrado = 0 AND r.obra_id = ed.obra_id AND r.funcion IN ('autor','coautor','director','coordinador')) AS autores,
      x.prestatario_id, p.nombre AS prestatario, p.telefono, p.correo, x.fecha_prestamo, x.fecha_prevista, x.fecha_devolucion,
      x.estado, x.observaciones,
      (SELECT COUNT(*) FROM ejemplar e2 WHERE e2.edicion_id = e.edicion_id AND e2.borrado = 0 AND e2.creado <= e.creado) AS n_ejemplar
    FROM prestamo x JOIN ejemplar e ON e.id = x.ejemplar_id JOIN edicion ed ON ed.id = e.edicion_id
    JOIN prestatario p ON p.id = x.prestatario_id
    WHERE ${cond.join(' AND ')}
    ORDER BY (x.estado = 'prestado') DESC, coalesce(x.fecha_prevista, '9999') ASC, x.fecha_prestamo DESC`, params
  ).map((r) => {
    const retrasado = r.estado === 'prestado' && !!r.fecha_prevista && r.fecha_prevista < d;
    const dias = r.estado === 'prestado' && r.fecha_prevista
      ? Math.round((Date.parse(r.fecha_prevista) - Date.parse(d)) / 864e5) : null;
    return { ...r, situacion: retrasado ? 'retrasado' : r.estado, dias };
  });
}

export function resumenPrestamos(db: Db) {
  const d = hoy();
  return {
    activos: Number(db.value(`SELECT COUNT(*) FROM prestamo WHERE estado = 'prestado' AND borrado = 0`)),
    vencidos: Number(db.value(`SELECT COUNT(*) FROM prestamo WHERE estado = 'prestado' AND borrado = 0 AND fecha_prevista IS NOT NULL AND fecha_prevista < ?`, [d])),
    proximos: Number(db.value(`SELECT COUNT(*) FROM prestamo WHERE estado = 'prestado' AND borrado = 0 AND fecha_prevista BETWEEN ? AND date(?, '+7 days')`, [d, d]))
  };
}

/** Ejemplares que se pueden prestar ahora, con título, para el buscador del préstamo. */
export function ejemplaresDisponibles(db: Db) {
  return db.all<{ ejemplar_id: string; edicion_id: string; titulo: string; autores: string | null; isbn13: string | null; n: number; total: number; ubicacion: string | null }>(`
    SELECT e.id AS ejemplar_id, e.edicion_id, ed.titulo, ed.isbn13,
      (SELECT group_concat(pe.nombre, '; ') FROM responsabilidad r JOIN persona pe ON pe.id = r.persona_id
        WHERE r.borrado = 0 AND r.obra_id = ed.obra_id AND r.funcion IN ('autor','coautor')) AS autores,
      (SELECT COUNT(*) FROM ejemplar e2 WHERE e2.edicion_id = e.edicion_id AND e2.borrado = 0 AND e2.creado <= e.creado) AS n,
      (SELECT COUNT(*) FROM ejemplar e3 WHERE e3.edicion_id = e.edicion_id AND e3.borrado = 0) AS total,
      u.nombre AS ubicacion
    FROM ejemplar e JOIN edicion ed ON ed.id = e.edicion_id AND ed.borrado = 0
    LEFT JOIN ubicacion u ON u.id = e.ubicacion_id
    WHERE e.borrado = 0 AND e.disponibilidad = 'disponible'
    ORDER BY ed.titulo COLLATE NOCASE`);
}

// ---------- Lectura personal (por obra) ----------

export type Lectura = { estado: string; valoracion: number | null; resena: string | null; favorito: boolean; fecha_inicio: string | null; fecha_fin: string | null };

export function leerLectura(db: Db, obraId: string): Lectura {
  const l = db.get<Record<string, string | number | null>>(`SELECT * FROM lectura WHERE obra_id = ? AND borrado = 0`, [obraId]);
  return {
    estado: (l?.estado as string) ?? 'pendiente', valoracion: (l?.valoracion as number) ?? null, resena: (l?.resena as string) ?? null,
    favorito: !!l?.favorito, fecha_inicio: (l?.fecha_inicio as string) ?? null, fecha_fin: (l?.fecha_fin as string) ?? null
  };
}

export function guardarLectura(db: Db, obraId: string, l: Lectura) {
  const t = ahora();
  const e = db.get<{ id: string }>(`SELECT id FROM lectura WHERE obra_id = ?`, [obraId]);
  const vals = [l.estado, l.valoracion || null, l.resena?.trim() || null, l.favorito ? 1 : 0, l.fecha_inicio || null, l.fecha_fin || null];
  if (e) db.run(`UPDATE lectura SET estado = ?, valoracion = ?, resena = ?, favorito = ?, fecha_inicio = ?, fecha_fin = ?, borrado = 0, modificado = ? WHERE id = ?`, [...vals, t, e.id]);
  else db.run(`INSERT INTO lectura (id, creado, modificado, obra_id, estado, valoracion, resena, favorito, fecha_inicio, fecha_fin) VALUES (?,?,?,?,?,?,?,?,?,?)`, [uuid(), t, t, obraId, ...vals]);
}
