<script lang="ts">
  import { app, avisar, db, intentar, ir } from '../lib/app.svelte';
  import { normalizar } from '../lib/domain/texto';
  import {
    borrarPrestatario, devolver, ejemplaresDisponibles, guardarPrestatario, hoy, listarPrestamos, listarPrestatarios,
    prestar, resumenPrestamos, type FilaPrestamo, type FinPrestamo
  } from '../lib/repo/prestamos';

  const tab = $derived(app.ruta.id ?? 'activos');
  const pestanas = [['activos', 'En préstamo'], ['nuevo', 'Nuevo préstamo'], ['historial', 'Historial'], ['personas', 'Personas']];

  const resumen = $derived.by(() => { app.version; return resumenPrestamos(db()); });
  const activos = $derived.by(() => { app.version; return listarPrestamos(db(), { activos: true }); });
  const historial = $derived.by(() => { app.version; return tab === 'historial' ? listarPrestamos(db()) : []; });
  const personas = $derived.by(() => { app.version; return listarPrestatarios(db()); });

  const fmt = (d: string | null) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  const ETQ: Record<string, string> = { prestado: 'Prestado', retrasado: 'Retrasado', devuelto: 'Devuelto', danado: 'Dañado', extraviado: 'Extraviado' };
  const masDias = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

  // ---------- Nuevo préstamo ----------
  let buscaLibro = $state('');
  let ejemplarId = $state<string | null>(null);
  let personaId = $state<string | null>(null);
  let buscaPersona = $state('');
  let nuevaPersona = $state({ nombre: '', telefono: '', correo: '' });
  let fecha = $state(hoy());
  let prevista = $state<string | null>(masDias(30));
  let obs = $state('');
  let ultimoPrestamo = $state<string | null>(null);

  $effect(() => {
    if (tab === 'nuevo' && app.ruta.extra) { ejemplarId = app.ruta.extra; ultimoPrestamo = null; }
  });
  const disponibles = $derived.by(() => { app.version; return tab === 'nuevo' ? ejemplaresDisponibles(db()) : []; });
  const elegido = $derived(disponibles.find((d) => d.ejemplar_id === ejemplarId) ?? null);
  const librosFiltrados = $derived(
    buscaLibro.trim()
      ? disponibles.filter((d) => normalizar([d.titulo, d.autores, d.isbn13].join(' ')).includes(normalizar(buscaLibro))).slice(0, 12)
      : []
  );
  const personasFiltradas = $derived(
    buscaPersona.trim() ? personas.filter((p) => normalizar(p.nombre).includes(normalizar(buscaPersona))).slice(0, 8) : []
  );
  const personaElegida = $derived(personas.find((p) => p.id === personaId) ?? null);

  function registrar(e: SubmitEvent) {
    e.preventDefault();
    if (!ejemplarId) { avisar('Elige el libro que prestas.', 'error'); return; }
    const id = intentar(() => {
      const pid = personaId ?? guardarPrestatario(db(), { nombre: nuevaPersona.nombre, telefono: nuevaPersona.telefono, correo: nuevaPersona.correo, notas: null });
      return prestar(db(), { ejemplarId: ejemplarId!, prestatarioId: pid, fecha, prevista: prevista || null, observaciones: obs });
    }, 'Préstamo registrado.');
    if (id) {
      ultimoPrestamo = id;
      ejemplarId = null; personaId = null; buscaLibro = ''; buscaPersona = ''; obs = '';
      nuevaPersona = { nombre: '', telefono: '', correo: '' };
    }
  }

  // ---------- Devolución ----------
  let devolviendo = $state<string | null>(null);
  let fDev = $state(hoy());
  let resultado = $state<FinPrestamo>('devuelto');
  let obsDev = $state('');
  function confirmarDevolucion(p: FilaPrestamo) {
    if (intentar(() => { devolver(db(), p.id, fDev, resultado, obsDev); return true; },
      resultado === 'devuelto' ? 'Devolución registrada.' : 'Registrado.')) {
      devolviendo = null; obsDev = ''; resultado = 'devuelto';
    }
  }

  // ---------- Personas ----------
  let personaSel = $state<string | null>(null);
  $effect(() => { if (tab === 'personas' && app.ruta.extra) personaSel = app.ruta.extra; });
  let editP = $state({ nombre: '', telefono: '', correo: '', notas: '' });
  $effect(() => {
    const p = personas.find((x) => x.id === personaSel);
    if (p) editP = { nombre: p.nombre, telefono: p.telefono ?? '', correo: p.correo ?? '', notas: p.notas ?? '' };
  });
  const prestamosPersona = $derived.by(() => { app.version; return personaSel ? listarPrestamos(db(), { prestatarioId: personaSel }) : []; });
</script>

{#snippet filaPrestamo(p: FilaPrestamo, conPersona: boolean)}
  <div class="prestamo" class:tarde={p.situacion === 'retrasado'}>
    <div class="info">
      <a href={'#/ficha/' + p.edicion_id}><strong>{p.titulo}</strong></a>
      {#if p.autores}<span class="suave"> · {p.autores}</span>{/if}
      {#if conPersona}<div>Prestado a <a href={'#/prestamos/personas/' + p.prestatario_id}>{p.prestatario}</a>{#if p.telefono}&nbsp;· {p.telefono}{/if}</div>{/if}
      <div class="suave">
        Desde {fmt(p.fecha_prestamo)}
        {#if p.estado === 'prestado'}
          {#if p.fecha_prevista} · devolver el {fmt(p.fecha_prevista)}
            {#if p.dias !== null}({p.dias < 0 ? `hace ${-p.dias} días` : p.dias === 0 ? 'hoy' : `faltan ${p.dias} días`}){/if}
          {/if}
        {:else} · cerrado el {fmt(p.fecha_devolucion)}{/if}
      </div>
      {#if p.observaciones}<div class="suave">{p.observaciones}</div>{/if}
    </div>
    <div class="acciones">
      <span class={'estado ' + p.situacion}>{ETQ[p.situacion]}</span>
      {#if p.estado === 'prestado'}
        <button class="btn peq" onclick={() => { devolviendo = devolviendo === p.id ? null : p.id; fDev = hoy(); }}>Registrar devolución</button>
      {/if}
      <a class="btn peq" href={'#/justificante/' + p.id}>Justificante</a>
    </div>
    {#if devolviendo === p.id}
      <div class="devolucion fila">
        <div><label for={'fd' + p.id}>Fecha</label><input id={'fd' + p.id} type="date" bind:value={fDev} /></div>
        <div>
          <label for={'rs' + p.id}>Cómo vuelve</label>
          <select id={'rs' + p.id} bind:value={resultado}>
            <option value="devuelto">Devuelto en buen estado</option>
            <option value="danado">Devuelto dañado</option>
            <option value="extraviado">Extraviado (no vuelve)</option>
          </select>
        </div>
        <div style="flex:2 1 14rem"><label for={'od' + p.id}>Observaciones</label><input id={'od' + p.id} bind:value={obsDev} /></div>
        <button class="btn primario" style="flex:0 0 auto" onclick={() => confirmarDevolucion(p)}>Confirmar</button>
      </div>
    {/if}
  </div>
{/snippet}

<div class="pila">
  <h1>Préstamos</h1>
  {#if resumen.vencidos}
    <p class="error"><strong>{resumen.vencidos} {resumen.vencidos === 1 ? 'préstamo vencido' : 'préstamos vencidos'}.</strong> Ya pasó la fecha prevista de devolución.</p>
  {/if}
  {#if resumen.proximos}<p class="aviso">{resumen.proximos} {resumen.proximos === 1 ? 'vence' : 'vencen'} en los próximos 7 días.</p>{/if}

  <div class="pestanas" role="tablist">
    {#each pestanas as [t, n]}
      <button role="tab" aria-selected={tab === t} onclick={() => ir('prestamos', t)}>
        {n}{#if t === 'activos' && resumen.activos}&nbsp;({resumen.activos}){/if}
      </button>
    {/each}
  </div>

  {#if tab === 'activos'}
    {#if activos.length}
      <div class="panel lista">{#each activos as p (p.id)}{@render filaPrestamo(p, true)}{/each}</div>
    {:else}
      <p class="suave">No hay ningún libro prestado ahora mismo. <a href="#/prestamos/nuevo">Registrar un préstamo</a></p>
    {/if}

  {:else if tab === 'nuevo'}
    {#if ultimoPrestamo}
      <div class="aviso fila" style="align-items:center">
        <span style="flex:1 1 auto">Préstamo registrado.</span>
        <a class="btn peq" style="flex:0 0 auto" href={'#/justificante/' + ultimoPrestamo}>Imprimir justificante</a>
      </div>
    {/if}
    <form class="pila" onsubmit={registrar}>
      <section class="panel pila">
        <h2>1. Libro</h2>
        {#if elegido}
          <div class="elegido">
            <span><strong>{elegido.titulo}</strong>{#if elegido.autores} · {elegido.autores}{/if}
              <span class="suave">{elegido.total > 1 ? `· ejemplar ${elegido.n} de ${elegido.total}` : ''}{elegido.ubicacion ? ' · ' + elegido.ubicacion : ''}</span></span>
            <button type="button" class="btn peq" onclick={() => (ejemplarId = null)}>Cambiar</button>
          </div>
        {:else}
          <input type="search" bind:value={buscaLibro} placeholder="Escribe título, autor o ISBN" aria-label="Buscar libro disponible" />
          {#each librosFiltrados as d (d.ejemplar_id)}
            <button type="button" class="opcion" onclick={() => { ejemplarId = d.ejemplar_id; buscaLibro = ''; }}>
              <strong>{d.titulo}</strong>{#if d.autores} · {d.autores}{/if}
              <span class="suave">{d.total > 1 ? `· ejemplar ${d.n} de ${d.total}` : ''}{d.ubicacion ? ' · ' + d.ubicacion : ''}</span>
            </button>
          {/each}
          {#if buscaLibro.trim() && !librosFiltrados.length}<p class="suave">Ningún ejemplar disponible coincide. Los prestados no aparecen hasta que se devuelven.</p>{/if}
        {/if}
      </section>

      <section class="panel pila">
        <h2>2. Persona</h2>
        {#if personaElegida}
          <div class="elegido">
            <span><strong>{personaElegida.nombre}</strong>
              <span class="suave">{[personaElegida.telefono, personaElegida.correo].filter(Boolean).join(' · ')}{personaElegida.activos ? ` · ya tiene ${personaElegida.activos} prestado${personaElegida.activos > 1 ? 's' : ''}` : ''}</span></span>
            <button type="button" class="btn peq" onclick={() => (personaId = null)}>Cambiar</button>
          </div>
        {:else}
          {#if personas.length}
            <input type="search" bind:value={buscaPersona} placeholder="Buscar entre las personas a las que ya has prestado" aria-label="Buscar persona" />
            {#each personasFiltradas as p (p.id)}
              <button type="button" class="opcion" onclick={() => { personaId = p.id; buscaPersona = ''; }}>
                <strong>{p.nombre}</strong> <span class="suave">{p.telefono ?? ''} {p.activos ? `· tiene ${p.activos}` : ''}</span>
              </button>
            {/each}
            <p class="suave">O, si es la primera vez, escribe sus datos:</p>
          {/if}
          <div class="fila">
            <div><label for="pn">Nombre</label><input id="pn" bind:value={nuevaPersona.nombre} /></div>
            <div><label for="pt">Teléfono (opcional)</label><input id="pt" type="tel" bind:value={nuevaPersona.telefono} /></div>
            <div><label for="pc">Correo (opcional)</label><input id="pc" type="email" bind:value={nuevaPersona.correo} /></div>
          </div>
        {/if}
      </section>

      <section class="panel pila">
        <h2>3. Fechas</h2>
        <div class="fila">
          <div><label for="fp">Fecha del préstamo</label><input id="fp" type="date" bind:value={fecha} /></div>
          <div>
            <label for="fv">Devolver antes de</label>
            <input id="fv" type="date" bind:value={prevista} />
            <div class="rapidos">
              {#each [[15, '15 días'], [30, '1 mes'], [60, '2 meses']] as [n, t]}<button type="button" class="chip" onclick={() => (prevista = masDias(n as number))}>{t}</button>{/each}
              <button type="button" class="chip" onclick={() => (prevista = null)}>Sin fecha</button>
            </div>
          </div>
        </div>
        <div><label for="ob">Observaciones</label><input id="ob" bind:value={obs} placeholder="p. ej. estado del libro al prestarlo" /></div>
      </section>
      <div><button class="btn primario">Registrar préstamo</button></div>
    </form>

  {:else if tab === 'historial'}
    {#if historial.length}
      <div class="panel lista">{#each historial as p (p.id)}{@render filaPrestamo(p, true)}{/each}</div>
    {:else}<p class="suave">Todavía no hay préstamos registrados.</p>{/if}

  {:else if tab === 'personas'}
    <div class="dos">
      <div class="panel lista-personas">
        {#each personas as p (p.id)}
          <button class:sel={personaSel === p.id} onclick={() => (personaSel = p.id)}>
            <span>{p.nombre}</span>
            <span class="suave">{p.activos ? `${p.activos} en préstamo` : ''}{p.vencidos ? ' · ⚠ vencido' : ''}</span>
          </button>
        {:else}<p class="suave">Aún no hay personas. Se añaden al registrar un préstamo.</p>{/each}
      </div>
      <div>
        {#if personaSel}
          <div class="pila">
            <form class="panel pila" onsubmit={(e) => { e.preventDefault(); intentar(() => guardarPrestatario(db(), { id: personaSel!, ...editP }), 'Guardado.'); }}>
              <div class="fila">
                <div><label for="en">Nombre</label><input id="en" bind:value={editP.nombre} /></div>
                <div><label for="et">Teléfono</label><input id="et" type="tel" bind:value={editP.telefono} /></div>
                <div><label for="ec">Correo</label><input id="ec" type="email" bind:value={editP.correo} /></div>
              </div>
              <div><label for="eo">Notas</label><input id="eo" bind:value={editP.notas} /></div>
              <div class="fila" style="justify-content:flex-start">
                <button class="btn primario" style="flex:0 0 auto">Guardar</button>
                <button type="button" class="btn" style="flex:0 0 auto"
                  onclick={() => confirm('¿Borrar a esta persona? Se conserva el historial de sus préstamos.') && intentar(() => { borrarPrestatario(db(), personaSel!); personaSel = null; }, 'Borrada.')}>Borrar</button>
              </div>
            </form>
            <h3>Sus préstamos</h3>
            {#if prestamosPersona.length}
              <div class="panel lista">{#each prestamosPersona as p (p.id)}{@render filaPrestamo(p, false)}{/each}</div>
            {:else}<p class="suave">Sin préstamos.</p>{/if}
          </div>
        {:else}<p class="suave">Elige una persona para ver qué libros tiene y su historial.</p>{/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .lista { padding: 0 1rem; }
  .prestamo { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.75rem; padding: 0.85rem 0; border-bottom: 1px solid var(--borde); }
  .prestamo:last-child { border-bottom: 0; }
  .prestamo.tarde { box-shadow: inset 4px 0 0 var(--peligro); padding-left: 0.75rem; }
  .info { flex: 1 1 18rem; }
  .acciones { display: flex; gap: 0.4rem; align-items: center; flex-wrap: wrap; }
  .estado { font-size: 0.8rem; font-weight: 600; padding: 0.15rem 0.55rem; border-radius: 999px; background: var(--panel-2); }
  .estado.prestado { background: var(--acento-2); }
  .estado.retrasado { background: var(--peligro); color: #fff; }
  .estado.danado, .estado.extraviado { background: var(--aviso-2); }
  .devolucion { width: 100%; background: var(--panel-2); padding: 0.75rem; border-radius: 8px; }
  .opcion { display: block; width: 100%; text-align: left; border: 1px solid var(--borde); background: var(--panel); border-radius: 8px; padding: 0.6rem 0.75rem; margin-top: 0.35rem; cursor: pointer; }
  .opcion:hover { background: var(--panel-2); }
  .elegido { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; background: var(--acento-2); padding: 0.6rem 0.75rem; border-radius: 8px; }
  .rapidos { display: flex; gap: 0.3rem; flex-wrap: wrap; margin-top: 0.35rem; }
  .rapidos .chip { cursor: pointer; }
  .dos { display: grid; grid-template-columns: minmax(13rem, 20rem) 1fr; gap: 1.25rem; align-items: start; }
  .lista-personas { padding: 0.3rem; }
  .lista-personas button { display: flex; flex-direction: column; align-items: flex-start; width: 100%; text-align: left; border: 0; background: none; padding: 0.55rem 0.6rem; border-radius: 6px; cursor: pointer; }
  .lista-personas button:hover { background: var(--panel-2); }
  .lista-personas button.sel { background: var(--acento-2); font-weight: 600; }
  @media (max-width: 760px) { .dos { grid-template-columns: 1fr; } }
</style>
