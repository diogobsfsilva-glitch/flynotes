import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

/** Escreve no service worker a lista de ficheiros desta versão, para a aplicação abrir sem rede desde a primeira visita. */
function precache() {
  let out = 'dist';
  return {
    name: 'flynotes-precache', apply: 'build' as const,
    configResolved(c: { build: { outDir: string } }) { out = c.build.outDir; },
    closeBundle() {
      const files = readdirSync(`${out}/assets`).filter((f) => /\.(js|mjs|css|woff2?)$/.test(f)).sort();
      const id = createHash('sha256').update(readFileSync(`${out}/index.html`)).update(files.join()).digest('hex').slice(0, 12);
      const sw = readFileSync(`${out}/sw.js`, 'utf8').replace('__BUILD_ID__', id).replace('/*__ASSETS__*/', files.map((f) => JSON.stringify('/assets/' + f)).join(','));
      writeFileSync(`${out}/sw.js`, sw);
    },
  };
}

export default defineConfig({
  plugins: [react(), precache()],
  // Versão e data de compilação, mostradas em Ajuda → Sobre a FlyNotes
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
