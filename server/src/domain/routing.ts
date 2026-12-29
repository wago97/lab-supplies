// 승인자 지정: 공용물품은 사이트의 공용물품 관리자 또는 동장(먼저 처리한 사람), 개인물품은 팀장
import type { Db } from '../db';
import { teamLeads } from '../types';
import type { OrderItem, Scope } from '../types';
import { uniq } from '../util';

export function approverIdsOf(db: Db, it: OrderItem): string[] {
  if (it.kind === 'common') {
    const s = db.get('sites', it.site_id);
    return uniq([s?.manager_user_id || '', s?.head_user_id || ''].filter(Boolean));
  }
  const t = db.get('teams', it.team_id);
  return teamLeads(t);
}

/** 이 사용자가 이 품목의 승인 범위에 있는가, 있다면 어떤 자격인가 */
export function approvalRole(scope: Scope, it: OrderItem): 'team_lead' | 'common_manager' | 'site_head' | null {
  if (it.kind === 'personal') return scope.leadTeamIds.includes(it.team_id) ? 'team_lead' : null;
  if (scope.managerSiteIds.includes(it.site_id)) return 'common_manager';
  if (scope.headSiteIds.includes(it.site_id)) return 'site_head';
  return null;
}

/** 동장이 수정·반려할 수 있는 품목 (견적 단계, 내 사이트로 배송) */
export function headCanEdit(scope: Scope, it: OrderItem): boolean {
  return (it.status === 'quote_wait' || it.status === 'quoting') && scope.headSiteIds.includes(it.site_id);
}

/** 입고 처리 범위 */
export function canReceive(scope: Scope, it: OrderItem): boolean {
  if (scope.siteAdmin || scope.adminOfficer) return true;
  if (scope.managerSiteIds.includes(it.site_id) || scope.headSiteIds.includes(it.site_id)) return true;
  // 그 동(근무 사이트)에 속한 사람은 누구나 수령 처리
  if (scope.workSiteId && scope.workSiteId === it.site_id) return true;
  return it.kind === 'personal' && scope.leadTeamIds.includes(it.team_id);
}

/** 이 품목을 대리 권한으로 처리하는 경우 원래 승인자 id (직접 권한이면 '') */
export function actedFor(scope: Scope, it: OrderItem): string {
  const role = approvalRole(scope, it);
  if (role === 'team_lead') return scope.via[`lead:${it.team_id}`] || '';
  if (role === 'common_manager') return scope.via[`mgr:${it.site_id}`] || '';
  if (role === 'site_head') return scope.via[`head:${it.site_id}`] || '';
  return '';
}
