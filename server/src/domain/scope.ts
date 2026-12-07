// 역할 계산: users.roles(사이트 관리자 · 행정담당자) + 팀장/공용물품 관리자/동장 지정
import type { Db } from '../db';
import type { Scope, User } from '../types';

export function computeScope(db: Db, user: User): Scope {
  const roles = user.roles || [];
  return {
    siteAdmin: roles.includes('site_admin'),
    adminOfficer: roles.includes('admin_officer'),
    leadTeamIds: db.all('teams').filter((t) => t.active && t.lead_user_id === user.id).map((t) => t.id),
    managerSiteIds: db.all('sites').filter((s) => s.active && s.manager_user_id === user.id).map((s) => s.id),
    headSiteIds: db.all('sites').filter((s) => s.active && s.head_user_id === user.id).map((s) => s.id),
  };
}

export const isAdminish = (s: Scope) => s.siteAdmin || s.adminOfficer;
export const hasApproval = (s: Scope) => s.leadTeamIds.length + s.managerSiteIds.length + s.headSiteIds.length > 0;
