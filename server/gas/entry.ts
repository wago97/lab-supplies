// Apps Script 진입점. build-gas가 이 파일을 묶어 apps-script/Code.js를 만들고 전역 함수를 붙인다.
import { handle, Env, SessionStore } from '../src/router';
import type { Mailer } from '../src/ctx';
import { SheetsDb } from './SheetsDb';
import { seedBase } from '../src/seed';
import { dailyJobs as runDaily } from '../src/jobs';
import { computeScope } from '../src/domain/scope';
import type { User } from '../src/types';
import { TABLES } from '../src/schema';

const props = () => PropertiesService.getScriptProperties();
const SESSION_TTL = 6 * 3600;

const sessions: SessionStore = {
  get: (t) => CacheService.getScriptCache().get(`sess:${t}`),
  put: (t, uid) => CacheService.getScriptCache().put(`sess:${t}`, uid, SESSION_TTL),
  remove: (t) => CacheService.getScriptCache().remove(`sess:${t}`),
};

const mailer: Mailer = {
  quota: () => MailApp.getRemainingDailyQuota(),
  send: (m) => {
    const to = m.to && m.to.length ? m.to.join(',') : Session.getEffectiveUser().getEmail();
    MailApp.sendEmail({ to, bcc: m.bcc?.join(','), subject: m.subject, body: m.body, name: '물품 관리' });
  },
};

function verifyIdToken(idToken: string): string | null {
  const clientId = props().getProperty('GOOGLE_CLIENT_ID');
  if (!clientId) throw new Error('스크립트 속성 GOOGLE_CLIENT_ID가 없습니다.');
  const res = UrlFetchApp.fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  const info = JSON.parse(res.getContentText());
  if (info.aud !== clientId) return null;
  if (info.email_verified !== 'true' && info.email_verified !== true) return null;
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(info.iss)) return null;
  if (Number(info.exp) * 1000 < Date.now()) return null;
  return String(info.email || '').toLowerCase() || null;
}

/** 거래명세서 사진 글자 인식: 사진은 '물품관리 거래명세서' 폴더에 남기고, 사본을 구글 문서로 바꿔(OCR) 글자를 읽은 뒤 사본은 지운다.
 *  appsscript.json에 Drive 고급 서비스와 drive 권한이 있어야 한다 (SETUP.md 참고) */
const SLIP_FOLDER = '물품관리 거래명세서';
function ocrImage(b64: string, mime: string, name: string) {
  const D = (globalThis as any).Drive;
  if (!D) throw new Error('Apps Script에서 Drive 서비스가 켜져 있지 않습니다. 새 appsscript.json을 붙여넣고 권한을 허용해 주세요.');
  const blob = Utilities.newBlob(Utilities.base64Decode(b64), mime, name);
  const it = DriveApp.getFoldersByName(SLIP_FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(SLIP_FOLDER);
  const photo = folder.createFile(blob);
  let docId = '';
  try {
    if (D.Files.create) docId = D.Files.create({ name: `OCR_${name}`, mimeType: 'application/vnd.google-apps.document', parents: [folder.getId()] }, blob, { ocrLanguage: 'ko' }).id; // Drive v3
    else docId = D.Files.insert({ title: `OCR_${name}`, parents: [{ id: folder.getId() }] }, blob, { ocr: true, ocrLanguage: 'ko' }).id; // Drive v2
    const res = UrlFetchApp.fetch(`https://www.googleapis.com/drive/v3/files/${docId}/export?mimeType=text/plain`, { headers: { Authorization: `Bearer ${ScriptApp.getOAuthToken()}` }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error(`글자 인식 결과를 읽지 못했습니다 (${res.getResponseCode()}).`);
    return { text: res.getContentText('UTF-8').replace(/^\uFEFF/, ''), fileId: photo.getId(), url: photo.getUrl() };
  } finally {
    if (docId) try { DriveApp.getFileById(docId).setTrashed(true); } catch { /* 사본 지우기 실패는 무시 */ }
  }
}

function env(): Env {
  const db = new SheetsDb();
  // 로그인 확인 · 권한 계산에 쓰는 탭을 한 번에 미리 읽어 둔다
  db.prefetch();
  return { db, mailer, sessions, verifyIdToken, now: () => new Date(), appUrl: props().getProperty('APP_URL') || '', ocr: ocrImage };
}

function json(o: unknown) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

export function doPost(e: GoogleAppsScript.Events.DoPost) {
  let req: any;
  try {
    req = JSON.parse(e.postData.contents);
  } catch {
    return json({ ok: false, error: { code: 'bad_request', message: '잘못된 요청입니다.' } });
  }
  return json(handle(env(), req));
}

export function doGet() {
  return json({ ok: true, data: { service: '물품 관리 API', time: new Date().toISOString() } });
}

/** 처음 1회: 탭 · 머리글 만들기, 기본값 넣기, 매일 트리거 설치 */
export function setup() {
  const made = SheetsDb.ensureSheets();
  SheetsDb.clearCache();
  const db = new SheetsDb();
  db.transact(() => seedBase(db, props().getProperty('FIRST_ADMIN_EMAIL') || '', new Date()));
  installTriggers();
  const msg = `준비 완료. 새로 만든 탭: ${made.join(', ') || '없음'}`;
  Logger.log(msg);
  return msg;
}

export function installTriggers() {
  for (const t of ScriptApp.getProjectTriggers()) if (t.getHandlerFunction() === 'dailyJobs') ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger('dailyJobs').timeBased().everyDays(1).atHour(9).inTimezone('Asia/Seoul').create();
}

export function dailyJobs() {
  // 하루 한 번 캐시를 비워 시트와 다시 맞춘다
  SheetsDb.clearCache();
  const e = env();
  const system: User = {
    id: 'system', name: '물품 관리', email: '', roles: ['site_admin'], team_id: '', work_site_id: '', enrollment: 'enrolled',
    active: true, registered_by: '', registered_at: '', last_login_at: '',
  };
  const log = e.db.transact(() => runDaily({ db: e.db, mailer, now: new Date(), user: system, scope: computeScope(e.db, system), appUrl: e.appUrl }));
  Logger.log(log.join('\n'));
}

export function clearCache() {
  SheetsDb.clearCache();
}

/** 시트를 직접 고치면 그 탭의 읽기 캐시를 비운다 */
export function onEdit(e: GoogleAppsScript.Events.SheetsOnEdit) {
  try {
    const name = e.range.getSheet().getName();
    if ((TABLES as string[]).includes(name)) CacheService.getScriptCache().remove(`v:${name}`);
  } catch {
    /* 무시 */
  }
}

/** 편집기에서 한 번 실행: 새 권한(드라이브 · 사진 글자 인식)을 허용받고, 거래명세서 폴더를 만든다 */
export function authorize() {
  const it = DriveApp.getFoldersByName(SLIP_FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(SLIP_FOLDER);
  Logger.log(`권한 확인 완료 · 거래명세서 사진 폴더: ${folder.getUrl()}`);
  return folder.getUrl();
}
