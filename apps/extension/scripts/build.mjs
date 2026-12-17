import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { generateIconPng } from './gen-icons.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

async function main() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  // 1) Popup React App 빌드 (dist/popup.html + assets)
  await build({
    root: rootDir,
    configFile: false,
    plugins: [react(), tailwindcss()],
    base: './',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      rollupOptions: {
        input: {
          popup: path.join(rootDir, 'popup.html'),
        },
      },
    },
  });

  // 2) Background Service Worker (단일 ES 모듈 파일 dist/background.js)
  await build({
    root: rootDir,
    configFile: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      lib: {
        entry: path.join(rootDir, 'src/background/index.ts'),
        formats: ['es'],
        fileName: () => 'background.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 3) Content Script (단일 IIFE 파일 dist/content.js — 어떤 웹사이트에서도 CSP/모듈 충돌 없음)
  await build({
    root: rootDir,
    configFile: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      lib: {
        entry: path.join(rootDir, 'src/content/index.ts'),
        name: 'RiverScrapContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 4) Auth Handoff Script (Vercel 로그인 완료 탭 → 확장 프로그램 안전 전달)
  await build({
    root: rootDir,
    configFile: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      lib: {
        entry: path.join(rootDir, 'src/content/auth-handoff.ts'),
        name: 'RiverScrapAuthHandoff',
        formats: ['iife'],
        fileName: () => 'auth-handoff.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 5) manifest.json 복사 및 PNG 아이콘(16, 48, 128px) 생성
  fs.copyFileSync(path.join(rootDir, 'manifest.json'), path.join(distDir, 'manifest.json'));
  const iconsDir = path.join(distDir, 'icons');
  fs.mkdirSync(iconsDir, { recursive: true });
  for (const size of [16, 48, 128]) {
    fs.writeFileSync(path.join(iconsDir, `icon-${size}.png`), generateIconPng(size));
  }

  console.log('\n✓ RiverScrap extension built successfully -> apps/extension/dist');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
