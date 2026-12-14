<script lang="ts">
  import { app, db, ir } from '../lib/app.svelte';
  import { consultar, filtrosVacios, hayFiltros, opcionesConsulta, type Filtros } from '../lib/repo/consulta';
  import { listaPlanaMaterias } from '../lib/repo/registros';
  import { ubicacionesPlanas } from '../lib/listas';
  import { aCsv } from '../lib/importar/csv';

  let f = $state<Filtros>(filtrosVacios());
  let orden = $state<'titulo' | 'autor' | 'anio' | 'editorial'>('titulo');

  const op = $derived.by(() => { app.version; return opcionesConsulta(db()); });
  const materias = $derived.by(() => { app.version; return listaPlanaMaterias(db()); });
  const ubicaciones = $derived.by(() => { app.version; return ubicacionesPlanas(db()); });
  const activa = $derived(hayFiltros(f));

  const resultados = $derived.by(() => {
    app.version;
    if (!activa) return [];
    const r = consultar(db(), $state.snapshot(f) as Filtros);
    const cmp = (a: string | number | null, b: string | number | null) =>
      a == null || a === '' ? 1 : b == null || b === '' ? -1 : typeof a === 'number' ? a - (b as number) : String(a).localeCompare(String(b), 'es');
    if (orden === 'autor') r.sort((a, b) => cmp(a.autores, b.autores));
    if (orden === 'anio') r.sort((a, b) => cmp(a.anio_publicacion, b.anio_publicacion));
    if (orden === 'editorial') r.sort((a, b) => cmp(a.editorial, b.editorial));
    return r;
  });

  function rapido(cambios: Partial<Filtros>) {
    f = { ...filtrosVacios(), ...cambios };
  }

  function exportar() {
    const filas = [['Título', 'Subtítulo', 'Autores', 'Editorial', 'Año', 'Idioma', 'ISBN', 'Ejemplares'],
      ...resultados.map((r) => [r.titulo, r.subtitulo ?? '', r.autores, r.editorial ?? '', String(r.anio_publicacion ?? ''), r.idioma ?? '', r.isbn13 ?? '', String(r.ejemplares)])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([aCsv(filas)], { type: 'text/csv;charset=utf-8' }));
    a.download = `consulta-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }
</script>

<div class="pila">
  <h1>Consulta</h1>

  <div class="rapidos">
    <span class="suave">Consultas rápidas:</span>
    <button class="chip" onclick={() => rapido({ lectura: 'pendiente' })}>Pendientes de leer</button>
    <button class="chip" onclick={() => rapido({ lectura: 'leido' })}>Leídos</button>
    <button class="chip" onclick={() => rapido({ prestamo: 'prestados' })}>Prestados</button>
    <button class="chip" onclick={() => rapido({ prestamo: 'vencidos' })}>Préstamos vencidos</button>
    <button class="chip" onclick={() => rapido({ pendientes: true })}>Fichas por completar</button>
    <button class="chip" onclick={() => rapido({ sinIsbn: true })}>Sin ISBN</button>
  </div>

  <section class="panel pila">
    <div>
      <label for="q">Palabras (en cualquier campo)</label>
      <input id="q" type="search" bind:value={f.texto} placeholder="p. ej. bioética final vida" />
    </div>
    <div class="fila">
      <div>
        <label for="fa">Autor o colaborador</label>
        <select id="fa" bind:value={f.autor}><option value={null}>Todos</option>{#each op.autores as a}<option value={a.id}>{a.nombre}</option>{/each}</select>
      </div>
      <div>
        <label for="fe">Editorial</label>
        <select id="fe" bind:value={f.editorial}><option value={null}>Todas</option>{#each op.editoriales as a}<option value={a.id}>{a.nombre}</option>{/each}</select>
      </div>
      <div>
        <label for="fc">Colección</label>
        <select id="fc" bind:value={f.coleccion}><option value={null}>Todas</option>{#each op.colecciones as a}<option value={a.id}>{a.nombre}</option>{/each}</select>
      </div>
    </div>
    <div class="fila">
      <div>
        <label for="fm">Área, materia o tema</label>
        <select id="fm" bind:value={f.materia}>
          <option value={null}>Todas</option>
          {#each materias as m}<option value={m.id}>{'  '.repeat(m.nivel) + (m.nivel ? '› ' : '') + m.nombre}</option>{/each}
        </select>
      </div>
      <div>
        <label for="fu">Ubicación</label>
        <select id="fu" bind:value={f.ubicacion}><option value={null}>Todas</option>{#each ubicaciones as u}<option value={u.id}>{u.ruta}</option>{/each}</select>
      </div>
      <div>
        <label for="fi">Idioma</label>
        <select id="fi" bind:value={f.idioma}><option value={null}>Todos</option>{#each op.idiomas as i}<option>{i}</option>{/each}</select>
      </div>
    </div>
    <div class="fila">
      <div><label for="fd">Publicado desde (año)</label><input id="fd" type="number" min="1400" max="2100" bind:value={f.desde} /></div>
      <div><label for="fh">hasta (año)</label><input id="fh" type="number" min="1400" max="2100" bind:value={f.hasta} /></div>
      <div>
        <label for="fl">Lectura</label>
        <select id="fl" bind:value={f.lectura}>
          <option value={null}>Cualquiera</option><option value="pendiente">Pendiente de leer</option><option value="leyendo">Leyendo</option>
          <option value="leido">Leído</option><option value="consulta">De consulta</option><option value="abandonado">Abandonado</option>
        </select>
      </div>
      <div>
        <label for="fp">Préstamo</label>
        <select id="fp" bind:value={f.prestamo}>
          <option value={null}>Cualquiera</option><option value="disponibles">Con ejemplar disponible</option>
          <option value="prestados">Prestados</option><option value="vencidos">Préstamo vencido</option>
        </select>
      </div>
      <div>
        <label for="ft">Palabra clave o etiqueta</label>
        <select id="ft" bind:value={f.termino}><option value={null}>Cualquiera</option>{#each op.terminos as t}<option value={t.id}>{t.nombre}{t.clase === 'etiqueta' ? ' (etiqueta)' : ''}</option>{/each}</select>
      </div>
    </div>
    <div class="fila" style="justify-content:flex-start; align-items:center">
      <label class="check"><input type="checkbox" bind:checked={f.pendientes} /> Solo pendientes de completar</label>
      <label class="check"><input type="checkbox" bind:checked={f.sinIsbn} /> Solo sin ISBN</label>
      {#if activa}<button class="btn peq" style="flex:0 0 auto" onclick={() => (f = filtrosVacios())}>Quitar filtros</button>{/if}
    </div>
  </section>

  {#if activa}
    <div class="fila" style="align-items:center">
      <p style="flex:1 1 auto; margin:0"><strong>{resultados.length}</strong> {resultados.length === 1 ? 'libro' : 'libros'}</p>
      <div style="flex:0 0 12rem">
        <label class="sr" for="ord">Ordenar</label>
        <select id="ord" bind:value={orden}>
          <option value="titulo">Por título</option><option value="autor">Por autor</option>
          <option value="anio">Por año</option><option value="editorial">Por editorial</option>
        </select>
      </div>
      {#if resultados.length}<button class="btn peq" style="flex:0 0 auto" onclick={exportar}>Exportar a CSV</button>{/if}
    </div>
    {#if resultados.length}
      <div class="panel" style="padding:0; overflow-x:auto">
        <table class="tabla">
          <thead><tr><th>Título</th><th>Autores</th><th>Editorial</th><th>Año</th><th>Ej.</th></tr></thead>
          <tbody>
            {#each resultados as r (r.id)}
              <tr class="clic" onclick={() => ir('ficha', r.id)}>
                <td><a href={'#/ficha/' + r.id} onclick={(e) => e.stopPropagation()}>{r.titulo}</a>{#if r.subtitulo}<div class="suave">{r.subtitulo}</div>{/if}</td>
                <td>{r.autores}</td><td>{r.editorial ?? ''}</td><td>{r.anio_publicacion ?? ''}</td><td>{r.ejemplares}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}<p class="suave">Ningún libro cumple todas las condiciones.</p>{/if}
  {:else}
    <p class="suave">Elige uno o varios criterios: se combinan entre sí (por ejemplo, Teología + publicados entre 1960 y 1990 + pendientes de leer).</p>
  {/if}
</div>

<style>
  .rapidos { display: flex; gap: 0.35rem; flex-wrap: wrap; align-items: center; }
  .rapidos .chip { cursor: pointer; }
  .check { display: flex; gap: 0.45rem; align-items: center; color: var(--texto); font-size: 0.95rem; margin: 0; flex: 0 0 auto; }
  .check input { width: auto; }
</style>
