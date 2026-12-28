// 알림: 앱 알림함(inbox)에는 항상 남기고, 이메일은 요청한 경우에만 보낸다
import type { Ctx } from '../ctx';
import type { OrderItem, User } from '../types';
import { fail, kstDate, kstIso, newId, uniq } from '../util';

export interface ItemNotice { userIds: string[]; kind: string; title: string; lines: string[]; itemId?: string }

export function activeUsers(ctx: Ctx, ids: string[]): User[] {
  const set = new Set(ids);
  return ctx.db.all('users').filter((u) => set.has(u.id) && u.active);
}

export function itemLine(it: OrderItem): string {
  return `${it.product_name}${it.cat_no ? ` (${it.cat_no})` : ''} × ${it.quantity}`;
}

/** 오늘 보낸 수를 기록 */
function logEmail(ctx: Ctx, count: number) {
  const id = kstDate(ctx.now);
  const row = ctx.db.get('email_log', id);
  if (row) ctx.db.update('email_log', id, { count: (row.count || 0) + count });
  else ctx.db.insert('email_log', { id, count });
}

export function emailQuota(ctx: Ctx): number {
  try { return ctx.mailer.quota(); } catch { return 0; }
}

/**
 * 받는 사람별로 묶어 알림함에 넣고, email이 참이면 메일도 보낸다.
 * 같은 사람에게 가는 여러 건은 한 통으로 합친다. 자기 자신에게는 보내지 않는다.
 */
export function deliver(ctx: Ctx, notices: ItemNotice[], email: boolean): { inbox: number; emailed: number } {
  const byUser = new Map<string, { kind: string; title: string; lines: string[]; itemId?: string; ids: string[]; n: number }>();
  for (const n of notices) {
    for (const uid of uniq(n.userIds)) {
      if (!uid || uid === ctx.user.id) continue;
      const key = `${uid}|${n.kind}`;
      const cur = byUser.get(key);
      if (cur) { cur.lines.push(...n.lines); cur.n++; cur.itemId = undefined; if (n.itemId) cur.ids.push(n.itemId); }
      else byUser.set(key, { kind: n.kind, title: n.title, lines: [...n.lines], itemId: n.itemId, ids: n.itemId ? [n.itemId] : [], n: 1 });
    }
  }
  const at = kstIso(ctx.now);
  let inboxCount = 0;
  const mails: { to: string; subject: string; body: string }[] = [];
  byUser.forEach((v, key) => {
    const uid = key.split('|')[0];
    const title = v.n > 1 ? `${v.title} (${v.n}건)` : v.title;
    const body = v.lines.join('\n');
    ctx.db.insert('inbox', { id: newId('ibx'), user_id: uid, kind: v.kind, title, body, item_id: v.itemId || '', item_ids: v.ids.join(','), created_at: at, read: false });
    inboxCount++;
    if (email) {
      const u = ctx.db.get('users', uid);
      if (u?.active && u.email) mails.push({ to: u.email, subject: `[물품 관리] ${title}`, body: `${body}\n\n${ctx.appUrl}\n\n— ${ctx.user.name}` });
    }
  });
  if (email && mails.length) {
    if (emailQuota(ctx) < mails.length) fail('quota', `오늘 남은 이메일 한도가 부족합니다. 이메일 없이 다시 시도하세요.`);
    for (const m of mails) ctx.mailer.send({ to: [m.to], subject: m.subject, body: m.body });
    logEmail(ctx, mails.length);
  }
  return { inbox: inboxCount, emailed: email ? mails.length : 0 };
}

/** 같은 내용을 여러 명에게 (BCC) */
export function broadcast(ctx: Ctx, userIds: string[], kind: string, subject: string, body: string, email: boolean): number {
  const users = activeUsers(ctx, uniq(userIds));
  const at = kstIso(ctx.now);
  for (const u of users) ctx.db.insert('inbox', { id: newId('ibx'), user_id: u.id, kind, title: subject, body, item_id: '', created_at: at, read: false });
  if (email) {
    const emails = uniq(users.map((u) => u.email.toLowerCase()).filter(Boolean));
    if (emails.length) {
      if (emailQuota(ctx) < emails.length) fail('quota', `오늘 남은 이메일 한도(${emailQuota(ctx)}명)가 받는 사람 수(${emails.length}명)보다 적습니다.`);
      for (let i = 0; i < emails.length; i += 50) ctx.mailer.send({ bcc: emails.slice(i, i + 50), subject: `[물품 관리] ${subject}`, body: `${body}\n\n${ctx.appUrl}` });
      logEmail(ctx, emails.length);
    }
  }
  return users.length;
}
