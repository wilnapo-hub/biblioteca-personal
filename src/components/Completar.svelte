<script lang="ts">
  import { avisar, db } from '../lib/app.svelte';
  import { completarVarias, fichasIncompletas, type ResultadoCompletar } from '../lib/metadata/completar';

  let { ids = null, auto = false }: { ids?: string[] | null; auto?: boolean } = $props();

  let lista = $state<string[]>([]);
  let enMarcha = $state(false);
  let hechas = $state(0);
  let ultimo = $state<ResultadoCompletar | null>(null);
  let resultados = $state<ResultadoCompletar[] | null>(null);
  let parar = false;
  let portadas = $state(true);
  let materias = $state(true);

  function calcular() {
    const todas = new Set(fichasIncompletas(db()));
    lista = ids ? ids.filter((i) => todas.has(i)) : [...todas];
  }
  calcular();

  const sinIsbn = $derived(ids ? ids.length - ids.filter((i) => !!db().value(`SELECT isbn13 FROM edicion WHERE id = ?`, [i])).length : 0);

  async function empezar() {
    if (!navigator.onLine) { avisar('Hace falta conexión a Internet para consultar los catálogos.', 'error'); return; }
    enMarcha = true; parar = false; hechas = 0; resultados = null;
    const r = await completarVarias(db(), $state.snapshot(lista), (n, u) => { hechas = n; ultimo = u; }, () => parar, { portadas, materias });
    resultados = r;
    enMarcha = false;
    avisar(`Completadas ${r.filter((x) => x.campos.length || x.portada).length} fichas.`);
    calcular();
  }

  let lanzado = false;
  $effect(() => {
    if (auto && !lanzado && lista.length && navigator.onLine) { lanzado = true; empezar(); }
  });

  const mejoradas = $derived(resultados?.filter((r) => r.campos.length || r.portada) ?? []);
  const sinCambios = $derived(resultados?.filter((r) => !r.campos.length && !r.portada && !r.error) ?? []);
  const fallidas = $derived(resultados?.filter((r) => r.error) ?? []);
</script>

<section class="panel pila">
  <h2>Completar datos desde los catálogos</h2>
  <p class="suave">
    Busca por ISBN en Open Library y Google Books y añade solo lo que falta (autores, editorial, año, páginas, idioma, sinopsis,
    palabras clave y portada). No cambia nada de lo que ya está escrito, y cada dato queda anotado con su fuente.
  </p>

  {#if enMarcha}
    <p><strong>Consultando {hechas} de {lista.length}…</strong>{#if ultimo} · {ultimo.titulo}{/if}</p>
    <progress max={lista.length} value={hechas}></progress>
    <div><button class="btn" onclick={() => (parar = true)}>Detener</button></div>
  {:else if resultados}
    <ul>
      <li><strong>{mejoradas.length}</strong> fichas completadas{#if mejoradas.filter((r) => r.portada).length} ({mejoradas.filter((r) => r.portada).length} con portada nueva){/if}.</li>
      {#if sinCambios.length}<li>{sinCambios.length} sin datos nuevos en las fuentes.</li>{/if}
      {#if fallidas.length}<li>{fallidas.length} no encontradas o sin respuesta.</li>{/if}
    </ul>
    {#if mejoradas.length}
      <details>
        <summary>Ver qué se ha añadido</summary>
        <ul class="det">
          {#each mejoradas as r}
            <li><a href={'#/ficha/' + r.edicionId}>{r.titulo}</a>: {[...r.campos, r.portada ? 'portada' : ''].filter(Boolean).join(', ')}</li>
          {/each}
        </ul>
      </details>
    {/if}
    {#if fallidas.length}
      <details>
        <summary>Ver las no encontradas</summary>
        <ul class="det">{#each fallidas as r}<li><a href={'#/ficha/' + r.edicionId}>{r.titulo}</a>: {r.error}</li>{/each}</ul>
      </details>
    {/if}
    {#if lista.length}<div><button class="btn" onclick={empezar}>Volver a intentar con las {lista.length} que siguen incompletas</button></div>{/if}
  {:else if lista.length}
    <p><strong>{lista.length}</strong> fichas con ISBN tienen datos o portada por completar.
      {#if sinIsbn} {sinIsbn} sin ISBN no se pueden completar automáticamente.{/if}</p>
    <label class="check"><input type="checkbox" bind:checked={portadas} /> Descargar portadas</label>
    <label class="check"><input type="checkbox" bind:checked={materias} /> Añadir las materias de las fuentes como palabras clave (si la ficha no tiene ninguna)</label>
    <div><button class="btn primario" onclick={empezar}>Completar {lista.length} fichas</button></div>
    <p class="suave">Tarda alrededor de un segundo por libro. Puedes seguir usando la app mientras tanto.</p>
  {:else}
    <p>No hay fichas con ISBN pendientes de completar.{#if sinIsbn} Las {sinIsbn} sin ISBN hay que completarlas a mano.{/if}</p>
  {/if}
</section>

<style>
  progress { width: 100%; height: 0.8rem; accent-color: var(--acento); }
  .check { display: flex; gap: 0.5rem; align-items: center; color: var(--texto); font-size: 0.95rem; margin: 0; }
  .check input { width: auto; }
  .det { max-height: 16rem; overflow: auto; font-size: 0.92rem; }
</style>
