<script lang="ts">
  import { app, ir } from './lib/app.svelte';
  import { reconectar, sync } from './lib/sync/sincronizacion.svelte';
  import Catalogo from './components/Catalogo.svelte';
  import Anadir from './components/Anadir.svelte';
  import Ficha from './components/Ficha.svelte';
  import Editor from './components/Editor.svelte';
  import Registros from './components/Registros.svelte';
  import Clasificacion from './components/Clasificacion.svelte';
  import Datos from './components/Datos.svelte';
  import Importar from './components/Importar.svelte';
  import Consulta from './components/Consulta.svelte';
  import Prestamos from './components/Prestamos.svelte';
  import Justificante from './components/Justificante.svelte';
  import { db } from './lib/app.svelte';
  import { resumenPrestamos } from './lib/repo/prestamos';

  const ICONOS = {
    catalogo: 'M4 4h6v16H4zM14 4h6v16h-6z',
    consulta: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
    anadir: 'M12 5v14M5 12h14',
    prestamos: 'M7 7h11l-3-3M17 17H6l3 3',
    registros: 'M5 4h14v16H5zM9 8h6M9 12h6M9 16h4',
    clasificacion: 'M4 5h7M4 12h10M4 19h16M14 5h6',
    datos: 'M5 6c0-1.7 3-3 7-3s7 1.3 7 3-3 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3 3 7 3s7-1.3 7-3',
    mas: 'M5 12h.01M12 12h.01M19 12h.01'
  };
  const secciones = [
    { vista: 'catalogo', nombre: 'Catálogo' }, { vista: 'consulta', nombre: 'Consulta' }, { vista: 'anadir', nombre: 'Añadir' },
    { vista: 'prestamos', nombre: 'Préstamos' }, { vista: 'registros', nombre: 'Registros' },
    { vista: 'clasificacion', nombre: 'Clasificación' }, { vista: 'datos', nombre: 'Datos' }
  ] as const;
  const inferior = [
    { vista: 'catalogo', nombre: 'Catálogo' }, { vista: 'consulta', nombre: 'Consulta' }, { vista: 'anadir', nombre: 'Añadir' },
    { vista: 'prestamos', nombre: 'Préstamos' }, { vista: 'mas', nombre: 'Más' }
  ] as const;
  const vencidos = $derived.by(() => { app.version; return app.db ? resumenPrestamos(db()).vencidos : 0; });

  let busqueda = $state('');
  const activa = (v: string) =>
    app.ruta.vista === v ||
    (v === 'prestamos' && app.ruta.vista === 'justificante') ||
    (v === 'mas' && ['registros', 'clasificacion', 'datos', 'importar'].includes(app.ruta.vista)) || (v === 'catalogo' && (app.ruta.vista === 'ficha' || app.ruta.vista === 'editar')) ||
    (v === 'datos' && app.ruta.vista === 'importar');

  function buscar(e: SubmitEvent) {
    e.preventDefault();
    ir('catalogo', busqueda.trim() || null);
  }
</script>

<div class="marco">
  <nav class="lateral" aria-label="Secciones">
    <div class="marca">
      <img src="icon.svg" alt="" width="28" height="28" />
      <span>Biblioteca Personal</span>
    </div>
    {#each secciones as s}
      <a href={'#/' + s.vista} class:activa={activa(s.vista)} aria-current={activa(s.vista) ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONOS[s.vista]} /></svg>
        {s.nombre}
        {#if s.vista === 'prestamos' && vencidos}<span class="insignia" title="Préstamos vencidos">{vencidos}</span>{/if}
      </a>
    {/each}
    <p class="estado suave">
      {#if app.guardando}Guardando…{:else if app.ultimoGuardado}Guardado en este dispositivo{/if}
      {#if sync.config.activo}<br />Drive: {sync.estado === 'al-dia' ? 'al día' : sync.estado === 'sincronizando' ? 'sincronizando…' : sync.estado === 'sin-conexion' ? 'sin conexión' : sync.estado === 'error' ? 'error' : 'pendiente'}{/if}
    </p>
  </nav>

  <div class="principal">
    <header class="cabecera">
      <form role="search" onsubmit={buscar}>
        <label class="sr" for="buscador">Buscar en la biblioteca</label>
        <input id="buscador" type="search" placeholder="Buscar: título, autor, ISBN, materia, estantería…" bind:value={busqueda} />
      </form>
    </header>

    <main>
      {#if sync.config.activo && sync.estado === 'sin-sesion'}
        <div class="aviso fila" style="align-items:center; margin-bottom:1rem">
          <span style="flex:1 1 14rem">La sincronización con Google Drive está en pausa: hay que volver a conectar.</span>
          <button class="btn peq" style="flex:0 0 auto" onclick={reconectar}>Conectar</button>
        </div>
      {/if}
      {#if app.errorArranque}
        <div class="error">
          <strong>No se pudo abrir la base de datos.</strong>
          <p>{app.errorArranque}</p>
        </div>
      {:else if !app.db}
        <p class="suave">Abriendo la biblioteca…</p>
      {:else if app.ruta.vista === 'anadir'}
        <Anadir />
      {:else if app.ruta.vista === 'ficha' && app.ruta.id}
        {#key app.ruta.id}<Ficha edicionId={app.ruta.id} />{/key}
      {:else if app.ruta.vista === 'editar'}
        {#key app.ruta.id}<Editor edicionId={app.ruta.id} />{/key}
      {:else if app.ruta.vista === 'registros'}
        <Registros />
      {:else if app.ruta.vista === 'clasificacion'}
        <Clasificacion />
      {:else if app.ruta.vista === 'consulta'}
        <Consulta />
      {:else if app.ruta.vista === 'prestamos'}
        <Prestamos />
      {:else if app.ruta.vista === 'justificante' && app.ruta.id}
        <Justificante prestamoId={app.ruta.id} />
      {:else if app.ruta.vista === 'mas'}
        <div class="pila">
          <h1>Más</h1>
          {#each secciones.filter((x) => !inferior.some((i) => i.vista === x.vista)) as s}
            <a class="panel mas" href={'#/' + s.vista}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONOS[s.vista]} /></svg>{s.nombre}</a>
          {/each}
        </div>
      {:else if app.ruta.vista === 'importar'}
        <Importar />
      {:else if app.ruta.vista === 'datos'}
        <Datos />
      {:else}
        <Catalogo consulta={app.ruta.id ?? ''} />
      {/if}
    </main>
  </div>

  <nav class="inferior" aria-label="Secciones">
    {#each inferior as s}
      <a href={'#/' + s.vista} class:activa={activa(s.vista)} aria-current={activa(s.vista) ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONOS[s.vista]} /></svg>
        <span>{s.nombre}</span>
        {#if s.vista === 'prestamos' && vencidos}<span class="insignia">{vencidos}</span>{/if}
      </a>
    {/each}
  </nav>

  {#if app.aviso}
    <div class="toast" class:mal={app.aviso.tipo === 'error'} role="status" aria-live="polite">{app.aviso.texto}</div>
  {/if}
</div>

<style>
  .marco { min-height: 100vh; display: grid; grid-template-columns: 15rem 1fr; }
  .lateral {
    position: sticky; top: 0; height: 100vh; padding: 1rem 0.75rem; border-right: 1px solid var(--borde);
    background: var(--panel); display: flex; flex-direction: column; gap: 0.15rem;
  }
  .marca { display: flex; align-items: center; gap: 0.5rem; font-family: var(--fuente); font-weight: 600; font-size: 1.05rem; padding: 0 0.5rem 1rem; }
  .lateral a, .inferior a { display: flex; align-items: center; gap: 0.6rem; padding: 0.6rem 0.7rem; border-radius: 8px; color: var(--texto); text-decoration: none; }
  .lateral a:hover { background: var(--panel-2); }
  .lateral a.activa { background: var(--acento-2); font-weight: 600; }
  svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; flex: none; }
  .insignia { margin-left: auto; background: var(--peligro); color: #fff; border-radius: 999px; font-size: 0.72rem; font-weight: 700; padding: 0 0.45rem; line-height: 1.4; }
  .inferior a { position: relative; }
  .inferior .insignia { position: absolute; top: 2px; left: 55%; margin: 0; }
  .mas { display: flex; align-items: center; gap: 0.75rem; text-decoration: none; color: var(--texto); font-size: 1.05rem; }
  .estado { margin-top: auto; padding: 0 0.5rem; }
  .principal { min-width: 0; }
  .cabecera { position: sticky; top: 0; z-index: 5; padding: 0.75rem 1.5rem; background: color-mix(in srgb, var(--fondo) 92%, transparent); backdrop-filter: blur(6px); border-bottom: 1px solid var(--borde); }
  .cabecera input { max-width: 40rem; }
  main { padding: 1.5rem; max-width: 72rem; }
  .inferior { display: none; }
  .toast {
    position: fixed; left: 50%; bottom: 1.25rem; transform: translateX(-50%); background: var(--texto); color: var(--fondo);
    padding: 0.7rem 1.1rem; border-radius: 10px; max-width: calc(100vw - 2rem); z-index: 50; box-shadow: 0 4px 14px rgb(0 0 0 / 0.2);
  }
  .toast.mal { background: var(--peligro); color: #fff; }
  @media (max-width: 760px) {
    .marco { grid-template-columns: 1fr; padding-bottom: calc(64px + env(safe-area-inset-bottom)); }
    .lateral { display: none; }
    .cabecera { padding: 0.6rem 0.9rem; padding-top: calc(0.6rem + env(safe-area-inset-top)); }
    main { padding: 1rem 0.9rem; }
    .inferior {
      display: grid; grid-template-columns: repeat(5, 1fr); position: fixed; bottom: 0; left: 0; right: 0; z-index: 10;
      background: var(--panel); border-top: 1px solid var(--borde); padding-bottom: env(safe-area-inset-bottom);
    }
    .inferior a { flex-direction: column; gap: 0.1rem; padding: 0.45rem 0.1rem; font-size: 0.68rem; border-radius: 0; color: var(--texto-2); }
    .inferior a.activa { color: var(--acento); font-weight: 600; }
    .toast { bottom: calc(76px + env(safe-area-inset-bottom)); }
  }
</style>
