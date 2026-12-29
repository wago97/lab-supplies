// 주문 요청: 담기 · 고치기 · 빼기 · 승인 요청 · 취소 · 수정 후 재요청
import type { Ctx } from '../ctx';
import type { OrderItem, PastItem, Temp } from '../types';
import { fail, kstIso, newId } from '../util';
import { normalizeRow } from '../db';
import { assignRound } from '../domain/rounds';
import { assertMove } from '../domain/transitions';
import { audit } from '../domain/audit';
import { cleanItemInput, getSettings, itemsWithRef, loadItem, loadItems, patchItem, requireAdmin, stockMap } from './common';
import { catNorm } from '../domain/catNorm';
import { pack } from '../domain/pack';
import { isUnitLike } from '../domain/pastImport';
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

/** 담기 전 필수 칸: 과제 태그 · 비고 · 내가 알아본 견적 단가 말고는 모두 (Product group은 화면에서 뺌) */
const REQUIRED: [keyof OrderItem, string][] = [
  ['product_name', '품목명'], ['cat_no', 'Cat#'], ['brand', 'Brand'], ['size', '용량'], ['exp_type', '실험 분류'], ['storage_temp', '보관 온도'],
  ['exp_name', '실험명'], ['exp_purpose', '실험 목적'],
];
export function requireItemFields(it: Partial<OrderItem>) {
  const miss = REQUIRED.filter(([k]) => !String(it[k] ?? '').trim()).map(([, l]) => l);
  if (!(Number(it.quantity) > 0)) miss.push('수량');
  if (miss.length) fail('bad_input', `${miss.join(' · ')}을(를) 입력하세요.`);
}

export function cartAdd(ctx: Ctx, p: any) {
  const lines: any[] = Array.isArray(p?.items) ? p.items : [p];
  if (lines.length > 200) fail('bad_input', '한 번에 200건까지 담을 수 있습니다.');
  const at = kstIso(ctx.now);
  const added = lines.map((line) => {
    const input = cleanItemInput(ctx, line);
    requireItemFields(input);
    const row = normalizeRow('order_items', {
      ...input,
      id: newId('itm'), requester_id: ctx.user.id, created_at: at, updated_at: at, status: 'cart',
      requested_quantity: input.quantity, received_qty: 0,
    });
    return ctx.db.insert('order_items', row);
  });
  return { items: added };
}

export function cartUpdate(ctx: Ctx, p: any) {
  const it = own(ctx, loadItem(ctx, p.id));
  if (it.status !== 'cart') fail('bad_state', '담아 둔 품목만 고칠 수 있습니다.');
  const patch = cleanItemInput(ctx, p.patch || {}, true);
  requireItemFields({ ...it, ...patch });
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
  requireItemFields({ ...it, ...patch });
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
type PastHit = { at: string; order?: OrderItem; past?: PastItem };
const pastKey = (cat: string, name: string) => cat || `name:${name.toLowerCase()}`;

/** 앱 주문 + 예전 주문 목록을 품목마다 가장 최근 한 줄로 (q가 있으면 그 글자가 들어간 것만) */
function pastHits(ctx: Ctx, q: string): PastHit[] {
  const seen = new Map<string, PastHit>();
  const offer = (key: string, hit: PastHit) => {
    const prev = seen.get(key);
    if (!prev || hit.at > prev.at) seen.set(key, hit);
  };
  for (const it of ctx.db.all('order_items')) {
    if (it.status === 'cart' || it.status === 'canceled') continue;
    if (q && !`${it.product_name} ${it.cat_no} ${it.brand}`.toLowerCase().includes(q)) continue;
    offer(pastKey(it.cat_no_norm, it.product_name), { at: (it.requested_at || it.created_at || '').slice(0, 10), order: it });
  }
  // 예전 주문 목록에서 가져온 품목: 앱 주문보다 최근이면 그것을 쓴다
  for (const x of ctx.db.all('past_items')) {
    if (q && !`${x.product_name} ${x.cat_no} ${x.brand || ''}`.toLowerCase().includes(q)) continue;
    offer(pastKey(x.cat_no_norm, x.product_name), { at: x.ordered_at || '', past: x });
  }
  // 같은 품목명이 Cat#가 비었거나 단위(pk · box)로 잘못 들어간 옛 줄 · 같은 Cat#를 다른 칸에 적은 옛 줄로 또 있으면, 가장 최근 것만 남긴다
  const hits = Array.from(seen.values()).sort((a, b) => b.at.localeCompare(a.at));
  const byName = new Map<string, PastHit[]>();
  const nm = (h: PastHit) => (h.order?.product_name || h.past?.product_name || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const out: PastHit[] = [];
  for (const h of hits) {
    const kept = byName.get(nm(h)) || [];
    const r = h.order || h.past!;
    const cat = r.cat_no_norm || '';
    const fields = [r.cat_no, r.size, r.brand].map((v) => catNorm(String(v || '')));
    const dup = kept.some((k) => {
      const kc = (k.order || k.past!).cat_no_norm || '';
      return !cat || !kc || cat === kc || isUnitLike(r.cat_no || '') || fields.includes(kc);
    });
    if (dup) continue;
    byName.set(nm(h), [...kept, h]);
    out.push(h);
  }
  return out;
}

function pastRow(ctx: Ctx, h: PastHit, last: ReturnType<typeof buildLastPriceMap>) {
  const it = h.order, x = h.past;
  return it
    ? {
      src: 'order' as const, product_name: it.product_name, cat_no: it.cat_no, brand: it.brand, size: it.size, product_group: it.product_group,
      storage_temp: it.storage_temp, exp_type: it.exp_type, last_price: it.cat_no_norm ? last.get(it.cat_no_norm)?.price ?? null : null,
      last_at: it.cat_no_norm ? last.get(it.cat_no_norm)?.at ?? '' : '',
    }
    : { src: 'past' as const, product_name: x!.product_name, cat_no: x!.cat_no, brand: x!.brand || '', size: x!.size || '', product_group: x!.product_group || '', storage_temp: x!.storage_temp, exp_type: x!.exp_type || '', last_price: null, last_at: h.at };
}

export function pastLookup(ctx: Ctx, p: any) {
  const q = String(p?.q || '').trim().toLowerCase();
  if (q.length < 2) return { results: [] };
  const last = buildLastPriceMap(ctx.db.all('order_items'));
  // 순서: 품목명이 친 글자로 시작 → 단어가 그 글자로 시작 → 품목명에 들어 있음 → Cat# 등, 같은 단계에서는 최근 주문 먼저
  const rank = (h: PastHit) => {
    const n = (h.order?.product_name || h.past?.product_name || '').toLowerCase();
    if (n.startsWith(q)) return 0;
    if (n.split(/[\s,()/\-_]+/).some((w) => w.startsWith(q))) return 1;
    if (n.includes(q)) return 2;
    return 3;
  };
  const results = pastHits(ctx, q)
    .sort((a, b) => rank(a) - rank(b) || b.at.localeCompare(a.at))
    .slice(0, 15)
    .map((h) => pastRow(ctx, h, last));
  return { results };
}

/** 자동완성용 전체 목록: 주문 요청 화면을 열 때 한 번 받아 두고 브라우저에서 바로 찾는다 */
export function pastCatalog(ctx: Ctx) {
  const last = buildLastPriceMap(ctx.db.all('order_items'));
  // 내가 주문했던 품목: 앱에서 내가 요청한 주문 + 예전 주문장의 주문자 이름이 나와 같은 품목 (그 품목을 내가 마지막으로 주문한 날)
  const mine = new Map<string, string>();
  const me = ctx.user.name.trim();
  const mark = (k: string, at: string) => { if (at >= (mine.get(k) ?? '')) mine.set(k, at); };
  for (const it of ctx.db.all('order_items')) {
    if (it.requester_id !== ctx.user.id || it.status === 'cart' || it.status === 'canceled') continue;
    mark(pastKey(it.cat_no_norm, it.product_name), (it.requested_at || it.created_at || '').slice(0, 10));
  }
  for (const x of ctx.db.all('past_items')) {
    if (me && (x.orderers || '').split(',').some((v) => v.trim() === me)) mark(pastKey(x.cat_no_norm, x.product_name), x.ordered_at || '');
  }
  const rows = pastHits(ctx, '').sort((a, b) => b.at.localeCompare(a.at)).map((h) => {
    const k = pastKey(h.order?.cat_no_norm || h.past?.cat_no_norm || '', h.order?.product_name || h.past?.product_name || '');
    return { ...pastRow(ctx, h, last), mine_at: mine.has(k) ? mine.get(k) || '-' : '' };
  });
  return { items: pack(rows) };
}

/** 예전 주문 목록 가져오기 (행정담당자 · 사이트 관리자). 기본은 통째로 바꾸기, merge면 지금 목록에 더한다:
 *  같은 품목은 더 최근 주문 줄로 바꾸고, 어느 쪽이든 비어 있는 칸은 다른 쪽 값으로 채운다 */
export function pastImport(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const items: PastItem[] = Array.isArray(p.items) ? p.items : [];
  if (!items.length) fail('bad_input', '가져올 품목이 없습니다.');
  if (items.length > 20000) fail('bad_input', '한 번에 2만 품목까지 가져올 수 있습니다.');
  const clean = (x: any) => {
    const name = String(x.product_name || '').trim().slice(0, 300);
    const cat = String(x.cat_no || '').trim().slice(0, 100);
    const t = (v: unknown) => String(v || '').trim().slice(0, 100);
    return {
      product_name: name, cat_no: cat, cat_no_norm: catNorm(cat), brand: t(x.brand), size: t(x.size), product_group: t(x.product_group), exp_type: t(x.exp_type),
      storage_temp: (['RT', '4C', '-20C', '-80C', '-196C'].includes(x.storage_temp) ? x.storage_temp : '') as Temp,
      ordered_at: /^\d{4}-\d{2}-\d{2}$/.test(String(x.ordered_at || '')) ? String(x.ordered_at) : '', source: String(x.source || '').slice(0, 100),
      orderers: String(x.orderers || '').slice(0, 1000),
      order_dates: String(x.order_dates || '').split(',').filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(-60).join(','),
    };
  };
  const key = (x: { cat_no_norm: string; product_name: string }) => x.cat_no_norm || `name:${x.product_name.toLowerCase()}`;
  const FIELDS = ['cat_no', 'brand', 'size', 'product_group', 'exp_type', 'storage_temp'] as const;
  const merged = new Map<string, ReturnType<typeof clean>>();
  let removed = 0;
  if (p.merge) for (const x of ctx.db.all('past_items')) merged.set(key(x), clean(x));
  else removed = ctx.db.all('past_items').length;
  let added = 0, updated = 0;
  for (const raw of items) {
    const x = clean(raw);
    if (!x.product_name) continue;
    const k = key(x);
    const cur = merged.get(k);
    if (!cur) { merged.set(k, x); added++; continue; }
    const [newer, older] = x.ordered_at >= cur.ordered_at ? [x, cur] : [cur, x];
    const next = { ...newer };
    for (const f of FIELDS) if (!next[f]) (next as any)[f] = older[f];
    next.orderers = Array.from(new Set([...cur.orderers.split(','), ...x.orderers.split(',')].map((v) => v.trim()).filter(Boolean))).join(', ');
    // 주문한 날: 같은 파일을 다시 올려도 겹치지 않게, 날짜별로는 많은 쪽 횟수를 쓴다
    next.order_dates = mergeDates(cur.order_dates, x.order_dates);
    if (JSON.stringify(next) !== JSON.stringify(cur)) updated++;
    merged.set(k, next);
  }
  ctx.db.removeWhere('past_items', () => true);
  let n = 0;
  for (const x of merged.values()) ctx.db.insert('past_items', { id: `past_${++n}`, ...x });
  audit(ctx, 'past_items', 'import', p.merge ? 'merge' : 'import', String(removed), String(n));
  return { items: n, added, updated, replaced: removed, merged: !!p.merge };
}

/** 예전 주문 목록 고치기 (행정 · 사이트 관리자): 찾기 · 고치기 · 지우기 */
export function pastList(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const q = String(p?.q || '').trim().toLowerCase();
  if (q.length < 2) return { items: [], total: ctx.db.all('past_items').length };
  const items = ctx.db.all('past_items')
    .filter((x) => `${x.product_name} ${x.cat_no} ${x.brand || ''} ${x.size || ''}`.toLowerCase().includes(q))
    .sort((a, b) => a.product_name.localeCompare(b.product_name) || (b.ordered_at || '').localeCompare(a.ordered_at || ''))
    .slice(0, 100);
  return { items, total: ctx.db.all('past_items').length };
}
export function pastUpdate(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const cur = ctx.db.get('past_items', String(p?.id || '')) || fail('not_found', '그 품목을 찾을 수 없습니다. 목록을 새로 불러오세요.');
  const t = (v: unknown, n = 100) => String(v ?? '').trim().slice(0, n);
  const patch: Partial<PastItem> = {};
  if ('product_name' in p) { patch.product_name = t(p.product_name, 300); if (!patch.product_name) fail('bad_input', '품목명은 비울 수 없습니다.'); }
  if ('cat_no' in p) { patch.cat_no = t(p.cat_no); patch.cat_no_norm = catNorm(patch.cat_no); }
  for (const k of ['brand', 'size', 'product_group', 'exp_type'] as const) if (k in p) (patch as any)[k] = t(p[k]);
  if ('storage_temp' in p) patch.storage_temp = (['RT', '4C', '-20C', '-80C', '-196C'].includes(p.storage_temp) ? p.storage_temp : '') as Temp;
  audit(ctx, 'past_items', cur.id, 'edit', JSON.stringify({ product_name: cur.product_name, cat_no: cur.cat_no, brand: cur.brand, size: cur.size }), JSON.stringify(patch));
  return { item: ctx.db.update('past_items', cur.id, patch) };
}
export function pastRemove(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const ids = new Set<string>(Array.isArray(p?.ids) ? p.ids.map(String) : []);
  if (!ids.size) fail('bad_input', '지울 품목을 고르세요.');
  const n = ctx.db.removeWhere('past_items', (x) => ids.has(x.id));
  audit(ctx, 'past_items', 'remove', 'remove', String(n), Array.from(ids).join(','));
  return { removed: n };
}

export function pastCount(ctx: Ctx) {
  requireAdmin(ctx);
  const all = ctx.db.all('past_items');
  return { count: all.length, source: all[0]?.source || '' };
}

/** 주문 날짜 목록 합치기: 날짜마다 두 목록 중 많은 쪽 횟수 (같은 파일을 두 번 올려도 두 배가 되지 않음) */
function mergeDates(a: string, b: string): string {
  const cnt = (s: string) => s.split(',').filter(Boolean).reduce((m, d) => m.set(d, (m.get(d) || 0) + 1), new Map<string, number>());
  const A = cnt(a), B = cnt(b);
  const out: string[] = [];
  for (const d of new Set([...A.keys(), ...B.keys()])) for (let i = 0; i < Math.max(A.get(d) || 0, B.get(d) || 0); i++) out.push(d);
  return out.sort().slice(-60).join(',');
}

/** 자주 주문하는 물품 (연구실 전체): 최근 N개월 안에 M번 이상 주문한 품목 — 앱 주문 + 예전 주문 목록의 주문 날짜.
 *  그런 품목이 없으면 2번 이상 주문한 품목을 많이 주문한 순으로 보여 준다 */
export function frequentList(ctx: Ctx) {
  const st = getSettings(ctx);
  const since = kstIso(new Date(ctx.now.getTime() - st.freq_window_months * 30.5 * 86400_000)).slice(0, 10);
  const count = new Map<string, { n: number; last: string }>();
  const add = (k: string, d: string) => { if (!k || !d || d < since) return; const c = count.get(k) || { n: 0, last: '' }; c.n++; if (d > c.last) c.last = d; count.set(k, c); };
  for (const it of ctx.db.all('order_items')) if (!['cart', 'canceled', 'rejected'].includes(it.status)) add(pastKey(it.cat_no_norm, it.product_name), (it.requested_at || it.created_at || '').slice(0, 10));
  for (const x of ctx.db.all('past_items')) for (const d of (x.order_dates || '').split(',').filter(Boolean)) add(pastKey(x.cat_no_norm, x.product_name), d);
  const last = buildLastPriceMap(ctx.db.all('order_items'));
  const rows = pastHits(ctx, '').map((h) => {
    const k = pastKey(h.order?.cat_no_norm || h.past?.cat_no_norm || '', h.order?.product_name || h.past?.product_name || '');
    return { ...pastRow(ctx, h, last), count: count.get(k)?.n || 0, recent_at: count.get(k)?.last || '' };
  }).filter((r) => r.count >= 2).sort((a, b) => b.count - a.count || b.recent_at.localeCompare(a.recent_at));
  const hot = rows.filter((r) => r.count >= st.freq_min_orders);
  return { months: st.freq_window_months, min: st.freq_min_orders, strict: hot.length > 0, items: (hot.length ? hot : rows).slice(0, 100) };
}
