// 하루 1회 시간 트리거: 지난 차수 닫기 · 다음 차수 자동 생성 · 마감 하루 전 알림
import type { Ctx } from './ctx';
import { getSettings } from './handlers/common';
import { prefillColumns } from './handlers/settings';
import { broadcast, deliver } from './domain/notify';
import { approverIdsOf } from './domain/routing';
import { currentRound, dday } from './domain/rounds';
import { deadlineEnd, kstDate, newId } from './util';

export function nextRoundName(deadline: string, existing: { name: string }[]): string {
  const month = Number(deadline.slice(5, 7));
  let n = 1;
  while (existing.some((r) => r.name === `${month}월 ${n}차`)) n++;
  return `${month}월 ${n}차`;
}

export function dailyJobs(ctx: Ctx) {
  const st = getSettings(ctx);
  const log: string[] = [];
  const rounds = ctx.db.all('order_rounds');
  for (const r of rounds) {
    if (r.status === 'open' && deadlineEnd(r.deadline_at).getTime() < ctx.now.getTime()) {
      ctx.db.update('order_rounds', r.id, { status: 'closed' });
      log.push(`closed ${r.name}`);
    }
  }
  if (st.auto_next_round && !currentRound(ctx.db.all('order_rounds'), ctx.now)) {
    const last = ctx.db.all('order_rounds').map((r) => r.deadline_at).sort().pop();
    let base = last ? deadlineEnd(last) : ctx.now;
    let next = new Date(base.getTime() + 14 * 86400_000);
    while (next.getTime() < ctx.now.getTime()) next = new Date(next.getTime() + 14 * 86400_000);
    const date = kstDate(next);
    const round = ctx.db.insert('order_rounds', { id: newId('rnd'), name: nextRoundName(date, ctx.db.all('order_rounds')), deadline_at: date, status: 'open' });
    prefillColumns(ctx, round.id);
    log.push(`created ${round.name}`);
  }
  const cur = currentRound(ctx.db.all('order_rounds'), ctx.now);
  if (cur && dday(cur.deadline_at, ctx.now) === 1) {
    const users = ctx.db.all('users').filter((u) => u.active && u.enrollment !== 'graduated').map((u) => u.id);
    broadcast(ctx, users, 'deadline', `${cur.name} 주문 마감이 내일입니다`, `${cur.name} 주문 요청은 내일(${cur.deadline_at}) 자정까지 승인 요청해 주세요.`, st.deadline_reminder_email);
    log.push('deadline notice');
    if (st.deadline_pending_reminder) {
      const pending = ctx.db.all('order_items').filter((i) => i.status === 'pending');
      deliver(ctx, pending.map((it) => ({ userIds: approverIdsOf(ctx.db, it), kind: 'deadline_pending', title: '승인 대기 중인 품목이 있습니다', lines: [`${it.product_name} × ${it.quantity}`] })), st.deadline_reminder_email);
      log.push(`pending reminder ${pending.length}`);
    }
  }
  return log;
}
