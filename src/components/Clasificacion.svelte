<script lang="ts">
  import { app, db } from '../lib/app.svelte';
  import {
    NOMBRE_TIPO_MATERIA, TIPOS_MATERIA, arbolMaterias, borrarMateria, edicionesDeMateria, guardarMateria
  } from '../lib/repo/registros';
  import Arbol from './Arbol.svelte';

  const nodos = $derived.by(() => { app.version; return arbolMaterias(db()); });
</script>

<div class="pila">
  <h1>Clasificación</h1>
  <p class="suave">
    Árbol editable: área › ciencia o disciplina › materia › tema › subtema. Un libro puede estar en varias ramas.
    La CDU de cada área es la clase general; las subdivisiones más finas las añades tú.
    Pulsa un nombre para ver sus libros (incluidos los de sus subramas).
  </p>
  <Arbol {nodos} tipos={TIPOS_MATERIA} nombreTipo={NOMBRE_TIPO_MATERIA} conCdu etiquetaCuenta="Obras con esta materia"
    guardar={(d) => guardarMateria(db(), d)} borrar={(id) => borrarMateria(db(), id)} obras={(id) => edicionesDeMateria(db(), id)} />
</div>
