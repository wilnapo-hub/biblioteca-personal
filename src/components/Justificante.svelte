<script lang="ts">
  import { app, db } from '../lib/app.svelte';
  import { listarPrestamos } from '../lib/repo/prestamos';

  let { prestamoId }: { prestamoId: string } = $props();
  const p = $derived.by(() => { app.version; return listarPrestamos(db()).find((x) => x.id === prestamoId) ?? null; });
  const ed = $derived.by(() => p ? db().get<{ isbn13: string | null; editorial: string | null; anio: number | null }>(
    `SELECT e.isbn13, ed.nombre AS editorial, e.anio_publicacion AS anio FROM edicion e LEFT JOIN editorial ed ON ed.id = e.editorial_id WHERE e.id = ?`, [p.edicion_id]) : null);
  let propietario = $state((db().value<string>(`SELECT valor FROM configuracion WHERE clave = 'propietario'`) ?? '') as string);
  function guardarPropietario() {
    db().run(`INSERT OR REPLACE INTO configuracion (clave, valor) VALUES ('propietario', ?)`, [propietario.trim()]);
  }
  const fmt = (d: string | null) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
</script>

{#if !p}
  <p>Préstamo no encontrado. <a href="#/prestamos">Volver</a></p>
{:else}
  <div class="no-imprimir pila" style="margin-bottom:1rem">
    <div class="fila">
      <div><label for="prop">Biblioteca de (aparece en el justificante)</label><input id="prop" bind:value={propietario} onchange={guardarPropietario} placeholder="Tu nombre" /></div>
      <button class="btn primario" style="flex:0 0 auto" onclick={() => window.print()}>Imprimir o guardar en PDF</button>
      <a class="btn" style="flex:0 0 auto" href="#/prestamos">Volver</a>
    </div>
  </div>
  <article class="hoja">
    <h1>Justificante de préstamo</h1>
    {#if propietario}<p class="suave">Biblioteca de {propietario}</p>{/if}
    <dl>
      <dt>Libro</dt><dd><strong>{p.titulo}</strong>{#if p.autores}<br />{p.autores}{/if}</dd>
      {#if ed?.editorial || ed?.anio}<dt>Edición</dt><dd>{[ed?.editorial, ed?.anio].filter(Boolean).join(', ')}</dd>{/if}
      {#if ed?.isbn13}<dt>ISBN</dt><dd>{ed.isbn13}</dd>{/if}
      <dt>Ejemplar</dt><dd>n.º {p.n_ejemplar}</dd>
      <dt>Prestado a</dt><dd>{p.prestatario}{#if p.telefono}<br />{p.telefono}{/if}{#if p.correo}<br />{p.correo}{/if}</dd>
      <dt>Fecha del préstamo</dt><dd>{fmt(p.fecha_prestamo)}</dd>
      <dt>Devolver antes de</dt><dd>{p.fecha_prevista ? fmt(p.fecha_prevista) : 'Sin fecha fijada'}</dd>
      {#if p.fecha_devolucion}<dt>Devuelto el</dt><dd>{fmt(p.fecha_devolucion)}</dd>{/if}
      {#if p.observaciones}<dt>Observaciones</dt><dd>{p.observaciones}</dd>{/if}
    </dl>
    <div class="firmas">
      <div>Entrega</div>
      <div>Recibe</div>
    </div>
  </article>
{/if}

<style>
  .hoja { background: #fff; color: #111; max-width: 40rem; padding: 2.5rem; border: 1px solid var(--borde); border-radius: 6px; font-family: var(--fuente); }
  .hoja .suave { color: #555; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.6rem 1.5rem; margin: 1.5rem 0 3rem; }
  dt { color: #555; font-family: var(--fuente-ui); font-size: 0.9rem; }
  dd { margin: 0; }
  .firmas { display: grid; grid-template-columns: 1fr 1fr; gap: 3rem; margin-top: 4rem; }
  .firmas div { border-top: 1px solid #333; padding-top: 0.4rem; font-family: var(--fuente-ui); font-size: 0.85rem; color: #555; }
</style>
