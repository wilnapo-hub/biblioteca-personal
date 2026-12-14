<script lang="ts">
  import { comprobarRemota, conectar, desactivar, establecerContrasena, guardarConfig, reconectar, sincronizar, sync } from '../lib/sync/sincronizacion.svelte';

  let c1 = $state(''), c2 = $state('');
  let errorClave = $state('');
  const fecha = (s: string | null) => (s ? new Date(s).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

  async function enviarClave(e: SubmitEvent) {
    e.preventDefault();
    errorClave = '';
    if (!sync.hayRemota) {
      if (c1.length < 8) { errorClave = 'Usa al menos 8 caracteres.'; return; }
      if (c1 !== c2) { errorClave = 'Las dos contraseñas no coinciden.'; return; }
    }
    await establecerContrasena(c1);
    if (sync.estado === 'sin-clave') errorClave = sync.mensaje;
    c1 = c2 = '';
  }

  const textoEstado: Record<string, string> = {
    'al-dia': 'Al día', sincronizando: 'Sincronizando…', 'sin-conexion': 'Sin conexión: se sincronizará al volver Internet',
    'sin-sesion': 'Hay que volver a conectar con Google', error: 'Error', apagado: 'Desactivada', 'sin-clave': 'Falta la contraseña'
  };
</script>

<section class="panel pila">
  <h2>Sincronización con Google Drive</h2>

  {#if sync.estado === 'sin-clave'}
    <form class="pila" onsubmit={enviarClave}>
      {#if sync.hayRemota}
        <p>Ya hay una biblioteca guardada en tu Google Drive. Escribe la <strong>contraseña de sincronización</strong> que pusiste en tu primer dispositivo.
          Lo que tengas en este dispositivo se unirá con ella.</p>
        <div><label for="k1">Contraseña de sincronización</label><input id="k1" type="password" autocomplete="current-password" bind:value={c1} /></div>
      {:else}
        <p>Elige una <strong>contraseña de sincronización</strong>. Tu biblioteca se cifra con ella antes de subir a Drive, así que ni Google puede leerla.
          La necesitarás una vez en cada dispositivo que conectes.</p>
        <p class="aviso">Apúntala en un lugar seguro. Si la olvidas, nadie puede recuperar la copia de Drive (la de cada dispositivo sigue intacta).</p>
        <div class="fila">
          <div><label for="k1">Contraseña (mínimo 8 caracteres)</label><input id="k1" type="password" autocomplete="new-password" bind:value={c1} /></div>
          <div><label for="k2">Repítela</label><input id="k2" type="password" autocomplete="new-password" bind:value={c2} /></div>
        </div>
      {/if}
      {#if errorClave}<p class="error">{errorClave}</p>{/if}
      {#if sync.hayRemota === null && sync.mensaje}
        <p class="error">No se pudo consultar Google Drive: {sync.mensaje}</p>
        <div><button type="button" class="btn" onclick={comprobarRemota}>Reintentar</button></div>
      {:else}
        <div><button class="btn primario" disabled={sync.hayRemota === null}>{sync.hayRemota === null ? 'Comprobando Drive…' : 'Continuar'}</button></div>
      {/if}
    </form>
  {:else if sync.config.activo}
    <dl>
      <dt>Estado</dt><dd>{textoEstado[sync.estado]}</dd>
      <dt>Última sincronización</dt><dd>{fecha(sync.ultima)}</dd>
    </dl>
    {#if sync.mensaje}<p class={sync.estado === 'error' ? 'error' : 'suave'}>{sync.mensaje}</p>{/if}
    <p class="suave">Los cambios se suben solos unos segundos después de hacerlos, y al abrir la app se traen los de tus otros dispositivos.</p>
    <div class="fila" style="justify-content:flex-start">
      {#if sync.estado === 'sin-sesion'}
        <button class="btn primario" style="flex:0 0 auto" onclick={reconectar}>Conectar con Google</button>
      {:else}
        <button class="btn primario" style="flex:0 0 auto" disabled={sync.estado === 'sincronizando'} onclick={() => sincronizar()}>Sincronizar ahora</button>
      {/if}
      <button class="btn" style="flex:0 0 auto" onclick={() => confirm('¿Dejar de sincronizar este dispositivo? Sus datos se quedan en él y la copia de Drive no se borra.') && desactivar()}>Desactivar en este dispositivo</button>
    </div>
  {:else}
    <p>Guarda tu biblioteca, cifrada, en una carpeta privada de tu Google Drive y úsala desde el iPhone, el iPad, el móvil y el ordenador.
      Cada dispositivo sigue funcionando sin conexión y se pone al día cuando la recupera.</p>
    <p class="suave">Funciona en la versión web instalada (wilnapo-hub.github.io/biblioteca-personal) en cualquier dispositivo.
      Google no permite iniciar sesión desde los programas instalados con archivo (.exe, .dmg, .apk).</p>
    <div>
      <label for="cid">Identificador de cliente de Google (se configura una sola vez; ver instrucciones)</label>
      <input id="cid" bind:value={sync.config.clienteId} onchange={guardarConfig} placeholder="xxxxxxxx.apps.googleusercontent.com" />
    </div>
    <div><button class="btn primario" onclick={conectar} disabled={!sync.config.clienteId.trim()}>Conectar con Google Drive</button></div>
  {/if}
</section>

<style>
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.3rem 1rem; margin: 0; }
  dt { color: var(--texto-2); }
  dd { margin: 0; }
</style>
