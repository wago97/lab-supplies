// 팀별 · 사이트(공용물품)별 한 달 주문 금액과 예산
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { won } from '../lib/format';

type Sum = { ordered: number; planned: number; pending: number; count: number };
export type TeamMonthData = {
  month: string; isNow: boolean;
  teams: (Sum & { team_id: string; name: string; budget: number | null })[];
  sites: (Sum & { site_id: string; name: string; budget: number | null })[];
  common: Sum;
};

const thisMonth = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 7);
const shift = (m: string, d: number) => { const [y, mo] = m.split('-').map(Number); const t = new Date(Date.UTC(y, mo - 1 + d, 1)); return t.toISOString().slice(0, 7); };
export const useTeamMonth = (month = thisMonth()) => useQuery({ queryKey: ['teamMonth', month], queryFn: () => api<TeamMonthData>('teamMonth', { month }) });

export const total = (s: Sum) => s.ordered + s.planned + s.pending;
const mk = (m: string) => `${Number(m.slice(5, 7))}월`;

/** 한 줄 요약: '이번 달 CGT · 주문 ₩ + 진행 중 ₩ + 승인 대기 ₩ = ₩ / 예산 ₩ · 남은 ₩' (extra: 지금 담거나 승인하려는 금액) */
export function BudgetLine({ kind, id, extra, extraLabel }: { kind: 'team' | 'site'; id: string; extra?: number; extraLabel?: string }) {
  const q = useTeamMonth();
  const row = kind === 'team' ? q.data?.teams.find((t) => t.team_id === id) : q.data?.sites.find((s) => s.site_id === id);
  if (!row) return null;
  const sum = total(row);
  const after = sum + (extra || 0);
  const left = row.budget !== null ? row.budget - after : null;
  const over = left !== null && left < 0;
  return (
    <div className="row" style={{ gap: 8, flexWrap: 'wrap', padding: '10px 14px', borderRadius: 10, background: over ? '#FDECEA' : '#F7F9FD', border: `1px solid ${over ? '#F3C7C1' : '#DCE3F2'}`, color: over ? '#8A1C12' : '#2A3A6E', fontSize: 14 }}>
      <b>{mk(q.data!.month)} {kind === 'team' ? `${row.name} 팀` : `${row.name} 공용물품`}</b>
      <span>주문 {won(row.ordered)} + 진행 중 {won(row.planned)} + 승인 대기 {won(row.pending)} = <b>{won(sum)}</b></span>
      {!!extra && <span>· {extraLabel || '이번 요청'} {extra > 0 ? '+' : '−'}{won(Math.abs(extra))} → <b>{won(after)}</b></span>}
      {row.budget !== null
        ? <span>· 예산 {won(row.budget)} · <b>{over ? `${won(-left!)} 초과` : `남은 ${won(left!)}`}</b></span>
        : <span className="muted">· 예산 미설정</span>}
    </div>
  );
}

/** 표: 팀별 · 사이트(공용물품)별 한 달 금액 */
export function BudgetTable() {
  const [month, setMonth] = useState(thisMonth());
  const q = useTeamMonth(month);
  const d = q.data;
  const Rows = ({ rows }: { rows: { key: string; name: string; budget: number | null; s: Sum }[] }) => (
    <tbody>{rows.map(({ key, name, budget, s }) => {
      const sum = total(s);
      const left = budget !== null ? budget - sum : null;
      const pct = budget ? Math.min(100, Math.round((sum / budget) * 100)) : 0;
      return (
        <tr key={key}>
          <td className="bold">{name}</td>
          <td className="num">{won(s.ordered)}</td>
          {d?.isNow && <td className="num muted">{won(s.planned)}</td>}
          {d?.isNow && <td className="num muted">{won(s.pending)}</td>}
          <td className="num bold">{won(sum)}</td>
          <td className="num">{budget !== null ? won(budget) : <span className="muted">—</span>}</td>
          <td className="num" style={{ color: left !== null && left < 0 ? '#B42318' : undefined, fontWeight: 600 }}>{left === null ? '—' : left < 0 ? `${won(-left)} 초과` : won(left)}</td>
          <td style={{ width: 120 }}>{budget ? <div style={{ height: 8, borderRadius: 4, background: '#ECE8DE' }}><div style={{ width: `${pct}%`, height: 8, borderRadius: 4, background: left! < 0 ? '#C0392B' : pct > 80 ? '#C98500' : '#2E7D4F' }} /></div> : null}</td>
        </tr>
      );
    })}</tbody>
  );
  const head = (first: string) => (
    <thead><tr><th>{first}</th><th className="right">주문 완료</th>{d?.isNow && <th className="right">진행 중 (예상)</th>}{d?.isNow && <th className="right">승인 대기 (예상)</th>}<th className="right">합계</th><th className="right">한 달 예산</th><th className="right">남은 금액</th><th></th></tr></thead>
  );
  return (
    <section className="card clip">
      <div className="card-head">
        <div className="col" style={{ gap: 2 }}>
          <h2>{mk(month)} 팀별 · 공용물품 주문 금액</h2>
          <span className="small muted">주문 완료는 그달에 주문 처리한 품목의 확정 금액입니다. 이번 달은 아직 주문 전인 품목(진행 중 · 승인 대기)을 기준 금액으로 함께 셉니다. 공용물품은 팀이 아니라 배송 사이트로 셉니다.</span>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn ghost sm" onClick={() => setMonth(shift(month, -1))}>← 지난달</button>
          <b className="mono">{month}</b>
          <button className="btn ghost sm" disabled={month >= thisMonth()} onClick={() => setMonth(shift(month, 1))}>다음 달 →</button>
        </div>
      </div>
      {!d ? <div className="empty">불러오는 중…</div> : (
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 820 }}>
            {head('팀 (개인물품)')}
            <Rows rows={d.teams.map((t) => ({ key: t.team_id, name: t.name, budget: t.budget, s: t }))} />
          </table>
          <table className="tbl" style={{ minWidth: 820, borderTop: '2px solid #ECE8DE' }}>
            {head('사이트 (공용물품)')}
            <Rows rows={d.sites.map((x) => ({ key: x.site_id, name: x.name, budget: x.budget, s: x }))} />
          </table>
        </div>
      )}
    </section>
  );
}

/** 고른 품목이 속한 팀(개인물품) · 사이트(공용물품)의 이번 달 합계와 예산: 행정이 주문 전에 본다 */
export function useBudgetFor() {
  const q = useTeamMonth();
  return (xs: { kind: 'common' | 'personal'; team_id: string; site_id: string; amount?: number }[]) => {
    const d = q.data;
    if (!d) return [] as { key: string; label: string; sel: number; sum: number; budget: number | null; over: boolean }[];
    const m = new Map<string, number>();
    for (const x of xs) { const k = x.kind === 'personal' ? `t:${x.team_id}` : `s:${x.site_id}`; m.set(k, (m.get(k) || 0) + (x.amount || 0)); }
    return Array.from(m.entries()).map(([k, sel]) => {
      const row = k.startsWith('t:') ? d.teams.find((t) => t.team_id === k.slice(2)) : d.sites.find((s) => s.site_id === k.slice(2));
      const sum = row ? total(row) : 0;
      const budget = row?.budget ?? null;
      return { key: k, label: row ? (k.startsWith('t:') ? `${row.name} 팀` : `${row.name} 공용물품`) : '알 수 없음', sel, sum, budget, over: budget !== null && sum > budget };
    });
  };
}
export const budgetText = (b: { label: string; sel: number; sum: number; budget: number | null; over: boolean }) =>
  `${b.label}: 이번 선택 ${won(b.sel)} · 이번 달 합계 ${won(b.sum)}${b.budget !== null ? ` / 예산 ${won(b.budget)} · ${b.over ? `${won(b.sum - b.budget)} 초과` : `남은 ${won(b.budget - b.sum)}`}` : ' · 예산 미설정'}`;

/** 주문 처리 전 예산 칩 */
export function BudgetChips({ rows }: { rows: ReturnType<ReturnType<typeof useBudgetFor>> }) {
  if (!rows.length) return null;
  return (
    <div className="col" style={{ gap: 4 }}>
      {rows.map((b) => (
        <div key={b.key} className="small" style={{ padding: '6px 10px', borderRadius: 8, background: b.over ? '#FDECEA' : '#F7F9FD', color: b.over ? '#8A1C12' : '#2A3A6E', border: `1px solid ${b.over ? '#F3C7C1' : '#DCE3F2'}` }}>{budgetText(b)}</div>
      ))}
    </div>
  );
}
