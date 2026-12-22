import { defineConfig } from 'vite';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const build = `${pkg.version}+${new Date().toISOString().slice(0, 19).replace(/\D/g, '')}`;

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(build) },
  build: { target: ['es2020', 'safari14'] },
  test: { include: ['tests/**/*.test.ts'] },
  plugins: [{
    // sw.js debe cambiar en cada build para que el navegador detecte la actualización
    name: 'sw-build-id', apply: 'build',
    closeBundle() {
      const f = 'dist/sw.js';
      if (!existsSync(f)) return;
      // imágenes de las películas y todos los módulos con hash (también los que se cargan al usarlos: revelado, diagnóstico, hoja de contactos)
      const art = [
        ...(existsSync('dist/films') ? readdirSync('dist/films').map((n) => `./films/${n}`) : []),
        ...(existsSync('dist/assets') ? readdirSync('dist/assets').filter((n) => n.endsWith('.js')).map((n) => `./assets/${n}`) : []),
      ].join(',');
      writeFileSync(f, readFileSync(f, 'utf8').replaceAll('__BUILD__', build).replaceAll('__ART__', art));
    },
  }],
});
