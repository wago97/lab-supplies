// 저장소 인터페이스. 구글 시트(SheetsDb)와 메모리(MemoryDb)가 같은 모양을 구현한다.
import { SCHEMA, TableName, TABLES, columnsOf } from './schema';
import type * as T from './types';

export interface RowTypes {
  users: T.User; teams: T.Team; sites: T.Site; storage_places: T.StoragePlace; order_rounds: T.Round;
  order_items: T.OrderItem; quotes: T.Quote; round_vendor_columns: T.RoundVendorColumn; vendor_names: T.VendorName;
  inventory_items: T.InventoryItem; inventory_usages: T.InventoryUsage; comments: T.Comment; audit_logs: T.AuditLog;
  options: T.OptionRow; settings: T.SettingRow; notifications: T.NotificationRow; inbox: T.InboxRow;
  email_log: { id: string; count: number };
  past_items: T.PastItem;
  approval_delegates: T.ApprovalDelegate; quick_reasons: T.QuickReason; stock_audits: T.StockAudit; stock_audit_lines: T.StockAuditLine;
  storage_tanks: T.StorageTank; storage_requests: T.StorageRequest; cell_lots: T.CellLot; cell_vials: T.CellVial; cell_logs: T.CellLog;
  ecoli_stocks: T.EcoliStock; ecoli_logs: T.EcoliLog;
}

export interface Db {
  /** 탭 전체 행. 돌려준 객체를 직접 고치지 말고 update를 쓴다. */
  all<K extends TableName>(t: K): RowTypes[K][];
  get<K extends TableName>(t: K, id: string): RowTypes[K] | undefined;
  /** 빠진 열은 빈 값으로 채운다 */
  insert<K extends TableName>(t: K, row: Partial<RowTypes[K]> & { id: string }): RowTypes[K];
  update<K extends TableName>(t: K, id: string, patch: Partial<RowTypes[K]>): RowTypes[K];
  remove<K extends TableName>(t: K, id: string): void;
  /** 조건에 맞는 줄을 한꺼번에 지운다 (많이 지울 때) */
  removeWhere<K extends TableName>(t: K, pred: (r: RowTypes[K]) => boolean): number;
  /** 쓰기 묶음: 잠금 → 최신 데이터 → fn → 저장 */
  transact<R>(fn: () => R): R;
}

/** 시트 셀 값 → 타입 값 */
export function decodeCell(type: string, v: unknown): unknown {
  const s = v === null || v === undefined ? '' : String(v);
  switch (type) {
    case 'n':
      if (s.trim() === '') return null;
      return Number.isFinite(Number(s)) ? Number(s) : null;
    case 'b':
      return s === 'TRUE' || s === 'true' || s === '1';
    case 'j':
      if (!s) return null;
      try { return JSON.parse(s); } catch { return null; }
    default:
      return s;
  }
}
export function encodeCell(type: string, v: unknown): string {
  if (v === null || v === undefined) return '';
  switch (type) {
    case 'n': return String(v);
    case 'b': return v ? 'TRUE' : 'FALSE';
    case 'j': return JSON.stringify(v);
    default: return String(v);
  }
}
export function decodeRow<K extends TableName>(t: K, cells: unknown[]): RowTypes[K] {
  const cols = SCHEMA[t] as Record<string, string>;
  const out: Record<string, unknown> = {};
  Object.keys(cols).forEach((c, i) => (out[c] = decodeCell(cols[c], cells[i])));
  return out as unknown as RowTypes[K];
}
export function encodeRow<K extends TableName>(t: K, row: RowTypes[K]): string[] {
  const cols = SCHEMA[t] as Record<string, string>;
  const r = row as unknown as Record<string, unknown>;
  return Object.keys(cols).map((c) => encodeCell(cols[c], r[c]));
}
/** 빠진 열을 빈 값으로 채운다 */
export function normalizeRow<K extends TableName>(t: K, row: Partial<RowTypes[K]>): RowTypes[K] {
  return decodeRow(t, encodeRow(t, row as RowTypes[K]));
}

/** 메모리 저장소 (테스트 · 웹 mock 모드) */
export class MemoryDb implements Db {
  data: Record<string, any[]>;
  onCommit?: (data: Record<string, any[]>) => void;
  constructor(initial?: Record<string, any[]>) {
    this.data = {};
    for (const t of TABLES) this.data[t] = (initial?.[t] ?? []).map((r) => normalizeRow(t, r));
  }
  all<K extends TableName>(t: K): RowTypes[K][] { return this.data[t]; }
  get<K extends TableName>(t: K, id: string) { return this.data[t].find((r) => r.id === id); }
  insert<K extends TableName>(t: K, row: Partial<RowTypes[K]> & { id: string }) {
    const r = normalizeRow(t, row);
    this.data[t].push(r);
    return r;
  }
  update<K extends TableName>(t: K, id: string, patch: Partial<RowTypes[K]>) {
    const i = this.data[t].findIndex((r) => r.id === id);
    if (i < 0) throw new Error(`${t} ${id} 없음`);
    const r = { ...this.data[t][i], ...patch };
    this.data[t][i] = r;
    return r;
  }
  remove<K extends TableName>(t: K, id: string) {
    this.data[t] = this.data[t].filter((r) => r.id !== id);
  }
  removeWhere<K extends TableName>(t: K, pred: (r: RowTypes[K]) => boolean): number {
    const before = this.data[t].length;
    this.data[t] = this.data[t].filter((r) => !pred(r as RowTypes[K]));
    return before - this.data[t].length;
  }
  transact<R>(fn: () => R): R {
    const snapshot = JSON.stringify(this.data);
    try {
      const r = fn();
      this.onCommit?.(this.data);
      return r;
    } catch (e) {
      this.data = JSON.parse(snapshot);
      throw e;
    }
  }
}

export { columnsOf };
