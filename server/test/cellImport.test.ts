import { describe, it, expect } from 'vitest';
import { makeEnv, ITEM } from './helpers';
import { parsePlace, convertCellSheets, normDate } from '../src/domain/cellImport';
import { SEED_TANKS } from '../src/seed';
import { unpack } from '../src/domain/pack';

const tanks = SEED_TANKS.map((t, i) => ({ ...t, id: `tank_${t.building}_${i + 1}`, active: true, sort_order: i + 1 })) as any[];
const car = tanks.find((t) => t.building === '20' && t.name === 'CAR Tank').id;
const t4 = tanks.find((t) => t.building === '20' && t.name === 'Tank4').id;
const s81 = tanks.find((t) => t.building === '81' && t.name === 'S Tank').id;

describe('위치 읽기', () => {
  it('여러 표기를 자리로 바꾼다', () => {
    expect(parsePlace('20 CAR tank_Rack4_Box2_2-4, 7, 8', tanks, '20').places).toEqual([{ tank_id: car, rack: 4, box: 2, positions: [2, 3, 4, 7, 8] }]);
    expect(parsePlace('20 sTank4_Rack3_Cane7_site 5, Cane11_site4', tanks, '20').places).toEqual([
      { tank_id: t4, rack: 3, box: 7, positions: [5] }, { tank_id: t4, rack: 3, box: 11, positions: [4] }]);
    expect(parsePlace('81 sTank_Rack2_Box1__46, 55', tanks, '81').places).toEqual([{ tank_id: s81, rack: 2, box: 1, positions: [46, 55] }]);
    expect(parsePlace('20 LTank_Rack1_Box7_64~68', tanks, '20').places[0].positions).toEqual([64, 65, 66, 67, 68]);
    expect(parsePlace('20 sTank4_Rack_1_Cane23_site4, 5', tanks, '20').places).toEqual([{ tank_id: t4, rack: 1, box: 23, positions: [4, 5] }]);
    expect(parsePlace('20_LTank_Rackack1_Boxox1_23-24', tanks, '20').places[0]).toMatchObject({ rack: 1, box: 1, positions: [23, 24] });
    expect(parsePlace('82 LTank_Rack1_Box7_58', tanks, '81').building).toBe('81');
    expect(parsePlace('20 CAR tank_Rack1_Box10_14', tanks, '20').error).toMatch(/Box10/);
    expect(parsePlace('81 LTank_Rack4_Box8_41-32', tanks, '81').error).toMatch(/범위/);
  });
  it('날짜', () => {
    expect([normDate(20220528), normDate('2022.08.20'), normDate('21.08.09'), normDate('201606XX'), normDate('')]).toEqual(['2022-05-28', '2022-08-20', '2021-08-09', '2016-06-01', '']);
  });
});

const list = (rows: unknown[][]) => ({ name: '20동 cell list total', rows: [['일자', '명칭', 'passage', '보관량', '비고', 'Stable', '위치', '취급자'], ...rows] });

describe('시트 바꾸기', () => {
  it('같은 자리를 적은 줄이 여럿이면 박스 지도 이름과 맞는 줄에 준다', () => {
    const map = { name: '20동 세부', rows: [[null, null, 1, 2, 3], ['20\nCAR\nRack1\nBox1', 1, 'HeLa', 'A549', '']] };
    const r = convertCellSheets([list([
      [20240101, 'A549 old', 'P1', 2, '', '', '20 CAR tank_Rack1_Box1_1, 2', '김'],
      [20240201, 'HeLa', 'P2', 1, '', 'S', '20 CAR tank_Rack1_Box1_1', '이'],
    ]), map], tanks, '2026-12-09T10:00:00+09:00', { mapOnly: true });
    const owner = (pos: number) => r.lots.find((l) => l.id === r.vials.find((v) => v.position === pos)!.lot_id)!.name;
    expect([owner(1), owner(2)]).toEqual(['HeLa', 'A549 old']);
    expect(r.lots.find((l) => l.name === 'HeLa')!.stable).toBe(true);
    expect(r.problems.some((p) => p.row === 2 && /여럿/.test(p.msg))).toBe(true);
  });
  it('지도에만 있는 자리는 고르면 이름만 있는 세포로 들어간다', () => {
    const map = { name: '20동 세부', rows: [[null, null, 1, 2, 3], ['20\nCAR\nRack1\nBox1', 1, '', '', 'Jurkat']] };
    const a = convertCellSheets([list([[20240101, 'X', '', 1, '', '', '20 CAR tank_Rack1_Box1_1', '']]), map], tanks, '2026-12-09T10:00:00+09:00');
    expect([a.mapOnly, a.vials.length]).toEqual([1, 1]);
    const b = convertCellSheets([list([[20240101, 'X', '', 1, '', '', '20 CAR tank_Rack1_Box1_1', '']]), map], tanks, '2026-12-09T10:00:00+09:00', { mapOnly: true });
    expect(b.lots.map((l) => l.name)).toEqual(['X', 'Jurkat']);
  });
});

describe('가져오기', () => {
  it('넣고, 다시 넣기는 replace로만, 앱에 있는 자리와 겹치면 막는다', () => {
    const env = makeEnv();
    const tk = env.db.all('storage_tanks');
    const conv = convertCellSheets([list([[20240101, 'X', 'P3', 2, '', '', '20 CAR tank_Rack1_Box1_1, 2', '김']])], tk, '2026-12-09T10:00:00+09:00');
    env.db.transact(() => env.db.update('users', 'u_officer', { roles: ['site_admin'] }));
    const adm = env.as('u_officer');
    expect(adm('storage.importCells', { lots: conv.lots, vials: conv.vials, logs: conv.logs })).toMatchObject({ lots: 1, vials: 2 });
    expect(() => adm('storage.importCells', { lots: conv.lots, vials: conv.vials, logs: conv.logs })).toThrow(/이미 가져온/);
    expect(adm('storage.importCells', { lots: conv.lots, vials: conv.vials, logs: conv.logs, replace: true })).toMatchObject({ replaced: 1 });
    expect(env.db.all('cell_vials').length).toBe(2);
    const d = adm('storageData');
    expect(unpack<any>(d.lots)[0]).toMatchObject({ name: 'X', migrated: true });
    expect(() => env.as('u_member')('storage.importCells', { lots: conv.lots, vials: conv.vials, logs: conv.logs })).toThrow();
  });
});

import { convertEcoliSheet, splitPlace, qtyOf } from '../src/domain/ecoliImport';
describe('E.coli 가져오기', () => {
  const sites = [{ id: 'site_20', name: '20동' }, { id: 'site_81', name: '81동' }, { id: 'site_cichlid', name: '구로' }, { id: 'site_abion', name: '에이비온' }];
  it('보관장소 · 보관량 읽기', () => {
    expect(splitPlace('구로 R13-2', sites)).toEqual({ site_id: 'site_cichlid', rest: 'R13-2' });
    expect(splitPlace('구로 Abion', sites).site_id).toBe('site_abion');
    expect(splitPlace('시클리드', sites).site_id).toBe('site_cichlid');
    expect([qtyOf(2), qtyOf('1개'), qtyOf('1.5mL'), qtyOf('?')]).toEqual([2, 1, 1, null]);
  });
  it('통합목록을 넣고 다시 넣기', () => {
    const rows = [['구분', '명칭', '숙주생물체', '삽입유전자', '공여생물체(수정안)', 'Selection marker', '보관장소', '세부 위치', '보관량', '취급자', '일자', '비고'],
      ['재학생', 'pcDNA3.1', 'DH5α', 'empty', '.', 'Amp', '81동', '밖 Deepfreezer', '1개', '김연구', '2026-11-11', ''],
      ['졸업생', 'Old', 'E.coli', 'X', 'Homo sapiens', '', '20동', '', 2, '양호빈', 20180401, '']];
    const env = makeEnv();
    const c = convertEcoliSheet([{ name: '통합목록', rows }], env.db.all('sites'), env.db.all('users'), '2026-12-09T10:00:00+09:00');
    expect(c.stocks.map((x) => [x.name, x.site_id, x.place_detail, x.quantity, x.migrated_kind, x.maker_user_id])).toEqual([
      ['pcDNA3.1', 'site_81', '밖 Deepfreezer', 1, '재학', 'u_member'], ['Old', 'site_20', '', 2, '졸업', '']]);
    env.db.transact(() => env.db.update('users', 'u_officer', { roles: ['site_admin'] }));
    const adm = env.as('u_officer');
    expect(adm('storage.importEcoli', { stocks: c.stocks, logs: c.logs })).toMatchObject({ stocks: 2, vials: 3 });
    expect(() => adm('storage.importEcoli', { stocks: c.stocks, logs: c.logs })).toThrow(/이미 가져온/);
    expect(adm('storage.importEcoli', { stocks: c.stocks, logs: c.logs, replace: true })).toMatchObject({ replaced: 2 });
    expect(env.db.all('ecoli_stocks').length).toBe(2);
  });
});

import { convertPastOrders, tempOf } from '../src/domain/pastImport';
describe('예전 주문 목록', () => {
  const rows = [['Order Date', 'Requested Date', 'Product name', 'Cat#', 'Size', 'Brand', '보관온도'],
    [20240101, '', 'DMEM old name', '11965-092', '500ml', 'Gibco', '냉장'],
    [20250301, '', 'DMEM, high glucose', '11965092', '500ml', 'Gibco', '4℃'],
    [20230101, '', 'Trypsin-EDTA', 'Welgene', '100ml', 'LS015-10', 'RT'],
    ['', '26.04.29', '크리넥스', '', '', '', '']];
  it('같은 품목은 가장 최근 주문 하나 · 온도 읽기 · Cat#/Brand 바뀐 줄', () => {
    const r = convertPastOrders([{ name: '전체 주문목록', rows }], 'x.xlsx');
    expect(r.items.map((x) => [x.product_name, x.cat_no, x.storage_temp, x.ordered_at])).toEqual([
      ['DMEM, high glucose', '11965092', '4C', '2025-03-01'], ['Trypsin-EDTA', 'LS015-10', 'RT', '2023-01-01'], ['크리넥스', '', '', '2026-04-29']]);
    expect([tempOf('-80℃'), tempOf('LN2'), tempOf('냉동')]).toEqual(['-80C', '-196C', '-20C']);
  });
  it('가져와서 품목명 · Cat#로 찾고, 앱 주문이 더 최근이면 그것을 쓴다', () => {
    const env = makeEnv();
    const items = convertPastOrders([{ name: '전체 주문목록', rows }], 'x.xlsx').items;
    expect(env.as('u_officer')('past.import', { items })).toMatchObject({ items: 3 });
    expect(() => env.as('u_member')('past.import', { items })).toThrow();
    const m = env.as('u_member');
    const hit = m('pastLookup', { q: 'LS015' }).results[0];
    expect(hit).toMatchObject({ src: 'past', product_name: 'Trypsin-EDTA', cat_no: 'LS015-10', storage_temp: 'RT', brand: 'Welgene', size: '100ml' });
    // 앱에서 같은 Cat#를 더 최근에 요청하면 그 주문이 나온다
    m('cart.add', { kind: 'personal', site_id: 'site_20', team_id: 'team_1', product_name: 'DMEM new', cat_no: '11965-092', size: '1 L', quantity: 1, storage_temp: '-20C', brand: 'Gibco', product_group: 'Medium', exp_type: 'Cell culture', note: '-', exp_name: '세포 배양', exp_purpose: '유지 배양' });
    m('order.submit', {});
    const d = m('pastLookup', { q: 'dmem' }).results;
    expect(d.length).toBe(1);
    expect(d[0]).toMatchObject({ src: 'order', product_name: 'DMEM new', storage_temp: '-20C' });
    // 다시 가져오면 통째로 바뀐다
    expect(env.as('u_officer')('past.import', { items: items.slice(0, 1) })).toMatchObject({ items: 1, replaced: 3 });
  });
});

describe('예전 주문 목록 더하기', () => {
  it('같은 품목은 더 최근 줄, 비어 있는 칸은 채운다', () => {
    const env = makeEnv();
    const off = env.as('u_officer');
    off('past.import', { items: [{ product_name: 'Tip old', cat_no: 'T-1', brand: 'SPL', size: 'box', ordered_at: '2026-10-01' }] });
    const r = off('past.import', { merge: true, items: [{ product_name: 'Tip new', cat_no: 'T1', storage_temp: 'RT', ordered_at: '2026-11-20' }, { product_name: 'Other', cat_no: 'O-1', ordered_at: '2026-11-01' }] });
    expect(r).toMatchObject({ items: 2, added: 1, updated: 1 });
    const t = env.db.all('past_items').find((x) => x.cat_no_norm === 'T1')!;
    expect([t.product_name, t.brand, t.size, t.storage_temp, t.ordered_at]).toEqual(['Tip new', 'SPL', 'box', 'RT', '2026-11-20']);
  });
});

describe('내가 주문했던 품목', () => {
  it('예전 주문장의 주문자 이름과 앱에서 내가 요청한 주문을 표시한다', () => {
    const env = makeEnv();
    const rows = [['Order Date', 'Product name', 'Cat#', 'Brand', '주문자'],
      [20260101, 'Mine old', 'M-1', 'A', '김연구'], [20260301, 'Mine old', 'M-1', 'A', '이팀장'], [20260201, 'Not mine', 'N-1', 'B', '이팀장']];
    const items = convertPastOrders([{ name: 'x', rows }], 'x.xlsx').items;
    expect(items.find((x) => x.cat_no === 'M-1')!.orderers).toBe('김연구, 이팀장');
    env.as('u_officer')('past.import', { items });
    const m = env.as('u_member');
    m('cart.add', { ...ITEM, product_name: 'App item', cat_no: 'APP-1' });
    m('order.submit', {});
    const cat = unpack<any>(m('pastCatalog').items);
    const mine = cat.filter((x) => x.mine_at).map((x) => x.product_name).sort();
    expect(mine).toEqual(['App item', 'Mine old']);
  });
});
