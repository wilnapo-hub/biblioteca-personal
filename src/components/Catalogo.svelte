<script lang="ts">
  import { app, db, ir } from '../lib/app.svelte';
  import { filtrarCatalogo, listarEdiciones } from '../lib/repo/fichas';
  import { contar } from '../lib/repo/registros';
  import Portada from './Portada.svelte';

  let { consulta = '' }: { consulta?: string } = $props();

  let filtro = $state('');
  $effect(() => { filtro = consulta; });

  type Orden = 'titulo' | 'autor' | 'anio' | 'editorial' | 'recientes';
  let orden = $state<Orden>('titulo');
  let modo = $state<'tarjetas' | 'tabla'>(
    (localStorage.getItem('bp.modo') as 'tarjetas' | 'tabla') ?? (matchMedia('(max-width: 760px)').matches ? 'tarjetas' : 'tabla')
  );
  $effect(() => { try { localStorage.setItem('bp.modo', modo); } catch {} });

  const todas = $derived.by(() => { app.version; return listarEdiciones(db()); });
  const totales = $derived.by(() => { app.version; return contar(db()); });
  const filas = $derived.by(() => {
    const r = filtrarCatalogo(todas, filtro);
    const cmp = (a: string | number | null, b: string | number | null) =>
      a == null ? 1 : b == null ? -1 : typeof a === 'number' ? a - (b as number) : String(a).localeCompare(String(b), 'es');
    const ordenadas = [...r];
    if (orden === 'autor') ordenadas.sort((a, b) => cmp(a.autores || null, b.autores || null));
    if (orden === 'anio') ordenadas.sort((a, b) => cmp(a.anio_publicacion, b.anio_publicacion));
    if (orden === 'editorial') ordenadas.sort((a, b) => cmp(a.editorial, b.editorial));
    if (orden === 'recientes') ordenadas.sort((a, b) => b.creado.localeCompare(a.creado));
    return ordenadas;
  });
</script>

<div class="pila">
  <div class="fila cab">
    <div>
      <h1>Catálogo</h1>
      <p class="suave">
        {totales.ediciones} {totales.ediciones === 1 ? 'título' : 'títulos'} · {totales.ejemplares} ejemplares ·
        {totales.personas} autores y colaboradores
        {#if totales.pendientes} · <strong>{totales.pendientes} pendientes de completar</strong>{/if}
      </p>
    </div>
    <a class="btn primario" href="#/anadir" style="flex:0 0 auto">+ Añadir libro</a>
  </div>

  {#if totales.ediciones === 0}
    <div class="panel vacio">
      <h2>La biblioteca está vacía</h2>
      <p>Empieza escaneando el código de barras de un libro o escribiendo su ISBN.</p>
      <a class="btn primario" href="#/anadir">Añadir el primer libro</a>
    </div>
  {:else}
    <div class="fila">
      <div style="flex: 3 1 16rem">
        <label for="filtro">Filtrar</label>
        <input id="filtro" type="search" bind:value={filtro} placeholder="Escribe varias palabras: se buscan todas" />
      </div>
      <div>
        <label for="orden">Ordenar por</label>
        <select id="orden" bind:value={orden}>
          <option value="titulo">Título</option>
          <option value="autor">Autor</option>
          <option value="anio">Año de publicación</option>
          <option value="editorial">Editorial</option>
          <option value="recientes">Últimas incorporaciones</option>
        </select>
      </div>
      <div>
        <span class="sr">Vista</span>
        <div class="seg" role="group" aria-label="Vista">
          <button class="btn peq" aria-pressed={modo === 'tabla'} onclick={() => (modo = 'tabla')}>Tabla</button>
          <button class="btn peq" aria-pressed={modo === 'tarjetas'} onclick={() => (modo = 'tarjetas')}>Tarjetas</button>
        </div>
      </div>
    </div>

    <p class="suave">{filas.length} resultado{filas.length === 1 ? '' : 's'}</p>

    {#if modo === 'tabla'}
      <div class="panel" style="padding:0; overflow-x:auto">
        <table class="tabla">
          <thead><tr><th>Título</th><th>Autores</th><th>Editorial</th><th>Año</th><th>ISBN</th><th>Ej.</th></tr></thead>
          <tbody>
            {#each filas as f (f.id)}
              <tr class="clic" onclick={() => ir('ficha', f.id)}>
                <td>
                  <a href={'#/ficha/' + f.id} onclick={(e) => e.stopPropagation()}>{f.titulo}</a>
                  {#if f.subtitulo}<div class="suave">{f.subtitulo}</div>{/if}
                  {#if f.pendiente_completar}<span class="chip">pendiente de completar</span>{/if}
                </td>
                <td>{f.autores}</td>
                <td>{f.editorial ?? ''}</td>
                <td>{f.anio_publicacion ?? ''}</td>
                <td class="mono">{f.isbn13 ?? ''}</td>
                <td>{f.ejemplares}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}
      <div class="tarjetas">
        {#each filas as f (f.id)}
          <a class="tarjeta" href={'#/ficha/' + f.id}>
            <Portada id={f.portada_id} titulo={f.titulo} />
            <strong>{f.titulo}</strong>
            <span class="suave">{f.autores}</span>
            <span class="suave">{[f.editorial, f.anio_publicacion].filter(Boolean).join(', ')}</span>
          </a>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .cab { align-items: center; }
  .cab > div { flex: 1 1 auto; }
  .cab h1 { margin: 0; }
  .vacio { text-align: center; padding: 2.5rem 1rem; }
  .seg { display: flex; gap: 0.3rem; }
  .seg button[aria-pressed='true'] { background: var(--acento-2); font-weight: 600; }
  .mono { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .tarjetas { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); }
  .tarjeta { display: flex; flex-direction: column; gap: 0.25rem; text-decoration: none; color: var(--texto); font-size: 0.92rem; }
  .tarjeta strong { font-family: var(--fuente); line-height: 1.25; }
</style>
