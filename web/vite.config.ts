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
  build: { outDir: fileURLToPath(new URL('../dist', import.meta.url)), emptyOutDir: true },
  server: { port: 5173 },
});
