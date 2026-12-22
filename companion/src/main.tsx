import { render } from 'preact';
import { App } from './App.js';
import './style.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Offline cache registration is best-effort
    });
  });
}

const root = document.getElementById('app');
if (root) {
  render(<App />, root);
}
