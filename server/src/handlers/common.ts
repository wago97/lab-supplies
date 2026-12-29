import type { Ctx } from '../ctx';
import type { AppSettings, OrderItem, Temp } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { fail, kstIso, num } from '../util';
import { buildLastPriceMap, withRef } from '../domain/refPrice';
import { isAdminish } from '../domain/scope';
import { catNorm } from '../domain/catNorm';

export function getSettings(ctx: Pick<Ctx, 'db'>): AppSettings {
  const row = ctx.db.get('settings', 'app');
  const v = (row?.value || {}) as Partial<AppSettings>;
  return { ...DEFAULT_SETTINGS, ...v, email_defaults: { ...DEFAULT_SETTINGS.email_defaults, ...(v.email_defaults || {}) } };
}

export function loadItem(ctx: Ctx, id: string): OrderItem {
  return ctx.db.get('order_items', id) || fail('not_found', '품목을 찾을 수 없습니다. 새로고침 후 다시 시도하세요.');
}
export function loadItems(ctx: Ctx, ids: unknown): OrderItem[] {
  if (!Array.isArray(ids) || ids.length === 0) fail('bad_input', '선택한 품목이 없습니다.');
  return (ids as string[]).map((id) => loadItem(ctx, id));
}
export function patchItem(ctx: Ctx, id: string, patch: Partial<OrderItem>): OrderItem {
  return ctx.db.update('order_items', id, { ...patch, updated_at: kstIso(ctx.now) });
}
export function requireAdmin(ctx: Ctx) {
  if (!isAdminish(ctx.scope)) fail('forbidden', '행정담당자 또는 사이트 관리자만 할 수 있습니다.');
}
export function requireSiteAdmin(ctx: Ctx) {
  if (!ctx.scope.siteAdmin) fail('forbidden', '사이트 관리자만 할 수 있습니다.');
}
export function reasonOf(p: any, required = true): string {
  const r = String(p?.reason ?? '').trim();
  if (required && !r) fail('bad_input', '사유를 입력하세요.');
  return r.slice(0, 1000);
}
export function itemsWithRef(ctx: Ctx, items: OrderItem[]): OrderItem[] {
  return withRef(items, buildLastPriceMap(ctx.db.all('order_items')));
}
/** 사이트 재고 수량 맵: `${site}|${cat}` → 수량 */
export function stockMap(ctx: Ctx): Record<string, number> {
  const m: Record<string, number> = {};
  for (const r of ctx.db.all('inventory_items')) if (r.cat_no_norm) m[`${r.site_id}|${r.cat_no_norm}`] = (m[`${r.site_id}|${r.cat_no_norm}`] || 0) + r.quantity;
  return m;
}

const TEMPS: Temp[] = ['RT', '4C', '-20C', '-80C', '-196C', ''];
const str = (v: unknown, max = 300) => String(v ?? '').trim().slice(0, max);

/** 신청자가 입력하는 품목 필드만 골라 검증 */
export function cleanItemInput(ctx: Ctx, p: any, partial = false): Partial<OrderItem> {
  const out: Partial<OrderItem> = {};
  const has = (k: string) => !partial || k in p;
  if (has('kind')) {
    if (p.kind !== 'common' && p.kind !== 'personal') fail('bad_input', '구분(공용/개인)을 고르세요.');
    out.kind = p.kind;
  }
  if (has('site_id')) {
    const site = ctx.db.get('sites', str(p.site_id));
    if (!site || !site.active) fail('bad_input', '배송 사이트를 고르세요.');
    out.site_id = site!.id;
    out.ship_label = site!.ship_label;
  }
  if (has('team_id')) {
    const team = ctx.db.get('teams', str(p.team_id) || ctx.user.team_id);
    // 개인물품은 팀장이 승인하므로 팀이 꼭 필요하다. 공용물품은 팀이 없어도 된다.
    const kind = out.kind ?? p.kind;
    if (!team && kind !== 'common') fail('bad_input', '팀을 고르세요.');
    out.team_id = team?.id || '';
  }
  if (has('product_name')) {
    out.product_name = str(p.product_name);
    if (!out.product_name) fail('bad_input', '품명을 입력하세요.');
  }
  if (has('quantity')) {
    const q = num(p.quantity);
    if (q === null || q <= 0) fail('bad_input', '수량은 0보다 커야 합니다.');
    out.quantity = q!;
  }
  for (const k of ['product_group', 'size', 'brand', 'exp_type', 'project_tag'] as const) if (has(k)) out[k] = str(p[k]);
  if (has('note')) out.note = str(p.note, 1000);
  if (has('exp_name')) out.exp_name = str(p.exp_name, 300);
  if (has('exp_purpose')) out.exp_purpose = str(p.exp_purpose, 500);
  if (has('cat_no')) { out.cat_no = str(p.cat_no); out.cat_no_norm = catNorm(out.cat_no); }
  if (has('storage_temp')) out.storage_temp = (TEMPS.includes(p.storage_temp) ? p.storage_temp : '') as Temp;
  if (has('requester_quote_price')) out.requester_quote_price = num(p.requester_quote_price);
  if (has('inventory_ack')) out.inventory_ack = !!p.inventory_ack;
  return out;
}

/** 품목 번호: 차수 안에서 유일 (예 2610-2-01 = 26년 10월 2차의 1번) */
export function nextItemNo(ctx: Ctx, roundId: string): string {
  const round = roundId ? ctx.db.get('order_rounds', roundId) : undefined;
  let prefix = 'N';
  if (round) {
    const n = /(\d+)\s*차/.exec(round.name)?.[1] || '1';
    prefix = `${round.deadline_at.slice(2, 4)}${round.deadline_at.slice(5, 7)}-${n}`;
  }
  let max = 0;
  for (const it of ctx.db.all('order_items')) {
    if (it.round_id !== roundId || !it.item_no) continue;
    const m = /-(\d+)$/.exec(it.item_no);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${String(max + 1).padStart(2, '0')}`;
}
