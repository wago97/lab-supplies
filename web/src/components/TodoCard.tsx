import { Link } from 'react-router-dom';
import { useSession } from '../lib/session';
import { useTodo } from './AppShell';
import { Icon } from './Icons';
import { dateKo, mmdd } from '../lib/format';
import { isAdminish, hasApproval } from '../../../server/src/domain/scope';

const TONE = {
  magenta: { n: '#82206B', bg: '#FCF6FA', bd: '#E2BFD9' },
  brown: { n: '#6B5233', bg: '#FDF9EF', bd: '#E6D9BC' },
  red: { n: '#9E1F17', bg: '#FDF3F1', bd: '#F0C4BE' },
  amber: { n: '#7A4D00', bg: '#FFF8E6', bd: '#EBCF8F' },
  navy: { n: '#001871', bg: '#F4F6FC', bd: '#B4C0E0' },
};

/** 홈 맨 위 '할 일' — 지금 처리할 것만, 건수 0인 줄은 숨김 */
export function TodoCard() {
  const { me } = useSession();
  const t = useTodo().data;
  if (!t) return null;
  const s = me.scope;
  const rows: { n: number | string; tone: keyof typeof TONE; title: string; sub: string; to: string }[] = [];
  if (t.revise) rows.push({ n: t.revise, tone: 'magenta', title: '수정 요청 받은 품목', sub: `${t.reviseReason ? `“${t.reviseReason}” · ` : ''}고쳐서 다시 요청`, to: '/order' });
  if (t.cart) rows.push({ n: t.cart, tone: 'brown', title: '담아 둔 품목', sub: `아직 승인 요청을 보내지 않았습니다${t.roundDeadline ? ` · 마감 ${dateKo(t.roundDeadline, false)}` : ''}`, to: '/order' });
  const sr = t.storageRejected.cell + t.storageRejected.ecoli;
  if (sr) rows.push({ n: sr, tone: 'red', title: '반려된 보관 신청', sub: `Cell ${t.storageRejected.cell} · E.coli stock ${t.storageRejected.ecoli} · 사유 확인 후 다시 신청`, to: t.storageRejected.cell ? '/cell?tab=mine' : '/ecoli?tab=mine' });
  if (hasApproval(s) && t.approvals) rows.push({ n: t.approvals, tone: 'amber', title: '승인 대기', sub: [t.approvalsBounced ? `반송 ${t.approvalsBounced}건 포함` : '', t.approvalsQuote ? `견적 확인 ${t.approvalsQuote}건 포함` : '', t.approvalsVia ? `대리 승인 ${t.approvalsVia}건` : '', t.approvalsOldest ? `가장 오래된 신청 ${mmdd(t.approvalsOldest)}` : ''].filter(Boolean).join(' · '), to: '/approvals' });
  if (isAdminish(s) && t.finalQueue) rows.push({ n: t.finalQueue, tone: 'amber', title: '견적 · 주문 처리 대기', sub: t.finalNoQuote ? `견적이 비어 있는 품목 ${t.finalNoQuote}건` : '업체 확정 · 주문 처리', to: '/final' });
  if (isAdminish(s) && t.storageApprovals) rows.push({ n: t.storageApprovals, tone: 'navy', title: '보관 신청 승인', sub: `Cell ${t.storageApprovalsCell} · E.coli stock ${t.storageApprovals - t.storageApprovalsCell}`, to: '/storage-approve' });
  if ((hasApproval(s) || isAdminish(s) || s.workSiteId) && t.receiving) rows.push({ n: t.receiving, tone: 'navy', title: '입고 대기', sub: t.receivingDelayed ? `그중 ${t.receivingDelayed}건은 예상 입고일이 지났습니다` : '물품이 도착하면 수령 처리', to: '/receiving' });
  if (isAdminish(s) && t.delayedAll) rows.push({ n: t.delayedAll, tone: 'red', title: '입고 지연', sub: '예상 입고일이 지난 품목 · 업체에 확인', to: '/receiving?delayed=1' });
  if (t.inventoryNeed) rows.push({ n: t.inventoryNeed, tone: 'red', title: '주문이 필요한 재고', sub: `재고 소진 또는 거의 떨어짐${t.inventoryNeedOnOrder ? ` · ${t.inventoryNeedOnOrder}건은 주문 중` : ''}`, to: '/inventory?need=1' });
  if (isAdminish(s) && t.prevRound) rows.push({ n: '요약', tone: 'brown', title: `${t.prevRound.name} 마감 요약 보기`, sub: '팀별 · 사이트별 · 업체별 금액 합계', to: `/summary?round=${t.prevRound.id}` });
  return (
    <section className="card pad col" style={{ gap: 12, borderColor: '#C9B48A' }}>
      <div className="row between">
        <h2>할 일 <span className="small muted" style={{ fontWeight: 400 }}>{rows.length ? `지금 내가 처리할 것 ${rows.length}가지` : ''}</span></h2>
        <span className="small muted">누르면 그 목록으로 바로 갑니다. 처리하면 여기서 사라집니다.</span>
      </div>
      {rows.length === 0 ? (
        <div className="muted">지금 처리할 것이 없습니다.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: 10 }}>
          {rows.map((r) => (
            <Link key={r.title} to={r.to} className="todo-tile" style={{ background: TONE[r.tone].bg, borderColor: TONE[r.tone].bd }}>
              <span className="n" style={{ background: TONE[r.tone].n, fontSize: typeof r.n === 'string' ? 13 : 18 }}>{r.n}</span>
              <span className="t"><b style={{ fontWeight: 600 }}>{r.title}</b><span className="s">{r.sub}</span></span>
              <Icon name="chev" />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
