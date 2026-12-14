import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { arrancar } from './lib/app.svelte';
import { registerSW } from 'virtual:pwa-register';

registerSW({ immediate: true });
arrancar();
mount(App, { target: document.getElementById('app')! });
