// 입고: 물품 수령 · 부분 수령 · 되돌리기 · 이슈 표시 · 보관 장소
import { expectedOf } from './finalOrder';
import type { Ctx } from '../ctx';
import type { IssueFlag, OrderItem } from '../types';
import { fail, kstDate, kstIso, num } from '../util';
import { canReceive } from '../domain/routing';
import { addReceivedToStock, setStockQty } from '../domain/inventory';
import { audit } from '../domain/audit';
import { isAdminish } from '../domain/scope';
import { loadItem, loadItems, patchItem } from './common';
import { notifyItems } from './notices';

export function list(ctx: Ctx) {
  // 수령 처리할 수 있는 품목(내 동 · 담당 범위) + 내가 신청한 품목(다른 동이면 보기만)
  const items = ctx.db.all('order_items').filter((it) => (it.status === 'ordered' || it.status === 'received') && (canReceive(ctx.scope, it) || it.requester_id === ctx.user.id))
    .map((it) => ({ ...it, can_receive: canReceive(ctx.scope, it) }));
  const invIds = new Set(items.map((i) => i.inventory_item_id).filter(Boolean));
  // 예상 입고일이 비어 있으면 주문일 + 납기로 채워 보여 준다
  return { items: items.map((it) => (it.expected_on || it.status !== 'ordered' ? it : { ...it, expected_on: expectedOf(it) })), inventory: ctx.db.all('inventory_items').filter((r) => invIds.has(r.id)) };
}

function check(ctx: Ctx, it: OrderItem) {
  if (!canReceive(ctx.scope, it)) fail('forbidden', `${it.product_name}: 입고 처리 범위가 아닙니다.`);
}

/**
 * 받은 수량만큼 재고에 더한다.
 * - 남은 수량 이상: 입고 완료 (많이 받았으면 받은 수량대로)
 * - 남은 수량보다 적음: mode 'wait' = 부분 입고로 계속 대기, 'close' = 이 수량으로 입고 완료(나머지는 오지 않음)
 */
function receiveQty(ctx: Ctx, it: OrderItem, qty: number, mode: 'wait' | 'close' = 'wait', opts: { at?: string; photo?: string } = {}): OrderItem {
  if (it.status !== 'ordered') fail('bad_state', `${it.product_name}: 주문 완료 품목만 수령할 수 있습니다.`);
  if (!(qty > 0) || qty > 100000) fail('bad_input', `${it.product_name}: 수령 수량은 1 이상이어야 합니다.`);
  const remain = it.quantity - (it.received_qty || 0);
  const inv = addReceivedToStock(ctx, it, qty);
  const total = (it.received_qty || 0) + qty;
  const full = qty >= remain || mode === 'close';
  const closed = qty < remain && mode === 'close';
  audit(ctx, 'order_item', it.id, full ? 'receive' : 'receive_partial', it.status, full ? 'received' : 'ordered',
    `${total}/${it.quantity}${closed ? ' · 이 수량으로 입고 완료' : ''}${qty > remain ? ` · ${qty - remain}개 더 받음` : ''}`);
  return patchItem(ctx, it.id, {
    received_qty: total, status: full ? 'received' : 'ordered', received_at: opts.at || kstIso(ctx.now), receiver_id: ctx.user.id, ...(opts.photo ? { receipt_photo: opts.photo } : {}),
    inventory_item_id: inv.id, issue_flag: full ? (closed ? 'qty_mismatch' : '') : it.issue_flag, receive_closed: closed,
  });
}

/** 줄마다 받은 수량대로 수령 (선택 수령 포함) */
export function lines(ctx: Ctx, p: any) {
  const ls: { id: string; qty?: unknown; mode?: string }[] = Array.isArray(p?.lines) ? p.lines : [];
  if (!ls.length) fail('bad_input', '수령할 품목을 고르세요.');
  // 거래명세서 사진으로 수령: 명세서의 입고일(오늘 이전, 30일 안)과 사진 링크를 함께 남긴다
  const today = kstDate(ctx.now);
  const on = /^\d{4}-\d{2}-\d{2}$/.test(String(p?.received_on || '')) ? String(p.received_on) : '';
  if (on && (on > today || on < kstDate(new Date(ctx.now.getTime() - 30 * 86400_000)))) fail('bad_input', '입고일은 오늘부터 30일 전 사이로 적어 주세요.');
  const opts = { at: on && on !== today ? `${on}T09:00:00+09:00` : undefined, photo: String(p?.slip_photo || '').slice(0, 300) || undefined };
  const done = ls.map((l) => {
    const it = loadItem(ctx, l.id);
    check(ctx, it);
    const remain = it.quantity - (it.received_qty || 0);
    const q = l.qty === undefined || l.qty === '' ? remain : num(l.qty) ?? 0;
    return receiveQty(ctx, it, q, l.mode === 'close' ? 'close' : 'wait', opts);
  });
  const sent = notifyItems(ctx, 'received', done.filter((i) => i.status === 'received'), !!p.email);
  return { items: done, ...sent };
}

export function full(ctx: Ctx, p: any) {
  return lines(ctx, { lines: (Array.isArray(p.ids) ? p.ids : []).map((id: string) => ({ id })), email: p.email });
}

export function partial(ctx: Ctx, p: any) {
  return lines(ctx, { lines: [{ id: p.id, qty: p.qty, mode: p.mode || 'wait' }], email: p.email });
}

/** 예상 입고일 고치기 (행정담당자 · 사이트 관리자) */
export function setExpected(ctx: Ctx, p: any) {
  if (!isAdminish(ctx.scope)) fail('forbidden', '행정담당자 또는 사이트 관리자만 예상 입고일을 고칠 수 있습니다.');
  const it = loadItem(ctx, p.id);
  const d = String(p.date || '');
  if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) fail('bad_input', '날짜를 YYYY-MM-DD로 입력하세요.');
  audit(ctx, 'order_item', it.id, 'expected_on', it.expected_on, d);
  return { item: patchItem(ctx, it.id, { expected_on: d }) };
}

export function undo(ctx: Ctx, p: any) {
  const it = loadItem(ctx, p.id);
  check(ctx, it);
  if (!(it.received_qty > 0)) fail('bad_state', '되돌릴 수령 기록이 없습니다.');
  const inv = it.inventory_item_id ? ctx.db.get('inventory_items', it.inventory_item_id) : undefined;
  if (inv) setStockQty(ctx, inv, inv.quantity - it.received_qty);
  audit(ctx, 'order_item', it.id, 'receive_undo', it.status, 'ordered', String(it.received_qty));
  return { item: patchItem(ctx, it.id, { status: 'ordered', received_qty: 0, received_at: '', receiver_id: '', receive_closed: false }) };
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

/** 거래명세서 사진 → 글자 (구글 드라이브 OCR). 맞추기와 수령은 화면에서 사람이 확인한 뒤 receive.lines로 */
export function ocr(ctx: Ctx, p: any) {
  const can = isAdminish(ctx.scope) || !!ctx.scope.workSiteId || ctx.scope.managerSiteIds.length > 0 || ctx.scope.headSiteIds.length > 0 || ctx.scope.leadTeamIds.length > 0;
  if (!can) fail('forbidden', '수령 처리할 수 있는 사람만 사진을 올릴 수 있습니다. 근무 사이트를 등록해 달라고 하세요.');
  const b64 = String(p?.image || '');
  if (!b64) fail('bad_input', '사진을 고르세요.');
  if (b64.length > 12_000_000) fail('bad_input', '사진이 너무 큽니다. 다시 찍어 주세요.');
  const mime = /^image\/(jpeg|png|webp|heic|heif)$/.test(String(p?.mime)) ? String(p.mime) : 'image/jpeg';
  if (!ctx.ocr) fail('unsupported', '여기서는 사진 글자 인식을 쓸 수 없습니다(테스트 페이지). 아래 칸에 명세서 글자를 붙여넣어 보세요.');
  const name = `거래명세서_${kstDate(ctx.now)}_${ctx.user.name}.jpg`.replace(/[\\/:*?"<>|]/g, '_');
  const r = ctx.ocr!(b64, mime, name);
  audit(ctx, 'receive', r.fileId, 'slip_ocr', '', `${r.text.length}자`);
  return r;
}

/** 시약병 · 라벨 사진 → 글자 (로그인한 누구나: 재고에서 품목 찾기용) */
export function ocrLabel(ctx: Ctx, p: any) {
  const b64 = String(p?.image || '');
  if (!b64) fail('bad_input', '사진을 고르세요.');
  if (b64.length > 12_000_000) fail('bad_input', '사진이 너무 큽니다. 다시 찍어 주세요.');
  const mime = /^image\/(jpeg|png|webp)$/.test(String(p?.mime)) ? String(p.mime) : 'image/jpeg';
  if (!ctx.ocr) fail('unsupported', '여기서는 사진 글자 인식을 쓸 수 없습니다(테스트 페이지). 옆 칸에 Cat#나 품목명을 적어 보세요.');
  const name = `시약병_${kstDate(ctx.now)}_${ctx.user.name}.jpg`.replace(/[\\/:*?"<>|]/g, '_');
  return ctx.ocr!(b64, mime, name);
}
