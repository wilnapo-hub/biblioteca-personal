<script lang="ts">
  import { db, intentar } from '../lib/app.svelte';
  import { guardarEjemplar, type DatosEjemplar } from '../lib/repo/fichas';
  import { CONSERVACION, ubicacionesPlanas } from '../lib/listas';

  let { edicionId, inicial, cerrar }: { edicionId: string; inicial: DatosEjemplar; cerrar: () => void } = $props();
  let ej = $state<DatosEjemplar>({ ...inicial });
  const ubicaciones = ubicacionesPlanas(db());

  function guardar(e: SubmitEvent) {
    e.preventDefault();
    const r = intentar(() => guardarEjemplar(db(), edicionId, $state.snapshot(ej) as DatosEjemplar), 'Ejemplar guardado.');
    if (r) cerrar();
  }
</script>

<form class="panel pila" onsubmit={guardar}>
  <h3>{ej.id ? 'Editar ejemplar' : 'Nuevo ejemplar'}</h3>
  <div class="fila">
    <div>
      <label for="eu">Ubicación</label>
      <select id="eu" bind:value={ej.ubicacion_id}>
        <option value={null}>Sin ubicar</option>
        {#each ubicaciones as u}<option value={u.id}>{u.ruta}</option>{/each}
      </select>
    </div>
    <div><label for="ed">Ubicación específica</label><input id="ed" bind:value={ej.ubicacion_detalle} /></div>
    <div>
      <label for="ec">Conservación</label>
      <select id="ec" bind:value={ej.conservacion}><option value={null}>—</option>{#each CONSERVACION as c}<option>{c}</option>{/each}</select>
    </div>
    <div><label for="eb">Código de barras propio</label><input id="eb" bind:value={ej.codigo_barras} /></div>
  </div>
  <div class="fila">
    <div><label for="af">Fecha de adquisición</label><input id="af" type="date" bind:value={ej.adq_fecha} /></div>
    <div><label for="ap">Procedencia</label><input id="ap" bind:value={ej.adq_procedencia} /></div>
    <div><label for="ac">Precio (€)</label><input id="ac" type="number" step="0.01" min="0" bind:value={ej.adq_precio} /></div>
  </div>
  <div><label for="en">Notas privadas</label><textarea id="en" bind:value={ej.notas_privadas}></textarea></div>
  <div class="fila" style="justify-content:flex-end">
    <button type="button" class="btn" style="flex:0 0 auto" onclick={cerrar}>Cancelar</button>
    <button class="btn primario" style="flex:0 0 auto">Guardar ejemplar</button>
  </div>
</form>
