// 알림 보내기 · 알림함 · 메모 · 이메일 인원 미리보기
import type { Ctx } from '../ctx';
import type { OrderItem } from '../types';
import { teamLeads } from '../types';
import { fail, kstIso, newId, uniq } from '../util';
import { broadcast, emailQuota } from '../domain/notify';
import { hasApproval, isAdminish } from '../domain/scope';
import { loadItem, loadItems } from './common';
import { NoticeEvent, previewRecipients } from './notices';
import { approvalRole, canReceive, headCanEdit } from '../domain/routing';

export interface Group { type: 'all' | 'role' | 'team' | 'site'; id: string }

export function resolveGroups(ctx: Ctx, groups: Group[], userIds: string[]): string[] {
  const users = ctx.db.all('users').filter((u) => u.active);
  const teams = ctx.db.all('teams');
  const sites = ctx.db.all('sites');
  const out: string[] = [...userIds];
  for (const g of groups || []) {
    if (g.type === 'all') out.push(...users.map((u) => u.id));
    if (g.type === 'team') out.push(...users.filter((u) => u.team_id === g.id).map((u) => u.id));
    if (g.type === 'site') out.push(...users.filter((u) => u.work_site_id === g.id).map((u) => u.id));
    if (g.type === 'role') {
      if (g.id === 'site_admin' || g.id === 'admin_officer') out.push(...users.filter((u) => (u.roles || []).includes(g.id as any)).map((u) => u.id));
      if (g.id === 'team_lead') out.push(...teams.filter((t) => t.active).flatMap((t) => teamLeads(t)));
      if (g.id === 'common_manager') out.push(...sites.filter((s) => s.active).map((s) => s.manager_user_id));
      if (g.id === 'site_head') out.push(...sites.filter((s) => s.active).map((s) => s.head_user_id));
      if (g.id === 'enrolled') out.push(...users.filter((u) => u.enrollment !== 'graduated').map((u) => u.id));
    }
  }
  const active = new Set(users.map((u) => u.id));
  return uniq(out.filter((id) => id && active.has(id)));
}

function canSend(ctx: Ctx) {
  if (!(isAdminish(ctx.scope) || hasApproval(ctx.scope))) fail('forbidden', '알림을 보낼 권한이 없습니다.');
}

export function preview(ctx: Ctx, p: any) {
  if (p.event) {
    const items = loadItems(ctx, p.ids);
    return previewRecipients(ctx, p.event as NoticeEvent, items);
  }
  const ids = resolveGroups(ctx, p.groups || [], p.user_ids || []);
  const emails = uniq(ctx.db.all('users').filter((u) => ids.includes(u.id) && u.email).map((u) => u.email.toLowerCase()));
  return { count: ids.length, emailCount: emails.length, quota: emailQuota(ctx) };
}

export function send(ctx: Ctx, p: any) {
  canSend(ctx);
  const subject = String(p.subject || '').trim().slice(0, 200);
  const body = String(p.body || '').trim().slice(0, 5000);
  if (!subject || !body) fail('bad_input', '제목과 내용을 입력하세요.');
  const ids = resolveGroups(ctx, p.groups || [], p.user_ids || []);
  if (!ids.length) fail('bad_input', '받는 사람이 없습니다.');
  const count = broadcast(ctx, ids, 'manual', subject, body, !!p.email);
  const row = ctx.db.insert('notifications', {
    id: newId('ntf'), sender_id: ctx.user.id, subject, body, groups: p.groups || [], user_ids: p.user_ids || [],
    recipient_count: count, emailed: !!p.email, sent_at: kstIso(ctx.now),
  });
  return { notification: row };
}

export function history(ctx: Ctx) {
  canSend(ctx);
  return { notifications: ctx.db.all('notifications').slice().sort((a, b) => b.sent_at.localeCompare(a.sent_at)).slice(0, 50) };
}

export function inbox(ctx: Ctx) {
  const rows = ctx.db.all('inbox').filter((r) => r.user_id === ctx.user.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const items = rows.slice(0, 100).map((r) => ({ ...r, done: inboxDone(ctx, r) }));
  return { items, unread: rows.filter((r) => !r.read).length };
}

/** 할 일 알림(승인 요청 · 견적 확인 요청 · 반송 · 수정 요청)이 이미 처리됐는가: 묶인 품목이 더 이상 그 상태가 아니면 끝난 것.
 *  품목 id가 없는 예전 알림은 내 범위에 그런 품목이 하나도 없으면 끝난 것으로 본다 */
function inboxDone(ctx: Ctx, r: { kind: string; item_id: string; item_ids?: string }): boolean {
  const waiting: Record<string, (it: OrderItem) => boolean> = {
    submit: (it) => it.status === 'pending',
    quote_review: (it) => it.qr_state === 'requested' && (it.status === 'quote_wait' || it.status === 'quoting'),
    admin_revise: (it) => it.status === 'revision_requested' && it.revision_to === 'approver',
    revise: (it) => it.status === 'revision_requested' && it.revision_to === 'requester',
    forward: (it) => it.status === 'revision_requested' && it.revision_to === 'requester',
  };
  const w = waiting[r.kind];
  if (!w) return false;
  const ids = (r.item_ids || r.item_id || '').split(',').filter(Boolean);
  if (ids.length) return ids.every((id) => { const it = ctx.db.get('order_items', id); return !it || !w(it); });
  const mineScope = (it: OrderItem) => r.kind === 'revise' || r.kind === 'forward' ? it.requester_id === ctx.user.id : approvalRole(ctx.scope, it) !== null;
  return !ctx.db.all('order_items').some((it) => mineScope(it) && w(it));
}

export function markRead(ctx: Ctx, p: any) {
  const ids: string[] | null = Array.isArray(p?.ids) ? p.ids : null;
  let n = 0;
  for (const r of ctx.db.all('inbox')) {
    if (r.user_id !== ctx.user.id || r.read) continue;
    if (ids && !ids.includes(r.id)) continue;
    ctx.db.update('inbox', r.id, { read: true });
    n++;
  }
  return { updated: n };
}

function canSee(ctx: Ctx, itemId: string) {
  const it = loadItem(ctx, itemId);
  const s = ctx.scope;
  const ok = it.requester_id === ctx.user.id || isAdminish(s) || approvalRole(s, it) !== null || headCanEdit(s, it) || canReceive(s, it);
  if (!ok) fail('forbidden', '이 품목을 볼 권한이 없습니다.');
  return it;
}

export function itemThread(ctx: Ctx, p: any) {
  const it = canSee(ctx, String(p.itemId));
  return {
    item: it,
    comments: ctx.db.all('comments').filter((c) => c.item_id === it.id).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    history: ctx.db.all('audit_logs').filter((a) => a.entity === 'order_item' && a.entity_id === it.id).sort((a, b) => a.at.localeCompare(b.at)),
  };
}

export function addComment(ctx: Ctx, p: any) {
  const it = canSee(ctx, String(p.itemId));
  const body = String(p.body || '').trim().slice(0, 2000);
  if (!body) fail('bad_input', '메모를 입력하세요.');
  const c = ctx.db.insert('comments', { id: newId('cmt'), item_id: it.id, user_id: ctx.user.id, body, created_at: kstIso(ctx.now) });
  return { comment: c };
}
