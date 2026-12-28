import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const root = fileURLToPath(new URL('.', import.meta.url));
// 최신 Apps Script 코드의 서버 버전 (apps-script/Code.js 둘째 줄) — 화면이 실제 서버와 비교해 갱신이 필요한지 알려 준다
const gasVersion = (() => { try { return /서버 버전 ([0-9a-f]{8})/.exec(readFileSync(fileURLToPath(new URL('../apps-script/Code.js', import.meta.url)), 'utf8').slice(0, 400))?.[1] || ''; } catch { return ''; } })();

export default defineConfig({
  root,
  base: './',
  plugins: [react()],
  // 화면 왼쪽 아래에 보이는 버전(배포 시각, 한국 시간) — 새 버전이 떴는지 확인용
  define: { __BUILD__: JSON.stringify(new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')), __GAS_LATEST__: JSON.stringify(gasVersion) },
  envDir: fileURLToPath(new URL('..', import.meta.url)),
  // OUT_DIR=dist/test 처럼 주면 그곳에 만든다 (테스트 페이지)
  build: { outDir: process.env.OUT_DIR ? fileURLToPath(new URL(`../${process.env.OUT_DIR}`, import.meta.url)) : fileURLToPath(new URL('../dist', import.meta.url)), emptyOutDir: true },
  server: { port: 5173 },
});
