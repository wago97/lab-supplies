// server/gas/entry.ts → apps-script/Code.js (Apps Script에 그대로 붙여넣는 파일)
import { build } from 'esbuild';
import { writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const FUNCS = ['doPost', 'doGet', 'setup', 'installTriggers', 'dailyJobs', 'clearCache', 'onEdit', 'authorize'];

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
// 서버 버전: 코드 내용으로 만든 8자리 (내용이 같으면 같은 번호). 사이트 왼쪽 아래에서 최신인지 비교한다.
const body = result.outputFiles[0].text;
const kst = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
const ver = createHash('sha256').update(body).digest('hex').slice(0, 8);
const header = `// ⚠️ 자동 생성 파일입니다. 직접 고치지 말고 'npm run build:gas'로 다시 만드세요.\n// 물품 관리 API · ${kst} (한국 시간) · 서버 버전 ${ver}\n`;
const footer = FUNCS.map((f) => `function ${f}(e) { return LabApp.${f}(e); }`).join('\n');
const code = header + body.replaceAll('__GAS_VERSION__', ver) + '\n' + footer + '\n';
writeFileSync('apps-script/Code.js', code);
const manifest = readFileSync('server/gas/appsscript.json', 'utf8');
writeFileSync('apps-script/appsscript.json', manifest);
console.log(`apps-script/Code.js ${(code.length / 1024).toFixed(1)} KB · 서버 버전 ${ver}`);
