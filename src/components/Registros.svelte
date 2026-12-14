<script lang="ts">
  import { app, db, intentar, ir } from '../lib/app.svelte';
  import { normalizar } from '../lib/domain/texto';
  import {
    editarColeccion, editarEditorial, editarPersona, edicionesDeColeccion, edicionesDeEditorial, fusionarColecciones,
    fusionarEditoriales, fusionarPersonas, listarColecciones, listarEditoriales, listarPersonas, obrasDePersona
  } from '../lib/repo/registros';
  import { NOMBRE_FUNCION, type Funcion } from '../lib/repo/fichas';
  import Ubicaciones from './Ubicaciones.svelte';

  const pestanas = [['personas', 'Autores'], ['editoriales', 'Editoriales'], ['colecciones', 'Colecciones'], ['ubicaciones', 'Ubicaciones']];
  const tab = $derived(app.ruta.id ?? 'personas');
  const sel = $derived(app.ruta.extra);
  let filtro = $state('');

  type Item = { id: string; nombre: string; detalle: string; n: number };
  const items = $derived.by((): Item[] => {
    app.version;
    const d = db();
    if (tab === 'personas') return listarPersonas(d).map((p) => ({ id: p.id, nombre: p.nombre, detalle: p.fechas ?? '', n: p.obras }));
    if (tab === 'editoriales') return listarEditoriales(d).map((p) => ({ id: p.id, nombre: p.nombre, detalle: p.lugar ?? '', n: p.ediciones }));
    if (tab === 'colecciones') return listarColecciones(d).map((p) => ({ id: p.id, nombre: p.titulo, detalle: p.editorial ?? '', n: p.ediciones }));
    return [];
  });
  const visibles = $derived(filtro ? items.filter((i) => normalizar(i.nombre + ' ' + i.detalle).includes(normalizar(filtro))) : items);
  const actual = $derived(items.find((i) => i.id === sel) ?? null);

  const obras = $derived.by(() => {
    app.version;
    if (!sel) return [];
    if (tab === 'personas') return obrasDePersona(db(), sel).map((o) => ({ ...o, nota: NOMBRE_FUNCION[o.funcion as Funcion] }));
    if (tab === 'editoriales') return edicionesDeEditorial(db(), sel).map((o) => ({ ...o, nota: '' }));
    if (tab === 'colecciones') return edicionesDeColeccion(db(), sel).map((o) => ({ ...o, nota: o.numero ? 'n.º ' + o.numero : '' }));
    return [];
  });

  // Formulario de edición
  let fNombre = $state(''), fExtra = $state(''), fVariantes = $state(''), fNotas = $state('');
  let fusionarCon = $state('');
  $effect(() => {
    if (!sel) return;
    const d = db();
    if (tab === 'personas') {
      const p = d.get<Record<string, string | null>>(`SELECT nombre, fechas, variantes, notas FROM persona WHERE id = ?`, [sel]);
      fNombre = p?.nombre ?? ''; fExtra = p?.fechas ?? ''; fVariantes = p?.variantes ?? ''; fNotas = p?.notas ?? '';
    } else if (tab === 'editoriales') {
      const p = d.get<Record<string, string | null>>(`SELECT nombre, lugar FROM editorial WHERE id = ?`, [sel]);
      fNombre = p?.nombre ?? ''; fExtra = p?.lugar ?? '';
    } else if (tab === 'colecciones') {
      const p = d.get<Record<string, string | null>>(`SELECT titulo, serie FROM coleccion WHERE id = ?`, [sel]);
      fNombre = p?.titulo ?? ''; fExtra = p?.serie ?? '';
    }
    fusionarCon = '';
  });

  function guardar(e: SubmitEvent) {
    e.preventDefault();
    const n = (s: string) => s.trim() || null;
    intentar(() => {
      if (tab === 'personas') editarPersona(db(), sel!, { nombre: fNombre, fechas: n(fExtra), variantes: n(fVariantes), notas: n(fNotas) });
      if (tab === 'editoriales') editarEditorial(db(), sel!, fNombre, n(fExtra));
      if (tab === 'colecciones') editarColeccion(db(), sel!, fNombre, n(fExtra));
    }, 'Guardado.');
  }

  function fusionar() {
    const otro = items.find((i) => i.id === fusionarCon);
    if (!otro || !sel) return;
    if (!confirm(`Se unirá «${otro.nombre}» con «${actual?.nombre}». Todas sus obras pasarán a este registro. ¿Continuar?`)) return;
    intentar(() => {
      if (tab === 'personas') fusionarPersonas(db(), sel!, otro.id);
      if (tab === 'editoriales') fusionarEditoriales(db(), sel!, otro.id);
      if (tab === 'colecciones') fusionarColecciones(db(), sel!, otro.id);
    }, 'Registros unidos.');
  }

  const etiquetaExtra: Record<string, string> = { personas: 'Fechas (nacimiento–muerte)', editoriales: 'Lugar', colecciones: 'Serie' };
</script>

<div class="pila">
  <h1>Registros</h1>
  <div class="pestanas" role="tablist">
    {#each pestanas as [t, nombre]}
      <button role="tab" aria-selected={tab === t} onclick={() => { filtro = ''; ir('registros', t); }}>{nombre}</button>
    {/each}
  </div>

  {#if tab === 'ubicaciones'}
    <Ubicaciones />
  {:else}
    <div class="dos">
      <div class="lista pila">
        <input type="search" bind:value={filtro} placeholder="Filtrar…" aria-label="Filtrar" />
        {#if !items.length}<p class="suave">Aún no hay registros. Se crean solos al catalogar libros.</p>{/if}
        <ul>
          {#each visibles as i (i.id)}
            <li>
              <a href={`#/registros/${tab}/${i.id}`} class:sel={i.id === sel}>
                <span>{i.nombre}{#if i.detalle}<span class="suave"> · {i.detalle}</span>{/if}</span>
                <span class="n">{i.n}</span>
              </a>
            </li>
          {/each}
        </ul>
      </div>

      <div class="detalle">
        {#if actual}
          <div class="pila">
            <h2>{actual.nombre}</h2>
            <form class="panel pila" onsubmit={guardar}>
              <div class="fila">
                <div><label for="rn">{tab === 'personas' ? 'Nombre (Apellidos, Nombre)' : tab === 'colecciones' ? 'Título' : 'Nombre'}</label><input id="rn" bind:value={fNombre} /></div>
                <div><label for="rx">{etiquetaExtra[tab]}</label><input id="rx" bind:value={fExtra} /></div>
              </div>
              {#if tab === 'personas'}
                <div><label for="rv">Otras formas del nombre</label><input id="rv" bind:value={fVariantes} /></div>
                <div><label for="rno">Notas</label><textarea id="rno" bind:value={fNotas}></textarea></div>
              {/if}
              <div><button class="btn primario">Guardar</button></div>
            </form>

            <section class="panel">
              <h3>Obras ({obras.length})</h3>
              <ul class="obras">
                {#each obras as o}
                  <li><a href={'#/ficha/' + o.edicion_id}>{o.titulo}</a> <span class="suave">{[o.anio, o.nota].filter(Boolean).join(' · ')}</span></li>
                {/each}
              </ul>
            </section>

            <section class="panel pila">
              <h3>Unir con un duplicado</h3>
              <p class="suave">Si el mismo {tab === 'personas' ? 'autor' : tab === 'editoriales' ? 'editorial' : 'colección'} aparece escrito de dos formas, únelos aquí. Se conserva este registro.</p>
              <div class="fila">
                <select bind:value={fusionarCon} aria-label="Registro duplicado">
                  <option value="">Elegir…</option>
                  {#each items.filter((i) => i.id !== sel) as i}<option value={i.id}>{i.nombre} ({i.n})</option>{/each}
                </select>
                <button class="btn" style="flex:0 0 auto" disabled={!fusionarCon} onclick={fusionar}>Unir</button>
              </div>
            </section>
          </div>
        {:else}
          <p class="suave">Elige un registro de la lista para ver sus obras y editarlo.</p>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .dos { display: grid; grid-template-columns: minmax(14rem, 22rem) 1fr; gap: 1.25rem; align-items: start; }
  ul { list-style: none; margin: 0; padding: 0; }
  .lista ul { max-height: 70vh; overflow: auto; border: 1px solid var(--borde); border-radius: 8px; background: var(--panel); }
  .lista a { display: flex; justify-content: space-between; gap: 0.5rem; padding: 0.55rem 0.75rem; color: var(--texto); text-decoration: none; border-bottom: 1px solid var(--borde); }
  .lista a:hover { background: var(--panel-2); }
  .lista a.sel { background: var(--acento-2); font-weight: 600; }
  .n { color: var(--texto-2); font-variant-numeric: tabular-nums; }
  .obras li { padding: 0.3rem 0; border-bottom: 1px solid var(--borde); }
  @media (max-width: 760px) { .dos { grid-template-columns: 1fr; } .lista ul { max-height: 40vh; } }
</style>
