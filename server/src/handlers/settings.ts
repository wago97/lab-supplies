// 설정: 팀 · 사이트 · 보관 장소 · 차수 · 업체 · 선택 항목 · 자주 주문 기준 · 이메일 기본값 · 사용자
import type { Ctx } from '../ctx';
import type { AdminRole, AppSettings, OptionType, Temp, User } from '../types';
import { teamLeads } from '../types';
import { fail, kstDate, kstIso, newId, num } from '../util';
import { getSettings, requireAdmin, requireSiteAdmin } from './common';
import { audit } from '../domain/audit';

const s = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);
const userExists = (ctx: Ctx, id: string) => !id || !!ctx.db.get('users', id) || fail('bad_input', '선택한 사용자를 찾을 수 없습니다.');

/** 한 달 예산 칸: '' · null → 없음, 숫자(원) */
function budgetOf(v: unknown): number | null {
  if (v === '' || v === null || v === undefined) return null;
  const b = Number(String(v).replace(/[,\s원]/g, ''));
  if (!(Number.isFinite(b) && b >= 0)) fail('bad_input', '한 달 예산은 0 이상의 숫자로 적어 주세요.');
  return Math.round(b);
}

export function teamSave(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  userExists(ctx, s(p.lead_user_id));
  userExists(ctx, s(p.lead2_user_id));
  const name = s(p.name);
  if (!name) fail('bad_input', '팀 이름을 입력하세요.');
  let lead = s(p.lead_user_id), lead2 = s(p.lead2_user_id);
  if (!lead && lead2) { lead = lead2; lead2 = ''; }
  if (lead2 === lead) lead2 = '';
  const patch: Record<string, unknown> = { name, lead_user_id: lead, lead2_user_id: lead2, active: p.active !== false };
  if (p.monthly_budget !== undefined) patch.monthly_budget = budgetOf(p.monthly_budget);
  if (p.id) {
    const cur = ctx.db.get('teams', p.id) || fail('not_found', '팀을 찾을 수 없습니다.');
    audit(ctx, 'team', p.id, 'update', JSON.stringify({ name: cur.name, lead: cur.lead_user_id, lead2: cur.lead2_user_id || '' }), JSON.stringify(patch));
    return { team: ctx.db.update('teams', p.id, patch) };
  }
  const order = ctx.db.all('teams').length + 1;
  return { team: ctx.db.insert('teams', { id: newId('team'), sort_order: order, ...patch }) };
}

/** 팀 합치기: from 팀의 사람 · 주문 기록(진행 중 포함)을 into 팀으로 옮기고 from 팀은 비활성화 */
export function teamMerge(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const from = ctx.db.get('teams', s(p.from)) || fail('not_found', '합칠 팀을 찾을 수 없습니다.');
  const into = ctx.db.get('teams', s(p.into)) || fail('not_found', '합쳐질 팀을 찾을 수 없습니다.');
  if (from.id === into.id) fail('bad_input', '같은 팀끼리는 합칠 수 없습니다.');
  const users = ctx.db.all('users').filter((u) => u.team_id === from.id);
  users.forEach((u) => ctx.db.update('users', u.id, { team_id: into.id }));
  const items = ctx.db.all('order_items').filter((i) => i.team_id === from.id);
  items.forEach((i) => ctx.db.update('order_items', i.id, { team_id: into.id }));
  const patch: Record<string, unknown> = { active: false };
  const name = s(p.name);
  ctx.db.update('teams', from.id, patch);
  const intoPatch: Record<string, unknown> = {};
  if (name && name !== into.name) intoPatch.name = name;
  if ('monthly_budget' in p) intoPatch.monthly_budget = budgetOf(p.monthly_budget);
  if (Object.keys(intoPatch).length) ctx.db.update('teams', into.id, intoPatch);
  audit(ctx, 'team', into.id, 'merge', from.id, JSON.stringify({ from: from.name, into: into.name, ...intoPatch, users: users.length, items: items.length }));
  return { users: users.length, items: items.length };
}

export function siteSave(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  userExists(ctx, s(p.manager_user_id));
  userExists(ctx, s(p.head_user_id));
  const patch = {
    name: s(p.name), manager_user_id: s(p.manager_user_id), head_user_id: s(p.head_user_id), ship_label: s(p.ship_label),
    hint: s(p.hint), active: p.active !== false,
    ...(p.monthly_budget !== undefined ? { monthly_budget: budgetOf(p.monthly_budget) } : {}),
  };
  if (!patch.name) fail('bad_input', '사이트 이름을 입력하세요.');
  if (p.id) {
    ctx.db.get('sites', p.id) || fail('not_found', '사이트를 찾을 수 없습니다.');
    audit(ctx, 'site', p.id, 'update', '', JSON.stringify(patch));
    return { site: ctx.db.update('sites', p.id, patch) };
  }
  return { site: ctx.db.insert('sites', { id: newId('site'), sort_order: ctx.db.all('sites').length + 1, ...patch }) };
}

const TEMPS: Temp[] = ['RT', '4C', '-20C', '-80C', '-196C', ''];
export function placeSave(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const site = ctx.db.get('sites', s(p.site_id)) || fail('bad_input', '사이트를 고르세요.');
  const name = s(p.name);
  if (!name) fail('bad_input', '보관 장소 이름을 입력하세요.');
  const temp = TEMPS.includes(p.temp) ? (p.temp as Temp) : '';
  if (p.id) return { place: ctx.db.update('storage_places', p.id, { name, temp }) };
  const order = ctx.db.all('storage_places').filter((x) => x.site_id === site.id).length + 1;
  return { place: ctx.db.insert('storage_places', { id: newId('plc'), site_id: site.id, name, temp, sort_order: order }) };
}
export function placeRemove(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  if (ctx.db.all('inventory_items').some((i) => i.storage_place_id === p.id && i.quantity > 0))
    fail('bad_state', '재고가 남아 있는 보관 장소는 지울 수 없습니다. 먼저 재고를 옮기세요.');
  ctx.db.remove('storage_places', p.id);
  return { removed: 1 };
}

export function roundSave(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const name = s(p.name);
  const deadline = s(p.deadline_at).slice(0, 10);
  if (!name) fail('bad_input', '차수 이름을 입력하세요.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) fail('bad_input', '마감일을 YYYY-MM-DD로 입력하세요.');
  const status = ['open', 'closed', 'done'].includes(p.status) ? p.status : 'open';
  if (p.id) {
    const cur = ctx.db.get('order_rounds', p.id) || fail('not_found', '차수를 찾을 수 없습니다.');
    audit(ctx, 'round', p.id, 'update', `${cur.name} ${cur.deadline_at} ${cur.status}`, `${name} ${deadline} ${status}`);
    return { round: ctx.db.update('order_rounds', p.id, { name, deadline_at: deadline, status }) };
  }
  const round = ctx.db.insert('order_rounds', { id: newId('rnd'), name, deadline_at: deadline, status });
  prefillColumns(ctx, round.id);
  return { round };
}

/** '다음 차수에 미리 채우기'가 켜진 업체를 새 차수의 업체 열로 */
export function prefillColumns(ctx: Ctx, roundId: string) {
  ctx.db.all('vendor_names').filter((v) => v.prefill_next_round && v.active !== false).forEach((v, i) =>
    ctx.db.insert('round_vendor_columns', { id: newId('col'), round_id: roundId, column_no: i + 1, vendor_name: v.name }));
}

export function vendorSave(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const name = s(p.name, 100);
  if (!name) fail('bad_input', '업체 이름을 입력하세요.');
  const patch = {
    name, contact_person: s(p.contact_person, 60), phone: s(p.phone, 40), email: s(p.email, 120),
    prefill_next_round: !!p.prefill_next_round, active: p.active !== false,
  };
  if (ctx.db.all('vendor_names').some((v) => v.name === name && v.id !== p.id && v.active !== false)) fail('bad_input', '이미 있는 업체 이름입니다.');
  if (p.id) {
    const cur = ctx.db.get('vendor_names', p.id) || fail('not_found', '업체를 찾을 수 없습니다.');
    audit(ctx, 'vendor', p.id, 'update', cur.name, name);
    return { vendor: ctx.db.update('vendor_names', p.id, patch) };
  }
  const old = ctx.db.all('vendor_names').find((v) => v.name === name);
  if (old) return { vendor: ctx.db.update('vendor_names', old.id, patch) };
  const v = ctx.db.insert('vendor_names', { id: newId('ven'), ...patch });
  audit(ctx, 'vendor', v.id, 'create', '', name);
  return { vendor: v };
}
/** 제거 = 목록 · 자동완성에서 빠짐 (지난 주문의 업체 이름은 그대로) */
export function vendorRemove(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const v = ctx.db.get('vendor_names', p.id) || fail('not_found', '업체를 찾을 수 없습니다.');
  audit(ctx, 'vendor', v.id, 'remove', v.name, '');
  ctx.db.update('vendor_names', v.id, { active: false, prefill_next_round: false });
  return { removed: 1 };
}
export function vendorList(ctx: Ctx) {
  requireAdmin(ctx);
  return { vendors: ctx.db.all('vendor_names').filter((v) => v.active !== false).sort((a, b) => a.name.localeCompare(b.name)) };
}

const OPTION_TYPES: OptionType[] = ['product_group', 'exp_type', 'project_tag'];
export function optionSave(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const label = s(p.label, 100);
  if (!label) fail('bad_input', '항목 이름을 입력하세요.');
  if (p.id) return { option: ctx.db.update('options', p.id, { label, active: p.active !== false }) };
  if (!OPTION_TYPES.includes(p.type)) fail('bad_input', '항목 종류가 올바르지 않습니다.');
  const order = ctx.db.all('options').filter((o) => o.type === p.type).length + 1;
  return { option: ctx.db.insert('options', { id: newId('opt'), type: p.type, label, sort_order: order, active: true }) };
}
export function optionRemove(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  ctx.db.remove('options', p.id);
  return { removed: 1 };
}

export function settingsSave(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const cur = getSettings(ctx);
  const v = p.value || {};
  const next: AppSettings = {
    freq_window_months: Math.max(1, Math.min(36, num(v.freq_window_months) ?? cur.freq_window_months)),
    freq_min_orders: Math.max(1, Math.min(50, num(v.freq_min_orders) ?? cur.freq_min_orders)),
    auto_next_round: v.auto_next_round ?? cur.auto_next_round,
    deadline_reminder_email: v.deadline_reminder_email ?? cur.deadline_reminder_email,
    deadline_pending_reminder: v.deadline_pending_reminder ?? cur.deadline_pending_reminder,
    email_defaults: { ...cur.email_defaults, ...(v.email_defaults || {}) },
  };
  if (ctx.db.get('settings', 'app')) ctx.db.update('settings', 'app', { value: next });
  else ctx.db.insert('settings', { id: 'app', value: next });
  audit(ctx, 'settings', 'app', 'update', JSON.stringify(cur), JSON.stringify(next));
  return { settings: next };
}

// ── 사용자 ──
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function adminUsers(ctx: Ctx) {
  requireAdmin(ctx);
  return { users: ctx.db.all('users') };
}

function upsertUser(ctx: Ctx, p: any): User {
  const email = s(p.email).toLowerCase();
  if (!EMAIL_RE.test(email)) fail('bad_input', `이메일 형식이 올바르지 않습니다: ${email || '(빈 값)'}`);
  const name = s(p.name, 60);
  if (!name) fail('bad_input', '이름을 입력하세요.');
  const patch = {
    name, email, team_id: s(p.team_id), work_site_id: s(p.work_site_id),
    enrollment: p.enrollment === 'graduated' ? ('graduated' as const) : ('enrolled' as const),
    active: p.active !== false,
    deleted_at: '',
  };
  const dup = ctx.db.all('users').find((u) => u.email.toLowerCase() === email && u.id !== p.id);
  if (p.id) {
    if (dup) fail('bad_input', `이미 등록된 이메일입니다: ${email}`);
    if (p.id === ctx.user.id && !patch.active) fail('bad_input', '본인 로그인은 막을 수 없습니다.');
    audit(ctx, 'user', p.id, 'update', '', JSON.stringify(patch));
    return ctx.db.update('users', p.id, patch);
  }
  if (dup) return ctx.db.update('users', dup.id, patch);
  const u = ctx.db.insert('users', {
    id: newId('usr'), roles: [], registered_by: ctx.user.id, registered_at: kstIso(ctx.now), last_login_at: '', ...patch,
  });
  audit(ctx, 'user', u.id, 'register', '', email);
  return u;
}

export function userSave(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  return { user: upsertUser(ctx, p) };
}

/** 엑셀에서 붙여넣은 여러 명 (같은 이메일은 갱신) */
export function userBulk(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const rows: any[] = Array.isArray(p.rows) ? p.rows : [];
  if (!rows.length) fail('bad_input', '등록할 사람이 없습니다.');
  if (rows.length > 200) fail('bad_input', '한 번에 200명까지 등록할 수 있습니다.');
  return { users: rows.map((r) => upsertUser(ctx, r)) };
}

/** 사용자 지우기: 목록에서 빼고 로그인을 막는다. 지난 주문 · 보관 기록의 이름은 그대로 보인다. 같은 이메일로 다시 등록하면 되살아난다 */
export function userRemove(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const ids: string[] = Array.isArray(p.ids) ? p.ids : p.id ? [p.id] : [];
  if (!ids.length) fail('bad_input', '지울 사람을 고르세요.');
  const today = kstDate(ctx.now);
  const problems: string[] = [];
  const list = ids.map((id) => ctx.db.get('users', id) || fail('not_found', '사용자를 찾을 수 없습니다.'));
  for (const u of list) {
    const why: string[] = [];
    if (u.id === ctx.user.id) why.push('본인');
    if ((u.roles || []).length) why.push('행정담당자 · 사이트 관리자 역할');
    ctx.db.all('teams').filter((t) => t.active && teamLeads(t).includes(u.id)).forEach((t) => why.push(`${t.name} 팀장`));
    ctx.db.all('sites').filter((s) => s.active && s.manager_user_id === u.id).forEach((s) => why.push(`${s.name} 공용물품 관리자`));
    ctx.db.all('sites').filter((s) => s.active && s.head_user_id === u.id).forEach((s) => why.push(`${s.name} 동장`));
    if (ctx.db.all('approval_delegates').some((d) => !d.revoked_at && d.ends_on >= today && (d.approver_id === u.id || d.delegate_id === u.id))) why.push('승인 대리 지정');
    if (why.length) problems.push(`${u.name}: ${why.join(', ')}`);
  }
  if (problems.length) fail('bad_input', `먼저 다른 사람으로 바꾸거나 해제한 뒤 지울 수 있습니다. ${problems.join(' / ')}`);
  const at = kstIso(ctx.now);
  return {
    users: list.map((u) => {
      audit(ctx, 'user', u.id, 'delete', u.email, '');
      return ctx.db.update('users', u.id, { active: false, deleted_at: at });
    }),
  };
}

const ROLES: AdminRole[] = ['site_admin', 'admin_officer'];
export function userRoles(ctx: Ctx, p: any) {
  requireSiteAdmin(ctx);
  const u = ctx.db.get('users', p.id) || fail('not_found', '사용자를 찾을 수 없습니다.');
  const roles = (Array.isArray(p.roles) ? p.roles : []).filter((r: any) => ROLES.includes(r)) as AdminRole[];
  if (u.id === ctx.user.id && !roles.includes('site_admin')) {
    const others = ctx.db.all('users').filter((x) => x.id !== u.id && x.active && (x.roles || []).includes('site_admin'));
    if (!others.length) fail('bad_input', '사이트 관리자가 한 명은 있어야 합니다.');
  }
  audit(ctx, 'user', u.id, 'roles', JSON.stringify(u.roles), JSON.stringify(roles));
  return { user: ctx.db.update('users', u.id, { roles }) };
}

/** 한 달 예산을 한꺼번에 저장 (행정담당자 · 사이트 관리자): { teams: {id: 원|null}, sites: {id: 원|null} } */
export function budgetsSave(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  let n = 0;
  for (const [id, v] of Object.entries(p?.teams || {})) { if (ctx.db.get('teams', id)) { ctx.db.update('teams', id, { monthly_budget: budgetOf(v) }); n++; } }
  for (const [id, v] of Object.entries(p?.sites || {})) { if (ctx.db.get('sites', id)) { ctx.db.update('sites', id, { monthly_budget: budgetOf(v) }); n++; } }
  audit(ctx, 'settings', 'budgets', 'update', '', JSON.stringify(p));
  return { saved: n };
}
