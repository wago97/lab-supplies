import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root,
  base: './',
  plugins: [react()],
  // 화면 왼쪽 아래에 보이는 버전(배포 시각, 한국 시간) — 새 버전이 떴는지 확인용
  define: { __BUILD__: JSON.stringify(new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')) },
  envDir: fileURLToPath(new URL('..', import.meta.url)),
  // OUT_DIR=dist/test 처럼 주면 그곳에 만든다 (테스트 페이지)
  build: { outDir: process.env.OUT_DIR ? fileURLToPath(new URL(`../${process.env.OUT_DIR}`, import.meta.url)) : fileURLToPath(new URL('../dist', import.meta.url)), emptyOutDir: true },
  server: { port: 5173 },
});
