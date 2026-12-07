// 최종 주문장 (행정담당자): 업체 열 · 견적 · 확정 · 반송 · 주문 처리
import type { Ctx } from '../ctx';
import type { OrderItem } from '../types';
import { fail, kstDate, kstIso, newId, num } from '../util';
import { assertMove } from '../domain/transitions';
import { audit } from '../domain/audit';
import { itemsWithRef, loadItem, loadItems, patchItem, reasonOf, requireAdmin, stockMap } from './common';
import { notifyItems } from './notices';

export function get(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const roundId = String(p?.roundId ?? '');
  const items = ctx.db.all('order_items').filter(
    (it) => it.round_id === roundId && (['quote_wait', 'quoting', 'ordered', 'received'].includes(it.status) || !!it.admin_return_mode || (it.status === 'rejected' && it.head_action === 'reject')),
  );
  const ids = new Set(items.map((i) => i.id));
  return {
    items: itemsWithRef(ctx, items),
    quotes: ctx.db.all('quotes').filter((q) => ids.has(q.item_id)),
    columns: ctx.db.all('round_vendor_columns').filter((c) => c.round_id === roundId).sort((a, b) => a.column_no - b.column_no),
    vendorNames: ctx.db.all('vendor_names'),
    stock: stockMap(ctx),
  };
}

function editable(it: OrderItem) {
  if (it.status !== 'quote_wait' && it.status !== 'quoting') fail('bad_state', `${it.product_name}: 견적 단계 품목만 고칠 수 있습니다.`);
}

export function setColumn(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const roundId = String(p.roundId ?? '');
  const colNo = num(p.column_no);
  if (colNo === null || colNo < 1 || colNo > 12) fail('bad_input', '업체 열 번호가 올바르지 않습니다.');
  const name = String(p.vendor_name ?? '').trim().slice(0, 100);
  const cur = ctx.db.all('round_vendor_columns').find((c) => c.round_id === roundId && c.column_no === colNo);
  const col = cur
    ? ctx.db.update('round_vendor_columns', cur.id, { vendor_name: name })
    : ctx.db.insert('round_vendor_columns', { id: newId('col'), round_id: roundId, column_no: colNo!, vendor_name: name });
  if (name && !ctx.db.all('vendor_names').some((v) => v.name === name))
    ctx.db.insert('vendor_names', { id: newId('ven'), name, contact: '', prefill_next_round: false });
  // 이 열을 확정한 품목의 업체명도 맞춘다
  for (const it of ctx.db.all('order_items')) if (it.round_id === roundId && it.vendor_col === colNo && it.status !== 'ordered' && it.status !== 'received') patchItem(ctx, it.id, { vendor_name: name });
  return { column: col };
}

export function setQuote(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const it = loadItem(ctx, p.itemId);
  editable(it);
  const colNo = num(p.column_no);
  if (colNo === null) fail('bad_input', '업체 열이 없습니다.');
  const price = num(p.unit_price);
  const note = String(p.note ?? '').trim().slice(0, 300);
  const cur = ctx.db.all('quotes').find((q) => q.item_id === it.id && q.column_no === colNo);
  const at = kstIso(ctx.now);
  const quote = cur
    ? ctx.db.update('quotes', cur.id, { unit_price: price, note, updated_by: ctx.user.id, updated_at: at })
    : ctx.db.insert('quotes', { id: newId('quo'), item_id: it.id, column_no: colNo!, unit_price: price, note, updated_by: ctx.user.id, updated_at: at });
  const patch: Partial<OrderItem> = {};
  if (it.status === 'quote_wait' && price !== null) patch.status = 'quoting';
  if (it.vendor_col === colNo) { patch.unit_price = price; patch.amount = price === null ? null : price * it.quantity; }
  const item = Object.keys(patch).length ? patchItem(ctx, it.id, patch) : it;
  return { quote, item };
}

/** 셀을 눌러 업체 확정 (column_no가 null이면 확정 해제) */
export function select(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const it = loadItem(ctx, p.itemId);
  editable(it);
  if (p.column_no === null || p.column_no === undefined) {
    return { item: patchItem(ctx, it.id, { vendor_col: null, vendor_name: '', unit_price: null, amount: null }) };
  }
  const colNo = num(p.column_no)!;
  const quote = ctx.db.all('quotes').find((q) => q.item_id === it.id && q.column_no === colNo);
  if (!quote || quote.unit_price === null) fail('bad_input', '단가가 입력된 셀만 확정할 수 있습니다.');
  const col = ctx.db.all('round_vendor_columns').find((c) => c.round_id === it.round_id && c.column_no === colNo);
  audit(ctx, 'order_item', it.id, 'select_vendor', it.vendor_name, col?.vendor_name || `업체 ${colNo}`);
  return {
    item: patchItem(ctx, it.id, {
      vendor_col: colNo, vendor_name: col?.vendor_name || '', unit_price: quote!.unit_price, amount: quote!.unit_price! * it.quantity, status: 'quoting',
    }),
  };
}

/** 확정 업체·단가·납기 직접 입력 */
export function confirm(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const it = loadItem(ctx, p.itemId);
  editable(it);
  const patch: Partial<OrderItem> = {};
  if ('vendor_name' in p) patch.vendor_name = String(p.vendor_name ?? '').trim().slice(0, 100);
  if ('unit_price' in p) { patch.unit_price = num(p.unit_price); patch.amount = patch.unit_price === null ? null : patch.unit_price * it.quantity; }
  if ('lead_time' in p) patch.lead_time = String(p.lead_time ?? '').trim().slice(0, 60);
  if ('vendor_name' in p && p.vendor_col === undefined) patch.vendor_col = null;
  return { item: patchItem(ctx, it.id, patch) };
}

/** 반송: revise → 승인자 반송함, reject → 끝 */
export function returnItems(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const reason = reasonOf(p);
  const mode = p.mode === 'reject' ? 'reject' : 'revise';
  const at = kstIso(ctx.now);
  const done = loadItems(ctx, p.ids).map((it) => {
    editable(it);
    const to = mode === 'reject' ? 'rejected' : 'revision_requested';
    assertMove(it.status, to, it.product_name);
    audit(ctx, 'order_item', it.id, `admin_${mode}`, it.status, to, reason);
    return patchItem(ctx, it.id, {
      status: to, admin_return_mode: mode, admin_return_reason: reason, admin_returned_at: at,
      revision_from: mode === 'revise' ? 'admin_officer' : '', revision_to: mode === 'revise' ? 'approver' : '',
    });
  });
  const sent = notifyItems(ctx, mode === 'reject' ? 'admin_reject' : 'admin_revise', done, !!p.email, reason);
  return { items: done, ...sent };
}

export function order(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(p.ordered_at || '')) ? String(p.ordered_at) : kstDate(ctx.now);
  const orderedAt = date === kstDate(ctx.now) ? kstIso(ctx.now) : `${date}T09:00:00+09:00`;
  const done = loadItems(ctx, p.ids).map((it) => {
    editable(it);
    if (!it.vendor_name || it.unit_price === null) fail('bad_input', `${it.product_name}: 업체와 단가를 먼저 확정하세요.`);
    assertMove(it.status, 'ordered', it.product_name);
    audit(ctx, 'order_item', it.id, 'order', it.status, 'ordered', it.vendor_name);
    return patchItem(ctx, it.id, { status: 'ordered', ordered_at: orderedAt, amount: it.unit_price! * it.quantity, received_qty: 0 });
  });
  const sent = notifyItems(ctx, 'ordered', done, !!p.email);
  return { items: done, ...sent };
}
