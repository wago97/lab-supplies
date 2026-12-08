// ④-4 차수 요약: 팀별(개인물품) · 사이트별(공용물품) · 업체별 금액 한 장
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useSession } from '../lib/session';
import { useCurrentRound } from '../components/AppShell';
import { Icon } from '../components/Icons';
import { useToast } from '../components/Toast';
import { dateKo, numFmt, sum, won } from '../lib/format';
import { exportList, ymd } from '../lib/xlsx';
import type { OrderItem } from '../../../server/src/types';
import { isAdminish } from '../../../server/src/domain/scope';

/** 주문 처리한 품목 = 확정 단가 × 수량, 처리 전 = 기준 금액 × 수량 */
const amt = (it: OrderItem) => (it.status === 'ordered' || it.status === 'received' ? (it.unit_price ?? 0) * it.quantity : it.ref_price !== null ? it.ref_price * it.quantity : 0);
const done = (it: OrderItem) => it.status === 'ordered' || it.status === 'received';

function Bar({ pct, color }: { pct: number; color: string }) {
  return (
    <span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
      <span style={{ flex: '1 1 80px', height: 8, borderRadius: 4, background: '#EEF0F5', overflow: 'hidden' }}><span style={{ display: 'block', width: `${Math.min(100, pct)}%`, height: '100%', background: color }} /></span>
      <span className="mono small" style={{ width: 48, textAlign: 'right' }}>{pct.toFixed(1)}%</span>
    </span>
  );
}

export function RoundSummary() {
  const { me, name, siteName, teamName } = useSession();
  const toast = useToast();
  const cur = useCurrentRound();
  const [params] = useSearchParams();
  const rounds = me.rounds.slice().reverse();
  const [roundId, setRoundId] = useState(params.get('round') || rounds.find((r) => r.status !== 'open')?.id || cur?.round.id || rounds[0]?.id || '');
  const q = useQuery({ queryKey: ['summary', roundId], queryFn: () => api<{ items: OrderItem[]; prevItems: OrderItem[]; prevRoundId: string | null; scope: string }>('roundSummary', { roundId }), enabled: !!roundId });
  const round = me.rounds.find((r) => r.id === roundId);
  const prev = me.rounds.find((r) => r.id === q.data?.prevRoundId);
  const items = q.data?.items || [];
  const total = sum(items.map(amt));
  const prevTotal = sum((q.data?.prevItems || []).map(amt));
  const personal = items.filter((i) => i.kind === 'personal');
  const common = items.filter((i) => i.kind === 'common');
  const admin = isAdminish(me.scope);

  const byTeam = useMemo(() => {
    const teams = admin ? me.teams : me.teams.filter((t) => me.scope.leadTeamIds.includes(t.id));
    return teams.map((t) => { const xs = personal.filter((i) => i.team_id === t.id); return { label: t.name, sub: '개인물품', n: xs.length, sum: sum(xs.map(amt)) }; });
  }, [items]); // eslint-disable-line
  const bySite = useMemo(() => {
    const sites = admin ? me.sites : me.sites.filter((s) => me.scope.managerSiteIds.includes(s.id) || me.scope.headSiteIds.includes(s.id));
    return sites.map((s) => { const xs = common.filter((i) => i.site_id === s.id); return { label: s.name, sub: `공용물품 관리자 ${s.manager_user_id ? name(s.manager_user_id) : '지정 필요'}`, n: xs.length, sum: sum(xs.map(amt)) }; });
  }, [items]); // eslint-disable-line
  const byVendor = useMemo(() => {
    const m = new Map<string, OrderItem[]>();
    items.forEach((i) => { const v = i.vendor_name || '업체 미정'; m.set(v, [...(m.get(v) || []), i]); });
    return Array.from(m.entries()).map(([v, xs]) => ({ label: v, n: xs.length, sum: sum(xs.map(amt)), done: xs.filter(done).length })).sort((a, b) => b.sum - a.sum);
  }, [items]);
  const diff = total - prevTotal;
  const file = `차수요약_${(round?.name || '').replace(/\s/g, '')}_${ymd()}.xlsx`;
  const exportAll = () => {
    const pct = (v: number) => (total ? Math.round((v / total) * 1000) / 10 : 0);
    exportList('round_summary', file, [
      { name: '요약', rows: [['차수', round?.name || ''], ['총 금액', total], ['건수', items.length], ['개인물품', sum(personal.map(amt))], ['공용물품', sum(common.map(amt))], ['직전 차수', prevTotal], ['주문 처리 건수', items.filter(done).length], ['견적 확인 중 건수', items.filter((i) => !done(i)).length]] },
      { name: '팀별', rows: [['팀', '품목', '금액', '비중(%)'], ...byTeam.map((r) => [r.label, r.n, r.sum, pct(r.sum)])] },
      { name: '사이트별', rows: [['사이트', '공용물품 관리자', '품목', '금액', '비중(%)'], ...bySite.map((r) => [r.label, r.sub.replace('공용물품 관리자 ', ''), r.n, r.sum, pct(r.sum)])] },
      { name: '업체별', rows: [['업체', '품목', '금액', '비중(%)', '주문 처리'], ...byVendor.map((r) => [r.label, r.n, r.sum, pct(r.sum), `${r.done}/${r.n}`])] },
      { name: '품목 목록', rows: [['품목 번호', '구분', '팀/사이트', '품목명', 'Cat#', '수량', '단가', '금액', '업체', '상태', '신청자'], ...items.map((i) => [i.item_no, i.kind === 'common' ? '공용' : '개인', i.kind === 'common' ? siteName(i.site_id) : teamName(i.team_id), i.product_name, i.cat_no, i.quantity, done(i) ? i.unit_price : i.ref_price, amt(i), i.vendor_name, done(i) ? '주문 처리' : '견적 확인 중', name(i.requester_id)])] },
    ]).then(() => toast(`${file} · 시트 5개를 받았습니다 — 요약 · 팀별 · 사이트별 · 업체별 · 품목 목록(${items.length}줄)`));
  };

  const Table = ({ title, sub, rows, color, head }: { title: string; sub: string; rows: { label: string; sub?: string; n: number; sum: number }[]; color: string; head: string }) => {
    const t = sum(rows.map((r) => r.sum));
    return (
      <section className="card clip">
        <div className="card-head"><div className="col" style={{ gap: 0 }}><h2>{title}</h2><span className="small muted">{sub}</span></div></div>
        <table className="tbl">
          <thead><tr><th>{head}</th><th className="right">품목</th><th className="right">금액</th><th style={{ width: '34%' }}>비중</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} style={r.n ? undefined : { color: '#5E6273' }}>
                <td><b style={{ fontWeight: 600 }}>{r.label}</b><div className="sub">{r.n ? r.sub : '이번 차수 요청 없음'}</div></td>
                <td className="num">{r.n}건</td><td className="num">{r.n ? won(r.sum) : '—'}</td>
                <td>{r.n ? <Bar pct={total ? (r.sum / total) * 100 : 0} color={color} /> : '—'}</td>
              </tr>
            ))}
            <tr style={{ borderTop: '2px solid #D5D0C3', background: '#FAF8F3', fontWeight: 700 }}>
              <td>합계</td><td className="num">{sum(rows.map((r) => r.n))}건</td><td className="num">{won(t)}</td><td className="mono small">{total ? ((t / total) * 100).toFixed(1) : '0.0'}%</td>
            </tr>
          </tbody>
        </table>
      </section>
    );
  };

  return (
    <>
      <div className="page-head">
        <div>
          <div className="row" style={{ gap: 12 }}>
            <h1>차수 요약</h1>
            <select className="select" style={{ width: 'auto', fontWeight: 700 }} aria-label="차수" value={roundId} onChange={(e) => setRoundId(e.target.value)}>
              {rounds.map((r) => <option key={r.id} value={r.id}>{r.name}{r.status === 'open' ? ' (진행 중)' : ''}</option>)}
            </select>
            {round && <span className="chip" style={{ background: '#E9E6F8', color: '#3F2D8F' }}>{dateKo(round.deadline_at, false)} 마감 · {round.status === 'open' ? '진행 중' : round.status === 'closed' ? '주문 처리 중' : '완료'}</span>}
          </div>
          <p>한 차수에 얼마를 어디에 썼는지 한 장으로 봅니다. 팀별(개인물품) · 사이트별(공용물품) · 업체별 합계이고, 차수를 바꾸면 지난 차수도 볼 수 있습니다.</p>
        </div>
        <div className="row">
          {admin && <Link to="/final" className="btn outline">최종 주문장으로</Link>}
          <button className="btn primary" onClick={exportAll} disabled={!items.length}><Icon name="download" />요약 엑셀 받기</button>
        </div>
      </div>
      <div className="grid4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(230px, 100%), 1fr))' }}>
        <div className="kpi" style={{ background: '#001871', color: '#fff', borderColor: '#001871' }}><span className="l" style={{ color: '#C7CFEA' }}>총 금액</span><span className="v mono" style={{ fontSize: 26 }}>{won(total)}</span><span className="s" style={{ color: '#D3DAF0' }}>{items.length}건 · 업체 {byVendor.filter((v) => v.label !== '업체 미정').length}곳</span></div>
        <div className="kpi"><span className="l" style={{ color: '#5C4425' }}>개인물품</span><span className="v mono" style={{ fontSize: 26 }}>{won(sum(personal.map(amt)))}</span><span className="s">{personal.length}건 · {byTeam.filter((t) => t.n).length}개 팀</span></div>
        <div className="kpi"><span className="l" style={{ color: '#001871' }}>공용물품</span><span className="v mono" style={{ fontSize: 26 }}>{won(sum(common.map(amt)))}</span><span className="s">{common.length}건 · {bySite.filter((t) => t.n).length}개 사이트</span></div>
        <div className="kpi"><span className="l">직전 차수 대비</span><span className="v mono" style={{ fontSize: 26, color: diff > 0 ? '#9E1F17' : diff < 0 ? '#145C36' : undefined }}>{prev ? `${diff > 0 ? '+' : ''}${numFmt(diff)}원` : '—'}</span><span className="s">{prev ? `${prev.name} ${won(prevTotal)}${prevTotal ? ` · ${diff >= 0 ? '+' : ''}${((diff / prevTotal) * 100).toFixed(1)}%` : ''}` : '직전 차수 없음'}</span></div>
      </div>
      <div className="card pad row" style={{ gap: 24, padding: '14px 20px' }}>
        <span><b style={{ color: '#145C36' }}>주문 처리 {items.filter(done).length}건</b> · 확정 금액 <b className="mono">{won(sum(items.filter(done).map(amt)))}</b></span>
        <span><b style={{ color: '#3F2D8F' }}>견적 확인 중 {items.filter((i) => !done(i)).length}건</b> · 예상 금액 <b className="mono">{won(sum(items.filter((i) => !done(i)).map(amt)))}</b></span>
        <span className="muted">합계에서 뺀 것: 반려 · 취소 · 승인 전 품목</span>
      </div>
      <div className="grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(480px, 100%), 1fr))' }}>
        {(admin || me.scope.leadTeamIds.length > 0) && <Table title="팀별" sub="개인물품 · 팀장 승인분" rows={byTeam} color="#8B6F4E" head="팀" />}
        {(admin || me.scope.managerSiteIds.length + me.scope.headSiteIds.length > 0) && <Table title="사이트별" sub="공용물품 · 공용물품 관리자 승인분" rows={bySite} color="#001871" head="사이트 · 공용물품 관리자" />}
      </div>
      <section className="card clip">
        <div className="card-head"><div className="col" style={{ gap: 0 }}><h2>업체별</h2><span className="small muted">발주 기준</span></div></div>
        <div className="tbl-wrap"><table className="tbl" style={{ minWidth: 760 }}>
          <thead><tr><th>업체</th><th className="right">품목</th><th className="right">금액</th><th style={{ width: '28%' }}>비중</th><th>주문 처리</th>{admin && <th>발주 리스트</th>}</tr></thead>
          <tbody>{byVendor.map((v) => (
            <tr key={v.label}>
              <td className="bold">{v.label}</td><td className="num">{v.n}건</td><td className="num">{won(v.sum)}</td>
              <td><Bar pct={total ? (v.sum / total) * 100 : 0} color="#4A5063" /></td>
              <td style={{ color: v.done === v.n ? '#145C36' : '#3F2D8F', fontWeight: 600 }}>{v.done}/{v.n} · {v.done === v.n ? '발주 완료' : `${v.n - v.done}건 견적 확인 중`}</td>
              {admin && <td>{v.label !== '업체 미정' && <Link to={`/final?round=${roundId}&po=1`} className="small">엑셀 받기</Link>}</td>}
            </tr>
          ))}</tbody>
        </table></div>
        {!items.length && <div className="empty">{q.isLoading ? '불러오는 중…' : '이 차수에는 볼 수 있는 품목이 없습니다.'}</div>}
      </section>
      <p className="small muted" style={{ margin: 0 }}>
        <b>금액 기준</b> — 주문 처리한 품목은 최종 주문장에서 확정한 단가 × 수량, 아직 처리 전인 품목은 기준 금액(예상) × 수량으로 셉니다. 반려 · 취소된 품목은 뺍니다. 입고 때 수령 수량이 달라져도 이 요약은 주문 기준으로 남고, 실제 받은 수량은 입고 기록에서 봅니다.
        {' '}<b>볼 수 있는 사람</b> — 행정담당자와 사이트 관리자는 전체, 팀장은 자기 팀, 공용물품 관리자와 동장은 자기 사이트 줄만 보입니다.
      </p>
    </>
  );
}
