import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Strip the unbuilt GitHub Pages root-redirect guard from production HTML
      // (only needed if GitHub Pages accidentally serves raw repository root index.html).
      {
        name: 'strip-gh-root-guard',
        apply: 'build',
        transformIndexHtml(html: string): string {
          return html.replace(
            /\s*<script\s+data-gh-root-guard>[\s\S]*?<\/script>/i,
            '',
          );
        },
      },
      // Copies src/assets into dist/ and mirrors dist/ into docs/ so GitHub Pages
      // works automatically via GitHub Actions (dist/), Branch /docs, OR Branch /root!
      {
        name: 'copy-unbundled-src-assets-and-gh-docs',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = import.meta.dirname;
          const distDir = path.resolve(rootDir, 'dist');
          const docsDir = path.resolve(rootDir, 'docs');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');

          if (fs.existsSync(distDir)) {
            if (fs.existsSync(srcAssets)) {
              fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
            }
            const distIndex = path.join(distDir, 'index.html');
            if (fs.existsSync(distIndex)) {
              fs.copyFileSync(distIndex, path.join(distDir, '404.html'));
            }
            fs.writeFileSync(path.join(distDir, '.nojekyll'), '');

            // Mirror compiled dist/ into docs/ for zero-config GitHub Pages compatibility
            if (fs.existsSync(docsDir)) {
              fs.rmSync(docsDir, {recursive: true, force: true});
            }
            fs.cpSync(distDir, docsDir, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
