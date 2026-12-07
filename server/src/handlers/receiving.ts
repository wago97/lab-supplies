// 입고: 물품 수령 · 부분 수령 · 되돌리기 · 이슈 표시 · 보관 장소
import type { Ctx } from '../ctx';
import type { IssueFlag, OrderItem } from '../types';
import { fail, kstIso, num } from '../util';
import { canReceive } from '../domain/routing';
import { addReceivedToStock, setStockQty } from '../domain/inventory';
import { audit } from '../domain/audit';
import { isAdminish } from '../domain/scope';
import { loadItem, loadItems, patchItem } from './common';
import { notifyItems } from './notices';

export function list(ctx: Ctx) {
  const items = ctx.db.all('order_items').filter((it) => (it.status === 'ordered' || it.status === 'received') && canReceive(ctx.scope, it));
  const invIds = new Set(items.map((i) => i.inventory_item_id).filter(Boolean));
  return { items, inventory: ctx.db.all('inventory_items').filter((r) => invIds.has(r.id)) };
}

function check(ctx: Ctx, it: OrderItem) {
  if (!canReceive(ctx.scope, it)) fail('forbidden', `${it.product_name}: 입고 처리 범위가 아닙니다.`);
}

function receiveQty(ctx: Ctx, it: OrderItem, qty: number): OrderItem {
  if (it.status !== 'ordered') fail('bad_state', `${it.product_name}: 주문 완료 품목만 수령할 수 있습니다.`);
  const remain = it.quantity - (it.received_qty || 0);
  if (!(qty > 0) || qty > remain) fail('bad_input', `${it.product_name}: 수령 수량은 1–${remain} 사이여야 합니다.`);
  const inv = addReceivedToStock(ctx, it, qty);
  const total = (it.received_qty || 0) + qty;
  const full = total >= it.quantity;
  audit(ctx, 'order_item', it.id, full ? 'receive' : 'receive_partial', it.status, full ? 'received' : 'ordered', `${total}/${it.quantity}`);
  return patchItem(ctx, it.id, {
    received_qty: total, status: full ? 'received' : 'ordered', received_at: kstIso(ctx.now), receiver_id: ctx.user.id,
    inventory_item_id: inv.id, issue_flag: full ? '' : it.issue_flag,
  });
}

export function full(ctx: Ctx, p: any) {
  const done = loadItems(ctx, p.ids).map((it) => {
    check(ctx, it);
    return receiveQty(ctx, it, it.quantity - (it.received_qty || 0));
  });
  const sent = notifyItems(ctx, 'received', done.filter((i) => i.status === 'received'), !!p.email);
  return { items: done, ...sent };
}

export function partial(ctx: Ctx, p: any) {
  const it = loadItem(ctx, p.id);
  check(ctx, it);
  const r = receiveQty(ctx, it, num(p.qty) ?? 0);
  const sent = notifyItems(ctx, 'received', r.status === 'received' ? [r] : [], !!p.email);
  return { item: r, ...sent };
}

export function undo(ctx: Ctx, p: any) {
  const it = loadItem(ctx, p.id);
  check(ctx, it);
  if (!(it.received_qty > 0)) fail('bad_state', '되돌릴 수령 기록이 없습니다.');
  const inv = it.inventory_item_id ? ctx.db.get('inventory_items', it.inventory_item_id) : undefined;
  if (inv) setStockQty(ctx, inv, inv.quantity - it.received_qty);
  audit(ctx, 'order_item', it.id, 'receive_undo', it.status, 'ordered', String(it.received_qty));
  return { item: patchItem(ctx, it.id, { status: 'ordered', received_qty: 0, received_at: '', receiver_id: '' }) };
}

const FLAGS: IssueFlag[] = ['backorder', 'discontinued', 'qty_mismatch', 'order_canceled', ''];
export function issue(ctx: Ctx, p: any) {
  const it = loadItem(ctx, p.id);
  check(ctx, it);
  const flag = FLAGS.includes(p.flag) ? (p.flag as IssueFlag) : fail('bad_input', '이슈 종류가 올바르지 않습니다.');
  audit(ctx, 'order_item', it.id, 'issue', it.issue_flag, flag as string, String(p.note || ''));
  return { item: patchItem(ctx, it.id, { issue_flag: flag as IssueFlag }) };
}

export function setPlace(ctx: Ctx, p: any) {
  const inv = ctx.db.get('inventory_items', p.inventoryId) || fail('not_found', '재고 항목을 찾을 수 없습니다.');
  const s = ctx.scope;
  if (!(isAdminish(s) || s.managerSiteIds.includes(inv.site_id) || s.headSiteIds.includes(inv.site_id) || s.leadTeamIds.length))
    fail('forbidden', '보관 장소를 지정할 수 없습니다.');
  const place = p.placeId ? ctx.db.get('storage_places', p.placeId) : undefined;
  if (p.placeId && (!place || place.site_id !== inv.site_id)) fail('bad_input', '이 사이트의 보관 장소가 아닙니다.');
  return { inventory: ctx.db.update('inventory_items', inv.id, { storage_place_id: place?.id || '', location2: String(p.location2 ?? inv.location2) }) };
}
