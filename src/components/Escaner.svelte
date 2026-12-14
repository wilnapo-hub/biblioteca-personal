<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { BrowserMultiFormatOneDReader, type IScannerControls } from '@zxing/browser';
  import { analizar, esEanLibro } from '../lib/domain/isbn';

  let { onleido }: { onleido: (isbn: string) => void } = $props();

  let video: HTMLVideoElement;
  let flujo: MediaStream | null = null;
  let controles: IScannerControls | null = null;
  let bucle: ReturnType<typeof setTimeout> | null = null;
  let terminado = false;

  let estado = $state<'iniciando' | 'leyendo' | 'error'>('iniciando');
  let mensaje = $state('');
  let ultimoNoLibro = $state('');
  let motor = $state('');
  let camaras = $state<MediaDeviceInfo[]>([]);
  let camaraActual = $state<string | null>(null);
  let hayLinterna = $state(false);
  let linterna = $state(false);
  let manual = $state('');
  const esAndroid = /android/i.test(navigator.userAgent);

  function detener() {
    if (bucle) clearTimeout(bucle);
    bucle = null;
    controles?.stop();
    controles = null;
    flujo?.getTracks().forEach((t) => t.stop());
    flujo = null;
  }

  function leido(texto: string) {
    if (terminado) return;
    const limpio = texto.replace(/\D/g, '');
    if (esEanLibro(limpio)) {
      terminado = true;
      navigator.vibrate?.(80);
      detener();
      onleido(limpio);
    } else ultimoNoLibro = texto;
  }

  async function abrir(deviceId?: string) {
    detener();
    estado = 'iniciando';
    mensaje = '';
    if (!navigator.mediaDevices?.getUserMedia) {
      estado = 'error';
      mensaje = 'Este navegador no permite usar la cámara. Escribe el ISBN debajo.';
      return;
    }
    try {
      flujo = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
          : { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
      });
    } catch (e) {
      estado = 'error';
      const n = (e as Error).name;
      mensaje =
        n === 'NotAllowedError' || n === 'SecurityError'
          ? esAndroid
            ? 'No hay permiso para usar la cámara. En el teléfono: Ajustes → Aplicaciones → Biblioteca Personal (o Chrome) → Permisos → Cámara → Permitir. Después vuelve a abrir esta pantalla.'
            : 'No hay permiso para usar la cámara. Concédelo en los ajustes del navegador y vuelve a abrir esta pantalla.'
          : n === 'NotFoundError' || n === 'OverconstrainedError'
            ? 'No se ha encontrado una cámara utilizable en este dispositivo.'
            : n === 'NotReadableError'
              ? 'La cámara está siendo usada por otra aplicación. Ciérrala y vuelve a intentarlo.'
              : 'No se pudo abrir la cámara: ' + (e as Error).message;
      return;
    }

    const pista = flujo.getVideoTracks()[0];
    camaraActual = pista.getSettings().deviceId ?? null;
    // Enfoque continuo y linterna, si el teléfono lo permite (Android sí, iPhone no)
    try {
      const cap = (pista.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { focusMode?: string[]; torch?: boolean };
      if (cap.focusMode?.includes('continuous')) await pista.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] });
      hayLinterna = !!cap.torch;
    } catch {}
    try {
      camaras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    } catch {}

    video.srcObject = flujo;
    video.setAttribute('playsinline', 'true');
    try { await video.play(); } catch {}

    // 1.º el lector de códigos del propio sistema (Chrome/Android), más rápido y fiable; 2.º ZXing
    const BD = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> }; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
    let usarSistema = false;
    if (BD) {
      try { usarSistema = (await BD.getSupportedFormats()).includes('ean_13'); } catch {}
    }
    if (usarSistema && BD) {
      motor = 'lector del sistema';
      const detector = new BD({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
      const paso = async () => {
        if (!flujo || terminado) return;
        try {
          if (video.readyState >= 2) for (const c of await detector.detect(video)) leido(c.rawValue);
        } catch {}
        bucle = setTimeout(paso, 120);
      };
      paso();
    } else {
      motor = 'ZXing';
      const lector = new BrowserMultiFormatOneDReader();
      controles = await lector.decodeFromStream(flujo, video, (r) => { if (r) leido(r.getText()); });
    }
    estado = 'leyendo';
  }

  async function alternarLinterna() {
    const pista = flujo?.getVideoTracks()[0];
    if (!pista) return;
    try {
      linterna = !linterna;
      await pista.applyConstraints({ advanced: [{ torch: linterna } as MediaTrackConstraintSet] });
    } catch { linterna = false; }
  }

  function cambiarCamara() {
    if (camaras.length < 2) return;
    const i = camaras.findIndex((c) => c.deviceId === camaraActual);
    abrir(camaras[(i + 1) % camaras.length].deviceId);
  }

  function enviarManual(e: SubmitEvent) {
    e.preventDefault();
    if (analizar(manual).valido) { terminado = true; detener(); onleido(manual); }
    else ultimoNoLibro = manual;
  }

  onMount(() => abrir());
  onDestroy(detener);
</script>

<div class="escaner">
  <!-- svelte-ignore a11y_media_has_caption -->
  <video bind:this={video} playsinline muted autoplay></video>
  <div class="marco" aria-hidden="true"></div>
  {#if estado === 'leyendo'}
    <div class="botones">
      {#if hayLinterna}<button type="button" class="btn peq" onclick={alternarLinterna}>{linterna ? 'Apagar luz' : 'Luz'}</button>{/if}
      {#if camaras.length > 1}<button type="button" class="btn peq" onclick={cambiarCamara}>Cambiar cámara</button>{/if}
    </div>
  {/if}
</div>
{#if estado === 'iniciando'}<p class="suave">Abriendo la cámara…</p>{/if}
{#if estado === 'leyendo'}
  <p class="suave">Enfoca el código de barras de la contraportada (el que empieza por 978 o 979), a un palmo de distancia y con buena luz.</p>
  {#if ultimoNoLibro}<p class="suave">Leído {ultimoNoLibro}: no es un ISBN. Prueba con el otro código.</p>{/if}
{/if}
{#if estado === 'error'}
  <p class="error">{mensaje}</p>
  <button type="button" class="btn" onclick={() => abrir()}>Reintentar</button>
{/if}

<form class="manual fila" onsubmit={enviarManual}>
  <div style="flex: 2 1 12rem">
    <label for="man">¿No lo lee? Escribe los números del código</label>
    <input id="man" inputmode="numeric" autocomplete="off" bind:value={manual} placeholder="978…" />
  </div>
  <button class="btn" style="flex:0 0 auto">Usar</button>
</form>
{#if motor}<p class="suave diag">Lector: {motor}</p>{/if}

<style>
  .escaner { position: relative; max-width: 32rem; border-radius: var(--radio); overflow: hidden; background: #000; aspect-ratio: 4 / 3; }
  video { width: 100%; height: 100%; object-fit: cover; display: block; }
  .marco { position: absolute; inset: 30% 10%; border: 2px solid rgb(255 255 255 / 0.85); border-radius: 8px; box-shadow: 0 0 0 999px rgb(0 0 0 / 0.25); pointer-events: none; }
  .botones { position: absolute; bottom: 0.6rem; right: 0.6rem; display: flex; gap: 0.4rem; }
  .botones .btn { background: rgb(255 255 255 / 0.9); color: #111; }
  .manual { max-width: 32rem; margin-top: 0.75rem; }
  .diag { font-size: 0.75rem; }
</style>
