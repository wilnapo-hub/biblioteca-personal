<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { BrowserMultiFormatOneDReader, type IScannerControls } from '@zxing/browser';
  import { esEanLibro } from '../lib/domain/isbn';

  let { onleido }: { onleido: (isbn: string) => void } = $props();

  let video: HTMLVideoElement;
  let controles: IScannerControls | null = null;
  let estado = $state<'iniciando' | 'leyendo' | 'error'>('iniciando');
  let mensaje = $state('');
  let ultimoNoLibro = $state('');

  onMount(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      estado = 'error';
      mensaje = 'Este navegador no permite usar la cámara. Escribe el ISBN a mano.';
      return;
    }
    try {
      const lector = new BrowserMultiFormatOneDReader();
      controles = await lector.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } },
        video,
        (r) => {
          if (!r) return;
          const texto = r.getText();
          if (esEanLibro(texto)) {
            navigator.vibrate?.(80);
            controles?.stop();
            controles = null;
            onleido(texto);
          } else {
            ultimoNoLibro = texto; // p. ej. el código de precio de 5 cifras o un EAN que no es ISBN
          }
        }
      );
      estado = 'leyendo';
    } catch (e) {
      estado = 'error';
      const n = (e as Error).name;
      mensaje =
        n === 'NotAllowedError'
          ? 'No hay permiso para usar la cámara. Concédelo en los ajustes del navegador o escribe el ISBN a mano.'
          : n === 'NotFoundError'
            ? 'No se ha encontrado ninguna cámara en este dispositivo.'
            : 'No se pudo abrir la cámara: ' + (e as Error).message;
    }
  });

  onDestroy(() => controles?.stop());
</script>

<div class="escaner">
  <!-- svelte-ignore a11y_media_has_caption -->
  <video bind:this={video} playsinline muted></video>
  <div class="marco" aria-hidden="true"></div>
</div>
{#if estado === 'iniciando'}<p class="suave">Abriendo la cámara…</p>{/if}
{#if estado === 'leyendo'}
  <p class="suave">Enfoca el código de barras de la contraportada (el que empieza por 978 o 979).</p>
  {#if ultimoNoLibro}<p class="suave">Leído {ultimoNoLibro}: no es un ISBN. Prueba con el otro código.</p>{/if}
{/if}
{#if estado === 'error'}<p class="error">{mensaje}</p>{/if}

<style>
  .escaner { position: relative; max-width: 32rem; border-radius: var(--radio); overflow: hidden; background: #000; aspect-ratio: 4 / 3; }
  video { width: 100%; height: 100%; object-fit: cover; display: block; }
  .marco { position: absolute; inset: 30% 12%; border: 2px solid rgb(255 255 255 / 0.85); border-radius: 8px; box-shadow: 0 0 0 999px rgb(0 0 0 / 0.25); }
</style>
