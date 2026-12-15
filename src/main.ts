import { boot } from './app';
import './style.css';

boot();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* the page still plays if installation is blocked */
    });
  });
}
