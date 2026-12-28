// 시험용 mock 서버: 같은 서버 코드(router)를 메모리 저장소로 실행하고 localStorage에 보관한다.
import { MemoryDb, normalizeRow } from '../../../server/src/db';
import { handle, Env, ApiRequest } from '../../../server/src/router';
import { seedBase } from '../../../server/src/seed';
import { catNorm } from '../../../server/src/domain/catNorm';
import { kstIso, kstDate } from '../../../server/src/util';
import type { OrderItem } from '../../../server/src/types';
import pastItems from './testdata/past_items.json';

const DB_KEY = 'ls_mockdb_v6'; // v5: 실제 사이트처럼 팀 합침 · New modality + Others 팀
const SESS_KEY = 'ls_mocksess';
const QUOTA_KEY = 'ls_mockquota';

function loadQuota(): { day: string; used: number } {
  try {
    const q = JSON.parse(localStorage.getItem(QUOTA_KEY) || '');
    if (q.day === kstDate(new Date())) return q;
  } catch { /* 처음 */ }
  return { day: kstDate(new Date()), used: 0 };
}

export const mockOutbox: { to?: string[]; bcc?: string[]; subject: string }[] = [];

function demoData(db: MemoryDb) {
  const now = new Date();
  const day = (n: number) => new Date(now.getTime() + n * 86400_000);
  seedBase(db, 'admin@example.com', now);
  const admin = db.all('users')[0];
  // 사이트 관리자: 이동수 (행정은 강영임만 맡도록 사이트 관리자 역할만)
  db.update('users', admin.id, { name: '이동수', team_id: '', work_site_id: 'site_81', roles: ['site_admin'] });
  const U = (id: string, name: string, team: string, site: string, roles: any[] = []) =>
    db.insert('users', { id, name, email: `${id}@example.com`, roles, team_id: team, work_site_id: site, enrollment: 'enrolled', active: true, registered_by: admin.id, registered_at: kstIso(day(-30)), last_login_at: '' });
  U('u_hong', '홍길동', 'team_3', 'site_abion');
  U('u_kim', '김철수', 'team_3', 'site_abion');
  U('u_lee', '이윤주', 'team_6', 'site_abion');
  U('u_park', '박서연', 'team_1', 'site_20');
  U('u_jung', '정하나', 'team_1', 'site_cichlid');
  U('u_yoon', '윤세나', 'team_3', 'site_abion');
  U('u_officer', '강영임', '', 'site_81', ['admin_officer']);
  // 실제 사이트와 같은 팀 구성: Immunomodulation은 Immunocytokine 팀에 합침, New modality + Others 팀 따로
  db.update('teams', 'team_6', { name: 'Immunocytokine + immunomodulation' });
  db.update('teams', 'team_4', { active: false });
  db.insert('teams', { id: 'team_7', name: 'New modality + Others', lead_user_id: '', lead2_user_id: '', active: true, sort_order: 7 });
  U('u_oh', '오민지', 'team_7', 'site_20');
  // 모의 테스트: 팀장 3명과 팀마다 팀원 1명 (팀원 이름은 시험용)
  U('u_ryu', '류수진', 'team_6', 'site_abion');   // Immunocytokine + immunomodulation 팀장
  U('u_lsm', '이상무', 'team_7', 'site_20');      // New modality + Others 팀장
  U('u_cho', '조성훈', 'team_2', 'site_abion');   // Discovery + Multispecific 팀장
  U('u_m6', '김하늘', 'team_6', 'site_abion');    // Immunocytokine + immunomodulation 팀원
  U('u_m2', '박지훈', 'team_2', 'site_abion');    // Discovery + Multispecific 팀원
  db.update('teams', 'team_6', { lead_user_id: 'u_ryu' });
  db.update('teams', 'team_7', { lead_user_id: 'u_lsm' });
  db.update('teams', 'team_2', { lead_user_id: 'u_cho' });
  db.update('teams', 'team_3', { lead_user_id: 'u_kim' });
  db.update('teams', 'team_1', { lead_user_id: 'u_park' });
  // 한 달 예산 (연구실 예산표, 원)
  ([['team_1', 3810000], ['team_2', 7000000], ['team_3', 5720000], ['team_5', 1900000], ['team_6', 6360000], ['team_7', 2540000]] as const).forEach(([id, b]) => db.update('teams', id, { monthly_budget: b }));
  ([['site_abion', 5100000], ['site_20', 3270000], ['site_siheung', 4000000], ['site_cichlid', 2180000], ['site_81', 1100000]] as const).forEach(([id, b]) => db.update('sites', id, { monthly_budget: b }));
  db.update('sites', 'site_abion', { manager_user_id: 'u_lee', head_user_id: 'u_kim' });
  db.update('sites', 'site_20', { manager_user_id: 'u_park' });
  [['셀룸 R8-1', '-20C'], ['셀룸 R8-2', '4C'], ['915호 실험대', 'RT'], ['903호 Deepfreezer', '-80C'], ['Cold Room', '4C']].forEach(([name, temp], i) =>
    db.insert('storage_places', { id: `plc_ab${i}`, site_id: 'site_abion', name, temp: temp as any, sort_order: i + 1 }));
  const m = (d: Date) => d.getUTCMonth() + 1;
  db.insert('order_rounds', { id: 'rnd_prev', name: `${m(day(-10))}월 1차`, deadline_at: kstDate(day(-10)), status: 'closed' });
  db.insert('order_rounds', { id: 'rnd_cur', name: `${m(day(13))}월 2차`, deadline_at: kstDate(day(13)), status: 'open' });
  db.insert('order_rounds', { id: 'rnd_next', name: `${m(day(27))}월 1차`, deadline_at: kstDate(day(27)), status: 'open' });
  ['셀라티스', '드림셀', '아름사이언스'].forEach((name, i) => db.insert('vendor_names', { id: `ven_${i}`, name, contact_person: '', phone: '', email: '', prefill_next_round: i < 2, active: true }));
  db.insert('round_vendor_columns', { id: 'col_1', round_id: 'rnd_cur', column_no: 1, vendor_name: '셀라티스' });
  db.insert('round_vendor_columns', { id: 'col_2', round_id: 'rnd_cur', column_no: 2, vendor_name: '드림셀' });

  let n = 0;
  const item = (p: Partial<OrderItem>) => {
    const at = kstIso(day(-(n++ % 9)));
    const site = db.get('sites', p.site_id || 'site_abion')!;
    return db.insert('order_items', normalizeRow('order_items', {
      id: `itm_demo${n}`, kind: 'personal', site_id: site.id, team_id: 'team_3', requester_id: 'u_hong', requested_at: at, created_at: at, updated_at: at,
      round_id: 'rnd_cur', product_group: 'Reagent', size: 'ea', quantity: 1, ship_label: site.ship_label, storage_temp: 'RT', received_qty: 0,
      ...p, cat_no_norm: catNorm(p.cat_no || ''), requested_quantity: p.requested_quantity ?? p.quantity ?? 1,
    }));
  };
  // 지난 주문 (기준 금액 · 자주 주문 계산용)
  for (let i = 0; i < 4; i++)
    item({ id: `itm_past${i}`, round_id: 'rnd_prev', kind: 'common', product_name: '10 mL Serological Pipette', cat_no: 'GSP0010', size: 'pk', quantity: 3, product_group: 'Pipet tip', status: 'received', vendor_name: '셀라티스', unit_price: 42000, amount: 126000, ordered_at: kstIso(day(-20 - i * 30)), received_qty: 3, approver_id: 'u_lee', approver_role: 'common_manager' });
  item({ round_id: 'rnd_prev', product_name: 'CD FortiCHO™ Medium', cat_no: 'A1148301', size: '1 L', quantity: 6, kind: 'common', product_group: 'Medium', storage_temp: '4C', status: 'ordered', vendor_name: '드림셀', unit_price: 98000, amount: 588000, ordered_at: kstIso(day(-8)), approver_id: 'u_lee', approver_role: 'common_manager', requester_id: 'u_yoon' });
  item({ round_id: 'rnd_prev', product_name: 'BamHI-HF', cat_no: 'R3136S', size: '10,000 units', product_group: 'Reagent', storage_temp: '-20C', status: 'received', vendor_name: '셀라티스', unit_price: 185000, amount: 185000, ordered_at: kstIso(day(-15)), received_qty: 1, approver_id: 'u_kim', approver_role: 'team_lead' });
  // 이번 차수
  item({ product_name: 'BamHI-HF', cat_no: 'R3136S', size: '10,000 units', storage_temp: '-20C', status: 'pending' });
  item({ product_name: 'BsrGI-HF', cat_no: 'R3575S', size: '1,000 units', storage_temp: '-20C', status: 'pending', requester_quote_price: 210000 });
  item({ product_name: 'Alexa Fluor® 488 Anti-p21 antibody [EPR362]', cat_no: 'ab282187', product_group: 'Antibody', storage_temp: '4C', status: 'revision_requested', revision_from: 'approver', revision_to: 'requester', decision_reason: 'Cat# 확인 필요', approver_id: 'u_kim', approver_role: 'team_lead' });
  item({ product_name: 'serological pipet 10ml', cat_no: 'GSP0010', size: 'box (1box-4pk)', quantity: 4, kind: 'common', product_group: 'Pipet tip', status: 'quoting', approver_id: 'u_lee', approver_role: 'common_manager', requester_id: 'u_yoon' });
  item({ product_name: 'GlutaMAX™ Supplement', cat_no: '35050061', size: '100 mL', quantity: 2, kind: 'common', product_group: 'Culture', storage_temp: '4C', status: 'pending', requester_id: 'u_yoon' });
  item({ product_name: 'CellTrace™ Violet Cell Proliferation Kit', cat_no: 'C34571', product_group: 'kit', storage_temp: '-20C', status: 'quote_wait', approver_id: 'u_kim', approver_role: 'team_lead' });
  item({ product_name: 'Lipofectamine™ 3000', cat_no: 'L3000015', size: '1.5 mL', product_group: 'Reagent', storage_temp: '4C', status: 'quote_wait', approver_id: 'u_kim', approver_role: 'team_lead', requester_id: 'u_yoon' });
  db.insert('quotes', { id: 'quo_1', item_id: 'itm_demo10', column_no: 1, unit_price: 41000, note: '', updated_by: 'u_officer', updated_at: kstIso(now) });
  db.insert('quotes', { id: 'quo_2', item_id: 'itm_demo10', column_no: 2, unit_price: 43500, note: '재고 있음', updated_by: 'u_officer', updated_at: kstIso(now) });
  // 재고
  const inv = (id: string, p: any) => db.insert('inventory_items', normalizeRow('inventory_items', { id, site_id: 'site_abion', cat_no_norm: catNorm(p.cat_no || ''), last_received_at: kstIso(day(-5)), ...p }));
  inv('inv_1', { product_name: '10 mL Serological Pipette', cat_no: 'GSP0010', size: 'pk', category: 'Pipet tip', quantity: 5, storage_temp: 'RT', storage_place_id: 'plc_ab2', brand: 'SPL' });
  inv('inv_2', { product_name: 'BamHI-HF', cat_no: 'R3136S', size: '10,000 units', category: 'Reagent', quantity: 1, storage_temp: '-20C', storage_place_id: 'plc_ab0', brand: 'NEB' });
  inv('inv_3', { product_name: 'DPBS, no calcium', cat_no: '14190144', size: '500 mL', category: 'buffer', quantity: 0, zero_since: kstDate(day(-3)), storage_temp: 'RT' });
  inv('inv_4', { product_name: 'Fetal Bovine Serum', cat_no: '16000044', size: '500 mL', category: 'Culture', quantity: 3, storage_temp: '-20C', storage_place_id: 'plc_ab0', site_id: 'site_20' });
  // Page 3: 품목 번호 · 예상 입고일 · 최소 보유 수량 · 보관 관리 예시
  db.update('order_items', 'itm_demo10', { item_no: `${kstDate(day(13)).slice(2, 4)}${kstDate(day(13)).slice(5, 7)}-2-01` });
  db.update('order_items', 'itm_demo12', { item_no: `${kstDate(day(13)).slice(2, 4)}${kstDate(day(13)).slice(5, 7)}-2-02` });
  db.update('order_items', 'itm_demo13', { item_no: `${kstDate(day(13)).slice(2, 4)}${kstDate(day(13)).slice(5, 7)}-2-03` });
  db.update('order_items', 'itm_demo5', { expected_on: kstDate(day(-1)), lead_time: '1주' });
  db.update('order_items', 'itm_demo10', { site_id: 'site_abion', ship_label: db.get('sites', 'site_abion')!.ship_label });
  const tanks = db.all('storage_tanks');
  const car = tanks.find((t) => t.building === '20' && t.name === 'CAR Tank')!;
  const t4 = tanks.find((t) => t.building === '20' && t.name === 'Tank4')!;
  const l81 = tanks.find((t) => t.building === '81' && t.name === 'L Tank')!;
  const lot = (id: string, p: any, places: { tank_id: string; rack: number; box: number; positions: number[] }[], by: string, at: Date) => {
    db.insert('cell_lots', { id, put_in_date: kstDate(at), stable: false, building: '20', created_by: by, ...p });
    const log = db.insert('cell_logs', { id: `log_${id}`, request_id: '', created_at: kstIso(at), user_id: by, approved_by: 'u_officer', approved_at: kstIso(new Date(at.getTime() + 3600_000)), action: 'put_in', lot_id: id, name: p.name, passage: p.passage, selection_marker: p.selection_marker, host: p.host, insert_gene: p.insert_gene, donor: p.donor, note: p.note || '', places, count: places.reduce((n, x) => n + x.positions.length, 0) });
    let k = 0;
    for (const pl of places) for (const pos of pl.positions) db.insert('cell_vials', { id: `${id}_v${k++}`, lot_id: id, tank_id: pl.tank_id, rack: pl.rack, box: pl.box, position: pos, put_log_id: log.id, take_log_id: '' });
  };
  lot('lot_a549', { name: 'A549', passage: 'P12', selection_marker: '없음', host: 'Homo sapiens', insert_gene: '없음', donor: '해당 없음', maker: '홍길동', source: '분양 (KCLB · ATCC 등)' }, [{ tank_id: car.id, rack: 1, box: 2, positions: [11, 12, 13, 14, 15] }], 'u_hong', day(-13));
  lot('lot_293t', { name: '293T', passage: 'P8', selection_marker: '없음', host: 'Homo sapiens', insert_gene: '없음', donor: '해당 없음', maker: '윤세나', source: '분양 (KCLB · ATCC 등)' }, [{ tank_id: car.id, rack: 1, box: 2, positions: [21, 22, 23, 24] }], 'u_yoon', day(-20));
  lot('lot_cho', { name: 'CHO-K1 hPD-1 (3rd sorted)', passage: 'P6', selection_marker: 'Puromycin', host: 'Cricetulus griseus', insert_gene: 'hPD-1', donor: 'Homo sapiens', maker: '정하나', stable: true, note: 'sorting 3회', source: '자체 제작' }, [{ tank_id: car.id, rack: 1, box: 2, positions: [31, 32, 33, 34, 35, 36] }, { tank_id: car.id, rack: 1, box: 3, positions: [1, 2, 3, 4] }], 'u_jung', day(-45));
  lot('lot_hela', { name: 'HeLa', passage: 'P10', selection_marker: '없음', host: 'Homo sapiens', insert_gene: '없음', donor: '해당 없음', maker: '박서연', source: '분양 (KCLB · ATCC 등)' }, [{ tank_id: t4.id, rack: 6, box: 35, positions: [1, 2, 3] }], 'u_park', day(-30));
  lot('lot_raji', { name: 'Raji', passage: 'P9', selection_marker: '없음', host: 'Homo sapiens', insert_gene: '없음', donor: '해당 없음', maker: '김철수', building: '81', source: '구매' }, [{ tank_id: l81.id, rack: 2, box: 1, positions: [6] }], 'u_kim', day(-60));
  db.insert('storage_requests', { id: 'srq_demo1', target: 'cell', action: 'put_in', status: 'pending', requester_id: 'u_jung', requested_at: kstIso(day(-1)), payload: { date: kstDate(day(-1)), name: 'CHO-K1 hPD-1 (4th sorted)', passage: 'P7', selection_marker: 'Puromycin', host: 'Cricetulus griseus', insert_gene: 'hPD-1', donor: 'Homo sapiens', note: '', stable: true, maker: '정하나', source: '자체 제작', building: '20' }, places: [{ tank_id: car.id, rack: 1, box: 2, positions: [41, 42, 43, 44] }], quantity: 4 });
  db.insert('storage_requests', { id: 'srq_demo2', target: 'cell', action: 'take_out', status: 'pending', requester_id: 'u_hong', requested_at: kstIso(day(-2)), payload: { note: '해동해서 실험에 사용' }, lot_id: 'lot_a549', vial_ids: ['lot_a549_v4'], places: [{ tank_id: car.id, rack: 1, box: 2, positions: [15] }], quantity: 1 });
  db.insert('storage_requests', { id: 'srq_demo3', target: 'cell', action: 'put_in', status: 'rejected', requester_id: 'u_hong', requested_at: kstIso(day(-5)), payload: { date: kstDate(day(-5)), name: 'Jurkat', passage: 'P11', selection_marker: '없음', host: 'Homo sapiens', insert_gene: '없음', donor: '', note: '', stable: false, maker: '홍길동', source: '구매', building: '20' }, places: [{ tank_id: tanks[0].id, rack: 2, box: 4, positions: [11, 12, 13] }], quantity: 3, decided_by: 'u_officer', decided_at: kstIso(day(-4)), reject_reason: '81동 보관 대상 세포입니다. 81동 탱크로 다시 신청해 주세요.' });
  const eco = (id: string, p: any, at: Date) => {
    db.insert('ecoli_stocks', { id, date: kstDate(at), migrated_kind: '', note: '', created_by: '', ...p });
    db.insert('ecoli_logs', { id: `elog_${id}`, stock_id: id, request_id: '', action: 'migrated', created_at: kstIso(at), user_id: '', approved_by: '', approved_at: kstIso(at), name: p.name, host: p.host, insert_gene: p.insert_gene, donor: p.donor, selection_marker: p.selection_marker, site_id: p.site_id, place_detail: p.place_detail, quantity: p.quantity, note: '엑셀 이관' });
  };
  eco('eco_1', { name: 'pcDNA3.1', host: 'Escherichia coli DH5α', insert_gene: '없음', donor: '해당 없음', selection_marker: 'Ampicillin', site_id: 'site_81', place_detail: '밖 Deepfreezer', quantity: 1, maker: '공지윤', migrated_kind: '졸업' }, day(-26));
  eco('eco_2', { name: 'Omomyc76-3_BL21', host: 'Escherichia coli BL21(DE3)', insert_gene: 'Omomyc76', donor: 'E.coli', selection_marker: 'Kanamycin', site_id: 'site_20', place_detail: '423호 딥프리저', quantity: 5, maker: '박서연', maker_user_id: 'u_park' }, day(-150));
  eco('eco_3', { name: '1A3 Fc tagged HDP vector', host: 'Escherichia coli DH5α', insert_gene: '1A3 Fc tagged', donor: 'Homo sapiens', selection_marker: 'Kanamycin', site_id: 'site_abion', place_detail: '학생 딥프리저 / 2층 / 3행 4열 / 4번째 box', quantity: 1, maker: '홍길동', maker_user_id: 'u_hong', created_by: 'u_hong' }, day(-20));
  db.insert('storage_requests', { id: 'srq_demo4', target: 'ecoli', action: 'take_out', status: 'pending', requester_id: 'u_park', requested_at: kstIso(day(-1)), payload: { note: 'plasmid prep' }, stock_id: 'eco_2', quantity: 2 });
  db.insert('approval_delegates', { id: 'dlg_demo', approver_id: 'u_kim', delegate_id: 'u_park', starts_on: kstDate(day(-2)), ends_on: kstDate(day(5)), note: '학회 출장', created_by: 'u_kim', created_at: kstIso(day(-4)), revoked_at: '' });

  db.insert('inbox', { id: 'ibx_1', user_id: 'u_hong', kind: 'revise', title: '주문 요청에 수정 요청이 왔습니다', body: 'Alexa Fluor® 488 Anti-p21 antibody [EPR362] (ab282187) × 1 — Cat# 확인 필요', item_id: 'itm_demo9', created_at: kstIso(now), read: false });
  // New modality + Others 팀 (오민지): 지난달 받은 품목 · 이번 달 주문 1건 · 승인 대기 1건
  const o = { team_id: 'team_7', requester_id: 'u_oh', site_id: 'site_20' } as const;
  item({ ...o, round_id: 'rnd_prev', product_name: 'Lipofectamine™ 2000 Reagent', cat_no: '11668019', size: '1.5 mL', storage_temp: '4C', status: 'received', vendor_name: '셀라티스', unit_price: 970600, amount: 970600, ordered_at: kstIso(day(-25)), received_qty: 1, approver_id: 'u_lsm', approver_role: 'team_lead' });
  item({ ...o, product_name: 'Opti-MEM™ I Reduced Serum Medium', cat_no: '31985070', size: '500 mL', quantity: 2, product_group: 'Medium', storage_temp: '4C', status: 'ordered', vendor_name: '셀라티스', unit_price: 38000, amount: 76000, ordered_at: kstIso(day(-2)), approver_id: 'u_lsm', approver_role: 'team_lead' });
  item({ ...o, product_name: 'Polybrene Infection / Transfection Reagent', cat_no: 'TR-1003-G', size: '10 mL', storage_temp: '4C', status: 'pending', requester_quote_price: 180000 });
}

/** 테스트 페이지용 예전 주문 목록 (품목명 · Cat# · Brand · 용량 · 분류 · 실험 분류 · 온도 · 주문일, 주문자 이름은 뺌) */
const PAST_FLAG = 'ls_mock_past_v2'; // 묶음이 바뀌면 올린다 (12월 주문 목록 추가)
/** 묶어 둔 예전 주문 목록을 넣는다: 비어 있으면 통째로, 있으면 새 품목은 더하고 더 최근 주문이면 바꾼다 */
function seedPast(d: MemoryDb) {
  const key = (x: { cat_no_norm: string; product_name: string }) => x.cat_no_norm || `name:${x.product_name.toLowerCase()}`;
  const cur = new Map(d.all('past_items').map((x) => [key(x), x]));
  let n = d.all('past_items').length;
  pastItems.r.forEach((v) => {
    const x = Object.fromEntries(pastItems.c.map((k, j) => [k, v[j]])) as any;
    const row = { ...x, cat_no_norm: catNorm(x.cat_no), source: '예전 주문장 (테스트용)' };
    const old = cur.get(key(row));
    if (!old) d.insert('past_items', { id: `past_${++n}_${Date.now() % 100000}`, ...row, orderers: '' });
    else if ((row.ordered_at || '') > (old.ordered_at || '')) d.update('past_items', old.id, row);
  });
}

let db: MemoryDb | null = null;
function getDb(): MemoryDb {
  if (db) return db;
  const raw = localStorage.getItem(DB_KEY);
  if (raw) {
    try { db = new MemoryDb(JSON.parse(raw)); } catch { db = null; }
  }
  if (!db) {
    db = new MemoryDb();
    db.transact(() => { demoData(db!); seedPast(db!); });
    localStorage.setItem(DB_KEY, JSON.stringify(db.data));
    localStorage.setItem(PAST_FLAG, '1');
  }
  // 이미 테스트하던 브라우저에도 한 번은 예전 주문 목록을 채워 준다 (테스트한 내용은 그대로)
  if (!localStorage.getItem(PAST_FLAG)) {
    db.transact(() => seedPast(db!));
    localStorage.setItem(DB_KEY, JSON.stringify(db.data));
    localStorage.setItem(PAST_FLAG, '1');
  }
  db.onCommit = (data) => localStorage.setItem(DB_KEY, JSON.stringify(data));
  return db;
}

function sessions() {
  const read = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(SESS_KEY) || '{}'); } catch { return {}; } };
  return {
    get: (t: string) => read()[t] ?? null,
    put: (t: string, u: string) => localStorage.setItem(SESS_KEY, JSON.stringify({ ...read(), [t]: u })),
    remove: (t: string) => { const s = read(); delete s[t]; localStorage.setItem(SESS_KEY, JSON.stringify(s)); },
  };
}

export function mockHandle(req: ApiRequest) {
  const env: Env = {
    db: getDb(),
    sessions: sessions(),
    mailer: {
      quota: () => 100 - loadQuota().used,
      send: (m) => {
        const q = loadQuota();
        q.used += (m.to?.length || 0) + (m.bcc?.length || 0);
        localStorage.setItem(QUOTA_KEY, JSON.stringify(q));
        mockOutbox.push(m);
        console.info('[mock 메일]', m.subject, m.to || m.bcc);
      },
    },
    verifyIdToken: () => null,
    now: () => new Date(),
    appUrl: location.href.split('#')[0],
    allowDevLogin: true,
  };
  return handle(env, req);
}

/** 로그인 화면의 시험용 사용자 목록 */
export function mockUsers() {
  return getDb().all('users').filter((u) => u.active).map((u) => ({ id: u.id, name: u.name, roles: u.roles, team_id: u.team_id }));
}
export function resetMock() {
  localStorage.removeItem(DB_KEY);
  localStorage.removeItem(PAST_FLAG);
  localStorage.removeItem(SESS_KEY);
  localStorage.removeItem(QUOTA_KEY);
  db = null;
}
