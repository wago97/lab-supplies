// 역할 계산: users.roles(사이트 관리자 · 행정담당자) + 팀장/공용물품 관리자/동장 지정 + 승인 대리
import type { Db } from '../db';
import type { ApprovalDelegate, Scope, User } from '../types';
import { teamLeads } from '../types';
import { kstDate } from '../util';

/** 오늘 유효한 대리 지정 (기간 안 · 해제 안 됨) */
export function activeDelegations(db: Db, today: string): ApprovalDelegate[] {
  return db.all('approval_delegates').filter((d) => !d.revoked_at && d.starts_on <= today && today <= d.ends_on);
}

function ownScope(db: Db, userId: string) {
  return {
    leadTeamIds: db.all('teams').filter((t) => t.active && teamLeads(t).includes(userId)).map((t) => t.id),
    managerSiteIds: db.all('sites').filter((s) => s.active && s.manager_user_id === userId).map((s) => s.id),
    headSiteIds: db.all('sites').filter((s) => s.active && s.head_user_id === userId).map((s) => s.id),
  };
}

export function computeScope(db: Db, user: User, now: Date = new Date()): Scope {
  const roles = user.roles || [];
  const own = ownScope(db, user.id);
  const via: Record<string, string> = {};
  const lead = new Set(own.leadTeamIds);
  const mgr = new Set(own.managerSiteIds);
  const head = new Set(own.headSiteIds);
  // 대리인은 원래 승인자의 '자기' 범위만 받는다(대리받은 범위를 다시 넘길 수 없음)
  for (const d of activeDelegations(db, kstDate(now))) {
    if (d.delegate_id !== user.id || d.approver_id === user.id) continue;
    const o = ownScope(db, d.approver_id);
    o.leadTeamIds.forEach((t) => { if (!lead.has(t)) { lead.add(t); via[`lead:${t}`] = d.approver_id; } });
    o.managerSiteIds.forEach((s) => { if (!mgr.has(s)) { mgr.add(s); via[`mgr:${s}`] = d.approver_id; } });
    o.headSiteIds.forEach((s) => { if (!head.has(s)) { head.add(s); via[`head:${s}`] = d.approver_id; } });
  }
  return {
    siteAdmin: roles.includes('site_admin'),
    adminOfficer: roles.includes('admin_officer'),
    leadTeamIds: Array.from(lead),
    managerSiteIds: Array.from(mgr),
    headSiteIds: Array.from(head),
    via,
    workSiteId: user.work_site_id || '',
  };
}

/** 자기 자신의 승인 범위가 있는가 (대리 지정을 할 수 있는 사람) */
export function hasOwnApproval(db: Db, userId: string): boolean {
  const o = ownScope(db, userId);
  return o.leadTeamIds.length + o.managerSiteIds.length + o.headSiteIds.length > 0;
}

export const isAdminish = (s: Scope) => s.siteAdmin || s.adminOfficer;
export const hasApproval = (s: Scope) => s.leadTeamIds.length + s.managerSiteIds.length + s.headSiteIds.length > 0;
