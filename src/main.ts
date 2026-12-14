import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { arrancar } from './lib/app.svelte';
import { iniciarSync } from './lib/sync/sincronizacion.svelte';

// El service worker (funcionamiento sin conexión) solo hace falta en la versión web instalable.
// En los programas de Windows/macOS y en la app de Android los archivos ya van dentro del instalador.
const esWeb = location.protocol === 'https:' && !location.hostname.endsWith('localhost');
if (esWeb) import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }));

arrancar().then(iniciarSync);
mount(App, { target: document.getElementById('app')! });
