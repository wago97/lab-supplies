import { BudgetLine } from '../components/TeamMonth';
import { RoundSelect } from '../components/RoundSelect';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { Kind, SourceChip, StatusChip, Tag } from '../components/Chips';
import { useItemDrawer } from '../components/ItemDrawer';
import { initial, mmdd, SOURCE, sum, won } from '../lib/format';
import type { OrderItem, RefSource } from '../../../server/src/types';
import { approvalRole } from '../../../server/src/domain/routing';
import { DelegationBox, PickApprove } from '../components/ApprovalExtras';

type ScopeKey = string; // lead:<team> | mgr:<site> | head:<site>
type Tab = 'pending' | 'quote' | 'bounced' | 'sent' | 'done';

export function Approvals() {
  const { me, name, siteName, teamName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const openDrawer = useItemDrawer();
  const q = useQuery({ queryKey: ['approvals'], queryFn: () => api<{ items: OrderItem[]; stock: Record<string, number> }>('approvalsList') });
  const stock = q.data?.stock || {};
  const s = me.scope;
  const via = (k: string) => (s.via[k] ? `대리 · ${name(s.via[k])} · ` : '');
  const scopes: { key: ScopeKey; label: string }[] = [
    ...s.leadTeamIds.map((t) => ({ key: `lead:${t}`, label: `${via(`lead:${t}`)}팀장 · ${teamName(t)}` })),
    ...s.managerSiteIds.map((x) => ({ key: `mgr:${x}`, label: `${via(`mgr:${x}`)}공용물품 관리자 · ${siteName(x)}` })),
    ...s.headSiteIds.filter((x) => !s.managerSiteIds.includes(x)).map((x) => ({ key: `head:${x}`, label: `${via(`head:${x}`)}동장 · ${siteName(x)}` })),
  ];
  const [pick, setPick] = useState<OrderItem[] | null>(null);
  const [scope, setScope] = useState<ScopeKey>(scopes[0]?.key || '');
  const [params] = useSearchParams();
  const urlTab = params.get('tab') as Tab | null;
  const [tab, setTab] = useState<Tab>(urlTab && ['pending', 'quote', 'bounced', 'sent', 'done'].includes(urlTab) ? urlTab : 'pending');
  useEffect(() => { if (urlTab && ['pending', 'quote', 'bounced', 'sent', 'done'].includes(urlTab)) setTab(urlTab); }, [urlTab]);
  const [round, setRound] = useState('');
  const [search, setSearch] = useState('');
  const [who, setWho] = useState<string[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [qty, setQty] = useState<Record<string, string>>({});
  const [price, setPrice] = useState<Record<string, string>>({});
  const [headQty, setHeadQty] = useState<Record<string, string>>({});
  const [qrQty, setQrQty] = useState<Record<string, string>>({});
  const [qrSel, setQrSel] = useState<Set<string>>(new Set());

  const [kindKey, id] = scope.split(':');
  const inScope = (it: OrderItem) =>
    kindKey === 'lead' ? it.kind === 'personal' && it.team_id === id : it.kind === 'common' && it.site_id === id;
  const all = (q.data?.items || []).filter(inScope).filter((it) => !round || it.round_id === round);
  const bounced = all.filter((it) => it.status === 'revision_requested' && it.revision_to === 'approver');
  const pendingAll = all.filter((it) => it.status === 'pending');
  const sent = all.filter((it) => it.status === 'revision_requested' && it.revision_to === 'requester');
  // 견적 확인: 행정이 견적가를 보내 다시 확인을 요청한 품목
  const qr = all.filter((it) => it.qr_state === 'requested' && (it.status === 'quote_wait' || it.status === 'quoting'));
  const qrQ = (it: OrderItem) => { const v = Number(qrQty[it.id] ?? it.quantity); return Number.isFinite(v) && v > 0 ? v : it.quantity; };
  const qrAmt = (it: OrderItem) => (it.unit_price ?? 0) * qrQ(it);
  const qrDelta = sum(qr.map((it) => (it.unit_price ?? 0) * (qrQ(it) - it.quantity)));
  const qrPicked = qr.filter((it) => qrSel.has(it.id));
  const qrWanted = all.filter((it) => it.qr_state === 'wanted' && (it.status === 'quote_wait' || it.status === 'quoting'));
  const done = all.filter((it) => !['pending', 'revision_requested', 'cart'].includes(it.status) && it.approver_id);
  // 동장: 팀장이 승인한 개인물품 중 내 사이트로 배송되는 견적 단계 품목
  const headSite = kindKey === 'head' || kindKey === 'mgr' ? (s.headSiteIds.includes(id) ? id : '') : '';
  const headItems = headSite ? (q.data?.items || []).filter((it) => it.site_id === headSite && it.kind === 'personal' && (it.status === 'quote_wait' || it.status === 'quoting')) : [];

  const people = useMemo(() => {
    const m = new Map<string, number>();
    pendingAll.forEach((it) => m.set(it.requester_id, (m.get(it.requester_id) || 0) + 1));
    return Array.from(m.entries());
  }, [pendingAll]);
  const term = search.trim().toLowerCase();
  const match = (it: OrderItem) =>
    (!who.length || who.includes(it.requester_id)) &&
    (!term || `${it.product_name} ${it.cat_no} ${name(it.requester_id)}`.toLowerCase().includes(term));
  const pending = pendingAll.filter(match);
  const list = tab === 'pending' ? pending : tab === 'sent' ? sent.filter(match) : tab === 'done' ? done.filter(match) : [];

  const effQty = (it: OrderItem) => Number(qty[it.id] ?? it.quantity) || it.quantity;
  const effPrice = (it: OrderItem) => (it.ref_price ?? (price[it.id] ? Number(price[it.id]) : null));
  const amount = (it: OrderItem) => { const p = effPrice(it); return p === null ? null : p * effQty(it); };
  const selected = pending.filter((it) => sel.has(it.id));
  const toggle = (iid: string) => setSel((x) => { const n = new Set(x); n.has(iid) ? n.delete(iid) : n.add(iid); return n; });
  const roleText = kindKey === 'lead' ? '팀장' : kindKey === 'mgr' ? '공용물품 관리자' : '동장';

  const line = (it: OrderItem) => {
    const changed = effQty(it) !== it.quantity ? ` · 수량 ${it.quantity} → ${effQty(it)}` : ` · 수량 ${it.quantity}`;
    const self = it.requester_id === me.user.id ? ' · 본인 신청' : '';
    const p = effPrice(it);
    return `${it.product_name} — ${name(it.requester_id)}${self}${changed} · ${p === null ? '금액 미정' : `${won(p * effQty(it))} (${SOURCE[(it.ref_price !== null ? it.ref_source : price[it.id] ? 'approver' : 'none') as RefSource].label})`}`;
  };
  const approveLines = (xs: OrderItem[]) => xs.map((it) => ({ id: it.id, quantity: qty[it.id] ? effQty(it) : undefined, approver_price: it.ref_price === null && price[it.id] ? Number(price[it.id]) : undefined }));

  const approve = (xs: OrderItem[]) =>
    confirm({
      title: xs.length > 1 ? `${xs.length}건을 승인할까요?` : '이 품목을 승인할까요?',
      wide: xs.length > 5,
      lines: [...xs.map(line), `승인하면 행정담당자가 업체 견적을 받습니다(최종 주문장 · 견적 대기). 합계 ${won(sum(xs.map(amount)))}`],
      modes: [
        { value: 'go', label: '승인 · 견적 받으면 바로 주문', desc: '행정이 가장 싼 견적으로 주문합니다.' },
        { value: 'review', label: '승인 · 견적 받은 뒤 내가 다시 확인', desc: '행정이 견적을 받으면 내 승인함 ‘견적 확인’에 올라옵니다. 견적가를 보고 승인 · 수량 조정 · 반려한 뒤에 주문됩니다.' },
      ],
      email: { event: 'approve', preview: { event: 'approve', ids: xs.map((x) => x.id) }, to: `신청자 ${Array.from(new Set(xs.map((x) => name(x.requester_id)))).join(' · ')}` },
      check: { label: '행정담당자에게 이메일로도 견적 요청 보내기', desc: '승인한 품목이 행정담당자 홈 알림에는 늘 올라갑니다. 체크하면 같은 내용을 행정담당자 메일로 한 통에 모아 보냅니다.' },
      run: (r) => act('approval.approve', { lines: approveLines(xs), quote_review: r.mode === 'review', email: r.email, email_officer: r.check }, r.mode === 'review' ? `${xs.length}건 승인했습니다 · 견적을 받으면 다시 확인합니다` : `${xs.length}건 승인했습니다`).then(() => setSel(new Set())),
    });

  const reviseOrReject = (xs: OrderItem[], forward = false) =>
    confirm({
      title: xs.length > 1 ? `고른 ${xs.length}건 일괄 반려 · 수정 요청` : forward ? '신청자에게 수정을 요청할까요?' : '수정 요청 · 반려',
      wide: xs.length > 5,
      lines: xs.map((it) => `${it.product_name} — 신청자 ${name(it.requester_id)}${it.requester_id === me.user.id ? ' (본인 신청)' : ''}`),
      modes: forward ? undefined : [
        { value: 'revise', label: '수정 요청', desc: '사유와 함께 신청자에게 돌려보냅니다. 수정 후 다시 요청할 수 있어요.' },
        { value: 'reject', label: '반려', desc: '사유를 남기고 이 요청을 종료합니다.', danger: true },
      ],
      reason: { label: xs.length > 1 ? '사유 · 고른 품목의 신청자 모두에게 같은 사유가 전달됩니다' : '사유', required: true, initial: forward ? xs[0].admin_return_reason : '', quick: 'order_approval', placeholder: '예: 재고가 있습니다. 먼저 재고를 쓰고 다음 차수에 요청해 주세요.' },
      email: { event: 'revise', preview: { event: 'revise', ids: xs.map((x) => x.id) } },
      run: (r) => {
        const action = forward || r.mode === 'revise' ? 'approval.revise' : 'approval.reject';
        return act(action, { ids: xs.map((x) => x.id), reason: r.reason, email: r.email }, action === 'approval.revise' ? '수정 요청을 보냈습니다' : '반려했습니다').then(() => setSel(new Set()));
      },
    });

  const rejectBounced = (it: OrderItem) =>
    confirm({
      title: '이 품목을 반려할까요?',
      lines: [it.product_name, `신청자 ${name(it.requester_id)}`, `행정담당자 사유: ${it.admin_return_reason}`, '이번 주문에서 제외되고 신청자에게 알립니다.'],
      irreversible: true,
      reason: { label: '반려 사유', required: true, initial: it.admin_return_reason, quick: 'order_approval' },
      email: { event: 'reject', preview: { event: 'reject', ids: [it.id] } },
      run: (r) => act('approval.reject', { ids: [it.id], reason: r.reason, email: r.email }, '반려했습니다'),
    });

  const headSave = (it: OrderItem) => {
    const nq = Number(headQty[it.id] ?? it.quantity);
    confirm({
      title: '동장 수정을 저장할까요?',
      lines: [it.product_name, `수량 ${it.quantity} → ${nq}`, `신청 ${name(it.requester_id)} · 승인한 팀장 ${name(it.approver_id)}`, '최종 주문장에 “동장이 수량 조정”으로 표시됩니다.'],
      reason: { label: '사유 · 선택', placeholder: '예: 같은 컬럼이 Cold Room에 남아 있습니다', quick: 'order_approval' },
      email: { event: 'head_change', preview: { event: 'head_edit', ids: [it.id] } },
      run: (r) => act('head.edit', { id: it.id, quantity: nq, reason: r.reason, email: r.email }, '수정을 저장했습니다'),
    });
  };
  const headReject = (it: OrderItem) =>
    confirm({
      title: '이 품목을 반려할까요?',
      lines: [it.product_name, `신청 ${name(it.requester_id)} · 승인한 팀장 ${name(it.approver_id)}`, '이번 주문에서 제외되고 신청자 · 팀장에게 알립니다.'],
      irreversible: true,
      reason: { label: '반려 사유', required: true, quick: 'order_approval' },
      email: { event: 'head_change', preview: { event: 'head_reject', ids: [it.id] } },
      run: (r) => act('head.reject', { id: it.id, reason: r.reason, email: r.email }, '반려했습니다'),
    });

  const qrLine = (it: OrderItem) => `${it.product_name} — ${name(it.requester_id)} · ${it.vendor_name || '업체 미정'} ${won(it.unit_price)} × ${qrQ(it)}${qrQ(it) !== it.quantity ? ` (수량 ${it.quantity} → ${qrQ(it)})` : ''} = ${won(qrAmt(it))}`;
  const quoteApprove = (xs: OrderItem[]) => confirm({
    title: xs.length > 1 ? `견적 ${xs.length}건을 승인할까요?` : '이 견적으로 주문해도 될까요?',
    wide: xs.length > 5,
    lines: [...xs.map(qrLine), `합계 ${won(sum(xs.map(qrAmt)))} · 승인하면 행정담당자가 이 수량 · 금액으로 주문합니다.`],
    email: { event: 'quote_review', preview: { event: 'quote_ok', ids: xs.map((x) => x.id) } },
    run: (r) => act('approval.quoteApprove', { lines: xs.map((it) => ({ id: it.id, quantity: qrQ(it) !== it.quantity ? qrQ(it) : undefined })), email: r.email }, `견적 ${xs.length}건을 승인했습니다`).then(() => { setQrSel(new Set()); setQrQty({}); }),
  });
  const quoteReject = (xs: OrderItem[]) => confirm({
    title: xs.length > 1 ? `견적 ${xs.length}건을 반려할까요?` : '이 견적을 보고 반려할까요?',
    wide: xs.length > 5,
    lines: [...xs.map(qrLine), '이번 주문에서 빠지고 신청자와 행정담당자에게 알립니다.'],
    irreversible: true,
    reason: { label: '반려 사유', required: true, quick: 'order_approval', placeholder: '예: 견적가가 너무 높습니다. 다음 차수에 다시 요청해 주세요.' },
    email: { event: 'quote_review', preview: { event: 'quote_reject', ids: xs.map((x) => x.id) } },
    run: (r) => act('approval.quoteReject', { ids: xs.map((x) => x.id), reason: r.reason, email: r.email }, '반려했습니다').then(() => setQrSel(new Set())),
  });

  if (!scopes.length) return <div className="empty"><b>승인 범위가 없습니다</b>팀장 · 공용물품 관리자 · 동장으로 지정되면 이 화면을 쓸 수 있습니다.</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>승인함</h1>
          <p>
            {kindKey === 'lead' ? `${teamName(id)} 팀원이 요청한 개인물품을 승인합니다.` : `${siteName(id)}로 모이는 공용물품을 승인합니다. 공용물품 관리자와 동장 중 먼저 처리한 사람이 기록됩니다.`}
            {' '}수량을 고쳐서 승인할 수 있고, 신청 수량은 그대로 남습니다. <b>승인하면 행정담당자가 업체 견적을 받습니다.</b> 견적가를 보고 다시 정하고 싶으면 승인할 때 ‘견적 받은 뒤 내가 다시 확인’을 고르세요.
          </p>
        </div>
        {scopes.length > 1 && (
          <label className="field" style={{ minWidth: 240 }}>
            <span className="lbl">겸직 · 보는 범위</span>
            <select className="select" value={scope} onChange={(e) => { setScope(e.target.value); setSel(new Set()); }}>
              {scopes.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
          </label>
        )}
      </div>

      <DelegationBox />
      {pick && <PickApprove items={pick} amount={amount} effQty={effQty} name={name} selfId={me.user.id}
        onClose={() => setPick(null)}
        onApprove={(xs, email, review, officer) => act('approval.approve', { lines: approveLines(xs), quote_review: !!review, email, email_officer: !!officer }, review ? `${xs.length}건 승인했습니다 · 견적을 받으면 다시 확인합니다` : `${xs.length}건 승인했습니다`).then(() => { setSel(new Set()); setPick(null); })} />}

      <div className="row between">
        <div className="seg" role="tablist">
          {([['pending', `승인 대기 ${pendingAll.length}`], ['quote', `견적 확인 ${qr.length}`], ['bounced', `반송 ${bounced.length}`], ['sent', '수정 요청 보냄'], ['done', '처리 완료']] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        <label className="row small"><span className="muted">차수</span>
          <RoundSelect className="select sm" style={{ width: 'auto' }} label="차수" value={round} onChange={setRound} extra={{ top: [{ value: '', label: '전체' }] }} />
        </label>
      </div>

      {/* 이번 달 금액: 팀장은 그 팀, 공용물품 관리자 · 동장은 그 사이트 (승인 대기 포함) */}
      {scope.startsWith('lead:') && <BudgetLine kind="team" id={scope.slice(5)} extra={tab === 'quote' ? qrDelta : 0} extraLabel="수량 조정" />}
      {(scope.startsWith('mgr:') || scope.startsWith('head:')) && <BudgetLine kind="site" id={scope.split(':')[1]} extra={tab === 'quote' ? qrDelta : 0} extraLabel="수량 조정" />}
      {tab === 'pending' && qr.length > 0 && (
        <div className="note row between" style={{ background: '#FFF8E6', borderColor: '#F1D9A6' }}>
          <span>행정담당자가 견적 금액 확인을 요청한 품목이 <b>{qr.length}건</b> 있습니다.</span>
          <button className="btn outline sm" onClick={() => setTab('quote')}>견적 확인으로 가기</button>
        </div>
      )}
      {tab === 'quote' && (
        <section className="card clip">
          <div className="card-head">
            <div className="col" style={{ gap: 2 }}>
              <h2>견적 확인</h2>
              <span className="small muted">행정담당자가 받은 견적입니다. 견적가를 보고 그대로 승인하거나, 수량을 고쳐 승인하거나, 반려할 수 있습니다. 위 금액 줄에 이번 달 팀 합계와 예산이 보입니다.</span>
            </div>
            <div className="row">
              <label className="check"><input type="checkbox" checked={qr.length > 0 && qrPicked.length === qr.length} onChange={(e) => setQrSel(e.target.checked ? new Set(qr.map((x) => x.id)) : new Set())} />모두 선택</label>
              <button className="btn primary sm" disabled={!qrPicked.length} onClick={() => quoteApprove(qrPicked)}>선택 항목 승인</button>
              <button className="btn danger-outline sm" disabled={!qrPicked.length} onClick={() => quoteReject(qrPicked)}>선택 항목 반려</button>
            </div>
          </div>
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 1080 }}>
              <thead><tr><th style={{ width: 40 }}></th><th>품목</th><th>신청자</th><th>견적 업체 · 납기</th><th className="right">기준 단가 → 견적 단가</th><th className="right">수량</th><th className="right">견적 금액</th><th>처리</th></tr></thead>
              <tbody>
                {qr.map((it) => {
                  const diff = it.ref_price && it.unit_price !== null ? Math.round(((it.unit_price - it.ref_price) / it.ref_price) * 100) : null;
                  return (
                    <tr key={it.id} className={qrSel.has(it.id) ? 'sel' : ''}>
                      <td><input type="checkbox" aria-label={`${it.product_name} 선택`} checked={qrSel.has(it.id)} onChange={() => setQrSel((x) => { const n = new Set(x); n.has(it.id) ? n.delete(it.id) : n.add(it.id); return n; })} style={{ width: 18, height: 18 }} /></td>
                      <td style={{ maxWidth: 320 }}>
                        <Kind kind={it.kind} suffix={it.kind === 'common' ? siteName(it.site_id) : teamName(it.team_id)} />
                        <div className="name"><button className="link-btn" style={{ color: '#141A2E', textDecoration: 'none', fontWeight: 600, textAlign: 'left' }} onClick={() => openDrawer(it.id)}>{it.product_name}</button></div>
                        <div className="sub"><span className="mono">{it.cat_no || 'Cat# 없음'}</span> · {[it.brand, it.size].filter(Boolean).join(' · ')}</div>
                        {it.qr_note && <div className="sub" style={{ color: '#7A4D00' }}>행정: “{it.qr_note}”</div>}
                      </td>
                      <td>{name(it.requester_id)}<div className="sub">{mmdd(it.requested_at)} 신청</div></td>
                      <td><b>{it.vendor_name || '업체 미정'}</b>{it.lead_time && <div className="sub">납기 {it.lead_time}</div>}</td>
                      <td className="right"><span className="muted mono">{it.ref_price !== null ? won(it.ref_price) : '—'}</span> → <b className="mono">{won(it.unit_price)}</b>
                        {diff !== null && diff !== 0 && <div className="sub" style={{ color: diff > 0 ? '#B42318' : '#2E7D4F' }}>{diff > 0 ? `${diff}% 비쌈` : `${-diff}% 쌈`}</div>}</td>
                      <td className="right"><input className="input sm num" style={{ width: 76 }} type="number" min={1} aria-label="수량" value={qrQty[it.id] ?? it.quantity} onChange={(e) => setQrQty({ ...qrQty, [it.id]: e.target.value })} />
                        {qrQ(it) !== it.quantity && <div className="sub">요청 {it.quantity}</div>}</td>
                      <td className="num bold">{won(qrAmt(it))}</td>
                      <td className="nowrap"><div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <button className="btn primary sm" onClick={() => quoteApprove([it])}>{qrQ(it) !== it.quantity ? '수량 고쳐 승인' : '승인'}</button>
                        <button className="btn danger-outline sm" onClick={() => quoteReject([it])}>반려</button>
                      </div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {qrWanted.length > 0 && <div className="note" style={{ margin: 12 }}>견적을 받는 중인 품목 <b>{qrWanted.length}건</b>: {qrWanted.map((it) => it.product_name).join(', ')} — 행정담당자가 견적을 받으면 여기에 올라옵니다.</div>}
            {q.data && qr.length === 0 && <div className="empty"><b>견적 확인을 기다리는 품목이 없습니다</b>행정담당자가 견적 확인을 요청하면 여기에 보입니다.</div>}
            {qr.length > 0 && <div className="row between" style={{ padding: '12px 16px' }}><span className="small muted">견적 합계</span><b className="mono">{won(sum(qr.map(qrAmt)))}</b></div>}
          </div>
        </section>
      )}
      {(tab === 'bounced' || (tab === 'pending' && bounced.length > 0)) && bounced.length > 0 && (
        <section className="card pad col" style={{ gap: 14, borderColor: '#E2BFD9' }}>
          <div className="row"><StatusChip status="revision_requested" /><b>행정담당자가 돌려보낸 품목 {bounced.length}건</b></div>
          <span className="small muted">최종 주문장에서 돌아왔습니다. 고쳐서 다시 승인하거나, 신청자에게 수정을 요청하거나, 반려할 수 있습니다.</span>
          {bounced.map((it) => (
            <div key={it.id} className="note col" style={{ gap: 8, color: '#141A2E' }}>
              <div className="row between">
                <div className="col" style={{ gap: 0 }}>
                  <b>{it.product_name}</b>
                  <span className="small muted"><span className="mono">{it.cat_no}</span> · {it.size} · 신청자 {name(it.requester_id)} · {mmdd(it.requested_at)} 신청</span>
                </div>
                <label className="row small">수량 <input className="input sm num" style={{ width: 80 }} type="number" min={1} value={qty[it.id] ?? it.quantity} onChange={(e) => setQty({ ...qty, [it.id]: e.target.value })} /></label>
              </div>
              <div className="small"><b>행정담당자 사유 · {mmdd(it.admin_returned_at)}</b> “{it.admin_return_reason}”</div>
              <div className="row">
                <button className="btn primary sm" onClick={() => approve([it])}>수정해서 다시 승인</button>
                <button className="btn outline sm" onClick={() => reviseOrReject([it], true)}>신청자에게 수정 요청</button>
                <button className="btn danger-outline sm" onClick={() => rejectBounced(it)}>반려</button>
              </div>
            </div>
          ))}
        </section>
      )}

      {tab !== 'bounced' && tab !== 'quote' && (
        <>
          <div className="card pad col" style={{ gap: 14 }}>
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <label className="field grow" style={{ maxWidth: 420 }}><span className="lbl">품목 또는 신청자 검색</span><input className="input" placeholder="품목명 · Cat# · 신청자 이름" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
              {tab === 'pending' && (
                <div className="row" style={{ gap: 24, marginLeft: 'auto' }}>
                  <div className="col" style={{ gap: 0 }}><span className="small muted">{who.length === 1 && !search ? `${name(who[0])} 신청분 예상 합계` : who.length || search ? '검색 결과 예상 합계' : '승인 대기 예상 합계'}</span><b className="mono" style={{ fontSize: 18 }}>{won(sum(pending.map(amount)))}</b>{pending.some((i) => effPrice(i) === null) && <span className="small muted">금액 미정 {pending.filter((i) => effPrice(i) === null).length}건 제외</span>}</div>
                  <div className="col" style={{ gap: 0 }}><span className="small muted">선택한 품목 합계</span><b className="mono" style={{ fontSize: 18, color: '#001871' }}>{won(sum(selected.map(amount)))}</b><span className="small muted">{selected.length}건 선택</span></div>
                </div>
              )}
            </div>
            {tab === 'pending' && people.length > 0 && (
              <div className="pills" aria-label="신청자">
                {people.map(([uid, n]) => (
                  <button key={uid} className="pill" aria-pressed={who.includes(uid)} onClick={() => setWho((w) => (w.includes(uid) ? w.filter((x) => x !== uid) : [...w, uid]))}>{name(uid)}<span className="n">{n}</span></button>
                ))}
                {(who.length > 0 || search) && <button className="link-btn small" onClick={() => { setWho([]); setSearch(''); }}>필터 지우기</button>}
              </div>
            )}
          </div>

          <section className="card clip">
            {tab === 'pending' && (
              <div className="card-head">
                <span className="row"><label className="check"><input type="checkbox" checked={pending.length > 0 && selected.length === pending.length} onChange={(e) => setSel(e.target.checked ? new Set(pending.map((x) => x.id)) : new Set())} />모두 선택</label>
                  <b style={{ color: '#001871' }}>{selected.length ? `${selected.length}개 선택${selected.some((i) => effPrice(i) === null) ? ` · 금액 미정 ${selected.filter((i) => effPrice(i) === null).length}건 제외` : ''}` : '선택한 품목 없음'}</b>
                  {pending.length !== pendingAll.length && <span className="small muted">{pendingAll.length}건 중 {pending.length}건 표시</span>}</span>
                <div className="row">
                  <button className="btn primary sm" disabled={!selected.length} onClick={() => setPick(selected)}>선택 항목 일괄 승인</button>
                  <button className="btn danger-outline sm" disabled={!selected.length} onClick={() => reviseOrReject(selected)}>선택 항목 일괄 반려</button>
                </div>
              </div>
            )}
            <div className="tbl-wrap">
              <table className="tbl" style={{ minWidth: 1080 }}>
                <thead><tr>{tab === 'pending' && <th style={{ width: 40 }}></th>}<th>품목</th><th>신청자</th><th className="right">수량</th><th>단가 (기준 금액)</th><th className="right">예상 금액</th><th>확인</th><th>{tab === 'pending' ? '처리' : '상태'}</th></tr></thead>
                <tbody>
                  {list.map((it) => {
                    const st = it.cat_no_norm ? stock[`${it.site_id}|${it.cat_no_norm}`] || 0 : 0;
                    const self = it.requester_id === me.user.id;
                    return (
                      <tr key={it.id} className={sel.has(it.id) ? 'sel' : ''}>
                        {tab === 'pending' && <td><input type="checkbox" aria-label={`${it.product_name} 선택`} checked={sel.has(it.id)} onChange={() => toggle(it.id)} style={{ width: 18, height: 18 }} /></td>}
                        <td style={{ maxWidth: 340 }}>
                          <Kind kind={it.kind} suffix={it.kind === 'common' ? siteName(it.site_id) : teamName(it.team_id)} />
                          <div className="name"><button className="link-btn" style={{ color: '#141A2E', textDecoration: 'none', fontWeight: 600, textAlign: 'left' }} onClick={() => openDrawer(it.id)}>{it.product_name}</button></div>
                          <div className="sub"><span className="mono">{it.cat_no || 'Cat# 없음'}</span> · {[it.brand, it.size, it.product_group].filter(Boolean).join(' · ')}</div>
                          {it.exp_name && <div className="sub">실험명: {it.exp_name}</div>}
                          {it.exp_purpose && <div className="sub">실험 목적: {it.exp_purpose}</div>}
                          {it.note && <div className="sub">비고: {it.note}</div>}
                        </td>
                        <td>
                          <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><span className="avatar" style={{ width: 28, height: 28, fontSize: 12 }}>{initial(name(it.requester_id))}</span><span>{name(it.requester_id)}</span></div>
                          <div className="sub">{mmdd(it.requested_at)} 신청</div>
                          {self && <Tag bg="#E3E8F5" fg="#001871">본인 신청</Tag>}
                        </td>
                        <td className="right">
                          {tab === 'pending' ? (
                            <input className="input sm num" style={{ width: 76 }} type="number" min={1} aria-label="승인 수량" value={qty[it.id] ?? it.quantity} onChange={(e) => setQty({ ...qty, [it.id]: e.target.value })} />
                          ) : it.quantity}
                          {it.requested_quantity !== effQty(it) && <div className="sub">신청 {it.requested_quantity}</div>}
                        </td>
                        <td>
                          {it.ref_price !== null ? (
                            <div className="col" style={{ gap: 4 }}><span className="mono">{won(it.ref_price)}</span><SourceChip source={it.ref_source} /></div>
                          ) : tab === 'pending' ? (
                            <div className="col" style={{ gap: 4 }}>
                              <input className="input sm num" style={{ width: 140 }} inputMode="numeric" placeholder="금액 입력 (선택)" value={price[it.id] || ''} onChange={(e) => setPrice({ ...price, [it.id]: e.target.value.replace(/[^\d]/g, '') })} />
                              <SourceChip source={price[it.id] ? 'approver' : 'none'} />
                            </div>
                          ) : <SourceChip source="none" />}
                        </td>
                        <td className="num">{won(amount(it))}</td>
                        <td>{st > 0 ? <Tag bg="#FFF1D6" fg="#7A4D00">{siteName(it.site_id)} 재고 {st}개</Tag> : <span className="small muted">이상 없음</span>}</td>
                        <td className="nowrap">
                          {tab === 'pending' ? (
                            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                              <button className="btn primary sm" onClick={() => approve([it])}>{self ? '본인 승인' : '승인'}</button>
                              <button className="btn outline sm" onClick={() => reviseOrReject([it])}>수정 · 반려</button>
                            </div>
                          ) : (
                            <div className="col" style={{ gap: 4 }}>
                              <StatusChip status={it.status} />
                              <span className="sub">{tab === 'sent' ? `“${it.decision_reason}”` : `${name(it.approver_id)} · ${mmdd(it.decided_at)}`}</span>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {q.isLoading && <div className="empty">불러오는 중…</div>}
              {q.data && list.length === 0 && <div className="empty"><b>조건에 맞는 품목이 없습니다</b>{tab === 'pending' ? '검색어나 신청자 선택을 바꿔 보세요.' : ''}</div>}
            </div>
          </section>
        </>
      )}

      {tab === 'pending' && headItems.length > 0 && (
        <section className="card clip">
          <div className="card-head">
            <div className="col" style={{ gap: 2 }}><h2>팀장이 승인한 개인물품 · {siteName(headSite)}로 배송</h2><span className="small muted">동장은 주문 전까지 수량을 고치거나 반려할 수 있습니다. 고친 내용은 최종 주문장에 표시됩니다.</span></div>
          </div>
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 900 }}>
              <thead><tr><th>품목</th><th>신청 · 승인</th><th className="right">수량</th><th>상태</th><th>처리</th></tr></thead>
              <tbody>
                {headItems.map((it) => (
                  <tr key={it.id}>
                    <td><Kind kind="personal" suffix={teamName(it.team_id)} /><div className="name">{it.product_name}</div><div className="sub"><span className="mono">{it.cat_no}</span> · {it.size}</div>
                      {it.head_action === 'edit' && <div className="sub" style={{ color: '#3F2D8F' }}>{siteName(it.site_id)} 동장이 수량 조정 · {it.head_from_qty} → {it.quantity} · {mmdd(it.head_at)}</div>}</td>
                    <td className="small">신청 {name(it.requester_id)}<br />승인 {name(it.approver_id)} (팀장)</td>
                    <td className="right"><input className="input sm num" style={{ width: 76 }} type="number" min={1} aria-label="수량" value={headQty[it.id] ?? it.quantity} onChange={(e) => setHeadQty({ ...headQty, [it.id]: e.target.value })} /></td>
                    <td><StatusChip status={it.status} /></td>
                    <td className="nowrap"><button className="btn outline sm" disabled={Number(headQty[it.id] ?? it.quantity) === it.quantity} onClick={() => headSave(it)}>수정 저장</button>{' '}<button className="btn danger-outline sm" onClick={() => headReject(it)}>반려</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card pad col" style={{ gap: 8 }}>
        <h3>금액 출처</h3>
        <div className="row" style={{ gap: 16 }}>
          {(Object.keys(SOURCE) as RefSource[]).map((k) => <span key={k} className="row small" style={{ gap: 6 }}><SourceChip source={k} />{SOURCE[k].note}</span>)}
        </div>
        <p className="small muted" style={{ margin: 0 }}>행정담당자가 새 가격을 넣기 전에는 지난 주문의 최신 금액을 보여 줍니다. 처음 주문하는 품목은 신청자가 적은 견적을, 그것도 없으면 승인자가 적은 금액을 씁니다. 아무도 적지 않으면 빈칸으로 두고 행정담당자가 견적을 받습니다. ({roleText} 화면)</p>
      </section>
    </>
  );
}

export { approvalRole };
