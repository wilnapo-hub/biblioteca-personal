<script lang="ts">
  import { avisar, db, ir } from '../lib/app.svelte';
  import { aplicarCampo, borrador } from '../lib/borrador.svelte';
  import { analizar } from '../lib/domain/isbn';
  import type { Campos } from '../lib/metadata/fuentes';
  import {
    FUNCIONES, NOMBRE_FUNCION, buscarDuplicados, cargarFicha, ejemplarVacio, fichaVacia, guardarFicha, type Ficha
  } from '../lib/repo/fichas';
  import { listaPlanaMaterias } from '../lib/repo/registros';
  import { descargarImagen, guardarImagen } from '../lib/repo/archivos';
  import {
    CONSERVACION, ENCUADERNACIONES, FORMATOS, nombresColecciones, nombresEditoriales, nombresPersonas, terminosUsados, ubicacionesPlanas
  } from '../lib/listas';
  import Alternativas from './Alternativas.svelte';

  let { edicionId = null }: { edicionId?: string | null } = $props();

  const nueva = !edicionId;
  const inicial: Ficha = edicionId ? cargarFicha(db(), edicionId) : (borrador.ficha ?? fichaVacia());
  const candidatos = nueva ? borrador.candidatos : [];
  const erroresFuentes = nueva ? borrador.errores : [];

  let f = $state<Ficha>(structuredClone($state.snapshot(inicial) as Ficha));
  let ej = $state(ejemplarVacio());
  let guardando = $state(false);
  let error = $state('');
  let confirmarDuplicado = $state(false);
  let parecidos = $state<{ edicionId: string; titulo: string; autores: string; anio: number | null }[]>([]);

  // Portada: de una fuente, o una foto
  const portadasFuente = candidatos.filter((c) => c.campos.portadaUrl).map((c) => ({ url: c.campos.portadaUrl!, fuente: c.fuente }));
  let portadaElegida = $state<string | null>(portadasFuente[0]?.url ?? null);
  let fotoPortada = $state<File | null>(null);
  let fotoContra = $state<File | null>(null);

  const personas = nombresPersonas(db());
  const editoriales = nombresEditoriales(db());
  const colecciones = nombresColecciones(db());
  const materias = listaPlanaMaterias(db());
  const ubicaciones = ubicacionesPlanas(db());
  const clavesUsadas = terminosUsados(db(), 'palabra_clave');
  const etiquetasUsadas = terminosUsados(db(), 'etiqueta');
  const sugerenciasMaterias = [...new Set(candidatos.flatMap((c) => c.campos.materias ?? []))];

  let filtroMateria = $state('');
  const materiasVisibles = $derived(
    filtroMateria.trim() ? materias.filter((m) => m.ruta.toLowerCase().includes(filtroMateria.toLowerCase())) : materias
  );
  const marcada = (id: string) => f.materias.some((m) => m.id === id);
  function alternarMateria(id: string) {
    if (marcada(id)) f.materias = f.materias.filter((m) => m.id !== id);
    else f.materias.push({ id, principal: f.materias.length === 0 });
  }
  function hacerPrincipal(id: string) {
    for (const m of f.materias) m.principal = m.id === id;
  }

  let nuevaClave = $state(''), nuevaEtiqueta = $state('');
  function anadirTermino(lista: string[], texto: string) {
    const t = texto.trim();
    if (t && !lista.some((x) => x.toLowerCase() === t.toLowerCase())) lista.push(t);
  }

  function elegir(campo: keyof Campos) {
    return (valor: unknown, fuente: string) => aplicarCampo(f, campo, valor, fuente);
  }

  function completarIsbn() {
    const v = f.edicion.isbn13 || f.edicion.isbn10;
    if (!v) return;
    const i = analizar(v);
    if (i.valido) { f.edicion.isbn13 = i.isbn13; f.edicion.isbn10 = i.isbn10; }
  }
  const isbnInvalido = $derived(!!(f.edicion.isbn13 || f.edicion.isbn10) && !analizar(f.edicion.isbn13 || f.edicion.isbn10 || '').valido);

  async function guardar(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    if (!f.edicion.titulo.trim()) { error = 'Falta el título.'; return; }
    if (isbnInvalido) { error = 'El ISBN no es válido. Corrígelo o déjalo en blanco.'; return; }
    if (!confirmarDuplicado) {
      const d = buscarDuplicados(db(), f.edicion.isbn13 || f.edicion.isbn10, f.edicion.titulo,
        f.responsables.filter((r) => r.funcion === 'autor' || r.funcion === 'coautor').map((r) => r.nombre), edicionId ?? undefined);
      if (d.porIsbn) { error = `Ya existe una ficha con este ISBN: «${d.porIsbn.titulo}». Añade allí un ejemplar.`; return; }
      if (d.parecidos.length) { parecidos = d.parecidos; confirmarDuplicado = true; return; }
    }
    guardando = true;
    try {
      const datos = $state.snapshot(f) as Ficha;
      if (!datos.obra.titulo || nueva) datos.obra.titulo = datos.edicion.titulo;
      const { edicionId: id } = guardarFicha(db(), datos, nueva ? ($state.snapshot(ej) as typeof ej) : null);
      // Imágenes (fuera de la transacción: son asíncronas)
      if (fotoPortada) await guardarImagen(db(), id, 'portada', fotoPortada, fotoPortada.name);
      else if (nueva && portadaElegida) {
        const b = await descargarImagen(portadaElegida);
        if (b) await guardarImagen(db(), id, 'portada', b);
        else avisar('La fuente no permitió descargar la portada; puedes fotografiarla desde la ficha.', 'error');
      }
      if (fotoContra) await guardarImagen(db(), id, 'contraportada', fotoContra, fotoContra.name);
      borrador.ficha = null;
      borrador.candidatos = [];
      avisar(nueva ? 'Libro guardado.' : 'Cambios guardados.');
      ir('ficha', id);
    } catch (e) {
      error = (e as Error).message;
    } finally {
      guardando = false;
    }
  }
</script>

<form class="pila" onsubmit={guardar}>
  <div class="fila" style="align-items:center">
    <h1 style="flex:1 1 auto; margin:0">{nueva ? 'Nueva ficha' : 'Editar ficha'}</h1>
    <button type="button" class="btn" style="flex:0 0 auto" onclick={() => history.back()}>Cancelar</button>
    <button class="btn primario" style="flex:0 0 auto" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
  </div>

  {#if nueva && (candidatos.length || erroresFuentes.length)}
    <div class="panel">
      <h2>Fuentes consultadas</h2>
      {#if candidatos.length}
        <p>Datos encontrados en: <strong>{[...new Set(candidatos.map((c) => c.fuente))].join(', ')}</strong>.
          Revísalos antes de guardar. Donde las fuentes no coinciden, verás «Otra fuente dice».</p>
      {:else}
        <p>No se encontraron datos. Completa la ficha a mano; queda marcada como pendiente de completar.</p>
      {/if}
      {#each erroresFuentes as e}<p class="suave">{e.fuente}: {e.mensaje}.</p>{/each}
    </div>
  {:else if nueva}
    <p class="suave">Ficha manual. Los campos vacíos se quedan vacíos: no se rellena nada por suposición.</p>
  {/if}

  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if confirmarDuplicado && parecidos.length}
    <div class="aviso">
      <p><strong>Posible duplicado.</strong> Ya hay {parecidos.length === 1 ? 'una ficha' : 'fichas'} con el mismo título y autor:</p>
      <ul>{#each parecidos as p}<li><a href={'#/ficha/' + p.edicionId} target="_blank">{p.titulo}</a> — {p.autores} {p.anio ?? ''}</li>{/each}</ul>
      <p>Si es otra edición, pulsa <strong>Guardar</strong> de nuevo. Si es el mismo libro, añade un ejemplar en esa ficha.</p>
    </div>
  {/if}

  <section class="panel pila">
    <h2>Identificación</h2>
    <div class="fila">
      <div>
        <label for="i13">ISBN-13</label>
        <input id="i13" inputmode="numeric" bind:value={f.edicion.isbn13} onblur={completarIsbn} aria-invalid={isbnInvalido} />
      </div>
      <div><label for="i10">ISBN-10</label><input id="i10" bind:value={f.edicion.isbn10} onblur={completarIsbn} /></div>
    </div>
    {#if isbnInvalido}<p class="error">El ISBN no supera la comprobación del dígito de control.</p>{/if}
    <div>
      <label for="tit">Título *</label>
      <input id="tit" required bind:value={f.edicion.titulo} />
      <Alternativas {candidatos} campo="titulo" actual={f.edicion.titulo} elegir={elegir('titulo')} />
    </div>
    <div>
      <label for="sub">Subtítulo</label>
      <input id="sub" bind:value={f.edicion.subtitulo} />
      <Alternativas {candidatos} campo="subtitulo" actual={f.edicion.subtitulo} elegir={elegir('subtitulo')} />
    </div>
    <div class="fila">
      <div><label for="tor">Título original</label><input id="tor" bind:value={f.obra.titulo_original} /></div>
      <div><label for="ior">Idioma original</label><input id="ior" bind:value={f.obra.idioma_original} /></div>
    </div>
    <div class="fila">
      <div><label for="ned">Número de edición</label><input id="ned" bind:value={f.edicion.numero_edicion} placeholder="p. ej. 3.ª" /></div>
      <div>
        <label for="apu">Año de publicación</label>
        <input id="apu" type="number" min="1400" max="2100" bind:value={f.edicion.anio_publicacion} />
        <Alternativas {candidatos} campo="anio" actual={f.edicion.anio_publicacion} elegir={elegir('anio')} />
      </div>
      <div><label for="aed">Año de esta edición / reimpresión</label><input id="aed" type="number" min="1400" max="2100" bind:value={f.edicion.anio_edicion} /></div>
    </div>
  </section>

  <section class="panel pila">
    <h2>Autoría y responsabilidad</h2>
    <datalist id="dl-personas">{#each personas as p}<option value={p}></option>{/each}</datalist>
    {#each f.responsables as r, i}
      <div class="fila">
        <div style="flex: 3 1 14rem">
          <label for={'rn' + i}>Nombre (Apellidos, Nombre)</label>
          <input id={'rn' + i} list="dl-personas" bind:value={r.nombre} />
        </div>
        <div>
          <label for={'rf' + i}>Función</label>
          <select id={'rf' + i} bind:value={r.funcion}>
            {#each FUNCIONES as fn}<option value={fn}>{NOMBRE_FUNCION[fn]}</option>{/each}
          </select>
        </div>
        <button type="button" class="btn peq" style="flex:0 0 auto" onclick={() => f.responsables.splice(i, 1)} aria-label="Quitar">Quitar</button>
      </div>
    {/each}
    <div><button type="button" class="btn peq" onclick={() => f.responsables.push({ nombre: '', funcion: f.responsables.length ? 'coautor' : 'autor' })}>+ Añadir persona</button></div>
    <Alternativas {candidatos} campo="autores" actual={f.responsables.filter((r) => r.funcion === 'autor').map((r) => r.nombre)} elegir={elegir('autores')} />
    <p class="suave">Si la persona ya está registrada, elígela de la lista para no duplicarla. Los nombres se guardan como «Apellidos, Nombre».</p>
  </section>

  <section class="panel pila">
    <h2>Datos editoriales</h2>
    <datalist id="dl-editoriales">{#each editoriales as e}<option value={e}></option>{/each}</datalist>
    <datalist id="dl-colecciones">{#each colecciones as c}<option value={c}></option>{/each}</datalist>
    <div class="fila">
      <div>
        <label for="edi">Editorial</label>
        <input id="edi" list="dl-editoriales" bind:value={f.editorial} />
        <Alternativas {candidatos} campo="editorial" actual={f.editorial} elegir={elegir('editorial')} />
      </div>
      <div>
        <label for="lug">Lugar de publicación</label>
        <input id="lug" bind:value={f.edicion.lugar_publicacion} />
        <Alternativas {candidatos} campo="lugar" actual={f.edicion.lugar_publicacion} elegir={elegir('lugar')} />
      </div>
      <div><label for="pai">País</label><input id="pai" bind:value={f.edicion.pais} /></div>
    </div>
    <div class="fila">
      <div>
        <label for="idi">Idioma</label>
        <input id="idi" bind:value={f.edicion.idioma} />
        <Alternativas {candidatos} campo="idioma" actual={f.edicion.idioma} elegir={elegir('idioma')} />
      </div>
      <div>
        <label for="pag">Páginas</label>
        <input id="pag" type="number" min="1" bind:value={f.edicion.paginas} />
        <Alternativas {candidatos} campo="paginas" actual={f.edicion.paginas} elegir={elegir('paginas')} />
      </div>
      <div>
        <label for="for">Formato</label>
        <select id="for" bind:value={f.edicion.formato}><option value={null}>—</option>{#each FORMATOS as x}<option>{x}</option>{/each}</select>
      </div>
      <div>
        <label for="enc">Encuadernación</label>
        <select id="enc" bind:value={f.edicion.encuadernacion}><option value={null}>—</option>{#each ENCUADERNACIONES as x}<option>{x}</option>{/each}</select>
      </div>
    </div>
    <h3>Colección o serie</h3>
    {#each f.colecciones as c, i}
      <div class="fila">
        <div style="flex: 3 1 14rem"><label for={'ct' + i}>Colección</label><input id={'ct' + i} list="dl-colecciones" bind:value={c.titulo} /></div>
        <div><label for={'cn' + i}>Número</label><input id={'cn' + i} bind:value={c.numero} /></div>
        <div><label for={'cv' + i}>Volumen</label><input id={'cv' + i} bind:value={c.volumen} /></div>
        <button type="button" class="btn peq" style="flex:0 0 auto" onclick={() => f.colecciones.splice(i, 1)}>Quitar</button>
      </div>
    {/each}
    <div><button type="button" class="btn peq" onclick={() => f.colecciones.push({ titulo: '', numero: null, volumen: null })}>+ Añadir colección</button></div>
  </section>

  <section class="panel pila">
    <h2>Clasificación</h2>
    <div>
      <label for="fm">Áreas, materias y temas (puedes marcar varias; la principal con ★)</label>
      <input id="fm" type="search" bind:value={filtroMateria} placeholder="Filtrar materias…" />
      <div class="materias" role="group" aria-label="Materias">
        {#each materiasVisibles as m (m.id)}
          <div class="mat" style={`padding-left:${m.nivel * 1.1 + 0.4}rem`}>
            <label class="check"><input type="checkbox" checked={marcada(m.id)} onchange={() => alternarMateria(m.id)} /> {m.nombre}</label>
            {#if marcada(m.id)}
              <button type="button" class="estrella" class:on={f.materias.find((x) => x.id === m.id)?.principal}
                onclick={() => hacerPrincipal(m.id)} aria-label="Marcar como principal">★</button>
            {/if}
          </div>
        {/each}
      </div>
      <p class="suave"><a href="#/clasificacion">Crear o editar materias y temas</a></p>
    </div>
    <div class="fila">
      <div><label for="cdu">CDU</label><input id="cdu" bind:value={f.edicion.cdu} /></div>
      <div><label for="dew">Dewey</label><input id="dew" bind:value={f.edicion.dewey} /></div>
      <div><label for="cpr">Código propio / signatura</label><input id="cpr" bind:value={f.edicion.codigo_propio} /></div>
      <div><label for="gen">Género literario</label><input id="gen" bind:value={f.obra.genero} /></div>
    </div>
    <div>
      <label for="pc">Palabras clave</label>
      <datalist id="dl-claves">{#each clavesUsadas as t}<option value={t}></option>{/each}</datalist>
      <div class="chips">{#each f.palabrasClave as t, i}<span class="chip">{t}<button type="button" aria-label={'Quitar ' + t} onclick={() => f.palabrasClave.splice(i, 1)}>×</button></span>{/each}</div>
      <input id="pc" list="dl-claves" bind:value={nuevaClave} placeholder="Escribe y pulsa Intro"
        onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); anadirTermino(f.palabrasClave, nuevaClave); nuevaClave = ''; } }} />
      {#if sugerenciasMaterias.length}
        <div class="chips" style="margin-top:0.4rem">
          <span class="suave">Materias según las fuentes:</span>
          {#each sugerenciasMaterias as s}
            <button type="button" class="chip" onclick={() => anadirTermino(f.palabrasClave, s)}>+ {s}</button>
          {/each}
        </div>
      {/if}
    </div>
    <div>
      <label for="et">Etiquetas personales</label>
      <datalist id="dl-etiquetas">{#each etiquetasUsadas as t}<option value={t}></option>{/each}</datalist>
      <div class="chips">{#each f.etiquetas as t, i}<span class="chip">{t}<button type="button" aria-label={'Quitar ' + t} onclick={() => f.etiquetas.splice(i, 1)}>×</button></span>{/each}</div>
      <input id="et" list="dl-etiquetas" bind:value={nuevaEtiqueta} placeholder="Escribe y pulsa Intro"
        onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); anadirTermino(f.etiquetas, nuevaEtiqueta); nuevaEtiqueta = ''; } }} />
    </div>
  </section>

  <section class="panel pila">
    <h2>Contenido</h2>
    <div>
      <label for="sin">Sinopsis</label>
      <textarea id="sin" bind:value={f.edicion.sinopsis}></textarea>
      <Alternativas {candidatos} campo="sinopsis" actual={f.edicion.sinopsis} elegir={elegir('sinopsis')} />
    </div>
    <div><label for="res">Resumen de la obra</label><textarea id="res" bind:value={f.obra.resumen}></textarea></div>
    <div><label for="ind">Índice</label><textarea id="ind" bind:value={f.edicion.indice}></textarea></div>
    <div><label for="obs">Observaciones</label><textarea id="obs" bind:value={f.edicion.observaciones}></textarea></div>
    <label class="check"><input type="checkbox" checked={!!f.edicion.pendiente_completar} onchange={(e) => (f.edicion.pendiente_completar = e.currentTarget.checked ? 1 : 0)} /> Marcar como pendiente de completar</label>
  </section>

  <section class="panel pila">
    <h2>Imágenes</h2>
    {#if nueva && portadasFuente.length}
      <div>
        <span class="suave">Portada de las fuentes (se descarga al guardar):</span>
        <div class="portadas">
          {#each portadasFuente as p}
            <label class="pfuente" class:sel={portadaElegida === p.url && !fotoPortada}>
              <input type="radio" name="portada" value={p.url} bind:group={portadaElegida} />
              <img src={p.url} alt={'Portada según ' + p.fuente} referrerpolicy="no-referrer" />
              <span class="suave">{p.fuente}</span>
            </label>
          {/each}
          <label class="pfuente" class:sel={!portadaElegida && !fotoPortada}>
            <input type="radio" name="portada" value={null} bind:group={portadaElegida} /> <span class="suave">Ninguna</span>
          </label>
        </div>
      </div>
    {/if}
    <div class="fila">
      <div>
        <label for="fp">Fotografiar o elegir portada</label>
        <input id="fp" type="file" accept="image/*" capture="environment" onchange={(e) => (fotoPortada = e.currentTarget.files?.[0] ?? null)} />
      </div>
      <div>
        <label for="fc">Fotografiar o elegir contraportada</label>
        <input id="fc" type="file" accept="image/*" capture="environment" onchange={(e) => (fotoContra = e.currentTarget.files?.[0] ?? null)} />
      </div>
    </div>
  </section>

  {#if nueva}
    <section class="panel pila">
      <h2>Ejemplar físico</h2>
      <p class="suave">El volumen concreto que tienes. Si tienes varios, podrás añadirlos desde la ficha.</p>
      <div class="fila">
        <div>
          <label for="ubi">Ubicación</label>
          <select id="ubi" bind:value={ej.ubicacion_id}>
            <option value={null}>Sin ubicar</option>
            {#each ubicaciones as u}<option value={u.id}>{u.ruta}</option>{/each}
          </select>
          {#if !ubicaciones.length}<p class="suave"><a href="#/registros/ubicaciones">Crea tus bibliotecas y estanterías</a></p>{/if}
        </div>
        <div><label for="ude">Ubicación específica</label><input id="ude" bind:value={ej.ubicacion_detalle} placeholder="p. ej. segunda fila" /></div>
        <div>
          <label for="con">Estado de conservación</label>
          <select id="con" bind:value={ej.conservacion}><option value={null}>—</option>{#each CONSERVACION as c}<option>{c}</option>{/each}</select>
        </div>
      </div>
      <div class="fila">
        <div><label for="adf">Fecha de adquisición</label><input id="adf" type="date" bind:value={ej.adq_fecha} /></div>
        <div><label for="adp">Procedencia</label><input id="adp" bind:value={ej.adq_procedencia} placeholder="compra, regalo, herencia…" /></div>
        <div><label for="adc">Precio de compra (€)</label><input id="adc" type="number" step="0.01" min="0" bind:value={ej.adq_precio} /></div>
      </div>
      <div><label for="npr">Notas privadas</label><textarea id="npr" bind:value={ej.notas_privadas}></textarea></div>
    </section>
  {/if}

  <div class="fila" style="justify-content:flex-end">
    <button type="button" class="btn" style="flex:0 0 auto" onclick={() => history.back()}>Cancelar</button>
    <button class="btn primario" style="flex:0 0 auto" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
  </div>
</form>

<style>
  .materias { max-height: 18rem; overflow: auto; border: 1px solid var(--borde); border-radius: 8px; margin-top: 0.4rem; padding: 0.3rem 0; }
  .mat { display: flex; align-items: center; gap: 0.4rem; }
  .check { display: flex; align-items: center; gap: 0.45rem; color: var(--texto); font-size: 0.95rem; margin: 0; padding: 0.2rem 0; cursor: pointer; }
  .check input { width: auto; }
  .estrella { border: 0; background: none; cursor: pointer; color: var(--borde); font-size: 1.05rem; }
  .estrella.on { color: var(--aviso); }
  .chips { display: flex; flex-wrap: wrap; gap: 0.3rem; margin-bottom: 0.4rem; align-items: center; }
  button.chip { cursor: pointer; }
  .portadas { display: flex; gap: 0.75rem; flex-wrap: wrap; margin-top: 0.4rem; }
  .pfuente { display: flex; flex-direction: column; align-items: center; gap: 0.25rem; padding: 0.4rem; border: 2px solid transparent; border-radius: 8px; cursor: pointer; }
  .pfuente.sel { border-color: var(--acento); }
  .pfuente input { width: auto; }
  .pfuente img { height: 120px; width: auto; border-radius: 4px; }
  input[aria-invalid='true'] { border-color: var(--peligro); }
</style>
