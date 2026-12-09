// 입고 → 사이트 재고 합산, 소모 · 되돌리기, 재고 0 날짜
import type { Ctx } from '../ctx';
import type { InventoryItem, OrderItem } from '../types';
import { fail, kstDate, kstIso, newId } from '../util';
import { audit } from './audit';

export function findStock(rows: InventoryItem[], siteId: string, catNo: string): InventoryItem | undefined {
  if (!catNo) return undefined;
  return rows.find((r) => r.site_id === siteId && r.cat_no_norm === catNo);
}

/** 재고 수량 변경 + zero_since 유지 */
export function setStockQty(ctx: Ctx, inv: InventoryItem, qty: number): InventoryItem {
  const q = Math.max(0, Math.round(qty * 1000) / 1000);
  let zero = inv.zero_since;
  if (q === 0 && inv.quantity > 0) zero = kstDate(ctx.now);
  else if (q === 0 && !zero) zero = kstDate(ctx.now);
  else if (q > 0) zero = '';
  return ctx.db.update('inventory_items', inv.id, { quantity: q, zero_since: zero });
}

/** 입고 수량만큼 재고에 더한다. 같은 사이트 + Cat#가 있으면 합산, 없으면 새 줄 */
export function addReceivedToStock(ctx: Ctx, it: OrderItem, delta: number): InventoryItem {
  const rows = ctx.db.all('inventory_items');
  let inv = (it.inventory_item_id && ctx.db.get('inventory_items', it.inventory_item_id)) || findStock(rows, it.site_id, it.cat_no_norm);
  if (!inv) {
    inv = ctx.db.insert('inventory_items', {
      id: newId('inv'), site_id: it.site_id, category: it.product_group, product_name: it.product_name, brand: it.brand,
      cat_no: it.cat_no, cat_no_norm: it.cat_no_norm, size: it.size, storage_temp: it.storage_temp, quantity: 0,
      storage_place_id: '', location2: '', location3: '', exp_category: it.exp_type, last_received_at: '', source_item_id: it.id,
      zero_since: '',
    });
  }
  inv = setStockQty(ctx, inv, inv.quantity + delta);
  // 입고되면 '거의 떨어짐' 신고는 끝난 것으로 본다
  if (delta > 0) inv = ctx.db.update('inventory_items', inv.id, { last_received_at: kstIso(ctx.now), low_at: '', low_by: '' });
  return inv;
}

export function useStock(ctx: Ctx, invId: string, qty: number) {
  const inv = ctx.db.get('inventory_items', invId) || fail('not_found', '재고 항목을 찾을 수 없습니다.');
  if (!(qty > 0)) fail('bad_input', '소모 수량은 0보다 커야 합니다.');
  if (qty > inv.quantity) fail('bad_input', `남은 수량(${inv.quantity})보다 많이 소모할 수 없습니다.`);
  const after = setStockQty(ctx, inv, inv.quantity - qty);
  const usage = ctx.db.insert('inventory_usages', {
    id: newId('use'), inventory_item_id: inv.id, user_id: ctx.user.id, quantity: qty, used_at: kstIso(ctx.now), undone_at: '',
  });
  audit(ctx, 'inventory', inv.id, 'use', String(inv.quantity), String(after.quantity));
  return { inventory: after, usage };
}

/** 소모 되돌리기: 본인이 처리한 소모만 */
export function undoUsage(ctx: Ctx, usageId: string) {
  const u = ctx.db.get('inventory_usages', usageId) || fail('not_found', '소모 기록을 찾을 수 없습니다.');
  if (u.user_id !== ctx.user.id) fail('forbidden', '본인이 처리한 소모만 되돌릴 수 있습니다.');
  if (u.undone_at) fail('bad_state', '이미 되돌린 소모입니다.');
  const inv = ctx.db.get('inventory_items', u.inventory_item_id) || fail('not_found', '재고 항목을 찾을 수 없습니다.');
  const after = setStockQty(ctx, inv, inv.quantity + u.quantity);
  ctx.db.update('inventory_usages', u.id, { undone_at: kstIso(ctx.now) });
  audit(ctx, 'inventory', inv.id, 'undo_use', String(inv.quantity), String(after.quantity));
  return { inventory: after };
}
