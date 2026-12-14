<script lang="ts">
  import { app, db } from '../lib/app.svelte';
  import {
    NOMBRE_TIPO_UBICACION, TIPOS_UBICACION, arbolUbicaciones, borrarUbicacion, edicionesDeUbicacion, guardarUbicacion
  } from '../lib/repo/registros';
  import Arbol from './Arbol.svelte';

  const nodos = $derived.by(() => { app.version; return arbolUbicaciones(db()); });
</script>

<p class="suave">Crea tus bibliotecas y, dentro, estanterías, módulos, baldas o cajas. Pulsa un nombre para ver qué libros hay.</p>
<Arbol {nodos} tipos={TIPOS_UBICACION} nombreTipo={NOMBRE_TIPO_UBICACION} etiquetaCuenta="Ejemplares aquí"
  guardar={(d) => guardarUbicacion(db(), d)} borrar={(id) => borrarUbicacion(db(), id)} obras={(id) => edicionesDeUbicacion(db(), id)} />
