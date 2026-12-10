import { boot } from './src/main.js';

const dismissSplash = () => document.getElementById('boot-splash')?.remove();

boot().then(dismissSplash).catch((error) => {
  dismissSplash();
  console.error(error);
  const root = document.getElementById('modal-root') ?? document.body;
  root.innerHTML = `
    <div class="modal-backdrop boot-error">
      <div class="modal-card">
        <header class="modal-head">
          <div>
            <h2>The desk could not open</h2>
            <p>WebGL or a modern browser is required for the three-dimensional newsroom.</p>
          </div>
        </header>
        <div class="modal-body">
          <p class="small">${String(error?.message ?? error).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</p>
          <p class="small">Try a current Chrome, Firefox, Safari or Edge build with hardware acceleration enabled, then reload.</p>
        </div>
      </div>
    </div>`;
});
