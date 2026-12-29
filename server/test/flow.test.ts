import { describe, it, expect } from 'vitest';
import { makeEnv, ITEM, confirmQuotes } from './helpers';
import { handle } from '../src/router';

describe('로그인', () => {
  it('등록되지 않은 이메일은 막는다', () => {
    const { env } = makeEnv();
    const r = handle(env, { action: 'login', params: { idToken: 'ok:stranger@gmail.com' } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('unregistered');
  });
  it('등록된 이메일은 대소문자 무관하게 통과', () => {
    const { env } = makeEnv();
    const r = handle(env, { action: 'login', params: { idToken: 'ok:ADMIN@lab.test' } });
    expect(r.ok).toBe(true);
  });
  it('로그인을 막으면 다음 요청부터 끊긴다', () => {
    const { as, db } = makeEnv();
    const m = as('u_member');
    m('me');
    db.transact(() => db.update('users', 'u_member', { active: false }));
    expect(() => m('me')).toThrow(/로그인할 수 없는/);
  });
});

describe('주문 흐름', () => {
  it('담기 → 승인 요청 → 팀장 수량 조정 승인 → 견적 → 주문 → 부분 수령 → 입고 → 재고', () => {
    const { as, db, now, sent } = makeEnv();
    const m = as('u_member');
    const { items } = m('cart.add', ITEM);
    expect(items[0].status).toBe('cart');
    const sub = m('order.submit', { email: true });
    expect(sub.round_id).toBe('r1');
    expect(sent.length).toBe(1); // 팀장에게
    expect(sent[0].to).toEqual(['u_lead@lab.test']);

    const lead = as('u_lead');
    const box = lead('approvalsList');
    expect(box.items.map((i: any) => i.id)).toContain(items[0].id);
    lead('approval.approve', { lines: [{ id: items[0].id, quantity: 3 }], email: false });
    const it1 = db.get('order_items', items[0].id)!;
    expect(it1.status).toBe('quote_wait');
    expect(it1.quantity).toBe(3);
    expect(it1.requested_quantity).toBe(2);
    expect(it1.approver_role).toBe('team_lead');
    expect(sent.length).toBe(1);

    const off = as('u_officer');
    off('final.setColumn', { roundId: 'r1', column_no: 1, vendor_name: '코아' });
    off('final.setQuote', { itemId: it1.id, column_no: 1, unit_price: 50000 });
    expect(db.get('order_items', it1.id)!.status).toBe('quoting');
    // 단가를 넣으면 최저가가 기본 확정 업체가 된다
    expect(db.get('order_items', it1.id)!.vendor_col).toBe(1);
    expect(db.get('order_items', it1.id)!.item_no).toMatch(/^2610-2-01$/);
    confirmQuotes({ db, as } as any, [it1.id]);
    off('final.order', { ids: [it1.id], ordered_at: '2026-10-21' });
    const ordered = db.get('order_items', it1.id)!;
    expect(ordered.status).toBe('ordered');
    expect(ordered.amount).toBe(150000);
    expect(ordered.vendor_name).toBe('코아');

    now.t = new Date('2026-10-25T10:00:00+09:00');
    lead('receive.partial', { id: it1.id, qty: 1 });
    expect(db.get('order_items', it1.id)!.status).toBe('ordered');
    expect(db.all('inventory_items')[0].quantity).toBe(1);
    lead('receive.full', { ids: [it1.id] });
    expect(db.get('order_items', it1.id)!.status).toBe('received');
    expect(db.all('inventory_items')[0].quantity).toBe(3);

    // 다음 같은 Cat# 신청은 지난 주문 단가를 기준 금액으로
    m('cart.add', { ...ITEM, cat_no: '11965092' });
    const mine = m('myItems');
    const cart = mine.items.find((i: any) => i.status === 'cart');
    expect(cart.ref_source).toBe('last_order');
    expect(cart.ref_price).toBe(50000);
  });

  it('공용물품은 공용물품 관리자 또는 동장 중 먼저 처리한 사람', () => {
    const { as, db } = makeEnv();
    const m = as('u_member');
    const { items } = m('cart.add', { ...ITEM, kind: 'common' });
    m('order.submit', {});
    as('u_head')('approval.approve', { lines: [{ id: items[0].id }] });
    expect(db.get('order_items', items[0].id)!.approver_role).toBe('site_head');
    expect(() => as('u_mgr')('approval.approve', { lines: [{ id: items[0].id }] })).toThrow(/이미/);
  });

  it('범위 밖 승인은 거부', () => {
    const { as } = makeEnv();
    const m = as('u_member');
    const { items } = m('cart.add', ITEM);
    m('order.submit', {});
    expect(() => as('u_mgr')('approval.approve', { lines: [{ id: items[0].id }] })).toThrow(/승인 범위/);
    expect(() => as('u_member')('finalOrder', { roundId: 'r1' })).toThrow(/행정담당자/);
  });

  it('본인 신청은 본인 승인함으로', () => {
    const { as } = makeEnv();
    const lead = as('u_lead');
    const { items } = lead('cart.add', ITEM);
    lead('order.submit', {});
    expect(lead('approvalsList').items.map((i: any) => i.id)).toContain(items[0].id);
    lead('approval.approve', { lines: [{ id: items[0].id }] });
  });

  it('수정 요청 → 신청자가 고쳐 재요청', () => {
    const { as, db } = makeEnv();
    const m = as('u_member');
    const { items } = m('cart.add', ITEM);
    m('order.submit', {});
    as('u_lead')('approval.revise', { ids: [items[0].id], reason: 'Cat# 확인' });
    let it = db.get('order_items', items[0].id)!;
    expect([it.status, it.revision_from, it.revision_to]).toEqual(['revision_requested', 'approver', 'requester']);
    m('order.resubmit', { id: it.id, patch: { quantity: 5 } });
    it = db.get('order_items', items[0].id)!;
    expect(it.status).toBe('pending');
    expect(it.quantity).toBe(5);
  });

  it('행정 반송(수정 요청) → 승인자 반송함 → 재승인 / 반려는 끝', () => {
    const { as, db } = makeEnv();
    const m = as('u_member');
    const a = m('cart.add', ITEM).items[0];
    const b = m('cart.add', ITEM).items[0];
    m('order.submit', {});
    const lead = as('u_lead');
    lead('approval.approve', { lines: [{ id: a.id }, { id: b.id }] });
    const off = as('u_officer');
    off('final.return', { ids: [a.id], mode: 'revise', reason: '단종' });
    off('final.return', { ids: [b.id], mode: 'reject', reason: '중복' });
    expect(db.get('order_items', a.id)!.revision_to).toBe('approver');
    expect(db.get('order_items', b.id)!.status).toBe('rejected');
    lead('approval.approve', { lines: [{ id: a.id }] });
    expect(db.get('order_items', a.id)!.status).toBe('quote_wait');
    expect(() => lead('approval.approve', { lines: [{ id: b.id }] })).toThrow();
  });

  it('동장은 내 사이트 견적 단계 품목을 조정할 수 있다', () => {
    const { as, db } = makeEnv();
    const m = as('u_member');
    const a = m('cart.add', ITEM).items[0];
    m('order.submit', {});
    as('u_lead')('approval.approve', { lines: [{ id: a.id }] });
    as('u_head')('head.edit', { id: a.id, quantity: 1, reason: '재고 있음' });
    const it = db.get('order_items', a.id)!;
    expect([it.quantity, it.head_from_qty, it.head_action]).toEqual([1, 2, 'edit']);
    expect(() => as('u_mgr')('head.edit', { id: a.id, quantity: 1 })).toThrow();
  });

  it('승인 요청 시각 기준 차수: 담은 뒤 마감이 지나면 다음 차수', () => {
    const { as, now } = makeEnv('2026-10-20T20:00:00+09:00');
    const m = as('u_member');
    m('cart.add', ITEM);
    now.t = new Date('2026-10-21T08:00:00+09:00');
    expect(m('order.submit', {}).round_id).toBe('r2');
  });
});

describe('재고', () => {
  it('소모 → 0이면 날짜 기록 → 본인만 되돌리기', () => {
    const { as, db } = makeEnv();
    const off = as('u_officer');
    const inv = off('inventory.create', { site_id: 'site_20', product_name: 'PBS', quantity: 2 }).inventory;
    const m = as('u_member');
    const u = m('inventory.use', { id: inv.id, qty: 2 }).usage;
    expect(db.get('inventory_items', inv.id)!.quantity).toBe(0);
    expect(db.get('inventory_items', inv.id)!.zero_since).toBe('2026-10-07');
    expect(() => as('u_lead')('inventory.undoUse', { usageId: u.id })).toThrow(/본인/);
    m('inventory.undoUse', { usageId: u.id });
    expect(db.get('inventory_items', inv.id)!.quantity).toBe(2);
    expect(db.get('inventory_items', inv.id)!.zero_since).toBe('');
    expect(() => m('inventory.use', { id: inv.id, qty: 3 })).toThrow();
  });
  it('일반 사용자는 재고 수량을 수정할 수 없다', () => {
    const { as } = makeEnv();
    const inv = as('u_officer')('inventory.create', { site_id: 'site_20', product_name: 'PBS', quantity: 2 }).inventory;
    expect(() => as('u_member')('inventory.adjust', { id: inv.id, quantity: 9 })).toThrow(/권한/);
    as('u_mgr')('inventory.adjust', { id: inv.id, quantity: 9 });
  });
});

describe('이메일은 선택', () => {
  it('email:false면 메일 없이 알림함에만 남는다', () => {
    const { as, db, sent } = makeEnv();
    const m = as('u_member');
    m('cart.add', ITEM);
    m('order.submit', { email: false });
    expect(sent.length).toBe(0);
    expect(db.all('inbox').filter((r) => r.user_id === 'u_lead').length).toBe(1);
  });
  it('미리보기는 받는 사람 수와 남은 한도', () => {
    const { as } = makeEnv();
    const m = as('u_member');
    const a = m('cart.add', { ...ITEM, kind: 'common' }).items[0];
    expect(m('emailPreview', { event: 'submit', ids: [a.id] })).toEqual({ count: 2, quota: 100 });
  });
  it('한도가 모자라면 실패하고 아무것도 바뀌지 않는다', () => {
    const { as, db, quota } = makeEnv();
    const m = as('u_member');
    const a = m('cart.add', { ...ITEM, kind: 'common' }).items[0];
    quota.n = 1;
    expect(() => m('order.submit', { email: true })).toThrow(/한도/);
    expect(db.get('order_items', a.id)!.status).toBe('cart');
  });
  it('알림 보내기는 중복을 없애고 BCC로', () => {
    const { as, sent } = makeEnv();
    const off = as('u_officer');
    const r = off('notify.send', { groups: [{ type: 'team', id: 'team_1' }, { type: 'role', id: 'team_lead' }], subject: '공지', body: '내용', email: true });
    expect(r.notification.recipient_count).toBe(2);
    expect(sent[0].bcc?.length).toBe(2);
  });
});

describe('설정 권한', () => {
  it('역할 지정은 사이트 관리자만', () => {
    const { as, admin } = makeEnv();
    expect(() => as('u_officer')('user.roles', { id: 'u_member', roles: ['admin_officer'] })).toThrow(/사이트 관리자/);
    as(admin.id)('user.roles', { id: 'u_member', roles: ['admin_officer'] });
    expect(() => as(admin.id)('user.roles', { id: admin.id, roles: [] })).toThrow(/한 명/);
  });
  it('행정담당자는 사용자를 등록할 수 있고 같은 이메일은 갱신', () => {
    const { as, db } = makeEnv();
    const off = as('u_officer');
    off('user.bulk', { rows: [{ name: '새사람', email: 'New@Lab.test', team_id: 'team_2' }, { name: '새사람2', email: 'new@lab.test' }] });
    expect(db.all('users').filter((u) => u.email === 'new@lab.test').length).toBe(1);
  });
});

describe('팀 없는 사용자', () => {
  it('공용물품은 팀 없이도 담을 수 있고, 개인물품은 팀이 필요하다', () => {
    const { as, admin } = makeEnv();
    const a = as(admin.id);
    expect(a('cart.add', { ...ITEM, kind: 'common', team_id: '' }).items[0].team_id).toBe('');
    expect(() => a('cart.add', { ...ITEM, team_id: '' })).toThrow(/팀/);
  });
});
