// 구글 시트 저장소. 탭 하나 = 테이블 하나, 첫 행 = 머리글. 모든 셀은 일반 텍스트(@)로 저장한다.
// 읽기: 잠금 밖에서는 CacheService(10분) → 없으면 시트. 쓰기: 잠금 안에서 시트를 새로 읽고, 끝나면 한꺼번에 기록.
import { Db, RowTypes, decodeRow, normalizeRow } from '../src/db';
import { SCHEMA, TableName, TABLES, columnsOf } from '../src/schema';
import { encodeCell } from '../src/db';

interface TableState {
  rows: any[] | null; // null이면 아직 안 읽음
  header: string[];
  dirty: Set<string>;
  appended: any[];
  rewrite: boolean;
}

const CACHE_TTL = 600;
const CHUNK = 90_000;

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
      s = { rows: null, header: [], dirty: new Set(), appended: [], rewrite: false };
      this.state.set(t, s);
    }
    return s;
  }

  private readCache(t: TableName): any[] | null {
    const ver = this.cache.get(`v:${t}`);
    if (!ver) return null;
    const [v, n] = ver.split(':');
    const keys = Array.from({ length: Number(n) }, (_, i) => `d:${t}:${v}:${i}`);
    const got = this.cache.getAll(keys);
    if (keys.some((k) => got[k] === undefined || got[k] === null)) return null;
    try {
      return JSON.parse(keys.map((k) => got[k]).join(''));
    } catch {
      return null;
    }
  }

  private writeCache(t: TableName, rows: any[]) {
    const json = JSON.stringify(rows);
    const v = Date.now().toString(36);
    const parts: Record<string, string> = {};
    let n = 0;
    for (let i = 0; i < json.length; i += CHUNK) parts[`d:${t}:${v}:${n++}`] = json.slice(i, i + CHUNK);
    try {
      this.cache.putAll(parts, CACHE_TTL + 60);
      this.cache.put(`v:${t}`, `${v}:${n}`, CACHE_TTL);
    } catch {
      this.cache.remove(`v:${t}`);
    }
  }

  private load(t: TableName): TableState {
    const s = this.st(t);
    if (s.rows) return s;
    if (!this.inTx) {
      const cached = this.readCache(t);
      if (cached) {
        s.rows = cached;
        s.header = columnsOf(t);
        return s;
      }
    }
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
    // 빈 줄을 건너뛰었다면 행 번호가 어긋나므로 저장할 때 통째로 다시 쓴다
    s.rewrite = rows.length !== values.length - 1;
    rows.push(...s.appended); // 읽기 전에 추가한 행
    s.rows = rows;
    s.header = header.length ? header : cols;
    if (!this.inTx) this.writeCache(t, rows);
    return s;
  }

  all<K extends TableName>(t: K): RowTypes[K][] {
    const s = this.load(t);
    return s.rows as RowTypes[K][];
  }
  get<K extends TableName>(t: K, id: string): RowTypes[K] | undefined {
    return this.all(t).find((r: any) => r.id === id);
  }
  insert<K extends TableName>(t: K, row: RowTypes[K]): RowTypes[K] {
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
      const width = s.header.length;
      if (s.rows && (s.rewrite || s.dirty.size > 15)) {
        const data = s.rows.map((r) => this.encode(t, s.header, r));
        const last = sh.getLastRow();
        if (last > 1) sh.getRange(2, 1, last - 1, Math.max(width, sh.getLastColumn())).clearContent();
        if (data.length) sh.getRange(2, 1, data.length, width).setNumberFormat('@').setValues(data);
      } else {
        if (s.rows && s.dirty.size) {
          const appendedIds = new Set(s.appended.map((a) => a.id));
          s.rows.forEach((r, i) => {
            if (s.dirty.has(r.id) && !appendedIds.has(r.id)) sh.getRange(i + 2, 1, 1, width).setNumberFormat('@').setValues([this.encode(t, s.header, r)]);
          });
        }
        if (s.appended.length) {
          const data = s.appended.map((r) => this.encode(t, s.header, r));
          sh.getRange(sh.getLastRow() + 1, 1, data.length, width).setNumberFormat('@').setValues(data);
        }
      }
      this.cache.remove(`v:${t}`);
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
      else if (missing.length) sh.getRange(1, current.length + 1, 1, missing.length).setValues([missing]);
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
