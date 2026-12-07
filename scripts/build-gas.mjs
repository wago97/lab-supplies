// server/gas/entry.ts → apps-script/Code.js (Apps Script에 그대로 붙여넣는 파일)
import { build } from 'esbuild';
import { writeFileSync, readFileSync } from 'node:fs';

const FUNCS = ['doPost', 'doGet', 'setup', 'installTriggers', 'dailyJobs', 'clearCache', 'onEdit'];

const result = await build({
  entryPoints: ['server/gas/entry.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'LabApp',
  target: 'es2019',
  charset: 'utf8',
  write: false,
  legalComments: 'none',
});
const header = `// ⚠️ 자동 생성 파일입니다. 직접 고치지 말고 'npm run build:gas'로 다시 만드세요.\n// 물품 관리 API · ${new Date().toISOString().slice(0, 10)}\n`;
const footer = FUNCS.map((f) => `function ${f}(e) { return LabApp.${f}(e); }`).join('\n');
const code = header + result.outputFiles[0].text + '\n' + footer + '\n';
writeFileSync('apps-script/Code.js', code);
const manifest = readFileSync('server/gas/appsscript.json', 'utf8');
writeFileSync('apps-script/appsscript.json', manifest);
console.log(`apps-script/Code.js ${(code.length / 1024).toFixed(1)} KB`);
