<script lang="ts">
  import { opcionesCampo, type Campos, type Candidato } from '../lib/metadata/fuentes';
  let {
    candidatos, campo, actual, elegir
  }: { candidatos: Candidato[]; campo: keyof Campos; actual: unknown; elegir: (valor: unknown, fuente: string) => void } = $props();

  const fmt = (v: unknown) => (Array.isArray(v) ? v.join('; ') : String(v));
  const opciones = $derived(opcionesCampo(candidatos, campo).filter((o) => fmt(o.valor).toLowerCase() !== fmt(actual ?? '').toLowerCase()));
</script>

{#if opciones.length}
  <div class="alt">
    <span class="suave">Otra fuente dice:</span>
    {#each opciones as o}
      <button type="button" class="chip" title="Usar este valor" onclick={() => elegir(o.valor, o.fuentes[0])}>
        {fmt(o.valor).length > 80 ? fmt(o.valor).slice(0, 80) + '…' : fmt(o.valor)} <em>({o.fuentes.join(', ')})</em>
      </button>
    {/each}
  </div>
{/if}

<style>
  .alt { display: flex; flex-wrap: wrap; gap: 0.3rem; align-items: center; margin-top: 0.3rem; font-size: 0.85rem; }
  .alt .chip { cursor: pointer; background: var(--aviso-2); border-color: var(--aviso); }
  em { color: var(--texto-2); font-style: normal; }
</style>
