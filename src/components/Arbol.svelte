<script lang="ts">
  import { intentar } from '../lib/app.svelte';
  import type { Nodo } from '../lib/repo/registros';

  type Datos = { id?: string; nombre: string; tipo: string; padre_id: string | null; cdu: string | null };
  let {
    nodos, tipos, nombreTipo, conCdu = false, guardar, borrar, obras, etiquetaCuenta
  }: {
    nodos: Nodo[];
    tipos: readonly string[];
    nombreTipo: Record<string, string>;
    conCdu?: boolean;
    guardar: (d: Datos) => void;
    borrar: (id: string) => void;
    obras: (id: string) => { edicion_id: string; titulo: string; anio: number | null }[];
    etiquetaCuenta: string;
  } = $props();

  let form = $state<Datos | null>(null);
  let abierto = $state<string | null>(null);
  let plegados = $state<Record<string, boolean>>({});

  const siguienteTipo = (t: string | null) => {
    if (!t) return tipos[0];
    const i = tipos.indexOf(t);
    return tipos[Math.min(i + 1, tipos.length - 1)];
  };

  function enviar(e: SubmitEvent) {
    e.preventDefault();
    if (!form) return;
    const f = form;
    const ok = intentar(() => { guardar($state.snapshot(f) as Datos); return true; }, 'Guardado.');
    if (ok) form = null;
  }
</script>

{#snippet rama(lista: Nodo[], nivel: number)}
  <ul class:raiz={nivel === 0}>
    {#each lista as n (n.id)}
      <li>
        <div class="nodo" class:abierto={abierto === n.id} style={`padding-left:${nivel * 1.2}rem`}>
          {#if n.hijos.length}
            <button class="plegar" aria-expanded={!plegados[n.id]} aria-label={plegados[n.id] ? 'Desplegar' : 'Plegar'}
              onclick={() => (plegados[n.id] = !plegados[n.id])}>{plegados[n.id] ? '▸' : '▾'}</button>
          {:else}<span class="plegar"></span>{/if}
          <button class="nombre" onclick={() => (abierto = abierto === n.id ? null : n.id)}>
            {n.nombre}
            <span class="suave">{nombreTipo[n.tipo]}{#if n.cdu}&nbsp;· CDU {n.cdu}{/if}</span>
          </button>
          {#if n.cuenta}<span class="cuenta" title={etiquetaCuenta}>{n.cuenta}</span>{/if}
          <span class="acc">
            <button class="btn peq" onclick={() => (form = { nombre: '', tipo: siguienteTipo(n.tipo), padre_id: n.id, cdu: null })}>+ Dentro</button>
            <button class="btn peq" onclick={() => (form = { id: n.id, nombre: n.nombre, tipo: n.tipo, padre_id: n.padre_id, cdu: n.cdu ?? null })}>Editar</button>
            <button class="btn peq" onclick={() => confirm(`¿Borrar «${n.nombre}»?`) && intentar(() => borrar(n.id), 'Borrado.')}>Borrar</button>
          </span>
        </div>
        {#if abierto === n.id}
          {@const lista = obras(n.id)}
          <div class="obras" style={`margin-left:${nivel * 1.2 + 1.6}rem`}>
            {#if lista.length}
              {#each lista as o}<div><a href={'#/ficha/' + o.edicion_id}>{o.titulo}</a> <span class="suave">{o.anio ?? ''}</span></div>{/each}
            {:else}<span class="suave">Ningún libro todavía.</span>{/if}
          </div>
        {/if}
        {#if n.hijos.length && !plegados[n.id]}{@render rama(n.hijos, nivel + 1)}{/if}
      </li>
    {/each}
  </ul>
{/snippet}

<div class="pila">
  <div><button class="btn primario" onclick={() => (form = { nombre: '', tipo: tipos[0], padre_id: null, cdu: null })}>+ Nuevo {nombreTipo[tipos[0]].toLowerCase()}</button></div>

  {#if form}
    <form class="panel pila" onsubmit={enviar}>
      <h3>{form.id ? 'Editar' : 'Nuevo elemento'}</h3>
      <div class="fila">
        <div><label for="an">Nombre</label><input id="an" bind:value={form.nombre} required /></div>
        <div>
          <label for="at">Tipo</label>
          <select id="at" bind:value={form.tipo}>{#each tipos as t}<option value={t}>{nombreTipo[t]}</option>{/each}</select>
        </div>
        {#if conCdu}<div><label for="ac">CDU (opcional)</label><input id="ac" bind:value={form.cdu} /></div>{/if}
      </div>
      <div class="fila" style="justify-content:flex-end">
        <button type="button" class="btn" style="flex:0 0 auto" onclick={() => (form = null)}>Cancelar</button>
        <button class="btn primario" style="flex:0 0 auto">Guardar</button>
      </div>
    </form>
  {/if}

  {#if nodos.length}
    <div class="panel arbol">{@render rama(nodos, 0)}</div>
  {:else}
    <p class="suave">Todavía no hay nada creado.</p>
  {/if}
</div>

<style>
  ul { list-style: none; margin: 0; padding: 0; }
  .arbol { padding: 0.4rem 0.6rem; }
  .nodo { display: flex; align-items: center; gap: 0.35rem; padding: 0.25rem 0; border-bottom: 1px solid var(--borde); flex-wrap: wrap; }
  .plegar { width: 1.4rem; border: 0; background: none; cursor: pointer; color: var(--texto-2); }
  .nombre { border: 0; background: none; cursor: pointer; text-align: left; padding: 0.3rem 0.2rem; flex: 1 1 12rem; }
  .nombre .suave { margin-left: 0.4rem; font-size: 0.8rem; }
  .cuenta { background: var(--acento-2); border-radius: 999px; padding: 0 0.55rem; font-size: 0.8rem; font-variant-numeric: tabular-nums; }
  .acc { display: flex; gap: 0.3rem; }
  .acc .btn { min-height: 30px; padding: 0.15em 0.55em; font-size: 0.82rem; }
  @media (max-width: 760px) { .acc { display: none; width: 100%; padding-left: 1.6rem; } .abierto .acc { display: flex; } }
  .obras { padding: 0.4rem 0 0.6rem; font-size: 0.92rem; }
</style>
