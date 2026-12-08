// 시험용 mock 서버: 같은 서버 코드(router)를 메모리 저장소로 실행하고 localStorage에 보관한다.
import { MemoryDb, normalizeRow } from '../../../server/src/db';
import { handle, Env, ApiRequest } from '../../../server/src/router';
import { seedBase } from '../../../server/src/seed';
import { catNorm } from '../../../server/src/domain/catNorm';
import { kstIso, kstDate } from '../../../server/src/util';
import type { OrderItem } from '../../../server/src/types';

const DB_KEY = 'ls_mockdb_v1';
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
  db.update('users', admin.id, { name: '최관리', team_id: 'team_1', work_site_id: 'site_81' });
  const U = (id: string, name: string, team: string, site: string, roles: any[] = []) =>
    db.insert('users', { id, name, email: `${id}@example.com`, roles, team_id: team, work_site_id: site, enrollment: 'enrolled', active: true, registered_by: admin.id, registered_at: kstIso(day(-30)), last_login_at: '' });
  U('u_hong', '홍길동', 'team_3', 'site_abion');
  U('u_kim', '김철수', 'team_3', 'site_abion');
  U('u_lee', '이윤주', 'team_6', 'site_abion');
  U('u_park', '박서연', 'team_1', 'site_20');
  U('u_jung', '정하나', 'team_1', 'site_cichlid');
  U('u_yoon', '윤세나', 'team_3', 'site_abion');
  U('u_officer', '강영임', '', 'site_81', ['admin_officer']);
  db.update('teams', 'team_3', { lead_user_id: 'u_kim' });
  db.update('teams', 'team_1', { lead_user_id: 'u_park' });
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
  db.insert('inbox', { id: 'ibx_1', user_id: 'u_hong', kind: 'revise', title: '주문 요청에 수정 요청이 왔습니다', body: 'Alexa Fluor® 488 Anti-p21 antibody [EPR362] (ab282187) × 1 — Cat# 확인 필요', item_id: 'itm_demo9', created_at: kstIso(now), read: false });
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
    db.transact(() => demoData(db!));
    localStorage.setItem(DB_KEY, JSON.stringify(db.data));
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
  return getDb().all('users').filter((u) => u.active).map((u) => ({ id: u.id, name: u.name, roles: u.roles }));
}
export function resetMock() {
  localStorage.removeItem(DB_KEY);
  localStorage.removeItem(SESS_KEY);
  localStorage.removeItem(QUOTA_KEY);
  db = null;
}
