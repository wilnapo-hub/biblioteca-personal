<script lang="ts">
  import { db, ir } from '../lib/app.svelte';
  import { analizar } from '../lib/domain/isbn';
  import { buscar, consultarIsbn, type Candidato } from '../lib/metadata/fuentes';
  import { buscarDuplicados, fichaVacia } from '../lib/repo/fichas';
  import { fichaDesdeCandidatos, prepararBorrador } from '../lib/borrador.svelte';
  import Escaner from './Escaner.svelte';

  type Modo = 'escanear' | 'isbn' | 'buscar' | 'manual';
  let modo = $state<Modo>('escanear');
  let isbnTexto = $state('');
  let consultando = $state(false);
  let error = $state('');
  let existente = $state<{ edicionId: string; titulo: string } | null>(null);
  let escanerClave = $state(0);

  let bTitulo = $state(''), bAutor = $state(''), bEditorial = $state('');
  let resultados = $state<Candidato[] | null>(null);
  let erroresBusqueda = $state<{ fuente: string; mensaje: string }[]>([]);

  async function procesarIsbn(texto: string, base?: Candidato) {
    error = '';
    existente = null;
    const info = analizar(texto);
    if (!info.valido) {
      error = 'Ese ISBN no es válido: el dígito de control no cuadra. Revisa que esté bien escrito.';
      return;
    }
    isbnTexto = info.isbn13!;
    const dup = buscarDuplicados(db(), info.isbn13, '', []);
    if (dup.porIsbn) {
      existente = dup.porIsbn;
      return;
    }
    consultando = true;
    try {
      const r = navigator.onLine ? await consultarIsbn(info.isbn13!) : { candidatos: [], errores: [{ fuente: 'Consulta externa', mensaje: 'sin conexión a Internet' }] };
      const candidatos = base ? [base, ...r.candidatos.filter((c) => c.fuente !== base.fuente)] : r.candidatos;
      prepararBorrador(fichaDesdeCandidatos(candidatos, info.isbn13), candidatos, r.errores);
      ir('editar');
    } finally {
      consultando = false;
    }
  }

  async function hacerBusqueda(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    resultados = null;
    if (!bTitulo.trim() && !bAutor.trim() && !bEditorial.trim()) {
      error = 'Escribe al menos un título, un autor o una editorial.';
      return;
    }
    if (!navigator.onLine) {
      error = 'Sin conexión a Internet no se puede buscar en catálogos externos. Puedes dar de alta el libro a mano.';
      return;
    }
    consultando = true;
    try {
      const r = await buscar({ titulo: bTitulo.trim(), autor: bAutor.trim(), editorial: bEditorial.trim() });
      resultados = r.candidatos;
      erroresBusqueda = r.errores;
    } finally {
      consultando = false;
    }
  }

  function elegir(c: Candidato) {
    if (c.campos.isbn13) procesarIsbn(c.campos.isbn13, c);
    else {
      prepararBorrador(fichaDesdeCandidatos([c]), [c]);
      ir('editar');
    }
  }

  function manual() {
    const f = fichaVacia();
    prepararBorrador(f);
    ir('editar');
  }
</script>

<div class="pila">
  <h1>Añadir libro</h1>

  <div class="pestanas" role="tablist">
    {#each [['escanear', 'Escanear'], ['isbn', 'Escribir ISBN'], ['buscar', 'Buscar por título o autor'], ['manual', 'Sin ISBN / a mano']] as [m, t]}
      <button role="tab" aria-selected={modo === m} onclick={() => { modo = m as Modo; error = ''; existente = null; }}>{t}</button>
    {/each}
  </div>

  {#if existente}
    <div class="aviso">
      <p><strong>Ya tienes esta edición en la biblioteca:</strong> {existente.titulo}</p>
      <div class="fila" style="justify-content:flex-start">
        <a class="btn" href={'#/ficha/' + existente.edicionId}>Ver la ficha</a>
        <a class="btn primario" href={'#/ficha/' + existente.edicionId + '/nuevo-ejemplar'}>Añadir otro ejemplar</a>
        <button class="btn" onclick={() => { existente = null; escanerClave++; }}>Escanear otro</button>
      </div>
    </div>
  {/if}

  {#if error}<p class="error">{error}</p>{/if}
  {#if consultando}<p class="aviso">Consultando catálogos bibliográficos…</p>{/if}

  {#if modo === 'escanear' && !existente && !consultando}
    {#key escanerClave}<Escaner onleido={(t) => procesarIsbn(t)} />{/key}
  {/if}

  {#if modo === 'isbn'}
    <form class="panel fila" onsubmit={(e) => { e.preventDefault(); procesarIsbn(isbnTexto); }}>
      <div style="flex: 2 1 14rem">
        <label for="isbn">ISBN (10 o 13 cifras, con o sin guiones)</label>
        <input id="isbn" inputmode="numeric" autocomplete="off" bind:value={isbnTexto} placeholder="978-84-…" />
      </div>
      <button class="btn primario" style="flex:0 0 auto" disabled={consultando}>Consultar</button>
    </form>
  {/if}

  {#if modo === 'buscar'}
    <form class="panel pila" onsubmit={hacerBusqueda}>
      <div class="fila">
        <div><label for="bt">Título</label><input id="bt" bind:value={bTitulo} /></div>
        <div><label for="ba">Autor</label><input id="ba" bind:value={bAutor} /></div>
        <div><label for="be">Editorial</label><input id="be" bind:value={bEditorial} /></div>
      </div>
      <div><button class="btn primario" disabled={consultando}>Buscar en Open Library y Google Books</button></div>
    </form>
    {#each erroresBusqueda as e}<p class="suave">{e.fuente}: {e.mensaje}</p>{/each}
    {#if resultados}
      {#if resultados.length === 0}
        <p>No se ha encontrado nada. Prueba con menos palabras o da de alta el libro a mano.</p>
      {:else}
        <div class="panel" style="padding:0">
          <table class="tabla">
            <thead><tr><th>Título</th><th>Autores</th><th>Editorial / año</th><th>Fuente</th><th></th></tr></thead>
            <tbody>
              {#each resultados as c}
                <tr>
                  <td>{c.campos.titulo}{#if c.campos.subtitulo}<div class="suave">{c.campos.subtitulo}</div>{/if}</td>
                  <td>{c.campos.autores?.join('; ') ?? ''}</td>
                  <td>{[c.campos.editorial, c.campos.anio].filter(Boolean).join(', ')}</td>
                  <td class="suave">{c.fuente}{#if c.campos.isbn13}<br />{c.campos.isbn13}{/if}</td>
                  <td><button class="btn peq" onclick={() => elegir(c)}>Usar</button></td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {/if}
  {/if}

  {#if modo === 'manual'}
    <div class="panel">
      <p>Para libros sin ISBN (anteriores a 1970, publicaciones locales, apuntes, folletos) o cuando no hay conexión.</p>
      <button class="btn primario" onclick={manual}>Abrir ficha en blanco</button>
    </div>
  {/if}
</div>
