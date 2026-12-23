import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';

const PKG_VERSION = '1.1.1';

function collectAssetFiles(distDir: string, subdir = 'assets'): string[] {
  const target = path.join(distDir, subdir);
  if (!fs.existsSync(target)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const rel = path.posix.join(subdir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectAssetFiles(distDir, rel));
    } else if (/\.(js|css|svg|png|woff2?)$/i.test(entry.name)) {
      files.push(`./${rel}`);
    }
  }
  return files.sort();
}

function injectSwPrecachePlugin(): Plugin {
  return {
    name: 'ptc-sw-precache-inject',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      const swPath = path.join(distDir, 'sw.js');
      if (!fs.existsSync(swPath)) {
        throw new Error(`Expected built service worker at ${swPath}`);
      }
      const hashedAssets = collectAssetFiles(distDir, 'assets');
      const appShell = [
        './',
        './index.html',
        './manifest.webmanifest',
        './icon.svg',
        ...hashedAssets,
      ];

      const hash = crypto.createHash('sha256');
      for (const rel of appShell) {
        const cleanRel = rel === './' ? 'index.html' : rel.slice(2);
        const full = path.join(distDir, cleanRel);
        if (fs.existsSync(full)) {
          hash.update(rel);
          hash.update(fs.readFileSync(full));
        }
      }
      const buildHash = hash.digest('hex').slice(0, 8);
      const cacheName = `price-truth-companion-v${PKG_VERSION}-${buildHash}`;

      let swSource = fs.readFileSync(swPath, 'utf8');
      swSource = swSource.replace(
        /const CACHE_NAME = [^;]+;/,
        `const CACHE_NAME = '${cacheName}';`,
      );
      swSource = swSource.replace(
        /const APP_SHELL = \[[\s\S]*?\];/,
        `const APP_SHELL = ${JSON.stringify(appShell, null, 2)};`,
      );
      fs.writeFileSync(swPath, swSource, 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [preact(), injectSwPrecachePlugin()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
});
