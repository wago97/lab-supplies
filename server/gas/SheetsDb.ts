// 구글 시트 저장소. 탭 하나 = 테이블 하나, 첫 행 = 머리글. 모든 셀은 일반 텍스트(@)로 저장한다.
// 읽기: CacheService에 탭별로 보관(6시간) → 없을 때만 시트를 읽는다. 저장 안(잠금 중)에서도 캐시를 쓴다.
// 저장: 잠금 안에서 바꾼 줄만 시트에 쓰고, 끝나면 새 내용을 캐시에 다시 넣는다(다음 읽기가 시트를 안 건드리게).
// 시트를 직접 고치면 onEdit가 그 탭의 캐시를 지우므로 다음 읽기에서 시트를 새로 읽는다.
import { Db, RowTypes, decodeRow, normalizeRow } from '../src/db';
import { SCHEMA, TableName, TABLES, columnsOf } from '../src/schema';
import { encodeCell } from '../src/db';

interface TableState {
  rows: any[] | null; // null이면 아직 안 읽음
  header: string[];
  dirty: Set<string>;
  appended: any[];
  rewrite: boolean;
  /** 시트 중간에 빈 줄이 있어 행 번호를 믿을 수 없음 */
  gap: boolean;
}

/** 캐시에 넣는 탭 내용: 머리글 · 행 · 빈 줄 여부 */
interface Cached { h: string[]; r: any[]; g: boolean }

const CACHE_TTL = 21_600; // 6시간 (CacheService 최대)
const CHUNK = 90_000;
/** 줄만 쌓이고 거의 읽지 않는 탭: 저장 때 캐시를 다시 쓰지 않는다 */
const APPEND_DROP: TableName[] = ['audit_logs', 'notifications'];

export class SheetsDb implements Db {
  private ss = SpreadsheetApp.getActiveSpreadsheet();
  private cache = CacheService.getScriptCache();
  private state = new Map<TableName, TableState>();
  private inTx = false;

  private sheet(t: TableName): GoogleAppsScript.Spreadsheet.Sheet {
    const sh = this.ss.getSheetByName(t);
    if (!sh) throw new Error(`시트 탭 '${t}'이 없습니다. Apps Script에서 setup을 실행하세요.`);
    return sh;
  }

  private st(t: TableName): TableState {
    let s = this.state.get(t);
    if (!s) {
      s = { rows: null, header: [], dirty: new Set(), appended: [], rewrite: false, gap: false };
      this.state.set(t, s);
    }
    return s;
  }

  private readCache(t: TableName): Cached | null {
    const ver = this.cache.get(`v:${t}`);
    if (!ver) return null;
    const [v, n] = ver.split(':');
    const keys = Array.from({ length: Number(n) }, (_, i) => `d:${t}:${v}:${i}`);
    const got = this.cache.getAll(keys);
    if (keys.some((k) => got[k] === undefined || got[k] === null)) return null;
    try {
      const c = JSON.parse(keys.map((k) => got[k]).join(''));
      return c && Array.isArray(c.r) && Array.isArray(c.h) ? c : null;
    } catch {
      return null;
    }
  }

  private writeCache(t: TableName, c: Cached) {
    const json = JSON.stringify(c);
    const v = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const parts: Record<string, string> = {};
    let n = 0;
    for (let i = 0; i < json.length; i += CHUNK) parts[`d:${t}:${v}:${n++}`] = json.slice(i, i + CHUNK);
    try {
      this.cache.putAll(parts, CACHE_TTL);
      this.cache.put(`v:${t}`, `${v}:${n}`, CACHE_TTL);
    } catch {
      this.cache.remove(`v:${t}`);
    }
  }

  private readSheet(t: TableName): Cached {
    const values = this.sheet(t).getDataRange().getValues();
    const header = (values[0] || []).map((h) => String(h).trim());
    const cols = columnsOf(t);
    const idx = cols.map((c) => header.indexOf(c));
    const rows: any[] = [];
    for (let r = 1; r < values.length; r++) {
      const line = values[r];
      if (!line.some((v) => v !== '' && v !== null)) continue;
      rows.push(decodeRow(t, idx.map((i) => (i < 0 ? '' : line[i]))));
    }
    return { h: header.filter(Boolean).length ? header : cols, r: rows, g: rows.length !== Math.max(0, values.length - 1) };
  }

  private load(t: TableName): TableState {
    const s = this.st(t);
    if (s.rows) return s;
    let c = this.readCache(t);
    if (!c) {
      c = this.readSheet(t);
      // 잠금 안: 방금 읽은 값이 최신이므로 바로 캐시에 넣는다.
      // 잠금 밖: 그사이 저장이 끝나 새 캐시가 생겼다면 옛 값으로 덮어쓰지 않는다.
      if (this.inTx || !this.cache.get(`v:${t}`)) this.writeCache(t, c);
    }
    s.header = c.h;
    s.gap = c.g;
    // 빈 줄이 끼어 있으면 행 번호가 어긋나므로 저장할 때 통째로 다시 쓴다
    if (c.g) s.rewrite = true;
    s.rows = [...c.r, ...s.appended]; // 읽기 전에 추가한 행
    return s;
  }

  all<K extends TableName>(t: K): RowTypes[K][] {
    const s = this.load(t);
    return s.rows as RowTypes[K][];
  }
  get<K extends TableName>(t: K, id: string): RowTypes[K] | undefined {
    return this.all(t).find((r: any) => r.id === id);
  }
  insert<K extends TableName>(t: K, row: Partial<RowTypes[K]> & { id: string }): RowTypes[K] {
    if (!this.inTx) throw new Error('쓰기는 transact 안에서만 할 수 있습니다.');
    const s = this.st(t);
    const r = normalizeRow(t, row);
    if (s.rows) s.rows.push(r);
    s.appended.push(r);
    return r;
  }
  update<K extends TableName>(t: K, id: string, patch: Partial<RowTypes[K]>): RowTypes[K] {
    if (!this.inTx) throw new Error('쓰기는 transact 안에서만 할 수 있습니다.');
    const s = this.load(t);
    const i = s.rows!.findIndex((r) => r.id === id);
    if (i < 0) throw new Error(`${t} ${id} 없음`);
    const r = { ...s.rows![i], ...patch };
    s.rows![i] = r;
    if (!s.appended.some((a) => a.id === id)) s.dirty.add(id);
    else s.appended = s.appended.map((a) => (a.id === id ? r : a));
    return r;
  }
  remove<K extends TableName>(t: K, id: string): void {
    if (!this.inTx) throw new Error('쓰기는 transact 안에서만 할 수 있습니다.');
    const s = this.load(t);
    s.rows = s.rows!.filter((r) => r.id !== id);
    s.appended = s.appended.filter((r) => r.id !== id);
    s.rewrite = true;
  }

  private encode(t: TableName, header: string[], row: any): string[] {
    const types = SCHEMA[t] as Record<string, string>;
    return header.map((h) => (h in types ? encodeCell(types[h], row[h]) : ''));
  }

  private flush() {
    this.state.forEach((s, t) => {
      const touched = s.rewrite || s.dirty.size || s.appended.length;
      if (!touched) return;
      const sh = this.sheet(t);
      if (!s.header.length) s.header = columnsOf(t);
      // 코드에 새로 생긴 열이 시트에 없으면 머리글 끝에 붙인다 (setup을 다시 돌리지 않아도 저장되게)
      const missing = columnsOf(t).filter((c) => !s.header.includes(c));
      if (missing.length) {
        const at = Math.max(s.header.length, sh.getLastColumn());
        while (s.header.length < at) s.header.push('');
        sh.getRange(1, at + 1, 1, missing.length).setValues([missing]);
        s.header = [...s.header, ...missing];
      }
      const width = s.header.length;
      if (s.rows && (s.rewrite || s.dirty.size > 15)) {
        const data = s.rows.map((r) => this.encode(t, s.header, r));
        const last = sh.getLastRow();
        if (last > 1) sh.getRange(2, 1, last - 1, Math.max(width, sh.getLastColumn())).clearContent();
        if (data.length) sh.getRange(2, 1, data.length, width).setNumberFormat('@').setValues(data);
        s.gap = false;
      } else {
        if (s.rows && s.dirty.size) {
          const appendedIds = new Set(s.appended.map((a) => a.id));
          s.rows.forEach((r, i) => {
            // 서식(@)은 setup에서 탭 전체에 걸어 두었으므로 고친 줄은 값만 쓴다
            if (s.dirty.has(r.id) && !appendedIds.has(r.id)) sh.getRange(i + 2, 1, 1, width).setValues([this.encode(t, s.header, r)]);
          });
        }
        if (s.appended.length) {
          const data = s.appended.map((r) => this.encode(t, s.header, r));
          sh.getRange(sh.getLastRow() + 1, 1, data.length, width).setNumberFormat('@').setValues(data);
        }
      }
      // 캐시를 지우지 않고 새 내용으로 바꿔 둔다
      if (s.rows) {
        this.writeCache(t, { h: s.header, r: s.rows, g: s.gap });
      } else {
        // 읽지 않고 줄만 추가한 탭(기록 · 알림함)
        if (APPEND_DROP.includes(t)) {
          // 감사 기록은 계속 커지고 거의 읽지 않으므로 캐시를 고쳐 쓰지 않고 지운다 (다음에 읽을 때만 시트에서 읽음)
          this.cache.remove(`v:${t}`);
        } else {
          // 캐시가 있으면 거기에 이어 붙이고, 없으면 그대로 둔다 (저장할 때 시트 전체를 다시 읽지 않음)
          const c = this.readCache(t);
          if (c) this.writeCache(t, { h: c.h, r: [...c.r, ...s.appended], g: c.g });
        }
      }
    });
    SpreadsheetApp.flush();
  }

  transact<R>(fn: () => R): R {
    if (this.inTx) return fn();
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(25_000)) throw new Error('다른 사용자의 저장이 진행 중입니다. 잠시 후 다시 시도하세요.');
    try {
      this.inTx = true;
      this.state = new Map();
      const result = fn();
      this.flush();
      return result;
    } catch (e) {
      throw e;
    } finally {
      this.inTx = false;
      this.state = new Map();
      lock.releaseLock();
    }
  }

  // ── 설치용 ──
  static ensureSheets(): string[] {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const made: string[] = [];
    for (const t of TABLES) {
      let sh = ss.getSheetByName(t);
      const cols = columnsOf(t);
      if (!sh) {
        sh = ss.insertSheet(t);
        made.push(t);
      }
      const current = sh.getLastColumn() > 0 ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String) : [];
      const missing = cols.filter((c) => !current.includes(c));
      if (!current.filter(Boolean).length) sh.getRange(1, 1, 1, cols.length).setValues([cols]);
      else if (missing.length) {
        sh.getRange(1, current.length + 1, 1, missing.length).setValues([missing]);
        // 새로 생긴 active 열은 기존 행을 '사용 중'으로 채운다 (빈칸은 false로 읽히므로)
        const ai = missing.indexOf('active');
        const n = sh.getLastRow() - 1;
        if (ai >= 0 && n > 0) sh.getRange(2, current.length + 1 + ai, n, 1).setValues(Array.from({ length: n }, () => ['TRUE']));
      }
      const width = Math.max(cols.length, sh.getLastColumn());
      sh.getRange(1, 1, sh.getMaxRows(), width).setNumberFormat('@');
      sh.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#FAF8F3');
      sh.setFrozenRows(1);
    }
    const blank = ss.getSheetByName('Sheet1') || ss.getSheetByName('시트1');
    if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
    return made;
  }

  static clearCache() {
    CacheService.getScriptCache().removeAll(TABLES.map((t) => `v:${t}`));
  }
}
