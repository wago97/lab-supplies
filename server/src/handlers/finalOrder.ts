// 최종 주문장 (행정담당자): 업체 열 · 견적 · 확정 · 반송 · 주문 처리
import type { Ctx } from '../ctx';
import type { OrderItem } from '../types';
import { fail, kstDate, kstIso, newId, num } from '../util';
import { assertMove } from '../domain/transitions';
import { audit } from '../domain/audit';
import { itemsWithRef, loadItem, loadItems, nextItemNo, patchItem, reasonOf, requireAdmin, stockMap } from './common';
import { notifyItems } from './notices';

export function get(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const roundId = String(p?.roundId ?? '');
  const items = ctx.db.all('order_items').filter(
    (it) => it.round_id === roundId && (['quote_wait', 'quoting', 'ordered', 'received'].includes(it.status) || !!it.admin_return_mode || (it.status === 'rejected' && (it.head_action === 'reject' || !!it.qr_by))),
  );
  const ids = new Set(items.map((i) => i.id));
  return {
    items: itemsWithRef(ctx, items),
    quotes: ctx.db.all('quotes').filter((q) => ids.has(q.item_id)),
    columns: ctx.db.all('round_vendor_columns').filter((c) => c.round_id === roundId).sort((a, b) => a.column_no - b.column_no),
    vendorNames: ctx.db.all('vendor_names').filter((v) => v.active !== false),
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
    ctx.db.insert('vendor_names', { id: newId('ven'), name, prefill_next_round: false, active: true });
  // 이 열을 확정한 품목의 업체명도 맞춘다
  for (const it of ctx.db.all('order_items')) if (it.round_id === roundId && it.vendor_col === colNo && it.status !== 'ordered' && it.status !== 'received') patchItem(ctx, it.id, { vendor_name: name });
  return { column: col };
}

/** 납기 글에서 일수 읽기: "3", "3일", "7 days" → 숫자, 아니면 null */
/** 업체 열 비우기: 이 차수에서 아직 주문하지 않은 품목의 그 열 견적을 지우고(확정돼 있었으면 남은 최저가로), 업체명도 지운다 */
export function clearColumn(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const roundId = String(p.roundId ?? '');
  const colNo = num(p.column_no);
  if (colNo === null || colNo < 1 || colNo > 12) fail('bad_input', '업체 열 번호가 올바르지 않습니다.');
  const items = ctx.db.all('order_items').filter((i) => i.round_id === roundId && i.status !== 'ordered' && i.status !== 'received');
  const ids = new Set(items.map((i) => i.id));
  const gone = ctx.db.removeWhere('quotes', (q) => ids.has(q.item_id) && q.column_no === colNo);
  for (const it of items) {
    const cur = ctx.db.get('order_items', it.id)!;
    if (cur.vendor_col === colNo) reselect(ctx, patchItem(ctx, cur.id, { vendor_col: null, vendor_manual: false, vendor_name: '', unit_price: null, amount: null }));
  }
  const col = ctx.db.all('round_vendor_columns').find((c) => c.round_id === roundId && c.column_no === colNo);
  if (col) ctx.db.update('round_vendor_columns', col.id, { vendor_name: '' });
  audit(ctx, 'round', roundId, 'column_clear', String(colNo), `${gone}칸`);
  return { cleared: gone };
}

/** 납기 글 → 일 수. '30' · '30일' · '1주' · '2-3주'(긴 쪽) · '한달' · '2개월' · '재고유'(3일) …, 모르면 null */
export function parseLeadDays(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  const t = String(v ?? '').toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  const KO: Record<string, number> = { 한: 1, 하: 1, 두: 2, 세: 3, 석: 3, 네: 4, 넉: 4, 다섯: 5, 여섯: 6 };
  const n = (x: string) => (/^\d+$/.test(x) ? Number(x) : KO[x] ?? NaN);
  // 범위는 긴 쪽 (2-3주 → 3주, 4~6주 → 6주)
  const num = '(\\d{1,3}|한|하|두|세|석|네|넉|다섯|여섯)';
  const range = `${num}(?:[-~∼]${num})?`;
  let m = new RegExp(`${range}(?:개월|달|months?)`).exec(t);
  if (m) return n(m[2] || m[1]) * 31; // 한 달은 31일로 (12월 17일 + 한달 = 1월 17일)
  m = new RegExp(`${range}(?:주일?|weeks?|wks?)`).exec(t);
  if (m) return n(m[2] || m[1]) * 7;
  if (/일주일/.test(t)) return 7;
  m = new RegExp(`${range}(?:영업일|일|days?|d)(?![a-z])`).exec(t);
  if (m) return n(m[2] || m[1]);
  if (/^\d{1,3}$/.test(t)) return Number(t);
  if (/주문불가|판매불가|단종|품절/.test(t)) return null;
  // 재고 있음 · 국내 재고 → 며칠 안에 온다고 보고 3일
  if (/재고(유|有|있|-유|o)|국내재고|instock|당일|익일/.test(t)) return /익일/.test(t) ? 1 : 3;
  return null;
}

/** 예상 입고일: 저장된 값, 없으면 주문일 + 납기 글로 계산 (이전에 주문한 품목도 보이게) */
export function expectedOf(it: { expected_on: string; ordered_at: string; lead_time: string }): string {
  if (it.expected_on) return it.expected_on;
  const d = parseLeadDays(it.lead_time);
  if (d === null || !it.ordered_at) return '';
  const base = new Date(`${it.ordered_at.slice(0, 10)}T00:00:00+09:00`).getTime();
  return new Date(base + d * 86400_000 + 9 * 3600_000).toISOString().slice(0, 10);
}

/** 확정 업체 다시 계산: 직접 고르지 않았으면 최저가(동가면 먼저 입력된 업체) */
function reselect(ctx: Ctx, it: OrderItem): OrderItem {
  const quotes = ctx.db.all('quotes').filter((q) => q.item_id === it.id && q.unit_price !== null);
  const cols = ctx.db.all('round_vendor_columns').filter((c) => c.round_id === it.round_id);
  const lowest = () => quotes.reduce<typeof quotes[number] | null>((best, q) => (!best || q.unit_price! < best.unit_price! ? q : best), null);
  const picked = it.vendor_col !== null ? quotes.find((q) => q.column_no === it.vendor_col) : undefined;
  let target = picked;
  if (!it.vendor_manual) target = lowest() || undefined;
  else if (it.vendor_col !== null && !picked) target = lowest() || undefined; // 확정해 둔 단가를 지웠으면 남은 최저가로
  else if (it.vendor_col === null) return it; // 직접 이름 · 단가를 적었거나 확정을 풀어 둔 상태
  if (!target) {
    if (it.vendor_col === null && !it.unit_price) return it;
    return patchItem(ctx, it.id, { vendor_col: null, vendor_name: it.vendor_manual ? it.vendor_name : '', unit_price: it.vendor_manual ? it.unit_price : null, amount: it.vendor_manual ? it.amount : null });
  }
  const col = cols.find((c) => c.column_no === target!.column_no);
  return patchItem(ctx, it.id, {
    vendor_col: target.column_no, vendor_name: col?.vendor_name || '', unit_price: target.unit_price, amount: target.unit_price! * it.quantity,
    lead_time: target.note || it.lead_time, vendor_manual: it.vendor_manual && it.vendor_col !== null && !!picked,
    status: it.status === 'quote_wait' ? 'quoting' : it.status,
  });
}

function applyQuote(ctx: Ctx, it: OrderItem, colNo: number, price: number | null, note: string, leadDays: number | null, source: 'manual' | 'excel', file = '') {
  const cur = ctx.db.all('quotes').find((q) => q.item_id === it.id && q.column_no === colNo);
  const at = kstIso(ctx.now);
  if (cur && (cur.unit_price !== price || cur.note !== note))
    audit(ctx, 'quote', cur.id, source === 'excel' ? 'quote_import' : 'quote_edit', `${cur.unit_price ?? ''} ${cur.note}`.trim(), `${price ?? ''} ${note}`.trim(), `업체 열 ${colNo}`);
  const fields = { unit_price: price, note, lead_days: leadDays ?? parseLeadDays(note), source, import_file: file, updated_by: ctx.user.id, updated_at: at };
  const quote = cur ? ctx.db.update('quotes', cur.id, fields) : ctx.db.insert('quotes', { id: newId('quo'), item_id: it.id, column_no: colNo, ...fields });
  let item = it;
  if (it.status === 'quote_wait' && price !== null) item = patchItem(ctx, it.id, { status: 'quoting' });
  item = reselect(ctx, item);
  return { quote, item };
}

export function setQuote(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const it = loadItem(ctx, p.itemId);
  editable(it);
  const colNo = num(p.column_no);
  if (colNo === null) fail('bad_input', '업체 열이 없습니다.');
  const note = String(p.note ?? '').trim().slice(0, 300);
  return applyQuote(ctx, it, colNo!, num(p.unit_price), note, 'lead_days' in p ? num(p.lead_days) : null, 'manual');
}

/** 셀을 눌러 업체 확정 (column_no가 null이면 확정 해제) */
export function select(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const it = loadItem(ctx, p.itemId);
  editable(it);
  if (p.column_no === null || p.column_no === undefined) {
    return { item: patchItem(ctx, it.id, { vendor_col: null, vendor_name: '', unit_price: null, amount: null, vendor_manual: true }) };
  }
  const colNo = num(p.column_no)!;
  const quote = ctx.db.all('quotes').find((q) => q.item_id === it.id && q.column_no === colNo);
  if (!quote || quote.unit_price === null) fail('bad_input', '단가가 입력된 셀만 확정할 수 있습니다.');
  const col = ctx.db.all('round_vendor_columns').find((c) => c.round_id === it.round_id && c.column_no === colNo);
  audit(ctx, 'order_item', it.id, 'select_vendor', it.vendor_name, col?.vendor_name || `업체 ${colNo}`);
  return {
    item: patchItem(ctx, it.id, {
      vendor_col: colNo, vendor_name: col?.vendor_name || '', unit_price: quote!.unit_price, amount: quote!.unit_price! * it.quantity,
      lead_time: quote!.note || it.lead_time, status: 'quoting', vendor_manual: true,
    }),
  };
}

/** 확정 업체·단가·납기 직접 입력 */
export function confirm(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const it = loadItem(ctx, p.itemId);
  editable(it);
  const patch: Partial<OrderItem> = { vendor_manual: true };
  if ('vendor_name' in p) patch.vendor_name = String(p.vendor_name ?? '').trim().slice(0, 100);
  if ('unit_price' in p) { patch.unit_price = num(p.unit_price); patch.amount = patch.unit_price === null ? null : patch.unit_price * it.quantity; }
  if ('lead_time' in p) patch.lead_time = String(p.lead_time ?? '').trim().slice(0, 60);
  if ('vendor_name' in p && p.vendor_col === undefined) patch.vendor_col = null;
  if (patch.vendor_name && !ctx.db.all('vendor_names').some((v) => v.name === patch.vendor_name))
    ctx.db.insert('vendor_names', { id: newId('ven'), name: patch.vendor_name, prefill_next_round: false, active: true });
  return { item: patchItem(ctx, it.id, patch) };
}

/** 품목 번호가 없는 품목에 번호 붙이기 (예전 데이터 · 차수 이동) */
export function assignNumbers(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const roundId = String(p?.roundId ?? '');
  const items = ctx.db.all('order_items').filter((i) => i.round_id === roundId && !i.item_no && ['quote_wait', 'quoting', 'ordered', 'received'].includes(i.status))
    .sort((a, b) => (a.decided_at || a.requested_at).localeCompare(b.decided_at || b.requested_at));
  for (const it of items) patchItem(ctx, it.id, { item_no: nextItemNo(ctx, roundId) });
  return { assigned: items.length };
}

/** 견적서 엑셀 반영: 품목 번호로 맞춘 줄만 넣는다 (미리보기는 화면에서, 여기서 다시 검사) */
export function importQuotes(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const roundId = String(p.roundId ?? '');
  const colNo = num(p.column_no);
  if (colNo === null || colNo < 1 || colNo > 12) fail('bad_input', '넣을 업체 열을 고르세요.');
  const vendor = String(p.vendor_name ?? '').trim().slice(0, 100);
  if (vendor) setColumn(ctx, { roundId, column_no: colNo, vendor_name: vendor });
  const file = String(p.file ?? '').slice(0, 120);
  const rows: { item_no: string; unit_price: unknown; note?: unknown; lead_days?: unknown }[] = Array.isArray(p.rows) ? p.rows : [];
  const byNo = new Map(ctx.db.all('order_items').filter((i) => i.round_id === roundId && i.item_no).map((i) => [i.item_no, i]));
  let applied = 0, skipped = 0;
  for (const r of rows) {
    const it = byNo.get(String(r.item_no).trim());
    const price = num(r.unit_price);
    if (!it || price === null || (it.status !== 'quote_wait' && it.status !== 'quoting')) { skipped++; continue; }
    const note = String(r.note ?? '').trim().slice(0, 300);
    applyQuote(ctx, ctx.db.get('order_items', it.id)!, colNo!, price, note, r.lead_days !== undefined ? num(r.lead_days) : parseLeadDays(note), 'excel', file);
    applied++;
  }
  audit(ctx, 'round', roundId, 'quote_import', '', `${applied}줄`, `${file} · ${vendor || `업체 ${colNo}`}`);
  return { applied, skipped };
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

/** 견적 확인 요청: 업체 · 단가가 정해진 품목을 승인자(팀장 · 공용물품 관리자)에게 다시 보낸다 */
export function requestReview(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const note = String(p.note ?? '').trim().slice(0, 300);
  const at = kstIso(ctx.now);
  const done = loadItems(ctx, p.ids).map((it) => {
    editable(it);
    if (it.unit_price === null) fail('bad_input', `${it.product_name}: 업체와 단가를 먼저 정하세요.`);
    audit(ctx, 'order_item', it.id, 'quote_review', it.qr_state || '', 'requested', note);
    return patchItem(ctx, it.id, { qr_state: 'requested', qr_at: at, qr_by: '', qr_note: note, qr_amount: null, qr_from_qty: null });
  });
  const sent = notifyItems(ctx, 'quote_review', done, !!p.email, note);
  return { items: done, ...sent };
}

/** 견적 확인 요청 거두기 */
export function cancelReview(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const done = loadItems(ctx, p.ids).map((it) => {
    editable(it);
    if (it.qr_state !== 'requested') return it;
    audit(ctx, 'order_item', it.id, 'quote_review_cancel', 'requested', '');
    return patchItem(ctx, it.id, { qr_state: '', qr_at: '', qr_note: '' });
  });
  return { items: done };
}

export function order(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(p.ordered_at || '')) ? String(p.ordered_at) : kstDate(ctx.now);
  const orderedAt = date === kstDate(ctx.now) ? kstIso(ctx.now) : `${date}T09:00:00+09:00`;
  const done = loadItems(ctx, p.ids).map((it) => {
    editable(it);
    if (!it.vendor_name || it.unit_price === null) fail('bad_input', `${it.product_name}: 업체와 단가를 먼저 확정하세요.`);
    if (it.qr_state === 'requested') fail('bad_state', `${it.product_name}: 승인자의 견적 확인을 기다리는 중입니다. 확인을 받거나 요청을 거둔 뒤 주문하세요.`);
    if (it.qr_state === 'wanted') fail('bad_state', `${it.product_name}: 승인자가 견적을 보고 다시 확인하겠다고 했습니다. 견적을 넣고 '견적 확인 요청'을 보내 주세요.`);
    assertMove(it.status, 'ordered', it.product_name);
    audit(ctx, 'order_item', it.id, 'order', it.status, 'ordered', it.vendor_name);
    const q = it.vendor_col !== null ? ctx.db.all('quotes').find((x) => x.item_id === it.id && x.column_no === it.vendor_col) : undefined;
    const days = q?.lead_days ?? parseLeadDays(it.lead_time);
    const expected = days !== null ? kstDate(new Date(new Date(`${date}T00:00:00+09:00`).getTime() + days * 86400_000)) : '';
    return patchItem(ctx, it.id, { status: 'ordered', ordered_at: orderedAt, amount: it.unit_price! * it.quantity, received_qty: 0, expected_on: expected });
  });
  const sent = notifyItems(ctx, 'ordered', done, !!p.email);
  return { items: done, ...sent };
}
