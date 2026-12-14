<script lang="ts">
  import { avisar, db, guardarPendiente } from '../lib/app.svelte';
  import { aCsv, decodificar, detectarSeparador, parsearCsv } from '../lib/importar/csv';
  import Completar from './Completar.svelte';
  import {
    CAMPO, CAMPOS, adivinarMapeo, importar, plantilla, prepararFila, type Informe, type Opciones
  } from '../lib/importar/importacion';

  let nombreArchivo = $state('');
  let texto = $state('');
  let codificacion = $state('');
  let separador = $state(';');
  let conEncabezado = $state(true);
  let mapeo = $state<(string | null)[]>([]);
  let opciones = $state<Opciones>({ isbnRepetido: 'ejemplar', parecido: 'importar', materiasNuevas: 'crear', marcarPendientes: false });
  let informe = $state<Informe | null>(null);
  let importando = $state(false);
  let copiaHecha = $state(false);
  let completarDespues = $state(true);

  const filas = $derived(texto ? parsearCsv(texto, separador) : []);
  const numColumnas = $derived(Math.max(0, ...filas.slice(0, 50).map((f) => f.length)));
  const encabezados = $derived(
    conEncabezado && filas.length ? Array.from({ length: numColumnas }, (_, i) => filas[0][i] || `Columna ${i + 1}`)
      : Array.from({ length: numColumnas }, (_, i) => `Columna ${i + 1}`)
  );
  const datos = $derived(conEncabezado ? filas.slice(1) : filas);
  const grupos = [...new Set(CAMPOS.map((c) => c.grupo))];

  const preparadas = $derived(
    mapeo.includes('titulo') ? datos.map((f, i) => prepararFila(f, mapeo, i + (conEncabezado ? 2 : 1))) : []
  );
  const resumen = $derived.by(() => {
    const isbns = new Set(
      db().all<{ isbn13: string }>(`SELECT isbn13 FROM edicion WHERE borrado = 0 AND isbn13 IS NOT NULL`).map((r) => r.isbn13)
    );
    return {
      validas: preparadas.filter((p) => !p.error).length,
      conError: preparadas.filter((p) => p.error).length,
      conAvisos: preparadas.filter((p) => p.avisos.length).length,
      yaExisten: preparadas.filter((p) => p.ficha.edicion.isbn13 && isbns.has(p.ficha.edicion.isbn13)).length,
      sinIsbn: preparadas.filter((p) => !p.ficha.edicion.isbn13).length
    };
  });
  const usadoEnOtra = (clave: string, i: number) => mapeo.some((m, j) => m === clave && j !== i);

  async function cargar(f: File | undefined) {
    if (!f) return;
    informe = null;
    nombreArchivo = f.name;
    const d = decodificar(new Uint8Array(await f.arrayBuffer()));
    texto = d.texto;
    codificacion = d.codificacion;
    separador = detectarSeparador(texto);
    const primeras = parsearCsv(texto, separador);
    const cab = primeras[0] ?? [];
    const prop = adivinarMapeo(cab);
    // Si casi nada del encabezado se reconoce y parece un dato, probablemente no hay encabezado.
    conEncabezado = prop.some(Boolean) || cab.every((c) => !/^\d[\d\s-]*$/.test(c));
    mapeo = conEncabezado ? prop : cab.map(() => null);
  }

  $effect(() => {
    // Si cambia el separador, se recalcula la propuesta.
    separador;
    const cab = texto ? parsearCsv(texto, separador)[0] ?? [] : [];
    if (mapeo.length !== cab.length) mapeo = conEncabezado ? adivinarMapeo(cab) : cab.map(() => null);
  });

  function descargar(nombre: string, contenido: string) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([contenido], { type: 'text/csv;charset=utf-8' }));
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  async function copiaPrevia() {
    await guardarPendiente();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([db().export() as BlobPart], { type: 'application/vnd.sqlite3' }));
    a.download = `biblioteca-antes-de-importar-${new Date().toISOString().slice(0, 10)}.sqlite`;
    a.click();
    copiaHecha = true;
  }

  async function ejecutar() {
    importando = true;
    await new Promise((r) => setTimeout(r, 30)); // deja pintar el aviso
    try {
      informe = importar(db(), $state.snapshot(preparadas) as typeof preparadas, $state.snapshot(opciones) as Opciones);
      await guardarPendiente();
      avisar(`Importación terminada: ${informe.creados} fichas nuevas.`);
    } catch (e) {
      avisar('La importación falló y no se ha guardado nada: ' + (e as Error).message, 'error');
    } finally {
      importando = false;
    }
  }

  function descargarInforme() {
    if (!informe) return;
    const f: string[][] = [['Fila', 'Resultado', 'Detalle']];
    for (const x of informe.errores) f.push([String(x.n), 'Error (no importada)', x.motivo]);
    for (const x of informe.omitidos) f.push([String(x.n), 'Omitida', x.motivo]);
    for (const x of informe.avisos) f.push([String(x.n), 'Importada con aviso', x.texto]);
    descargar('informe-importacion.csv', aCsv(f.sort((a, b) => Number(a[0]) - Number(b[0]) || 0)));
  }

  function reiniciar() {
    texto = ''; nombreArchivo = ''; mapeo = []; informe = null; copiaHecha = false;
  }
</script>

<div class="pila">
  <div class="fila" style="align-items:center">
    <h1 style="flex:1 1 auto; margin:0">Importar desde CSV</h1>
    <a class="btn" style="flex:0 0 auto" href="#/datos">Volver a Datos</a>
  </div>

  {#if informe}
    <section class="panel pila">
      <h2>Resultado</h2>
      <ul>
        <li><strong>{informe.creados}</strong> fichas nuevas.</li>
        {#if informe.ejemplaresAnadidos}<li><strong>{informe.ejemplaresAnadidos}</strong> ejemplares añadidos a fichas que ya existían.</li>{/if}
        {#if informe.omitidos.length}<li><strong>{informe.omitidos.length}</strong> filas omitidas (duplicados).</li>{/if}
        {#if informe.errores.length}<li><strong>{informe.errores.length}</strong> filas con error, no importadas.</li>{/if}
        {#if informe.avisos.length}<li>{informe.avisos.length} avisos (datos que no se pudieron interpretar).</li>{/if}
        {#if informe.materiasCreadas.length}<li>Materias creadas: {informe.materiasCreadas.join('; ')}.</li>{/if}
        {#if informe.ubicacionesCreadas.length}<li>Ubicaciones creadas: {informe.ubicacionesCreadas.join('; ')}.</li>{/if}
      </ul>
      <div class="fila" style="justify-content:flex-start">
        <a class="btn primario" style="flex:0 0 auto" href="#/catalogo">Ver el catálogo</a>
        {#if informe.errores.length || informe.omitidos.length || informe.avisos.length}
          <button class="btn" style="flex:0 0 auto" onclick={descargarInforme}>Descargar informe detallado</button>
        {/if}
        <button class="btn" style="flex:0 0 auto" onclick={reiniciar}>Importar otro archivo</button>
      </div>
    </section>
    {#if informe.edicionesCreadas.length}
      <Completar ids={informe.edicionesCreadas} auto={completarDespues} />
    {/if}
  {:else}
    <section class="panel pila">
      <h2>1. Elige el archivo</h2>
      <p class="suave">
        Un archivo CSV guardado desde Excel, LibreOffice, Google Sheets u otro programa de bibliotecas.
        La primera fila debería tener los nombres de las columnas. Solo es obligatorio el título.
      </p>
      <div class="fila" style="justify-content:flex-start">
        <label class="btn primario" style="flex:0 0 auto">Elegir archivo CSV…
          <input class="sr" type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" onchange={(e) => cargar(e.currentTarget.files?.[0])} />
        </label>
        <button class="btn" style="flex:0 0 auto" onclick={() => descargar('plantilla-biblioteca.csv', aCsv(plantilla()))}>Descargar plantilla</button>
      </div>
      {#if nombreArchivo}
        <p><strong>{nombreArchivo}</strong> · {datos.length} filas de datos · codificación {codificacion}</p>
        <div class="fila">
          <div>
            <label for="sep">Separador de columnas</label>
            <select id="sep" bind:value={separador}>
              <option value=";">Punto y coma ( ; )</option>
              <option value=",">Coma ( , )</option>
              <option value={'\t'}>Tabulador</option>
              <option value="|">Barra ( | )</option>
            </select>
          </div>
          <label class="check"><input type="checkbox" bind:checked={conEncabezado} /> La primera fila contiene los nombres de las columnas</label>
        </div>
      {/if}
    </section>

    {#if nombreArchivo && numColumnas}
      <section class="panel pila">
        <h2>2. Indica qué es cada columna</h2>
        <p class="suave">He propuesto una correspondencia según los nombres de las columnas. Revísala; las columnas en «No importar» se ignoran.</p>
        <div style="overflow-x:auto">
          <table class="tabla">
            <thead><tr><th>Columna del archivo</th><th>Ejemplo</th><th>Guardar como</th></tr></thead>
            <tbody>
              {#each encabezados as h, i}
                <tr>
                  <td><strong>{h}</strong></td>
                  <td class="suave ej">{datos.slice(0, 2).map((f) => f[i]).filter(Boolean).join(' · ')}</td>
                  <td>
                    <select bind:value={mapeo[i]} aria-label={'Campo para ' + h}>
                      <option value={null}>— No importar —</option>
                      {#each grupos as g}
                        <optgroup label={g}>
                          {#each CAMPOS.filter((c) => c.grupo === g) as c}
                            <option value={c.clave}>{c.nombre}{usadoEnOtra(c.clave, i) ? ' (se une a otra columna)' : ''}</option>
                          {/each}
                        </optgroup>
                      {/each}
                    </select>
                    {#if mapeo[i] && CAMPO[mapeo[i]!].ayuda}<div class="suave">{CAMPO[mapeo[i]!].ayuda}</div>{/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if !mapeo.includes('titulo')}<p class="error">Indica qué columna contiene el <strong>título</strong>: es el único dato obligatorio.</p>{/if}
      </section>

      {#if mapeo.includes('titulo')}
        <section class="panel pila">
          <h2>3. Opciones</h2>
          <div class="fila">
            <div>
              <label for="o1">Si el ISBN ya está en la biblioteca</label>
              <select id="o1" bind:value={opciones.isbnRepetido}>
                <option value="ejemplar">Añadir como otro ejemplar</option>
                <option value="omitir">No importar esa fila</option>
              </select>
            </div>
            <div>
              <label for="o2">Si no hay ISBN y coinciden título y autor</label>
              <select id="o2" bind:value={opciones.parecido}>
                <option value="importar">Importar igualmente</option>
                <option value="omitir">No importar esa fila</option>
              </select>
            </div>
            <div>
              <label for="o3">Materias que no existen en tu clasificación</label>
              <select id="o3" bind:value={opciones.materiasNuevas}>
                <option value="crear">Crearlas</option>
                <option value="palabras_clave">Guardarlas como palabras clave</option>
              </select>
            </div>
          </div>
          <label class="check"><input type="checkbox" bind:checked={completarDespues} /> Al terminar, buscar por ISBN los datos que falten y las portadas (necesita Internet)</label>
          <label class="check"><input type="checkbox" bind:checked={opciones.marcarPendientes} /> Marcar todas las fichas como «pendiente de completar»</label>
        </section>

        <section class="panel pila">
          <h2>4. Comprobación</h2>
          <ul>
            <li><strong>{resumen.validas}</strong> filas listas para importar{#if resumen.sinIsbn}&nbsp;({resumen.sinIsbn} sin ISBN){/if}.</li>
            {#if resumen.yaExisten}<li>{resumen.yaExisten} tienen un ISBN que ya está en la biblioteca.</li>{/if}
            {#if resumen.conAvisos}<li>{resumen.conAvisos} con algún dato que no se ha podido interpretar (se importan igualmente).</li>{/if}
            {#if resumen.conError}<li class="mal">{resumen.conError} sin título: no se importarán.</li>{/if}
          </ul>
          <div style="overflow-x:auto">
            <table class="tabla">
              <thead><tr><th>Fila</th><th>Título</th><th>Autores</th><th>Editorial / año</th><th>ISBN</th><th>Notas</th></tr></thead>
              <tbody>
                {#each preparadas.slice(0, 8) as p}
                  <tr>
                    <td>{p.n}</td>
                    <td>{p.ficha.edicion.titulo}</td>
                    <td>{p.ficha.responsables.map((r) => r.nombre).join('; ')}</td>
                    <td>{[p.ficha.editorial, p.ficha.edicion.anio_publicacion].filter(Boolean).join(', ')}</td>
                    <td>{p.ficha.edicion.isbn13 ?? ''}</td>
                    <td class="suave">{p.error ?? p.avisos.join('; ')}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          {#if preparadas.length > 8}<p class="suave">… y {preparadas.length - 8} filas más.</p>{/if}

          <div class="aviso">
            Antes de importar, guarda una copia de tu biblioteca actual por si quieres deshacer la importación.
            <div style="margin-top:0.5rem"><button class="btn peq" onclick={copiaPrevia}>{copiaHecha ? 'Copia descargada ✓' : 'Descargar copia ahora'}</button></div>
          </div>
          <div>
            <button class="btn primario" disabled={importando || !resumen.validas} onclick={ejecutar}>
              {importando ? 'Importando…' : `Importar ${resumen.validas} filas`}
            </button>
          </div>
        </section>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .ej { max-width: 22rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .check { display: flex; gap: 0.5rem; align-items: center; color: var(--texto); font-size: 0.95rem; }
  .check input { width: auto; }
  .mal { color: var(--peligro); }
  td select { min-width: 14rem; }
</style>
