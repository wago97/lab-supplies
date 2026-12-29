import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAdminish } from '../../../server/src/domain/scope';
import { api } from '../api/client';
import { useSession } from '../lib/session';
import { useCurrentRound } from '../components/AppShell';
import { Kind, StatusChip } from '../components/Chips';
import { Icon } from '../components/Icons';
import { useItemDrawer } from '../components/ItemDrawer';
import { useToast } from '../components/Toast';
import { dateKo, mmdd, relTime } from '../lib/format';
import type { InboxRow, OrderItem } from '../../../server/src/types';
import { IN_PROGRESS } from '../../../server/src/domain/transitions';
import { TodoCard } from '../components/TodoCard';
import { exportList, ymd } from '../lib/xlsx';
import { STATUS } from '../lib/format';

const INBOX_CHIP: Record<string, OrderItem['status']> = {
  revise: 'revision_requested', forward: 'revision_requested', admin_revise: 'revision_requested', approve: 'quote_wait', reject: 'rejected',
  admin_reject: 'rejected', head_reject: 'rejected', head_edit: 'quoting', ordered: 'ordered', received: 'received', submit: 'pending', deadline_pending: 'pending',
};

/** 알림을 누르면 갈 곳: 처리할 화면(승인함 탭 · 최종 주문장 · 주문 요청 등), 품목 하나면 그 품목 상세 */
function inboxTarget(r: InboxRow, admin: boolean): { to?: string; drawer?: boolean; label: string } | null {
  // 이미 처리한 승인 요청 · 견적 확인 · 반송은 승인함 '처리 완료'로
  if (r.done && ['submit', 'quote_review', 'admin_revise'].includes(r.kind)) return { to: '/approvals?tab=done', label: '처리 완료 보기' };
  switch (r.kind) {
    case 'submit': return { to: '/approvals?tab=pending', label: '승인함으로' };
    case 'quote_review': return { to: '/approvals?tab=quote', label: '견적 확인으로' };
    case 'admin_revise': return { to: '/approvals?tab=bounced', label: '반송 건 보기' };
    case 'delegate': return { to: '/approvals', label: '승인함으로' };
    case 'quote_request': case 'quote_ok': return admin ? { to: '/final', label: '최종 주문장으로' } : null;
    case 'quote_reject': return admin ? { to: '/final', label: '최종 주문장으로' } : r.item_id ? { drawer: true, label: '품목 보기' } : { to: '/', label: '내 주문 보기' };
    case 'revise': case 'forward': return { to: r.item_id ? `/order?fix=${r.item_id}` : '/order', label: '수정하기' };
    case 'storage_request': return admin ? { to: '/storage-approve', label: '보관 신청 승인으로' } : null;
    case 'approve': case 'reject': case 'admin_reject': case 'head_edit': case 'head_reject': case 'ordered': case 'received':
      return r.item_id ? { drawer: true, label: '품목 보기' } : { to: '/', label: '내 주문 보기' };
    default: return null;
  }
}

export function InboxLine({ r }: { r: InboxRow }) {
  const st = INBOX_CHIP[r.kind];
  const { me } = useSession();
  const nav = useNavigate();
  const qc = useQueryClient();
  const openDrawer = useItemDrawer();
  const t = inboxTarget(r, isAdminish(me.scope));
  const go = () => {
    if (!t) return;
    if (!r.read) void api('inbox.markRead', { ids: [r.id] }).then(() => qc.invalidateQueries({ queryKey: ['inbox'] })).catch(() => {});
    if (t.drawer && r.item_id) openDrawer(r.item_id); else if (t.to) nav(t.to);
  };
  return (
    <div className={`list-row${t ? ' clickable' : ''}`} role={t ? 'button' : undefined} tabIndex={t ? 0 : undefined} title={t ? `누르면 ${t.label}` : undefined}
      onClick={go} onKeyDown={(e) => { if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(); } }} style={t ? { cursor: 'pointer' } : undefined}>
      {r.done ? <span className="chip" style={{ background: '#E8F4EC', color: '#1E5C35' }}>✓ 처리됨</span> : st ? <StatusChip status={st} /> : <span className="chip" style={{ background: '#E3E8F5', color: '#001871' }}>알림</span>}
      <div className="grow" style={{ minWidth: 0, opacity: r.done ? 0.7 : 1 }}>
        <div style={{ fontWeight: r.read || r.done ? 500 : 700 }}>{r.title}{r.done && <span className="small muted" style={{ fontWeight: 400 }}> · 이미 처리했습니다</span>}</div>
        <div className="small muted" style={{ whiteSpace: 'pre-wrap' }}>{r.body.split('\n').slice(0, 3).join('\n')} · {relTime(r.created_at)}</div>
      </div>
      {t && <span className="small bold nowrap" style={{ color: r.done ? '#5E6273' : '#001871' }}>{r.done ? '기록 보기' : t.label} →</span>}
    </div>
  );
}

export function progressText(it: OrderItem, name: (id: string) => string, teamName: (id: string) => string, siteName: (id: string) => string): string {
  switch (it.status) {
    case 'pending': return it.kind === 'personal' ? `${teamName(it.team_id)} 팀장 확인 중` : `${siteName(it.site_id)} 공용물품 관리자 · 동장 확인 중`;
    case 'revision_requested':
      return it.revision_to === 'approver' ? `행정담당자가 승인자에게 돌려보냄 · “${it.admin_return_reason}”` : `“${it.decision_reason}”`;
    case 'rejected': return `반려 · “${it.head_reason || it.admin_return_reason || it.decision_reason}”`;
    case 'quote_wait': return `승인 ${name(it.approver_id)} · 행정담당자 견적 대기`;
    case 'quoting': return `행정담당자 견적 비교 중${it.head_action === 'edit' ? ` · 동장이 수량 조정(${it.head_from_qty} → ${it.quantity})` : ''}`;
    case 'ordered': return `${it.vendor_name} · ${dateKo(it.ordered_at, false)} 주문${it.received_qty ? ` · ${it.received_qty}/${it.quantity} 수령` : ''}`;
    case 'received': return `${dateKo(it.received_at, false)} 수령 · ${name(it.receiver_id)}`;
    case 'cart': return '담아 둠 · 아직 승인 요청 전';
    default: return '';
  }
}

export function Home() {
  const { me, name, teamName, siteName } = useSession();
  const cur = useCurrentRound();
  const openDrawer = useItemDrawer();
  const toast = useToast();
  const [tab, setTabRaw] = useState<'round' | 'progress' | 'past'>('round');
  // 위 숫자 카드를 누르면 그 상태만 아래 표에 보여 준다
  type Kpi = 'pending' | 'revise' | 'progress' | 'received';
  const [kpi, setKpi] = useState<Kpi | null>(null);
  const tableRef = useRef<HTMLElement>(null);
  const setTab = (t: 'round' | 'progress' | 'past') => { setKpi(null); setTabRaw(t); };
  const pickKpi = (k: Kpi) => { setKpi(kpi === k ? null : k); setTimeout(() => tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0); };
  const items = useQuery({ queryKey: ['myItems'], queryFn: () => api<{ items: OrderItem[] }>('myItems') });
  const inbox = useQuery({ queryKey: ['inbox'], queryFn: () => api<{ items: InboxRow[]; unread: number }>('inbox') });
  const all = (items.data?.items || []).filter((i) => i.status !== 'cart');
  const cart = (items.data?.items || []).filter((i) => i.status === 'cart');
  const prev = me.rounds.filter((r) => r.deadline_at < (cur?.round.deadline_at || '9')).slice(-1)[0];
  const next = me.rounds.filter((r) => r.status === 'open' && cur && r.deadline_at > cur.round.deadline_at)[0];
  const month30 = new Date(Date.now() - 30 * 86400_000).toISOString();
  const KPI: Record<Kpi, { label: string; test: (i: OrderItem) => boolean }> = {
    pending: { label: '승인 대기', test: (i) => i.status === 'pending' },
    revise: { label: '수정 요청', test: (i) => i.status === 'revision_requested' && i.revision_to === 'requester' },
    progress: { label: '견적 · 주문 진행', test: (i) => ['quote_wait', 'quoting', 'ordered'].includes(i.status) || (i.status === 'revision_requested' && i.revision_to === 'approver') },
    received: { label: '입고 완료 (최근 30일)', test: (i) => i.status === 'received' && i.received_at >= month30.slice(0, 10) },
  };
  const counts = { pending: all.filter(KPI.pending.test).length, revise: all.filter(KPI.revise.test).length, progress: all.filter(KPI.progress.test).length, received: all.filter(KPI.received.test).length };
  const rows = useMemo(() => {
    const sorted = all.slice().sort((a, b) => (b.requested_at || '').localeCompare(a.requested_at || ''));
    if (kpi) return sorted.filter(KPI[kpi].test);
    // 이번 차수: 담아 두고 아직 승인 요청하지 않은 품목도 맨 위에 보여 준다
    if (tab === 'round') return [...cart.slice().sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')), ...sorted.filter((i) => cur && i.round_id === cur.round.id)];
    if (tab === 'progress') return sorted.filter((i) => IN_PROGRESS.includes(i.status));
    return sorted.filter((i) => !IN_PROGRESS.includes(i.status));
  }, [all, cart, tab, cur, kpi]); // eslint-disable-line

  return (
    <>
      <div className="page-head">
        <div>
          <h1>홈</h1>
          <p>내 주문 요청의 진행 상황과 이번 차수 마감을 확인합니다.</p>
        </div>
      </div>
      <TodoCard />
      <div className="grid2">
        <section className="hero">
          <div className="row small" style={{ color: '#C7CFEA' }}><span style={{ width: 8, height: 8, borderRadius: 4, background: '#C9B48A' }} />진행 중인 주문 차수</div>
          {cur ? (
            <>
              <div className="row" style={{ alignItems: 'baseline', gap: 14 }}>
                <span style={{ fontSize: 40, lineHeight: 1.1, fontWeight: 700 }}>{cur.round.name}</span>
                <span style={{ fontSize: 17, color: '#E6D9BC' }}>마감 {dateKo(cur.round.deadline_at)} · {cur.d === 0 ? '오늘 마감' : `${cur.d}일 남음`}</span>
              </div>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#D3DAF0' }}>
                마감 전까지 승인 요청한 품목이 이번 차수로 묶여 승인 → 최종 주문장으로 이동합니다. 마감 이후 요청은 {next ? next.name : '다음 차수'}(으)로 자동 배정됩니다.
              </p>
            </>
          ) : (
            <p style={{ margin: 0, color: '#D3DAF0' }}>지금 열린 주문 차수가 없습니다. 지금 승인 요청하면 ‘다음 차수(미정)’로 들어가고, 행정담당자가 차수를 열면 그 차수로 처리됩니다.</p>
          )}
          {prev && (
            <div className="row small" style={{ gap: 24, paddingTop: 16, borderTop: '1px solid #2A3F8C', color: '#C7CFEA' }}>
              <span>직전 차수 <b style={{ color: '#fff', fontWeight: 600 }}>{prev.name}</b> · {dateKo(prev.deadline_at, false)} 마감</span>
            </div>
          )}
        </section>
        <section className="card pad col" style={{ gap: 4 }}>
          <div className="row between" style={{ marginBottom: 8 }}><h2>알림</h2><Link to="/inbox" className="small">모두 보기</Link></div>
          {inbox.data?.items.slice(0, 3).map((r) => <InboxLine key={r.id} r={r} />)}
          {inbox.data && inbox.data.items.length === 0 && <div className="muted small" style={{ padding: '12px 0' }}>새 알림이 없습니다.</div>}
        </section>
      </div>
      <div className="grid4">
        <button className="kpi" aria-pressed={kpi === 'pending'} title="누르면 아래 표에 이 상태의 품목만 보여 줍니다" onClick={() => pickKpi('pending')}><span className="l" style={{ color: '#7A4D00' }}>승인 대기</span><span className="v">{counts.pending}</span><span className="s">팀장·공용물품 관리자 확인 중</span></button>
        <button className="kpi" style={{ borderColor: '#E2BFD9' }} aria-pressed={kpi === 'revise'} title="누르면 아래 표에 이 상태의 품목만 보여 줍니다" onClick={() => pickKpi('revise')}><span className="l" style={{ color: '#82206B' }}>수정 요청</span><span className="v">{counts.revise}</span><span className="s">수정 후 다시 요청해 주세요</span></button>
        <button className="kpi" aria-pressed={kpi === 'progress'} title="누르면 아래 표에 이 상태의 품목만 보여 줍니다" onClick={() => pickKpi('progress')}><span className="l" style={{ color: '#123C9C' }}>견적 · 주문 진행</span><span className="v">{counts.progress}</span><span className="s">최종 주문장에서 처리 중</span></button>
        <button className="kpi" aria-pressed={kpi === 'received'} title="누르면 아래 표에 이 상태의 품목만 보여 줍니다" onClick={() => pickKpi('received')}><span className="l" style={{ color: '#145C36' }}>입고 완료</span><span className="v">{counts.received}</span><span className="s">최근 30일</span></button>
      </div>
      <section className="card clip" ref={tableRef} style={{ scrollMarginTop: 16 }}>
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8, padding: '20px 24px 0' }}>
          <Link to="/inventory" className="btn outline sm" title="주문하기 전에 사이트 재고에 같은 품목이 있는지 먼저 확인하세요"><Icon name="box" />재고 먼저 확인</Link>
          {cart.length > 0 ? <Link to="/order" className="btn outline sm">담아 둔 품목 {cart.length}건 이어서 담기</Link> : <Link to="/order" className="btn outline sm">이전 주문 다시 담기</Link>}
          <Link to="/order" className="btn primary sm"><Icon name="add" />새 주문 요청</Link>
        </div>
        <div className="card-head">
          <div className="row" style={{ gap: 10 }}>
            <h2>내 주문 요청</h2>
            {kpi && <span className="row small" style={{ gap: 6, background: '#E7ECF7', color: '#001871', borderRadius: 999, padding: '4px 10px' }}><b>{KPI[kpi].label}</b>만 보는 중 · {rows.length}건<button className="link-btn small" onClick={() => setKpi(null)}>모두 보기</button></span>}
          </div>
          <div className="row">
            <div className="seg" role="tablist" aria-label="기간">
              {([['round', '이번 차수'], ['progress', '진행 중 전체'], ['past', '지난 주문']] as const).map(([k, l]) => (
                <button key={k} role="tab" aria-selected={!kpi && tab === k} onClick={() => setTab(k)}>{l}{k === 'round' && cart.length ? ` · 담아 둠 ${cart.length}` : ''}</button>
              ))}
            </div>
            <button className="btn outline sm" title="지금 고른 기간의 내 주문 요청을 엑셀 파일로 받습니다" disabled={!rows.length}
              onClick={() => exportList('my_orders', `내주문_${me.user.name}_${ymd()}.xlsx`, [{ name: '내 주문 요청', rows: [
                ['요청일', '품목', 'Cat#', 'Brand', '용량', '수량', '구분', '사이트/팀', '상태', '진행', '업체', '단가', '금액', '주문일', '수령일'],
                ...rows.map((it) => [it.requested_at.slice(0, 10), it.product_name, it.cat_no, it.brand, it.size, it.quantity, it.kind === 'common' ? '공용' : '개인',
                  it.kind === 'common' ? siteName(it.site_id) : teamName(it.team_id), STATUS[it.status].label, progressText(it, name, teamName, siteName),
                  it.vendor_name, it.unit_price, it.amount, it.ordered_at.slice(0, 10), it.received_at.slice(0, 10)]),
              ] }]).then((n) => toast(`내주문_${me.user.name}_${ymd()}.xlsx · ${n}줄을 받았습니다`))}>
              <Icon name="download" />엑셀로 받기
            </button>
          </div>
        </div>
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 980 }}>
            <thead><tr><th>요청일</th><th>품목</th><th>Cat#</th><th>용량</th><th className="right">수량</th><th>구분</th><th>상태</th><th>진행</th></tr></thead>
            <tbody>
              {rows.map((it) => (
                <tr key={it.id} className={it.status === 'revision_requested' && it.revision_to === 'requester' ? 'hl' : ''}>
                  <td className="muted nowrap">{it.status === 'cart' ? mmdd(it.created_at) : mmdd(it.requested_at)}</td>
                  <td className="name"><button className="link-btn" style={{ fontWeight: 500, textDecoration: 'none', color: '#141A2E', textAlign: 'left' }} onClick={() => openDrawer(it.id)}>{it.product_name}</button></td>
                  <td className="mono small">{it.cat_no || '—'}</td>
                  <td>{it.size || '—'}</td>
                  <td className="right">{it.quantity}</td>
                  <td><Kind kind={it.kind} suffix={it.kind === 'common' ? siteName(it.site_id) : teamName(it.team_id)} /></td>
                  <td><StatusChip status={it.status} /></td>
                  <td className={it.status === 'revision_requested' && it.revision_to === 'requester' ? '' : 'muted'}>
                    {it.status === 'cart'
                      ? <Link to="/order" className="bold">아직 승인 요청 전 · 주문 요청에서 승인 요청하기</Link>
                      : it.status === 'revision_requested' && it.revision_to === 'requester'
                      ? <Link to={`/order?fix=${it.id}`} className="bold">“{it.decision_reason}” · 수정하기</Link>
                      : progressText(it, name, teamName, siteName)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {items.isLoading && <div className="empty">불러오는 중…</div>}
          {items.data && rows.length === 0 && <div className="empty"><b>표시할 주문 요청이 없습니다</b>다른 탭을 보거나 새 주문 요청을 만들어 보세요.</div>}
        </div>
      </section>
    </>
  );
}
