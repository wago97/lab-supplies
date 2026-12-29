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
import { onOrderMap } from './extras';
import { kstIso, newId } from '../util';

export function list(ctx: Ctx) {
  const st = getSettings(ctx);
  const usages = ctx.db
    .all('inventory_usages')
    .filter((u) => u.user_id === ctx.user.id)
    .sort((a, b) => b.used_at.localeCompare(a.used_at))
    .slice(0, 50);
  const audits = ctx.db.all('stock_audits').slice().sort((a, b) => b.at.localeCompare(a.at));
  const lastAudit: Record<string, { at: string; user_id: string; checked_count: number; changed_count: number }> = {};
  for (const a of audits) if (!lastAudit[a.site_id]) lastAudit[a.site_id] = a;
  return {
    items: ctx.db.all('inventory_items'),
    myUsages: usages,
    frequent: Array.from(frequentKeys(ctx.db.all('order_items'), ctx.now, st.freq_window_months, st.freq_min_orders)),
    onOrder: onOrderMap(ctx.db.all('order_items')),
    lastAudit,
  };
}

export const use = (ctx: Ctx, p: any) => useStock(ctx, String(p.id), num(p.qty) ?? 0);
export const undoUse = (ctx: Ctx, p: any) => undoUsage(ctx, String(p.usageId));

function canManage(ctx: Ctx, siteId: string) {
  const s = ctx.scope;
  return isAdminish(s) || s.managerSiteIds.includes(siteId) || s.headSiteIds.includes(siteId) || (s.leadTeamIds.length > 0 && ctx.user.work_site_id === siteId);
}

const TEMPS: Temp[] = ['RT', '4C', '-20C', '-80C', '-196C', ''];
export function adjust(ctx: Ctx, p: any) {
  let inv = ctx.db.get('inventory_items', p.id) || fail('not_found', '재고 항목을 찾을 수 없습니다.');
  if (!canManage(ctx, inv.site_id)) fail('forbidden', '이 사이트 재고를 수정할 권한이 없습니다.');
  const patch: Partial<InventoryItem> = {};
  if ('storage_place_id' in p) patch.storage_place_id = String(p.storage_place_id || '');
  if ('storage_temp' in p && TEMPS.includes(p.storage_temp)) patch.storage_temp = p.storage_temp;
  for (const k of ['location2', 'location3', 'product_name', 'brand', 'size', 'category', 'exp_category'] as const) if (k in p) patch[k] = String(p[k] ?? '').slice(0, 200);
  if ('product_name' in p && !String(p.product_name || '').trim()) fail('bad_input', '품목명은 비울 수 없습니다.');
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
    location2: String(p.location2 || ''), location3: '', exp_category: String(p.exp_category || ''), last_received_at: '', source_item_id: '', zero_since: '',
  });
  return { inventory: setStockQty(ctx, inv, q) };
}

/** 최소 보유 권장 수량: 사이트 관리자 · 행정담당자 · 동장(담당 사이트) */
export function setMin(ctx: Ctx, p: any) {
  const lines: { id: string; min_qty: unknown }[] = Array.isArray(p?.lines) ? p.lines : [{ id: p.id, min_qty: p.min_qty }];
  const s = ctx.scope;
  const out = lines.map((l) => {
    const inv = ctx.db.get('inventory_items', String(l.id)) || fail('not_found', '재고 항목을 찾을 수 없습니다.');
    if (!(isAdminish(s) || s.headSiteIds.includes(inv.site_id))) fail('forbidden', `${inv.product_name}: 최소 보유 권장 수량을 정할 권한이 없습니다.`);
    const v = l.min_qty === '' || l.min_qty === null || l.min_qty === undefined ? null : num(l.min_qty);
    if (v !== null && v < 0) fail('bad_input', '권장 수량은 0 이상이어야 합니다.');
    if (v !== inv.min_qty) audit(ctx, 'inventory', inv.id, 'min_qty', String(inv.min_qty ?? ''), String(v ?? ''));
    return ctx.db.update('inventory_items', inv.id, { min_qty: v });
  });
  return { items: out };
}

/** 재고 실사: 여러 줄의 실제 수량을 한 번에 맞춘다 */
export function stockAudit(ctx: Ctx, p: any) {
  const siteId = String(p.site_id || '');
  if (!ctx.db.get('sites', siteId)) fail('bad_input', '사이트를 고르세요.');
  const s = ctx.scope;
  const can = isAdminish(s) || s.managerSiteIds.includes(siteId) || s.headSiteIds.includes(siteId) || (s.leadTeamIds.length > 0 && ctx.user.work_site_id === siteId);
  if (!can) fail('forbidden', '이 사이트의 재고 실사를 할 권한이 없습니다.');
  const lines: { id: string; qty: unknown }[] = Array.isArray(p.lines) ? p.lines : [];
  const checked: string[] = Array.isArray(p.checked_ids) ? p.checked_ids : [];
  const auditId = newId('aud');
  let changed = 0;
  for (const l of lines) {
    const inv = ctx.db.get('inventory_items', String(l.id));
    if (!inv || inv.site_id !== siteId) fail('bad_input', '이 사이트의 재고가 아닌 줄이 있습니다.');
    const q = num(l.qty);
    if (q === null || q < 0) fail('bad_input', `${inv!.product_name}: 실제 수량은 0 이상의 숫자여야 합니다.`);
    if (q === inv!.quantity) continue;
    ctx.db.insert('stock_audit_lines', { id: newId('aul'), audit_id: auditId, inventory_item_id: inv!.id, qty_before: inv!.quantity, qty_after: q! });
    audit(ctx, 'inventory', inv!.id, 'stock_audit', String(inv!.quantity), String(q));
    setStockQty(ctx, inv!, q!);
    changed++;
  }
  const row = ctx.db.insert('stock_audits', {
    id: auditId, site_id: siteId, user_id: ctx.user.id, at: kstIso(ctx.now), checked_count: Math.max(checked.length, lines.length), changed_count: changed,
  });
  return { audit: row };
}

/** '거의 떨어짐' 신고 / 취소 — 누구나 */
export function flagLow(ctx: Ctx, p: any) {
  const inv = ctx.db.get('inventory_items', String(p.id)) || fail('not_found', '재고 항목을 찾을 수 없습니다.');
  const on = p.on !== false;
  audit(ctx, 'inventory', inv.id, on ? 'low' : 'low_clear', inv.low_at || '', on ? kstIso(ctx.now) : '');
  return { inventory: ctx.db.update('inventory_items', inv.id, on ? { low_at: kstIso(ctx.now), low_by: ctx.user.id } : { low_at: '', low_by: '' }) };
}

/** 재고 1개 더하기 — 관리 역할 (잘못 뺀 것 바로잡기 · 따로 들어온 물품) */
export function plusOne(ctx: Ctx, p: any) {
  const inv = ctx.db.get('inventory_items', String(p.id)) || fail('not_found', '재고 항목을 찾을 수 없습니다.');
  if (!canManage(ctx, inv.site_id)) fail('forbidden', '수량을 늘리는 것은 공용물품 관리자 · 동장 · 행정담당자가 합니다. 잘못 뺐으면 아래 ‘내가 소모 처리한 내역’에서 되돌리세요.');
  audit(ctx, 'inventory', inv.id, 'adjust', String(inv.quantity), String(inv.quantity + 1), '+1');
  return { inventory: setStockQty(ctx, inv, inv.quantity + 1) };
}

/** 예전 주문장에서 수령한 품목으로 사이트 재고 채우기 (행정담당자 · 사이트 관리자). 이미 있는 품목(같은 사이트 + Cat# 또는 품목명)은 건너뜀 */
export function importStock(ctx: Ctx, p: any) {
  if (!isAdminish(ctx.scope)) fail('forbidden', '재고 가져오기는 행정담당자 · 사이트 관리자만 합니다.');
  const items: any[] = Array.isArray(p.items) ? p.items : [];
  if (!items.length) fail('bad_input', '가져올 품목이 없습니다.');
  const sites = new Set(ctx.db.all('sites').map((s) => s.id));
  const keyOf = (site: string, cat: string, name: string) => `${site}|${catNorm(cat) || 'n:' + name.toLowerCase()}`;
  const have = new Map(ctx.db.all('inventory_items').map((r) => [keyOf(r.site_id, r.cat_no, r.product_name), r.id]));
  let added = 0, skipped = 0, updated = 0;
  for (const x of items) {
    const site = String(x.site_id || '');
    const name = String(x.product_name || '').trim().slice(0, 300);
    if (!sites.has(site) || !name) { skipped++; continue; }
    const cat = String(x.cat_no || '').trim().slice(0, 100);
    const key = keyOf(site, cat, name);
    const rec = /^\d{4}-\d{2}-\d{2}/.test(String(x.received_at || '')) ? String(x.received_at).slice(0, 10) : '';
    const existingId = have.get(key);
    if (existingId) {
      // 이미 있는 품목: 이 파일의 수령일이 더 최근이면 그때 받은 수량으로 바꾸고, 비어 있는 온도 · 보관 위치를 채운다
      const cur = ctx.db.get('inventory_items', existingId)!;
      if (!rec || rec <= (cur.last_received_at || '').slice(0, 10)) { skipped++; continue; }
      const patch: Partial<InventoryItem> = { last_received_at: `${rec}T09:00:00+09:00`, low_at: '', low_by: '' };
      if (!cur.storage_temp && TEMPS.includes(x.storage_temp) && x.storage_temp) patch.storage_temp = x.storage_temp;
      if (!cur.location2 && x.detail) patch.location2 = String(x.detail).slice(0, 200);
      const q = Math.max(0, Math.round(Number(x.quantity) || 0));
      audit(ctx, 'inventory', cur.id, 'import_update', String(cur.quantity), String(q));
      setStockQty(ctx, ctx.db.update('inventory_items', cur.id, patch), q);
      updated++;
      continue;
    }
    const q = Math.max(0, Math.round(Number(x.quantity) || 0));
    const made = ctx.db.insert('inventory_items', {
      id: newId('inv'), site_id: site, category: String(x.category || '').slice(0, 100), product_name: name, brand: String(x.brand || '').slice(0, 100),
      cat_no: cat, cat_no_norm: catNorm(cat), size: String(x.size || '').slice(0, 100), storage_temp: TEMPS.includes(x.storage_temp) ? x.storage_temp : '',
      quantity: q, storage_place_id: '', location2: String(x.detail || '').slice(0, 200), location3: '', exp_category: String(x.exp_category || '').slice(0, 100),
      last_received_at: /^\d{4}-\d{2}-\d{2}/.test(String(x.received_at || '')) ? `${x.received_at}T09:00:00+09:00` : '', source_item_id: 'import',
      zero_since: q > 0 ? '' : String(x.received_at || ''), min_qty: null,
    });
    have.set(key, made.id);
    added++;
  }
  audit(ctx, 'inventory', 'import', 'import', '', `${added} added · ${updated} updated · ${skipped} skipped`);
  return { added, updated, skipped };
}

/** 남은 수량 적기 (누구나 줄이기 · 늘리기는 관리 역할). low면 '거의 떨어짐'도 함께 표시.
 *  줄인 만큼은 내 소모로 기록되어 '내가 소모 처리한 내역'에서 되돌릴 수 있다 */
export function setRemaining(ctx: Ctx, p: any) {
  let inv = ctx.db.get('inventory_items', String(p.id)) || fail('not_found', '재고 항목을 찾을 수 없습니다.');
  const q = num(p.qty);
  if (q === null || q < 0 || !Number.isInteger(q)) fail('bad_input', '남은 수량은 0 이상의 정수로 적어 주세요.');
  if (q! < inv.quantity) {
    useStock(ctx, inv.id, inv.quantity - q!);
  } else if (q! > inv.quantity) {
    if (!canManage(ctx, inv.site_id)) fail('forbidden', '수량을 늘리는 것은 공용물품 관리자 · 동장 · 행정담당자가 합니다. 잘못 뺐으면 아래 ‘내가 소모 처리한 내역’에서 되돌리세요.');
    audit(ctx, 'inventory', inv.id, 'adjust', String(inv.quantity), String(q), 'remaining');
    setStockQty(ctx, inv, q!);
  }
  inv = ctx.db.get('inventory_items', inv.id)!;
  if (p.low) inv = ctx.db.update('inventory_items', inv.id, { low_at: kstIso(ctx.now), low_by: ctx.user.id });
  return { inventory: inv };
}

/** 사이트별 재고 list 가져오기 (행정담당자 · 사이트 관리자). 재고 list가 실제 현황이므로 이미 있는 품목은 list의 수량 · 위치로 바꾼다.
 *  Location 1은 그 사이트의 보관 장소로 연결하고, 없으면 만든다 */
export function importList(ctx: Ctx, p: any) {
  if (!isAdminish(ctx.scope)) fail('forbidden', '재고 가져오기는 행정담당자 · 사이트 관리자만 합니다.');
  const items: any[] = Array.isArray(p.items) ? p.items : [];
  if (!items.length) fail('bad_input', '가져올 품목이 없습니다.');
  const sites = new Set(ctx.db.all('sites').map((x) => x.id));
  const norm = (v: string) => v.toLowerCase().replace(/\s/g, '');
  const places = new Map(ctx.db.all('storage_places').map((pl) => [`${pl.site_id}|${norm(pl.name)}`, pl.id]));
  let placesMade = 0;
  const placeId = (site: string, name: string, temp: string) => {
    const n = String(name || '').trim().slice(0, 100);
    if (!n) return '';
    const k = `${site}|${norm(n)}`;
    if (places.has(k)) return places.get(k)!;
    const order = ctx.db.all('storage_places').filter((x) => x.site_id === site).length + 1;
    const pl = ctx.db.insert('storage_places', { id: newId('plc'), site_id: site, name: n, temp: (TEMPS.includes(temp as Temp) ? temp : '') as Temp, sort_order: order });
    places.set(k, pl.id);
    placesMade++;
    return pl.id;
  };
  const keyOf = (site: string, cat: string, name: string) => `${site}|${catNorm(cat) || 'n:' + name.toLowerCase()}`;
  const have = new Map(ctx.db.all('inventory_items').map((r) => [keyOf(r.site_id, r.cat_no, r.product_name), r.id]));
  let added = 0, updated = 0, skipped = 0;
  for (const x of items) {
    const site = String(x.site_id || '');
    const name = String(x.product_name || '').trim().slice(0, 300);
    if (!sites.has(site) || !name) { skipped++; continue; }
    const cat = String(x.cat_no || '').trim().slice(0, 100);
    let temp = TEMPS.includes(x.storage_temp) ? x.storage_temp : '';
    const plc = placeId(site, x.place_name, temp);
    // 이름으로 온도를 몰랐으면, 이미 있던 보관 장소의 온도를 쓴다
    if (!temp && plc) temp = ctx.db.get('storage_places', plc)?.temp || '';
    const q = Math.max(0, Math.round(Number(x.quantity) || 0));
    const fields = {
      storage_place_id: plc, location2: String(x.location2 || '').slice(0, 200), location3: String(x.location3 || '').slice(0, 300),
      ...(x.exp_category ? { exp_category: String(x.exp_category).slice(0, 100) } : {}), ...(temp ? { storage_temp: temp as Temp } : {}),
    };
    const k = keyOf(site, cat, name);
    const existingId = have.get(k);
    if (existingId) {
      const cur = ctx.db.get('inventory_items', existingId)!;
      const patch: Partial<InventoryItem> = { ...fields, ...(x.brand && !cur.brand ? { brand: String(x.brand).slice(0, 100) } : {}) };
      if (!plc) delete patch.storage_place_id;
      audit(ctx, 'inventory', cur.id, 'import_list', String(cur.quantity), String(q));
      setStockQty(ctx, ctx.db.update('inventory_items', cur.id, patch), q);
      updated++;
      continue;
    }
    const made = ctx.db.insert('inventory_items', {
      id: newId('inv'), site_id: site, category: '', product_name: name, brand: String(x.brand || '').slice(0, 100), cat_no: cat, cat_no_norm: catNorm(cat),
      size: '', storage_temp: temp as Temp, quantity: q, exp_category: '', last_received_at: '', source_item_id: 'import_list',
      zero_since: '', min_qty: null, ...fields,
    } as any);
    have.set(k, made.id);
    added++;
  }
  const filled = fillFromOrders(ctx);
  audit(ctx, 'inventory', 'import_list', 'import', '', `${added} added · ${updated} updated · ${skipped} skipped · places ${placesMade} · filled ${filled}`);
  return { added, updated, skipped, placesMade, filled };
}

/** 재고의 빈 칸(분류 = Product group · 실험 분류 · 용량 · Brand)을 같은 Cat#의 주문 기록 · 예전 주문 목록으로 채운다 (가장 최근 것, 빈 칸만) */
function fillFromOrders(ctx: Ctx, siteId = ''): number {
  type Info = { at: string; category: string; exp_category: string; size: string; brand: string };
  const best = new Map<string, Info>();
  const offer = (k: string, x: Info) => { if (!k) return; const cur = best.get(k); if (!cur) { best.set(k, x); return; }
    const [nw, old] = x.at >= cur.at ? [x, cur] : [cur, x];
    best.set(k, { at: nw.at, category: nw.category || old.category, exp_category: nw.exp_category || old.exp_category, size: nw.size || old.size, brand: nw.brand || old.brand }); };
  for (const x of ctx.db.all('past_items')) offer(x.cat_no_norm, { at: x.ordered_at || '', category: x.product_group || '', exp_category: x.exp_type || '', size: x.size || '', brand: x.brand || '' });
  for (const it of ctx.db.all('order_items')) if (it.status !== 'cart' && it.status !== 'canceled') offer(it.cat_no_norm, { at: (it.requested_at || it.created_at || '').slice(0, 10), category: it.product_group || '', exp_category: it.exp_type || '', size: it.size || '', brand: it.brand || '' });
  let n = 0;
  for (const r of ctx.db.all('inventory_items')) {
    if (siteId && r.site_id !== siteId) continue;
    const info = best.get(r.cat_no_norm);
    if (!info) continue;
    const patch: Partial<InventoryItem> = {};
    for (const k of ['category', 'exp_category', 'size', 'brand'] as const) if (!String(r[k] || '').trim() && info[k]) patch[k] = info[k];
    if (Object.keys(patch).length) { ctx.db.update('inventory_items', r.id, patch); n++; }
  }
  return n;
}

/** 재고 빈 칸 채우기 (관리 역할): 분류 · 실험 분류 · 용량 · Brand를 예전 주문에서 */
export function fillInfo(ctx: Ctx, p: any) {
  const siteId = String(p?.site_id || '');
  if (siteId ? !canManage(ctx, siteId) : !isAdminish(ctx.scope)) fail('forbidden', '이 사이트 재고를 고칠 권한이 없습니다.');
  const n = fillFromOrders(ctx, siteId);
  audit(ctx, 'inventory', siteId || 'all', 'fill_info', '', String(n));
  return { filled: n };
}
