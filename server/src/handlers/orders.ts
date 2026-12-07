// 주문 요청: 담기 · 고치기 · 빼기 · 승인 요청 · 취소 · 수정 후 재요청
import type { Ctx } from '../ctx';
import type { OrderItem } from '../types';
import { fail, kstIso, newId } from '../util';
import { normalizeRow } from '../db';
import { assignRound } from '../domain/rounds';
import { assertMove } from '../domain/transitions';
import { audit } from '../domain/audit';
import { cleanItemInput, itemsWithRef, loadItem, loadItems, patchItem, stockMap } from './common';
import { notifyItems } from './notices';
import { buildLastPriceMap, refPriceOf } from '../domain/refPrice';

function own(ctx: Ctx, it: OrderItem) {
  if (it.requester_id !== ctx.user.id) fail('forbidden', '본인이 요청한 품목만 고칠 수 있습니다.');
  return it;
}

export function myItems(ctx: Ctx) {
  const mine = ctx.db.all('order_items').filter((i) => i.requester_id === ctx.user.id);
  return { items: itemsWithRef(ctx, mine), stock: stockMap(ctx) };
}

export function cartAdd(ctx: Ctx, p: any) {
  const lines: any[] = Array.isArray(p?.items) ? p.items : [p];
  if (lines.length > 200) fail('bad_input', '한 번에 200건까지 담을 수 있습니다.');
  const at = kstIso(ctx.now);
  const added = lines.map((line) => {
    const input = cleanItemInput(ctx, line);
    const row = normalizeRow('order_items', {
      ...input,
      id: newId('itm'), requester_id: ctx.user.id, created_at: at, updated_at: at, status: 'cart',
      requested_quantity: input.quantity, received_qty: 0,
    });
    if (row.kind === 'common' && !line.team_id) row.team_id = ctx.user.team_id;
    return ctx.db.insert('order_items', row);
  });
  return { items: added };
}

export function cartUpdate(ctx: Ctx, p: any) {
  const it = own(ctx, loadItem(ctx, p.id));
  if (it.status !== 'cart') fail('bad_state', '담아 둔 품목만 고칠 수 있습니다.');
  const patch = cleanItemInput(ctx, p.patch || {}, true);
  if (patch.quantity !== undefined) patch.requested_quantity = patch.quantity;
  return { item: patchItem(ctx, it.id, patch) };
}

export function cartRemove(ctx: Ctx, p: any) {
  const items = loadItems(ctx, p.ids);
  for (const it of items) {
    own(ctx, it);
    if (it.status !== 'cart') fail('bad_state', '담아 둔 품목만 뺄 수 있습니다.');
    ctx.db.remove('order_items', it.id);
  }
  return { removed: items.length };
}

export function cartClear(ctx: Ctx) {
  const items = ctx.db.all('order_items').filter((i) => i.requester_id === ctx.user.id && i.status === 'cart');
  for (const it of items) ctx.db.remove('order_items', it.id);
  return { removed: items.length };
}

export function submit(ctx: Ctx, p: any) {
  const ids: string[] = Array.isArray(p?.ids) && p.ids.length
    ? p.ids
    : ctx.db.all('order_items').filter((i) => i.requester_id === ctx.user.id && i.status === 'cart').map((i) => i.id);
  if (!ids.length) fail('bad_input', '승인 요청할 품목이 없습니다.');
  const roundId = assignRound(ctx.db.all('order_rounds'), ctx.now);
  const at = kstIso(ctx.now);
  const last = buildLastPriceMap(ctx.db.all('order_items'));
  const done = ids.map((id) => {
    const it = own(ctx, loadItem(ctx, id));
    assertMove(it.status, 'pending', it.product_name);
    const ref = refPriceOf(it, last);
    const r = patchItem(ctx, it.id, {
      status: 'pending', round_id: roundId, requested_at: at, requested_quantity: it.quantity,
      ref_price: ref.price, ref_source: ref.source,
    });
    audit(ctx, 'order_item', it.id, 'submit', it.status, 'pending');
    return r;
  });
  const sent = notifyItems(ctx, 'submit', done, !!p?.email);
  return { items: done, round_id: roundId, ...sent };
}

export function cancel(ctx: Ctx, p: any) {
  const items = loadItems(ctx, p.ids).map((it) => {
    own(ctx, it);
    if (!(it.status === 'pending' || (it.status === 'revision_requested' && it.revision_to === 'requester')))
      fail('bad_state', `${it.product_name}: 승인 전 품목만 취소할 수 있습니다.`);
    audit(ctx, 'order_item', it.id, 'cancel', it.status, 'canceled');
    return patchItem(ctx, it.id, { status: 'canceled' });
  });
  return { items };
}

/** 수정 요청 받은 품목을 고쳐서 다시 승인 요청 */
export function resubmit(ctx: Ctx, p: any) {
  const it = own(ctx, loadItem(ctx, p.id));
  if (!(it.status === 'revision_requested' && it.revision_to === 'requester')) fail('bad_state', '수정 요청 받은 품목만 다시 요청할 수 있습니다.');
  const patch = cleanItemInput(ctx, p.patch || {}, true);
  const r = patchItem(ctx, it.id, {
    ...patch,
    requested_quantity: patch.quantity ?? it.quantity,
    status: 'pending', revision_from: '', revision_to: '', requested_at: kstIso(ctx.now),
    round_id: it.round_id || assignRound(ctx.db.all('order_rounds'), ctx.now),
  });
  audit(ctx, 'order_item', it.id, 'resubmit', it.status, 'pending');
  const sent = notifyItems(ctx, 'submit', [r], !!p.email);
  return { item: r, ...sent };
}

/** 이전 주문 자동완성: 품명/Cat#로 검색, 같은 Cat#는 가장 최근 것 하나 */
export function pastLookup(ctx: Ctx, p: any) {
  const q = String(p?.q || '').trim().toLowerCase();
  if (q.length < 2) return { results: [] };
  const last = buildLastPriceMap(ctx.db.all('order_items'));
  const seen = new Map<string, OrderItem>();
  for (const it of ctx.db.all('order_items')) {
    if (it.status === 'cart' || it.status === 'canceled') continue;
    const hay = `${it.product_name} ${it.cat_no} ${it.brand}`.toLowerCase();
    if (!hay.includes(q)) continue;
    const key = it.cat_no_norm || `name:${it.product_name.toLowerCase()}`;
    const prev = seen.get(key);
    if (!prev || (it.requested_at || it.created_at) > (prev.requested_at || prev.created_at)) seen.set(key, it);
  }
  const results = Array.from(seen.values())
    .slice(0, 12)
    .map((it) => ({
      product_name: it.product_name, cat_no: it.cat_no, brand: it.brand, size: it.size, product_group: it.product_group,
      storage_temp: it.storage_temp, exp_type: it.exp_type, last_price: it.cat_no_norm ? last.get(it.cat_no_norm)?.price ?? null : null,
      last_at: it.cat_no_norm ? last.get(it.cat_no_norm)?.at ?? '' : '',
    }));
  return { results };
}
