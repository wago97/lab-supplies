import { describe, it, expect } from 'vitest';
import { makeEnv, ITEM, confirmQuotes } from './helpers';
import { recommendCandidates, occupancy, checkPutPlaces } from '../src/domain/storage';

function toQuoting(env: ReturnType<typeof makeEnv>) {
  const { as } = env;
  const m = as('u_member');
  const a = m('cart.add', ITEM).items[0];
  m('order.submit', {});
  as('u_lead')('approval.approve', { lines: [{ id: a.id }] });
  return a.id as string;
}

describe('최종 주문장 견적', () => {
  it('최저가가 기본 확정, 직접 고르면 유지, 확정 단가를 지우면 남은 최저가로', () => {
    const env = makeEnv();
    const id = toQuoting(env);
    const off = env.as('u_officer');
    off('final.setColumn', { roundId: 'r1', column_no: 1, vendor_name: 'A' });
    off('final.setColumn', { roundId: 'r1', column_no: 2, vendor_name: 'B' });
    off('final.setQuote', { itemId: id, column_no: 1, unit_price: 100, note: '3일' });
    off('final.setQuote', { itemId: id, column_no: 2, unit_price: 90 });
    expect(env.db.get('order_items', id)!.vendor_name).toBe('B');
    off('final.select', { itemId: id, column_no: 1 });
    off('final.setQuote', { itemId: id, column_no: 2, unit_price: 80 });
    expect(env.db.get('order_items', id)!.vendor_name).toBe('A');
    off('final.setQuote', { itemId: id, column_no: 1, unit_price: '' });
    expect(env.db.get('order_items', id)!.vendor_name).toBe('B');
    expect(env.db.all('audit_logs').some((l) => l.action === 'quote_edit')).toBe(true);
  });
  it('견적서 엑셀 반영은 품목 번호로 맞추고 예상 입고일은 주문일 + 납기', () => {
    const env = makeEnv();
    const id = toQuoting(env);
    const off = env.as('u_officer');
    const no = env.db.get('order_items', id)!.item_no;
    const r = off('final.importQuotes', { roundId: 'r1', column_no: 1, vendor_name: '드림셀', file: 'q.xlsx', rows: [{ item_no: no, unit_price: 5000, note: '5' }, { item_no: 'x-99', unit_price: 1 }] });
    expect(r).toEqual({ applied: 1, skipped: 1 });
    const q = env.db.all('quotes').find((x) => x.item_id === id)!;
    expect([q.source, q.lead_days]).toEqual(['excel', 5]);
    confirmQuotes(env, [id]);
    off('final.order', { ids: [id], ordered_at: '2026-10-21' });
    expect(env.db.get('order_items', id)!.expected_on).toBe('2026-10-26');
  });
});

describe('입고 수령 수량', () => {
  const ordered = (env: ReturnType<typeof makeEnv>) => {
    const id = toQuoting(env);
    const off = env.as('u_officer');
    off('final.confirm', { itemId: id, vendor_name: '코아', unit_price: 1000 });
    confirmQuotes(env, [id]);
    off('final.order', { ids: [id] });
    return id;
  };
  it('덜 받고 계속 대기 → 부분 입고, 이 수량으로 완료 → 입고 완료', () => {
    const env = makeEnv();
    const id = ordered(env);
    const lead = env.as('u_lead');
    lead('receive.lines', { lines: [{ id, qty: 1, mode: 'wait' }] });
    expect(env.db.get('order_items', id)!.status).toBe('ordered');
    const env2 = makeEnv();
    const id2 = ordered(env2);
    env2.as('u_lead')('receive.lines', { lines: [{ id: id2, qty: 1, mode: 'close' }] });
    const it2 = env2.db.get('order_items', id2)!;
    expect([it2.status, it2.receive_closed, it2.received_qty]).toEqual(['received', true, 1]);
    expect(env2.db.all('inventory_items')[0].quantity).toBe(1);
  });
  it('많이 받으면 받은 수량대로', () => {
    const env = makeEnv();
    const id = ordered(env);
    env.as('u_lead')('receive.lines', { lines: [{ id, qty: 5 }] });
    expect(env.db.all('inventory_items')[0].quantity).toBe(5);
    expect(env.db.get('order_items', id)!.status).toBe('received');
  });
});

describe('승인 대리', () => {
  it('기간 안에는 대리인이 승인하고 기록에 원래 승인자가 남는다', () => {
    const env = makeEnv();
    const lead = env.as('u_lead');
    lead('delegate.save', { delegate_id: 'u_head', starts_on: '2026-10-01', ends_on: '2026-10-10' });
    const m = env.as('u_member');
    const a = m('cart.add', ITEM).items[0];
    m('order.submit', {});
    env.as('u_head')('approval.approve', { lines: [{ id: a.id }] });
    expect(env.db.get('order_items', a.id)!.acted_for).toBe('u_lead');
    expect(() => lead('delegate.save', { delegate_id: 'u_mgr', starts_on: '2026-10-05', ends_on: '2026-10-06' })).toThrow(/이미/);
    expect(() => env.as('u_member')('delegate.save', { delegate_id: 'u_mgr', starts_on: '2026-10-05', ends_on: '2026-10-06' })).toThrow();
  });
});

describe('재고: 권장 수량 · 실사 · 주문 중', () => {
  it('실사는 바뀐 줄만 기록, 주문 중 표시', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    const a = off('inventory.create', { site_id: 'site_20', product_name: 'PBS', cat_no: 'P-1', quantity: 2 }).inventory;
    const b = off('inventory.create', { site_id: 'site_20', product_name: 'DMEM', cat_no: '11965-092', quantity: 4 }).inventory;
    off('inventory.setMin', { lines: [{ id: a.id, min_qty: 3 }] });
    expect(() => env.as('u_member')('inventory.setMin', { lines: [{ id: a.id, min_qty: 1 }] })).toThrow();
    const r = env.as('u_mgr')('inventory.audit', { site_id: 'site_20', lines: [{ id: a.id, qty: 2 }, { id: b.id, qty: 3 }] });
    expect([r.audit.checked_count, r.audit.changed_count]).toEqual([2, 1]);
    const m = env.as('u_member');
    m('cart.add', ITEM);
    m('order.submit', {});
    const inv = m('inventory');
    expect(inv.onOrder['site_20|11965092'].pending).toBe(2);
    expect(m('todo').cart).toBe(0);
    expect(env.as('u_lead')('todo').approvalsPending).toBe(1);
  });
  it('통합 검색은 대소문자 · 띄어쓰기 무시', () => {
    const env = makeEnv();
    env.as('u_officer')('inventory.create', { site_id: 'site_20', product_name: 'Lipofectamine 3000', quantity: 1 });
    expect(env.as('u_member')('search', { q: 'lipo fect' }).inventory.length).toBe(1);
  });
});

describe('보관 관리', () => {
  const payload = { date: '2026-10-07', name: 'A549', passage: 'P13', building: '20', host: 'Homo sapiens', selection_marker: '없음' };
  it('Put in 신청 → 자리 예약 → 승인 → 기록 · vial, Take out 마지막 vial', () => {
    const env = makeEnv();
    const m = env.as('u_member');
    const tank = env.db.all('storage_tanks').find((t) => t.building === '20' && t.name === 'CAR Tank')!;
    const r = m('storage.request', { target: 'cell', action: 'put_in', payload, places: [{ tank_id: tank.id, rack: 1, box: 1, positions: [1, 2] }] }).request;
    expect(r.quantity).toBe(2);
    expect(() => env.as('u_lead')('storage.request', { target: 'cell', action: 'put_in', payload, places: [{ tank_id: tank.id, rack: 1, box: 1, positions: [2] }] })).toThrow(/승인 대기/);
    expect(() => m('storage.approve', { ids: [r.id] })).toThrow(/행정담당자/);
    env.as('u_officer')('storage.approve', { ids: [r.id] });
    expect(env.db.all('cell_vials').length).toBe(2);
    expect(env.db.all('cell_logs')[0].count).toBe(2);
    const lot = env.db.all('cell_lots')[0];
    const vialIds = env.db.all('cell_vials').map((v) => v.id);
    const t = env.as('u_lead')('storage.request', { target: 'cell', action: 'take_out', lot_id: lot.id, vial_ids: vialIds }).request;
    expect(() => m('storage.request', { target: 'cell', action: 'take_out', lot_id: lot.id, vial_ids: [vialIds[0]] })).toThrow(/승인 대기/);
    env.as('u_officer')('storage.reject', { ids: [t.id], reason: '확인 필요' });
    expect(env.db.get('storage_requests', t.id)!.status).toBe('rejected');
  });
  it('시흥은 업데이트 예정이라 신청을 받지 않는다 · 칸 수를 넘으면 거절', () => {
    const env = makeEnv();
    const m = env.as('u_member');
    expect(() => m('storage.request', { target: 'cell', action: 'put_in', payload: { ...payload, building: '시흥' }, places: [] })).toThrow(/업데이트 예정/);
    const tank3 = env.db.all('storage_tanks').find((t) => t.name === 'Tank3')!;
    expect(() => m('storage.request', { target: 'cell', action: 'put_in', payload, places: [{ tank_id: tank3.id, rack: 1, box: 1, positions: [31] }] })).toThrow(/칸 수/);
    expect(() => m('storage.request', { target: 'cell', action: 'put_in', payload, places: [{ tank_id: tank3.id, rack: 4, box: 1, positions: [1] }] })).toThrow(/Rack 4/);
  });
  it('E.coli: 승인 대기 Take out 수량만큼 다른 신청에서 꺼낼 수 없다', () => {
    const env = makeEnv();
    const m = env.as('u_member');
    const off = env.as('u_officer');
    const p = m('storage.request', { target: 'ecoli', action: 'put_in', quantity: 2, payload: { date: '2026-10-07', name: 'pUC19', host: 'Escherichia coli DH5α', site_id: 'site_20' } }).request;
    off('storage.approve', { ids: [p.id] });
    const stock = env.db.all('ecoli_stocks')[0];
    m('storage.request', { target: 'ecoli', action: 'take_out', stock_id: stock.id, quantity: 2 });
    expect(() => m('storage.request', { target: 'ecoli', action: 'take_out', stock_id: stock.id, quantity: 1 })).toThrow(/0개/);
  });
  it('빈 자리 추천: 같은 이름 옆 → 이어진 빈 자리 → 나눔', () => {
    const env = makeEnv();
    const tanks = env.db.all('storage_tanks');
    const car = tanks.find((t) => t.building === '20' && t.name === 'CAR Tank')!;
    const lot = { id: 'l1', name: 'A549', building: '20' } as any;
    const vials = [1, 2, 3].map((p) => ({ id: `v${p}`, lot_id: 'l1', tank_id: car.id, rack: 2, box: 3, position: p, put_log_id: '', take_log_id: '' }));
    const occ = occupancy(vials, []);
    const c = recommendCandidates({ tanks, building: '20', tankId: car.id, count: 5, name: 'a549', lots: [lot], vials, occ });
    expect(c[0].places).toEqual([{ tank_id: car.id, rack: 2, box: 3, positions: [4, 5, 6, 7, 8] }]);
    const cane = tanks.find((t) => t.name === 'Tank4')!;
    const c2 = recommendCandidates({ tanks, building: '20', tankId: cane.id, count: 7, lots: [], vials: [], occ: new Map() });
    expect(c2[0].places.length).toBe(2);
    expect(c2[0].places[0].positions.length).toBe(5);
    expect(checkPutPlaces(tanks, '20', c2[0].places, new Map())).toBeNull();
  });
});

describe('팀장 두 명', () => {
  it('두 번째 팀장도 승인할 수 있고 둘 다 알림을 받는다', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    off('team.save', { id: 'team_1', name: 'LBx', lead_user_id: 'u_lead', lead2_user_id: 'u_mgr' });
    expect(env.db.get('teams', 'team_1')!.lead2_user_id).toBe('u_mgr');
    const m = env.as('u_member');
    const a = m('cart.add', ITEM).items[0];
    m('order.submit', {});
    const inbox = env.db.all('inbox').map((x) => x.user_id);
    expect(inbox).toContain('u_lead');
    expect(inbox).toContain('u_mgr');
    env.as('u_mgr')('approval.approve', { lines: [{ id: a.id }] });
    const it2 = env.db.get('order_items', a.id)!;
    expect([it2.approver_id, it2.approver_role]).toEqual(['u_mgr', 'team_lead']);
    expect(it2.status).not.toBe('pending');
    // 첫 칸을 비우면 두 번째 팀장이 첫 칸으로 올라감
    off('team.save', { id: 'team_1', name: 'LBx', lead_user_id: '', lead2_user_id: 'u_mgr' });
    expect([env.db.get('teams', 'team_1')!.lead_user_id, env.db.get('teams', 'team_1')!.lead2_user_id]).toEqual(['u_mgr', '']);
  });
});

describe('사용자 지우기', () => {
  it('맡은 일이 있으면 막고, 지우면 로그인 불가 · 다시 등록하면 되살아남', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    expect(() => off('user.remove', { ids: ['u_lead'] })).toThrow(/팀장/);
    off('user.remove', { ids: ['u_member'] });
    const u = env.db.get('users', 'u_member')!;
    expect(u.active).toBe(false);
    expect(u.deleted_at).not.toBe('');
    expect(() => env.as('u_member')('me')).toThrow();
    off('user.save', { name: '김연구', email: u.email, team_id: 'team_1', work_site_id: 'site_20' });
    const back = env.db.get('users', 'u_member')!;
    expect([back.active, back.deleted_at]).toEqual([true, '']);
  });
});

describe('담기 필수 칸', () => {
  it('과제 태그 · 견적 단가 말고는 모두 있어야 담긴다', () => {
    const env = makeEnv();
    const m = env.as('u_member');
    expect(() => m('cart.add', { ...ITEM, brand: '', exp_type: '' })).toThrow(/Brand · 실험 분류/);
    expect(() => m('cart.add', { ...ITEM, storage_temp: '' })).toThrow(/보관 온도/);
    const a = m('cart.add', { ...ITEM, project_tag: '', note: '', requester_quote_price: '' }).items[0];
    expect(() => m('cart.update', { id: a.id, patch: { cat_no: '' } })).toThrow(/Cat#/);
  });
});

describe('재고: 거의 떨어짐 · − / + · 주문장으로 채우기', () => {
  it('거의 떨어짐은 누구나, 입고되면 지워지고, +는 관리 역할만', () => {
    const env = makeEnv();
    const m = env.as('u_member');
    const off = env.as('u_officer');
    off('inventory.import', { items: [{ site_id: 'site_20', product_name: 'DMEM', cat_no: '11965-092', quantity: 2, received_at: '2026-05-01' }, { site_id: 'site_20', product_name: 'DMEM dup', cat_no: '11965092', quantity: 5 }] });
    const inv = env.db.all('inventory_items').filter((x) => x.site_id === 'site_20' && x.cat_no_norm === '11965092');
    expect(inv.length).toBe(1);
    expect(inv[0].quantity).toBe(2);
    m('inventory.low', { id: inv[0].id });
    expect(env.db.get('inventory_items', inv[0].id)!.low_by).toBe('u_member');
    expect(() => m('inventory.plus', { id: inv[0].id })).toThrow(/되돌리세요/);
    off('inventory.plus', { id: inv[0].id });
    m('inventory.use', { id: inv[0].id, qty: 3 });
    expect(env.db.get('inventory_items', inv[0].id)!.quantity).toBe(0);
    // 같은 Cat#로 주문 → 입고되면 신고가 지워진다
    const a = m('cart.add', ITEM).items[0];
    m('order.submit', {});
    env.as('u_lead')('approval.approve', { lines: [{ id: a.id }] });
    off('final.setColumn', { roundId: 'r1', column_no: 1, vendor_name: 'A' });
    off('final.setQuote', { itemId: a.id, column_no: 1, unit_price: 100 });
    confirmQuotes(env, [a.id]);
    off('final.order', { ids: [a.id], ordered_at: '2026-10-21' });
    env.as('u_mgr')('receive.full', { ids: [a.id] });
    const after = env.db.get('inventory_items', inv[0].id)!;
    expect([after.quantity, after.low_at]).toEqual([2, '']);
  });
});

describe('주문장으로 재고 채우기 (다시 올리기)', () => {
  it('이미 있는 품목은 더 최근 수령일 때만 수량이 바뀐다', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    off('inventory.import', { items: [{ site_id: 'site_20', product_name: 'Tip', cat_no: 'T-1', quantity: 2, received_at: '2026-10-01' }] });
    const id = env.db.all('inventory_items').find((x) => x.cat_no === 'T-1')!.id;
    expect(off('inventory.import', { items: [{ site_id: 'site_20', product_name: 'Tip', cat_no: 'T1', quantity: 9, received_at: '2026-09-01' }] })).toMatchObject({ added: 0, updated: 0, skipped: 1 });
    expect(off('inventory.import', { items: [{ site_id: 'site_20', product_name: 'Tip', cat_no: 'T1', quantity: 5, received_at: '2026-11-20', storage_temp: 'RT' }] })).toMatchObject({ updated: 1 });
    const r = env.db.get('inventory_items', id)!;
    expect([r.quantity, r.storage_temp, r.last_received_at.slice(0, 10)]).toEqual([5, 'RT', '2026-11-20']);
  });
});

describe('남은 수량 바로 적기', () => {
  it('줄이면 내 소모(되돌리기 가능), 늘리기는 관리 역할, low면 거의 떨어짐', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    off('inventory.import', { items: [{ site_id: 'site_20', product_name: 'blue tip', cat_no: 'T-1000-B', quantity: 5 }] });
    const id = env.db.all('inventory_items').find((x) => x.cat_no === 'T-1000-B')!.id;
    const m = env.as('u_member');
    m('inventory.remain', { id, qty: 2, low: true });
    const r = env.db.get('inventory_items', id)!;
    expect([r.quantity, r.low_by]).toEqual([2, 'u_member']);
    expect(env.db.all('inventory_usages').find((u) => u.inventory_item_id === id)!.quantity).toBe(3);
    expect(() => m('inventory.remain', { id, qty: 4 })).toThrow(/되돌리세요/);
    off('inventory.remain', { id, qty: 4 });
    expect(env.db.get('inventory_items', id)!.quantity).toBe(4);
  });
});

import { convertInvList, tempFromPlace } from '../src/domain/invListImport';
describe('사이트 재고 list 가져오기', () => {
  it('시트 이름으로 사이트, 보관 장소 만들기, 이미 있는 품목은 list 수량으로', () => {
    const env = makeEnv();
    const sites = env.db.all('sites');
    const conv = convertInvList([{ name: '20동 재고 list', rows: [['Product name', 'Brand', 'Cat #', 'Number', 'Location 1', 'Location 2', 'Location 3', ''],
      ['pepsin', 'PROMEGA', '243337', '2', '20동 4도 오른쪽 챔버', '5-8', '', 'Reagent'], ['pepsin', 'PROMEGA', '243337', '1 vial', '20동 -20도 회색 냉동고', '', '', ''], ['tube', '-', '-', '', '20동 RT', '', '', '']] }], sites);
    expect(conv.items.map((x) => [x.product_name, x.quantity, x.storage_temp, x.location2, x.exp_category])).toEqual([['pepsin', 3, '4C', '5-8', 'Reagent'], ['tube', 1, 'RT', '', '']]);
    expect([tempFromPlace('81동 생공연 딥프리저'), tempFromPlace('창고')]).toEqual(['-80C', 'RT']);
    const off = env.as('u_officer');
    off('inventory.import', { items: [{ site_id: 'site_20', product_name: 'pepsin old', cat_no: '243-337', quantity: 9 }] });
    expect(off('inventory.importList', { items: conv.items })).toMatchObject({ added: 1, updated: 1, placesMade: 2 });
    const p = env.db.all('inventory_items').find((x) => x.cat_no_norm === '243337')!;
    expect([p.quantity, p.location2, env.db.get('storage_places', p.storage_place_id)!.name]).toEqual([3, '5-8', '20동 4도 오른쪽 챔버']);
  });
});

describe('업체 열 비우기', () => {
  it('그 열의 견적을 지우고, 그 열로 확정된 품목은 남은 최저가로', () => {
    const env = makeEnv();
    const { as } = env;
    const m = as('u_member');
    const a = m('cart.add', ITEM).items[0];
    m('order.submit', {});
    as('u_lead')('approval.approve', { lines: [{ id: a.id }] });
    const off = as('u_officer');
    off('final.setColumn', { roundId: 'r1', column_no: 1, vendor_name: 'A' });
    off('final.setColumn', { roundId: 'r1', column_no: 2, vendor_name: 'B' });
    off('final.setQuote', { itemId: a.id, column_no: 1, unit_price: 100 });
    off('final.setQuote', { itemId: a.id, column_no: 2, unit_price: 120 });
    expect(env.db.get('order_items', a.id)!.vendor_name).toBe('A');
    expect(off('final.clearColumn', { roundId: 'r1', column_no: 1 })).toMatchObject({ cleared: 1 });
    const it = env.db.get('order_items', a.id)!;
    expect([it.vendor_col, it.vendor_name, it.unit_price]).toEqual([2, 'B', 120]);
    expect(env.db.all('round_vendor_columns').find((c) => c.column_no === 1)!.vendor_name).toBe('');
  });
});

import { parseLeadDays, expectedOf } from '../src/handlers/finalOrder';
describe('납기 글 읽기', () => {
  it('흔한 표기를 일 수로', () => {
    const cases: [string, number | null][] = [['한달', 31], ['한 달', 31], ['2달', 62], ['1개월', 31], ['두달', 62], ['1주', 7], ['1주 내', 7], ['2-3주', 21], ['4~6주', 42], ['일주일', 7],
      ['3-5일', 5], ['30', 30], ['10일', 10], ['재고유', 3], ['국내재고有', 3], ['재고-유', 3], ['주문불가', null], ['', null], ['1주 · 재고 3', 7], ['3-4주소요예정', 28]];
    for (const [t, d] of cases) expect([t, parseLeadDays(t)]).toEqual([t, d]);
  });
  it('예상 입고일 = 주문일 + 납기', () => {
    expect(expectedOf({ expected_on: '', ordered_at: '2026-12-17T10:00:00+09:00', lead_time: '한달' })).toBe('2027-01-17');
    expect(expectedOf({ expected_on: '2027-01-02', ordered_at: '2026-12-17', lead_time: '한달' })).toBe('2027-01-02');
  });
});

describe('팀별 한 달 금액 · 예산', () => {
  it('주문 완료 · 진행 중 · 승인 대기를 팀별로 더하고 예산을 함께 준다', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    off('budgets.save', { teams: { team_1: 5000000 }, sites: { site_20: 1000000 } });
    const m = env.as('u_member');
    const a = m('cart.add', { ...ITEM, requester_quote_price: 10000 }).items[0];
    const b = m('cart.add', { ...ITEM, cat_no: 'X-2', requester_quote_price: 3000 }).items[0];
    m('order.submit', {});
    env.as('u_lead')('approval.approve', { lines: [{ id: a.id }] });
    let r = m('teamMonth', {});
    let t = r.teams.find((x: any) => x.team_id === 'team_1');
    expect([t.budget, t.planned, t.pending]).toEqual([5000000, 20000, 6000]);
    off('final.setColumn', { roundId: 'r1', column_no: 1, vendor_name: 'A' });
    off('final.setQuote', { itemId: a.id, column_no: 1, unit_price: 9000 });
    confirmQuotes(env, [a.id]);
    off('final.order', { ids: [a.id] });
    r = m('teamMonth', {});
    t = r.teams.find((x: any) => x.team_id === 'team_1');
    expect([t.ordered, t.planned, t.pending]).toEqual([18000, 0, 6000]);
    expect(r.sites.find((x: any) => x.site_id === 'site_20').budget).toBe(1000000);
    expect(b.id).toBeTruthy();
  });
  it('팀 합치기: 사람 · 주문을 옮기고 금액이 합쳐지며 옛 팀은 비활성화', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    const m = env.as('u_member');
    m('cart.add', { ...ITEM, requester_quote_price: 10000 });
    m('order.submit', {});
    const other = (off('teamMonth', {}).teams as any[]).find((x) => x.team_id !== 'team_1');
    const r = off('team.merge', { from: 'team_1', into: other.team_id, name: '합친 팀', monthly_budget: 6360000 });
    expect(r.items).toBeGreaterThan(0);
    const tm = off('teamMonth', {});
    expect(tm.teams.find((x: any) => x.team_id === 'team_1')).toBeUndefined();
    const t = tm.teams.find((x: any) => x.team_id === other.team_id);
    expect([t.name, t.budget, t.pending]).toEqual(['합친 팀', 6360000, 20000]);
  });
  it('견적 확인: 행정이 요청 → 팀장이 수량 고쳐 승인 · 반려, 기다리는 동안은 주문 불가', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    const m = env.as('u_member');
    const lead = env.as('u_lead');
    const a = m('cart.add', { ...ITEM, requester_quote_price: 10000 }).items[0];
    const b = m('cart.add', { ...ITEM, cat_no: 'X-9', requester_quote_price: 3000 }).items[0];
    m('order.submit', {});
    lead('approval.approve', { lines: [{ id: a.id }, { id: b.id }] });
    off('final.setColumn', { roundId: 'r1', column_no: 1, vendor_name: 'A' });
    off('final.setQuote', { itemId: a.id, column_no: 1, unit_price: 12000 });
    off('final.setQuote', { itemId: b.id, column_no: 1, unit_price: 5000 });
    off('final.requestReview', { ids: [a.id, b.id], note: '올랐습니다' });
    expect(() => off('final.order', { ids: [a.id] })).toThrow(/견적 확인/);
    expect(() => m('approval.quoteApprove', { lines: [{ id: a.id }] })).toThrow();
    const list = lead('approvalsList', {}).items.filter((i: any) => i.qr_state === 'requested');
    expect(list.length).toBe(2);
    lead('approval.quoteApprove', { lines: [{ id: a.id, quantity: 1 }] });
    lead('approval.quoteReject', { ids: [b.id], reason: '너무 비쌈' });
    const fin = off('finalOrder', { roundId: 'r1' }).items;
    const A = fin.find((i: any) => i.id === a.id), B = fin.find((i: any) => i.id === b.id);
    expect([A.qr_state, A.quantity, A.amount, A.qr_from_qty]).toEqual(['approved', 1, 12000, 2]);
    expect(B.status).toBe('rejected');
    off('final.order', { ids: [a.id] });
  });
  it('예전 주문 자동완성: 같은 품목명의 옛 줄(Cat# 칸에 단위)은 숨기고, 관리자가 고치기 · 지우기', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    off('past.import', { items: [
      { product_name: 'Serological pipet 25ml', cat_no: 'GSP0025', brand: 'GMB', size: 'pk', ordered_at: '2026-12-18' },
      { product_name: 'serological pipet 25ml', cat_no: 'pk', brand: 'GMB', size: 'GSP0025', ordered_at: '2026-02-05' },
      { product_name: 'FBS', cat_no: 'A5256701', ordered_at: '2026-11-01' },
      { product_name: 'FBS', cat_no: 'A5670701', ordered_at: '2026-10-01' },
    ] });
    const r = off('pastLookup', { q: 'serolog' }).results;
    expect(r.map((x: any) => x.cat_no)).toEqual(['GSP0025']);
    expect(off('pastLookup', { q: 'fbs' }).results.length).toBe(2);
    const row = off('pastList', { q: 'serolog' }).items.find((x: any) => x.cat_no === 'pk');
    off('past.update', { id: row.id, product_name: 'Serological pipet 25 mL', cat_no: 'GSP0025', size: 'pk' });
    expect(off('pastList', { q: 'serolog' }).items.filter((x: any) => x.cat_no === 'GSP0025').length).toBe(2);
    off('past.remove', { ids: [row.id] });
    expect(off('pastList', { q: 'serolog' }).items.length).toBe(1);
    expect(() => env.as('u_member')('past.update', { id: row.id, product_name: 'x' })).toThrow();
  });
  it('모든 품목은 승인자 견적 확인 전에는 주문 불가, 확인 뒤 금액이 바뀌면 다시 요청', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    const m = env.as('u_member');
    const a = m('cart.add', { ...ITEM, requester_quote_price: 10000 }).items[0];
    m('order.submit', {});
    env.as('u_lead')('approval.approve', { lines: [{ id: a.id }] });
    off('final.setColumn', { roundId: 'r1', column_no: 1, vendor_name: 'A' });
    off('final.setQuote', { itemId: a.id, column_no: 1, unit_price: 12000 });
    expect(() => off('final.order', { ids: [a.id] })).toThrow(/견적 확인을 받아야/);
    off('final.requestReview', { ids: [a.id] });
    env.as('u_lead')('approval.quoteApprove', { lines: [{ id: a.id }] });
    off('final.setQuote', { itemId: a.id, column_no: 1, unit_price: 13000 });
    expect(() => off('final.order', { ids: [a.id] })).toThrow(/바뀌었습니다/);
    off('final.requestReview', { ids: [a.id] });
    env.as('u_lead')('approval.quoteApprove', { lines: [{ id: a.id }] });
    off('final.order', { ids: [a.id] });
  });
  it('공용물품도 공용물품 관리자 견적 확인을 받아야 주문', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    const m = env.as('u_member');
    const a = m('cart.add', { ...ITEM, kind: 'common', requester_quote_price: 5000 }).items[0];
    m('order.submit', {});
    env.as('u_mgr')('approval.approve', { lines: [{ id: a.id }] });
    off('final.confirm', { itemId: a.id, vendor_name: 'B', unit_price: 5000 });
    expect(() => off('final.order', { ids: [a.id] })).toThrow(/견적 확인을 받아야/);
    off('final.requestReview', { ids: [a.id] });
    expect(() => env.as('u_lead')('approval.quoteApprove', { lines: [{ id: a.id }] })).toThrow();
    env.as('u_mgr')('approval.quoteApprove', { lines: [{ id: a.id }] });
    off('final.order', { ids: [a.id] });
  });
  it('팀장 승인 → 행정담당자 알림(견적 요청)이 한 건으로 모이고, 이메일은 고를 때만', () => {
    const env = makeEnv();
    const m = env.as('u_member');
    const a = m('cart.add', { ...ITEM }).items[0];
    const b = m('cart.add', { ...ITEM, cat_no: 'X-7' }).items[0];
    m('order.submit', {});
    const r = env.as('u_lead')('approval.approve', { lines: [{ id: a.id }, { id: b.id }], email_officer: true });
    const box = env.as('u_officer')('inbox', {}).items.filter((x: any) => x.kind === 'quote_request');
    expect(box.length).toBe(1);
    expect(box[0].title).toContain('2건');
    expect(r.emailed).toBeGreaterThanOrEqual(1);
  });
  it('재고 빈 칸(분류 · 용량 · Brand)을 같은 Cat#의 예전 주문에서 채우고, 수정에서 실험 분류까지 고칠 수 있다', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    off('past.import', { items: [{ product_name: 'Tris-HCl', cat_no: 'TR4020-050-88', brand: 'Biosesang', size: '500 mL', product_group: 'Reagent', exp_type: 'Western blot', ordered_at: '2026-11-01' }] });
    const inv = off('inventory.create', { site_id: 'site_20', product_name: '1.5M Tris-HCl, pH 8.8', cat_no: 'TR4020-050-88', quantity: 1 }).inventory;
    expect(off('inventory.fillInfo', { site_id: 'site_20' }).filled).toBe(1);
    let r = off('inventory', {}).items.find((x: any) => x.id === inv.id);
    expect([r.category, r.size, r.brand, r.exp_category]).toEqual(['Reagent', '500 mL', 'Biosesang', 'Western blot']);
    off('inventory.adjust', { id: inv.id, category: 'Buffer', exp_category: 'Cloning', size: '100 mL' });
    r = off('inventory', {}).items.find((x: any) => x.id === inv.id);
    expect([r.category, r.size, r.exp_category]).toEqual(['Buffer', '100 mL', 'Cloning']);
    expect(off('inventory.fillInfo', { site_id: 'site_20' }).filled).toBe(0);
  });
  it('알림함: 승인 요청 알림은 품목을 다 처리하면 done', () => {
    const env = makeEnv();
    const m = env.as('u_member');
    const a = m('cart.add', { ...ITEM }).items[0];
    m('order.submit', {});
    const lead = env.as('u_lead');
    let n = lead('inbox', {}).items.find((x: any) => x.kind === 'submit');
    expect(n.done).toBe(false);
    lead('approval.approve', { lines: [{ id: a.id }] });
    n = lead('inbox', {}).items.find((x: any) => x.kind === 'submit');
    expect(n.done).toBe(true);
  });
  it('자주 주문하는 물품: 예전 주문 날짜 + 앱 주문으로 횟수, 같은 파일을 두 번 올려도 두 배가 되지 않음', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    const today = new Date().toISOString().slice(0, 10);
    const row = { product_name: 'DMEM', cat_no: 'LM001-05', brand: 'Welgene', size: '500 mL', ordered_at: today, order_dates: `${today},${today},${today}` };
    off('past.import', { items: [row] });
    off('past.import', { items: [row], merge: true });
    let r = off('frequentList', {});
    expect(r.items[0].count).toBe(3);
    const m = env.as('u_member');
    m('cart.add', { ...ITEM, product_name: 'DMEM', cat_no: 'LM001-05' }); m('order.submit', {});
    r = off('frequentList', {});
    expect([r.items[0].count, r.strict]).toEqual([4, true]);
  });
  it('그 동(근무 사이트) 사람은 누구나 수령 처리, 다른 동 사람은 못 함 · 내 신청은 보기만', () => {
    const env = makeEnv();
    const add = (id: string, site: string) => env.db.transact(() => env.db.insert('users', { id, name: id, email: `${id}@lab.test`, roles: [], team_id: 'team_2', work_site_id: site, enrollment: 'enrolled', active: true, registered_by: '', registered_at: '', last_login_at: '' }));
    add('u_s20', 'site_20'); add('u_s81', 'site_81');
    const off = env.as('u_officer');
    const m = env.as('u_member');
    const b = m('cart.add', { ...ITEM, cat_no: 'X-5' }).items[0];
    m('order.submit', {});
    env.as('u_lead')('approval.approve', { lines: [{ id: b.id }] });
    off('final.confirm', { itemId: b.id, vendor_name: 'V', unit_price: 100 });
    confirmQuotes(env, [b.id]);
    off('final.order', { ids: [b.id] });
    // 다른 동 사람: 목록에 없음 · 수령 불가
    expect(env.as('u_s81')('receivingList', {}).items.find((x: any) => x.id === b.id)).toBeUndefined();
    expect(() => env.as('u_s81')('receive.full', { ids: [b.id] })).toThrow();
    // 같은 동(20동) 사람이면 누구나 수령
    expect(env.as('u_s20')('receivingList', {}).items.find((x: any) => x.id === b.id).can_receive).toBe(true);
    env.as('u_s20')('receive.full', { ids: [b.id] });
    expect(env.db.get('order_items', b.id)!.status).toBe('received');
  });
});
