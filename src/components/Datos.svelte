<script lang="ts">
  import { app, avisar, db, guardarPendiente, reemplazarDb } from '../lib/app.svelte';
  import { espacio, pedirPersistencia } from '../lib/db/almacen';
  import { contar } from '../lib/repo/registros';
  import Sincronizacion from './Sincronizacion.svelte';
  import Completar from './Completar.svelte';
  import { aCsv } from '../lib/importar/csv';
  import { exportarFilas } from '../lib/importar/importacion';

  const totales = $derived.by(() => { app.version; return contar(db()); });
  let uso = $state<{ usado: number; cuota: number } | null>(null);
  espacio().then((e) => (uso = e));
  const mb = (n: number) => (n / 1024 / 1024).toFixed(1) + ' MB';

  async function exportar() {
    await guardarPendiente();
    const bytes = db().export();
    const fecha = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.sqlite3' }));
    a.download = `biblioteca-${fecha}.sqlite`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    db().run(`INSERT INTO copia_seguridad (id, fecha, tipo, detalle) VALUES (?, ?, 'exportacion-sqlite', ?)`,
      [crypto.randomUUID(), new Date().toISOString(), `${totales.ediciones} títulos`]);
  }

  async function restaurar(f: File | undefined) {
    if (!f) return;
    const bytes = new Uint8Array(await f.arrayBuffer());
    const cabecera = new TextDecoder().decode(bytes.slice(0, 15));
    if (cabecera !== 'SQLite format 3') { avisar('Ese archivo no es una base de datos de la Biblioteca.', 'error'); return; }
    if (!confirm('Se sustituirá TODA la biblioteca de este dispositivo por la del archivo. ¿Continuar?')) return;
    try {
      await reemplazarDb(bytes);
      avisar('Biblioteca restaurada.');
    } catch (e) {
      avisar('No se pudo restaurar: ' + (e as Error).message, 'error');
    }
  }

  function exportarCsv() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([aCsv(exportarFilas(db()))], { type: 'text/csv;charset=utf-8' }));
    a.download = `catalogo-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  async function persistir() {
    app.persistente = await pedirPersistencia();
    if (!app.persistente) avisar('El sistema no lo ha concedido. En iPhone/iPad, instala la app en la pantalla de inicio.', 'error');
  }
</script>

<div class="pila">
  <h1>Datos</h1>

  <section class="panel pila">
    <h2>Dónde están tus datos</h2>
    <p>Toda la biblioteca se guarda en este dispositivo y funciona sin conexión. Solo sale de él, cifrada, si activas la sincronización con tu Google Drive.</p>
    <ul>
      <li>{totales.ediciones} títulos, {totales.ejemplares} ejemplares, {totales.personas} personas, {totales.editoriales} editoriales, {totales.colecciones} colecciones.</li>
      {#if uso}<li>Espacio usado: {mb(uso.usado)}{#if uso.cuota}&nbsp;de {mb(uso.cuota)} disponibles{/if}.</li>{/if}
      <li>
        Almacenamiento protegido frente a limpiezas automáticas:
        {#if app.persistente}<strong>sí</strong>{:else}<strong>no</strong> <button class="btn peq" onclick={persistir}>Solicitarlo</button>{/if}
      </li>
    </ul>
  </section>

  <Sincronizacion />

  <section class="panel pila">
    <h2>Copia de la base de datos</h2>
    <p>Descarga el catálogo completo en un archivo SQLite, un formato abierto que puede abrir cualquier programa de bases de datos.
      Guárdalo en tu ordenador, en iCloud Drive o en Google Drive.</p>
    <p class="aviso">Esta copia incluye todas las fichas, autores, ejemplares, ubicaciones y clasificación, pero <strong>no las fotos de portada ni los documentos adjuntos</strong>.
      Las imágenes sí se guardan, cifradas, si activas la sincronización con Google Drive.</p>
    <div class="fila" style="justify-content:flex-start">
      <button class="btn primario" style="flex:0 0 auto" onclick={exportar}>Descargar copia (.sqlite)</button>
      <label class="btn" style="flex:0 0 auto">Restaurar desde un archivo…
        <input class="sr" type="file" accept=".sqlite,.db,application/vnd.sqlite3,application/octet-stream" onchange={(e) => restaurar(e.currentTarget.files?.[0])} />
      </label>
    </div>
  </section>

  <Completar />

  <section class="panel pila">
    <h2>Importar y exportar en CSV</h2>
    <p>Carga un catálogo que ya tengas en una hoja de cálculo o en otro programa, o saca el tuyo para abrirlo en Excel.
      La exportación usa las mismas columnas que la importación, así que el archivo puede volver a cargarse.</p>
    <div class="fila" style="justify-content:flex-start">
      <a class="btn primario" style="flex:0 0 auto" href="#/importar">Importar desde CSV…</a>
      <button class="btn" style="flex:0 0 auto" onclick={exportarCsv}>Exportar catálogo a CSV</button>
    </div>
  </section>

  <section class="panel">
    <h2>Acerca de</h2>
    <p class="suave">Biblioteca Personal · versión 0.3.0. Funciona sin conexión; solo consulta Open Library y Google Books
      cuando buscas un ISBN, y solo les envía ese número o los términos que escribas.</p>
  </section>
</div>
