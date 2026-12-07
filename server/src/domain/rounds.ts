// 차수 배정: 승인 요청을 누른 시각 기준, 마감(그날 23:59:59 KST)이 지나지 않은 가장 이른 열린 차수
import type { Round } from '../types';
import { deadlineEnd } from '../util';

export function openRoundsByDeadline(rounds: Round[]): Round[] {
  return rounds.filter((r) => r.status === 'open' && r.deadline_at).sort((a, b) => a.deadline_at.localeCompare(b.deadline_at));
}

export function assignRound(rounds: Round[], at: Date): string {
  const r = openRoundsByDeadline(rounds).find((x) => deadlineEnd(x.deadline_at).getTime() >= at.getTime());
  return r ? r.id : '';
}

export function currentRound(rounds: Round[], at: Date): Round | undefined {
  return openRoundsByDeadline(rounds).find((x) => deadlineEnd(x.deadline_at).getTime() >= at.getTime());
}

/** 마감까지 남은 날 (오늘 마감이면 0) */
export function dday(deadline: string, at: Date): number {
  const today = new Date(new Date(at.getTime() + 9 * 3600_000).toISOString().slice(0, 10) + 'T00:00:00Z');
  const d = new Date(deadline.slice(0, 10) + 'T00:00:00Z');
  return Math.round((d.getTime() - today.getTime()) / 86400_000);
}
