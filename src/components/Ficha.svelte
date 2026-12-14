<script lang="ts">
  import { app, avisar, db, intentar, ir } from '../lib/app.svelte';
  import {
    NOMBRE_FUNCION, borrarEdicion, borrarEjemplar, cargarFicha, ejemplarVacio, historialDe, listarEjemplares, type DatosEjemplar
  } from '../lib/repo/fichas';
  import { listaPlanaMaterias, rutaUbicacion } from '../lib/repo/registros';
  import { archivosDe, eliminarArchivo, guardarDocumento, guardarImagen, urlArchivo } from '../lib/repo/archivos';
  import Portada from './Portada.svelte';
  import { completarUna } from '../lib/metadata/completar';
  import { ETIQUETA_DISPONIBILIDAD, guardarLectura, leerLectura, listarPrestamos, marcarDisponible, type Lectura } from '../lib/repo/prestamos';
  import EjemplarForm from './EjemplarForm.svelte';

  let { edicionId }: { edicionId: string } = $props();

  const ficha = $derived.by(() => { app.version; try { return cargarFicha(db(), edicionId); } catch { return null; } });
  const ejemplares = $derived.by(() => { app.version; return listarEjemplares(db(), edicionId); });
  const archivos = $derived.by(() => { app.version; return archivosDe(db(), edicionId); });
  const historial = $derived.by(() => { app.version; return historialDe(db(), edicionId); });
  const materias = $derived.by(() => {
    app.version;
    const todas = new Map(listaPlanaMaterias(db()).map((m) => [m.id, m.ruta]));
    return (ficha?.materias ?? []).map((m) => ({ ...m, ruta: todas.get(m.id) ?? '' }));
  });
  const personaId = (nombre: string) => db().value<string>(`SELECT id FROM persona WHERE nombre = ? AND borrado = 0`, [nombre]);

  let editando = $state<DatosEjemplar | null>(app.ruta.extra === 'nuevo-ejemplar' ? ejemplarVacio() : null);
  const portada = $derived(archivos.find((a) => a.clase === 'portada')?.id ?? null);
  const contra = $derived(archivos.find((a) => a.clase === 'contraportada')?.id ?? null);
  const documentos = $derived(archivos.filter((a) => a.clase === 'documento'));

  function editarEjemplar(e: Record<string, unknown>) {
    editando = {
      id: e.id as string, ubicacion_id: e.ubicacion_id as string | null, ubicacion_detalle: e.ubicacion_detalle as string | null,
      codigo_barras: e.codigo_barras as string | null, conservacion: e.conservacion as string | null,
      notas_privadas: e.notas_privadas as string | null, adq_fecha: e.adq_fecha as string | null,
      adq_procedencia: e.adq_procedencia as string | null, adq_precio: e.adq_precio as number | null
    };
  }

  function quitarEjemplar(id: string) {
    if (ejemplares.length === 1 && !confirm('Es el único ejemplar. ¿Quitarlo igualmente? La ficha bibliográfica se conserva.')) return;
    if (ejemplares.length > 1 && !confirm('¿Dar de baja este ejemplar?')) return;
    intentar(() => borrarEjemplar(db(), id), 'Ejemplar dado de baja.');
  }

  function borrarFicha() {
    if (!confirm('¿Borrar esta ficha y sus ejemplares? Podrás recuperarla desde una copia de seguridad.')) return;
    if (intentar(() => { borrarEdicion(db(), edicionId); return true; }, 'Ficha borrada.')) ir('catalogo');
  }

  async function subirImagen(clase: 'portada' | 'contraportada', f: File | undefined) {
    if (!f) return;
    try { await guardarImagen(db(), edicionId, clase, f, f.name); avisar('Imagen guardada.'); }
    catch (e) { avisar((e as Error).message, 'error'); }
  }
  async function subirDocumento(f: File | undefined) {
    if (!f) return;
    try { await guardarDocumento(db(), edicionId, f); avisar('Documento adjuntado.'); }
    catch (e) { avisar((e as Error).message, 'error'); }
  }
  async function abrirDocumento(id: string) {
    const u = await urlArchivo(id);
    if (u) window.open(u, '_blank');
  }

  const prestamosActivos = $derived.by(() => { app.version; return listarPrestamos(db(), { activos: true, edicionId }); });
  const prestamoDe = (ejId: string) => prestamosActivos.find((p) => p.ejemplar_id === ejId);
  const fmtF = (d: string | null) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('es-ES') : '');

  let lectura = $state<Lectura | null>(null);
  $effect(() => { if (ficha?.obraId && !lectura) lectura = leerLectura(db(), ficha.obraId); });
  function guardarLec() {
    if (ficha?.obraId && lectura) intentar(() => guardarLectura(db(), ficha!.obraId!, $state.snapshot(lectura) as Lectura), 'Guardado.');
  }

  let completando = $state(false);
  async function completar() {
    completando = true;
    const r = await completarUna(db(), edicionId);
    completando = false;
    if (r.error) avisar('No se pudo completar: ' + r.error, 'error');
    else if (!r.campos.length && !r.portada) avisar('Las fuentes no tienen datos nuevos para esta ficha.');
    else avisar('Añadido: ' + [...r.campos, r.portada ? 'portada' : ''].filter(Boolean).join(', ') + '.');
  }

  const dato = (v: unknown) => v !== null && v !== undefined && v !== '';
</script>

{#if !ficha}
  <p>Esta ficha no existe o ha sido borrada. <a href="#/catalogo">Volver al catálogo</a></p>
{:else}
  {@const e = ficha.edicion}
  <div class="pila">
    <div class="cab">
      <div class="img">
        <Portada id={portada} titulo={e.titulo} />
        <label class="btn peq subir">Portada<input type="file" accept="image/*" capture="environment" class="sr" onchange={(ev) => subirImagen('portada', ev.currentTarget.files?.[0])} /></label>
      </div>
      <div class="titulos">
        <h1>{e.titulo}</h1>
        {#if e.subtitulo}<p class="subt">{e.subtitulo}</p>{/if}
        <p>
          {#each ficha.responsables as r, i}
            {@const pid = personaId(r.nombre)}
            {#if i > 0}; {/if}<a href={'#/registros/personas/' + pid}>{r.nombre}</a>{#if r.funcion !== 'autor'} <span class="suave">({NOMBRE_FUNCION[r.funcion].toLowerCase()})</span>{/if}
          {/each}
        </p>
        <p class="suave">{[ficha.editorial, e.lugar_publicacion, e.anio_publicacion].filter(dato).join(' · ')}</p>
        {#if e.pendiente_completar}<p><span class="chip">Pendiente de completar</span></p>{/if}
        <div class="fila" style="justify-content:flex-start">
          <a class="btn primario" href={'#/editar/' + edicionId} style="flex:0 0 auto">Editar ficha</a>
          {#if e.isbn13}<button class="btn" style="flex:0 0 auto" disabled={completando} onclick={completar}>{completando ? 'Buscando…' : 'Completar desde catálogos'}</button>{/if}
          <button class="btn peligro" style="flex:0 0 auto" onclick={borrarFicha}>Borrar</button>
        </div>
      </div>
    </div>

    <section class="panel">
      <h2>Datos bibliográficos</h2>
      <dl>
        {#each [
          ['ISBN-13', e.isbn13], ['ISBN-10', e.isbn10], ['Título original', ficha.obra.titulo_original],
          ['Idioma original', ficha.obra.idioma_original], ['Edición', e.numero_edicion], ['Año de esta edición', e.anio_edicion],
          ['País', e.pais], ['Idioma', e.idioma], ['Páginas', e.paginas], ['Formato', e.formato], ['Encuadernación', e.encuadernacion],
          ['CDU', e.cdu], ['Dewey', e.dewey], ['Código propio', e.codigo_propio], ['Género', ficha.obra.genero]
        ] as [k, v]}
          {#if dato(v)}<dt>{k}</dt><dd>{v}</dd>{/if}
        {/each}
        {#if ficha.colecciones.length}
          <dt>Colección</dt>
          <dd>{#each ficha.colecciones as c, i}{#if i > 0}; {/if}{c.titulo}{#if c.numero}, n.º {c.numero}{/if}{#if c.volumen}, vol. {c.volumen}{/if}{/each}</dd>
        {/if}
      </dl>
      {#if Object.keys(ficha.fuentes).length}
        <p class="suave">Datos tomados de: {[...new Set(Object.values(ficha.fuentes))].join(', ')} (revisados al guardar).</p>
      {/if}
    </section>

    {#if materias.length || ficha.palabrasClave.length || ficha.etiquetas.length}
      <section class="panel pila">
        <h2>Clasificación</h2>
        {#if materias.length}<div>{#each materias as m}<span class="chip" style="margin:0 0.3rem 0.3rem 0">{m.principal ? '★ ' : ''}{m.ruta}</span>{/each}</div>{/if}
        {#if ficha.palabrasClave.length}<p><span class="suave">Palabras clave:</span> {ficha.palabrasClave.join(' · ')}</p>{/if}
        {#if ficha.etiquetas.length}<p><span class="suave">Etiquetas:</span> {ficha.etiquetas.join(' · ')}</p>{/if}
      </section>
    {/if}

    {#each [['Sinopsis', e.sinopsis], ['Resumen', ficha.obra.resumen], ['Índice', e.indice], ['Observaciones', e.observaciones]] as [t, v]}
      {#if dato(v)}<section class="panel"><h2>{t}</h2><p class="texto">{v}</p></section>{/if}
    {/each}

    {#if lectura}
      <section class="panel pila">
        <h2>Mi lectura</h2>
        <div class="fila">
          <div>
            <label for="le">Estado</label>
            <select id="le" bind:value={lectura.estado} onchange={guardarLec}>
              <option value="pendiente">Pendiente de leer</option><option value="leyendo">Leyendo</option><option value="leido">Leído</option>
              <option value="consulta">De consulta</option><option value="abandonado">Abandonado</option>
            </select>
          </div>
          <div>
            <span class="lbl">Valoración</span>
            <div class="estrellas" role="radiogroup" aria-label="Valoración">
              {#each [1, 2, 3, 4, 5] as n}
                <button type="button" role="radio" aria-checked={lectura.valoracion === n} aria-label={n + ' de 5'} class:on={(lectura.valoracion ?? 0) >= n}
                  onclick={() => { lectura!.valoracion = lectura!.valoracion === n ? null : n; guardarLec(); }}>★</button>
              {/each}
            </div>
          </div>
          <label class="check"><input type="checkbox" bind:checked={lectura.favorito} onchange={guardarLec} /> Favorito</label>
        </div>
        <div><label for="lr">Reseña personal</label><textarea id="lr" bind:value={lectura.resena} onblur={guardarLec}></textarea></div>
      </section>
    {/if}

    <section class="panel pila">
      <div class="fila" style="align-items:center">
        <h2 style="flex:1 1 auto; margin:0">Ejemplares ({ejemplares.length})</h2>
        <button class="btn peq" style="flex:0 0 auto" onclick={() => (editando = ejemplarVacio())}>+ Añadir ejemplar</button>
      </div>
      {#if editando}
        {#key editando}<EjemplarForm {edicionId} inicial={editando} cerrar={() => (editando = null)} />{/key}
      {/if}
      {#each ejemplares as x, i}
        <div class="ejemplar">
          <div>
            <strong>Ejemplar {i + 1}</strong>
            {#if x.disponibilidad !== 'disponible'}<span class="chip" class:vencido={prestamoDe(x.id as string)?.situacion === 'retrasado'}>{ETIQUETA_DISPONIBILIDAD[x.disponibilidad as string]}{prestamoDe(x.id as string)?.situacion === 'retrasado' ? ' · vencido' : ''}</span>{/if}
            {#if prestamoDe(x.id as string)}
              {@const pr = prestamoDe(x.id as string)!}
              <div>Prestado a <a href={'#/prestamos/personas/' + pr.prestatario_id}>{pr.prestatario}</a> desde el {fmtF(pr.fecha_prestamo)}{pr.fecha_prevista ? ', hasta el ' + fmtF(pr.fecha_prevista) : ''}</div>
            {/if}
            <div>{x.ubicacion_id ? rutaUbicacion(db(), x.ubicacion_id as string) : 'Sin ubicar'}{x.ubicacion_detalle ? ' — ' + x.ubicacion_detalle : ''}</div>
            <div class="suave">
              {[x.conservacion, x.adq_fecha && 'adquirido ' + x.adq_fecha, x.adq_procedencia, x.adq_precio != null && Number(x.adq_precio).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })].filter(Boolean).join(' · ')}
            </div>
            {#if x.notas_privadas}<div class="suave">Nota: {x.notas_privadas}</div>{/if}
          </div>
          <div class="acciones">
            {#if x.disponibilidad === 'disponible'}<a class="btn peq" href={'#/prestamos/nuevo/' + x.id}>Prestar</a>{/if}
            {#if x.disponibilidad === 'prestado'}<a class="btn peq" href="#/prestamos/activos">Devolución</a>{/if}
            {#if x.disponibilidad === 'danado' || x.disponibilidad === 'extraviado'}<button class="btn peq" onclick={() => intentar(() => marcarDisponible(db(), x.id as string), 'Vuelve a estar disponible.')}>Marcar disponible</button>{/if}
            <button class="btn peq" onclick={() => editarEjemplar(x)}>Editar</button>
            <button class="btn peq" onclick={() => quitarEjemplar(x.id as string)}>Dar de baja</button>
          </div>
        </div>
      {/each}
    </section>

    <section class="panel pila">
      <h2>Imágenes y documentos</h2>
      <div class="fila" style="justify-content:flex-start">
        {#if contra}<div style="flex:0 0 8rem"><Portada id={contra} titulo="Contraportada" /></div>{/if}
        <label class="btn peq" style="flex:0 0 auto">{contra ? 'Cambiar' : 'Añadir'} contraportada<input type="file" accept="image/*" capture="environment" class="sr" onchange={(ev) => subirImagen('contraportada', ev.currentTarget.files?.[0])} /></label>
        <label class="btn peq" style="flex:0 0 auto">Adjuntar PDF u otro documento<input type="file" class="sr" onchange={(ev) => subirDocumento(ev.currentTarget.files?.[0])} /></label>
      </div>
      {#each documentos as d}
        <div class="fila" style="align-items:center">
          <button class="btn peq" style="flex:1 1 auto; justify-content:flex-start" onclick={() => abrirDocumento(d.id)}>{d.nombre} <span class="suave">({Math.round(d.bytes / 1024)} KB)</span></button>
          <button class="btn peq" style="flex:0 0 auto" onclick={() => confirm('¿Quitar este documento?') && eliminarArchivo(db(), d.id)}>Quitar</button>
        </div>
      {/each}
    </section>

    {#if historial.length}
      <details class="panel">
        <summary><strong>Historial de modificaciones</strong> ({historial.length})</summary>
        <table class="tabla">
          <thead><tr><th>Fecha</th><th>Campo</th><th>Antes</th><th>Después</th></tr></thead>
          <tbody>
            {#each historial as h}
              <tr><td>{new Date(h.fecha as string).toLocaleString('es-ES')}</td><td>{h.campo}</td><td>{h.antes ?? ''}</td><td>{h.despues ?? ''}</td></tr>
            {/each}
          </tbody>
        </table>
      </details>
    {/if}
  </div>
{/if}

<style>
  .cab { display: grid; grid-template-columns: 10rem 1fr; gap: 1.25rem; align-items: start; }
  .img { display: flex; flex-direction: column; gap: 0.5rem; }
  .subir { justify-content: center; }
  .titulos h1 { font-size: 1.8rem; margin-bottom: 0.2rem; }
  .subt { font-family: var(--fuente); font-size: 1.15rem; color: var(--texto-2); margin: 0 0 0.6rem; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.35rem 1rem; margin: 0; }
  dt { color: var(--texto-2); font-size: 0.9rem; }
  dd { margin: 0; }
  .texto { white-space: pre-wrap; margin: 0; }
  .ejemplar { display: flex; justify-content: space-between; gap: 1rem; padding: 0.75rem 0; border-top: 1px solid var(--borde); flex-wrap: wrap; }
  .acciones { display: flex; gap: 0.4rem; align-items: start; }
  details summary { cursor: pointer; }
  .chip.vencido { background: var(--peligro); color: #fff; }
  .lbl { display: block; font-size: 0.85rem; color: var(--texto-2); margin-bottom: 0.2em; }
  .estrellas button { border: 0; background: none; font-size: 1.6rem; cursor: pointer; color: var(--borde); padding: 0 0.1rem; }
  .estrellas button.on { color: var(--aviso); }
  .check { display: flex; gap: 0.45rem; align-items: center; color: var(--texto); margin: 0; }
  .check input { width: auto; }
  @media (max-width: 760px) { .cab { grid-template-columns: 7rem 1fr; gap: 0.9rem; } .titulos h1 { font-size: 1.35rem; } }
</style>
