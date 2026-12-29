import { MemoryDb } from '../src/db';
import { handle, Env } from '../src/router';
import { seedBase } from '../src/seed';
import type { MailMessage } from '../src/ctx';

export function makeEnv(start = '2026-10-07T10:00:00+09:00') {
  const db = new MemoryDb();
  const now = { t: new Date(start) };
  const sent: MailMessage[] = [];
  const sess = new Map<string, string>();
  const quota = { n: 100 };
  const env: Env = {
    db,
    mailer: { quota: () => quota.n, send: (m) => { sent.push(m); quota.n -= (m.to?.length || 0) + (m.bcc?.length || 0); } },
    sessions: { get: (t) => sess.get(t) ?? null, put: (t, u) => sess.set(t, u), remove: (t) => sess.delete(t) },
    verifyIdToken: (t) => (t.startsWith('ok:') ? t.slice(3) : null),
    now: () => now.t,
    appUrl: 'https://example.test/',
    allowDevLogin: true,
  };
  db.transact(() => seedBase(db, 'admin@lab.test', now.t));
  const admin = db.all('users')[0];
  const add = (id: string, name: string, team: string, site: string, roles: any[] = []) =>
    db.transact(() => db.insert('users', { id, name, email: `${id}@lab.test`, roles, team_id: team, work_site_id: site, enrollment: 'enrolled', active: true, registered_by: '', registered_at: '', last_login_at: '' }));
  add('u_member', '김연구', 'team_1', 'site_20');
  add('u_lead', '이팀장', 'team_1', 'site_20');
  add('u_mgr', '박관리', 'team_2', 'site_20');
  add('u_head', '최동장', 'team_3', 'site_20');
  add('u_officer', '정행정', '', 'site_81', ['admin_officer']);
  db.transact(() => {
    db.update('teams', 'team_1', { lead_user_id: 'u_lead' });
    db.update('sites', 'site_20', { manager_user_id: 'u_mgr', head_user_id: 'u_head' });
    db.insert('order_rounds', { id: 'r1', name: '10월 2차', deadline_at: '2026-10-20', status: 'open' });
    db.insert('order_rounds', { id: 'r2', name: '11월 1차', deadline_at: '2026-11-03', status: 'open' });
  });
  const tokens: Record<string, string> = {};
  const as = (uid: string) => {
    if (!tokens[uid]) {
      const r = handle(env, { action: 'login', params: { devUserId: uid } });
      if (!r.ok) throw new Error(r.error.message);
      tokens[uid] = (r.data as any).token;
    }
    return (action: string, params: any = {}) => {
      const r = handle(env, { action, token: tokens[uid], params });
      if (!r.ok) throw Object.assign(new Error(r.error.message), { code: r.error.code });
      return r.data as any;
    };
  };
  return { env, db, now, sent, quota, as, admin };
}

export const ITEM = { kind: 'personal', site_id: 'site_20', team_id: 'team_1', product_name: 'DMEM', cat_no: '11965-092', quantity: 2, product_group: 'Medium', storage_temp: '4C', brand: 'Gibco', size: '500 mL', exp_type: 'Cell culture', note: '-', exp_name: '세포 배양', exp_purpose: '유지 배양' };

/** 견적 확인 받기: 행정이 요청 → 승인자(개인물품 팀장, 공용물품 공용물품 관리자)가 승인 */
export function confirmQuotes(e: ReturnType<typeof makeEnv>, ids: string[]) {
  e.as('u_officer')('final.requestReview', { ids });
  for (const id of ids) {
    const it = e.db.get('order_items', id)!;
    const uid = it.kind === 'personal' ? e.db.get('teams', it.team_id)!.lead_user_id : e.db.get('sites', it.site_id)!.manager_user_id;
    e.as(uid)('approval.quoteApprove', { lines: [{ id }] });
  }
}
