// 재고: 목록 · 소모 · 되돌리기(본인) · 관리 역할의 수정
import type { Ctx } from '../ctx';
import type { InventoryItem, Temp } from '../types';
import { fail, num } from '../util';
import { frequentKeys } from '../domain/frequent';
import { setStockQty, undoUsage, useStock } from '../domain/inventory';
import { audit } from '../domain/audit';
import { isAdminish } from '../domain/scope';
import { getSettings } from './common';
import { catNorm } from '../domain/catNorm';

export function list(ctx: Ctx) {
  const st = getSettings(ctx);
  const usages = ctx.db
    .all('inventory_usages')
    .filter((u) => u.user_id === ctx.user.id)
    .sort((a, b) => b.used_at.localeCompare(a.used_at))
    .slice(0, 50);
  return {
    items: ctx.db.all('inventory_items'),
    myUsages: usages,
    frequent: Array.from(frequentKeys(ctx.db.all('order_items'), ctx.now, st.freq_window_months, st.freq_min_orders)),
  };
}

export const use = (ctx: Ctx, p: any) => useStock(ctx, String(p.id), num(p.qty) ?? 0);
export const undoUse = (ctx: Ctx, p: any) => undoUsage(ctx, String(p.usageId));

function canManage(ctx: Ctx, siteId: string) {
  const s = ctx.scope;
  return isAdminish(s) || s.managerSiteIds.includes(siteId) || s.headSiteIds.includes(siteId);
}

const TEMPS: Temp[] = ['RT', '4C', '-20C', '-80C', ''];
export function adjust(ctx: Ctx, p: any) {
  let inv = ctx.db.get('inventory_items', p.id) || fail('not_found', '재고 항목을 찾을 수 없습니다.');
  if (!canManage(ctx, inv.site_id)) fail('forbidden', '이 사이트 재고를 수정할 권한이 없습니다.');
  const patch: Partial<InventoryItem> = {};
  if ('storage_place_id' in p) patch.storage_place_id = String(p.storage_place_id || '');
  if ('storage_temp' in p && TEMPS.includes(p.storage_temp)) patch.storage_temp = p.storage_temp;
  for (const k of ['location2', 'location3', 'product_name', 'brand', 'size', 'category'] as const) if (k in p) patch[k] = String(p[k] ?? '').slice(0, 200);
  if ('cat_no' in p) { patch.cat_no = String(p.cat_no ?? ''); patch.cat_no_norm = catNorm(patch.cat_no); }
  if (Object.keys(patch).length) inv = ctx.db.update('inventory_items', inv.id, patch);
  if ('quantity' in p) {
    const q = num(p.quantity);
    if (q === null || q < 0) fail('bad_input', '수량은 0 이상이어야 합니다.');
    audit(ctx, 'inventory', inv.id, 'adjust', String(inv.quantity), String(q), String(p.reason || ''));
    inv = setStockQty(ctx, inv, q!);
  }
  return { inventory: inv };
}

/** 재고 직접 추가 (관리 역할) */
export function create(ctx: Ctx, p: any) {
  const siteId = String(p.site_id || '');
  if (!ctx.db.get('sites', siteId)) fail('bad_input', '사이트를 고르세요.');
  if (!canManage(ctx, siteId)) fail('forbidden', '이 사이트 재고를 추가할 권한이 없습니다.');
  const name = String(p.product_name || '').trim();
  if (!name) fail('bad_input', '품명을 입력하세요.');
  const q = num(p.quantity) ?? 0;
  const inv = ctx.db.insert('inventory_items', {
    id: `inv_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, site_id: siteId, category: String(p.category || ''),
    product_name: name, brand: String(p.brand || ''), cat_no: String(p.cat_no || ''), cat_no_norm: catNorm(p.cat_no), size: String(p.size || ''),
    storage_temp: TEMPS.includes(p.storage_temp) ? p.storage_temp : '', quantity: 0, storage_place_id: String(p.storage_place_id || ''),
    location2: '', location3: '', exp_category: '', last_received_at: '', source_item_id: '', zero_since: '',
  });
  return { inventory: setStockQty(ctx, inv, q) };
}
