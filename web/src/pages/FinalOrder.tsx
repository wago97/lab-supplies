import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { useCurrentRound } from '../components/AppShell';
import { Kind, SourceChip, StatusChip, Tag } from '../components/Chips';
import { useItemDrawer } from '../components/ItemDrawer';
import { mmdd, todayKst, won, sum, dateKo } from '../lib/format';
import { downloadXlsx } from '../lib/xlsx';
import type { OrderItem, Quote, RoundVendorColumn, VendorName } from '../../../server/src/types';

type Data = { items: OrderItem[]; quotes: Quote[]; columns: RoundVendorColumn[]; vendorNames: VendorName[]; stock: Record<string, number> };

/** 칸을 벗어날 때 저장하는 입력 */
function BlurInput({ value, onSave, className = 'input sm', placeholder, mono, list, width, label }: { value: string; onSave: (v: string) => void; className?: string; placeholder?: string; mono?: boolean; list?: string; width?: number; label: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input className={`${className}${mono ? ' num' : ''}`} style={{ width }} value={v} placeholder={placeholder} list={list} aria-label={label}
      onChange={(e) => setV(mono ? e.target.value.replace(/[^\d]/g, '') : e.target.value)}
      onBlur={() => v !== value && onSave(v)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
  );
}

export function FinalOrder() {
  const { me, name, siteName, teamName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const openDrawer = useItemDrawer();
  const cur = useCurrentRound();
  const [roundId, setRoundId] = useState(cur?.round.id || me.rounds.filter((r) => r.status === 'closed').slice(-1)[0]?.id || '');
  const q = useQuery({ queryKey: ['final', roundId], queryFn: () => api<Data>('finalOrder', { roundId }) });
  const [kind, setKind] = useState<'' | 'common' | 'personal'>('');
  const [fSite, setFSite] = useState('');
  const [fTeam, setFTeam] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fWho, setFWho] = useState('');
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [orderDate, setOrderDate] = useState(todayKst());
  const [extraCols, setExtraCols] = useState(0);

  const items = q.data?.items || [];
  const quotes = q.data?.quotes || [];
  const cols = q.data?.columns || [];
  const colCount = Math.max(2, cols.reduce((m, c) => Math.max(m, c.column_no), 0)) + extraCols;
  const colNos = Array.from({ length: colCount }, (_, i) => i + 1);
  const colName = (n: number) => cols.find((c) => c.column_no === n)?.vendor_name || '';
  const quoteOf = (it: OrderItem, n: number) => quotes.find((x) => x.item_id === it.id && x.column_no === n);
  const active = items.filter((i) => i.status === 'quote_wait' || i.status === 'quoting');
  const returned = items.filter((i) => i.admin_return_mode || i.head_action === 'reject');
  const term = search.trim().toLowerCase();
  const shown = items.filter((it) =>
    (!kind || it.kind === kind) && (!fSite || it.site_id === fSite) && (!fTeam || it.team_id === fTeam) && (!fWho || it.requester_id === fWho) &&
    (!fStatus || (fStatus === 'returned' ? !!it.admin_return_mode : it.status === fStatus)) &&
    (!term || `${it.product_name} ${it.cat_no} ${name(it.requester_id)} ${name(it.approver_id)}`.toLowerCase().includes(term)));
  const requesters = Array.from(new Set(items.map((i) => i.requester_id)));
  const ready = active.filter((i) => i.vendor_name && i.unit_price !== null);
  const selReady = ready.filter((i) => sel.has(i.id));
  const quoted = active.filter((i) => quotes.some((x) => x.item_id === i.id && x.unit_price !== null) || i.unit_price !== null).length;
  const confirmedTotal = sum(items.filter((i) => i.unit_price !== null && i.status !== 'rejected' && i.status !== 'revision_requested').map((i) => i.unit_price! * i.quantity));

  const vendors = useMemo(() => {
    const m = new Map<string, OrderItem[]>();
    items.filter((i) => i.vendor_name && i.unit_price !== null && ['quote_wait', 'quoting', 'ordered', 'received'].includes(i.status)).forEach((i) => m.set(i.vendor_name, [...(m.get(i.vendor_name) || []), i]));
    return Array.from(m.entries());
  }, [items]);

  const roundName = me.rounds.find((r) => r.id === roundId)?.name || '다음 차수(미정)';
  const vendorSheet = (rows: OrderItem[]) => [
    ['구분', '배송지', '품목명', 'Cat#', 'Brand', '용량', '수량', '단가', '금액', '신청자', '팀', '비고'],
    ...rows.map((i) => [i.kind === 'common' ? '공용' : '개인', i.ship_label, i.product_name, i.cat_no, i.brand, i.size, i.quantity, i.unit_price, (i.unit_price || 0) * i.quantity, name(i.requester_id), teamName(i.team_id), i.note]),
  ];
  const exportAll = (quoteOnly: boolean) =>
    downloadXlsx(`${roundName}_${quoteOnly ? '견적요청' : '최종주문장'}.xlsx`, [{
      name: roundName,
      rows: quoteOnly
        ? [['품목명', 'Cat#', 'Brand', '용량', '수량', '배송지'], ...active.map((i) => [i.product_name, i.cat_no, i.brand, i.size, i.quantity, i.ship_label])]
        : [['상태', '구분', '사이트', '팀', '품목명', 'Cat#', 'Brand', '용량', '수량', ...colNos.map((n) => colName(n) || `업체 ${n}`), '확정 업체', '확정 단가', '금액', '신청자', '승인자'],
          ...items.map((i) => [i.status, i.kind === 'common' ? '공용' : '개인', siteName(i.site_id), teamName(i.team_id), i.product_name, i.cat_no, i.brand, i.size, i.quantity,
            ...colNos.map((n) => quoteOf(i, n)?.unit_price ?? null), i.vendor_name, i.unit_price, i.unit_price !== null ? i.unit_price * i.quantity : null, name(i.requester_id), name(i.approver_id)])],
    }]);

  const returnDialog = (it: OrderItem) =>
    confirm({
      title: '수정 요청 · 반려',
      lines: [it.product_name, `돌아가는 곳: ${name(it.approver_id)} (${it.approver_role === 'team_lead' ? `${teamName(it.team_id)} 팀장` : `${siteName(it.site_id)} ${it.approver_role === 'site_head' ? '동장' : '공용물품 관리자'}`}) 승인함`, `신청자 ${name(it.requester_id)}에게도 알림`],
      modes: [
        { value: 'revise', label: '수정 요청', desc: '승인자에게 돌려보냅니다. 승인자가 고쳐서 다시 승인하거나, 주문자에게 수정을 요청합니다.' },
        { value: 'reject', label: '반려', desc: '이번 주문에서 제외하고 승인자에게 반려로 돌려보냅니다. 주문자에게도 알립니다.', danger: true },
      ],
      reason: { label: '사유', required: true },
      email: { event: 'admin_return', preview: { event: 'admin_reject', ids: [it.id] } },
      run: (r) => act('final.return', { ids: [it.id], mode: r.mode, reason: r.reason, email: r.email }, r.mode === 'reject' ? '반려했습니다' : '승인자에게 돌려보냈습니다'),
    });

  const orderDialog = () =>
    confirm({
      title: `선택한 ${selReady.length}건을 주문 처리할까요?`,
      wide: selReady.length > 5,
      lines: [`주문일 ${dateKo(orderDate)} · 합계 ${won(sum(selReady.map((i) => i.unit_price! * i.quantity)))}`, ...selReady.map((i) => `· ${i.product_name} × ${i.quantity} — ${i.vendor_name} ${won(i.unit_price! * i.quantity)}`), '입고 대기 목록으로 넘어갑니다.'],
      irreversible: true,
      email: { event: 'ordered', preview: { event: 'ordered', ids: selReady.map((i) => i.id) } },
      run: (r) => act('final.order', { ids: selReady.map((i) => i.id), ordered_at: orderDate, email: r.email }, `${selReady.length}건 주문 처리했습니다`).then(() => setSel(new Set())),
    });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>최종 주문장</h1>
          <p>승인된 품목이 자동으로 모입니다. 업체 이름과 단가를 직접 입력해 비교하고, 칸을 눌러 업체를 확정합니다. 여기서 확정한 단가가 그 품목의 새 금액이 됩니다. 문제가 있는 품목은 수정 요청 · 반려로 승인자에게 돌려보냅니다.</p>
        </div>
        <div className="row">
          <label className="row small"><span className="muted">주문 차수</span>
            <select className="select sm" style={{ width: 'auto' }} value={roundId} onChange={(e) => { setRoundId(e.target.value); setSel(new Set()); setExtraCols(0); }}>
              {me.rounds.slice().reverse().map((r) => <option key={r.id} value={r.id}>{r.name}{r.status === 'open' ? ' (진행 중)' : ''}</option>)}
              <option value="">다음 차수(미정)</option>
            </select>
          </label>
          <button className="btn outline sm" onClick={() => exportAll(true)}>견적 요청 리스트 내보내기</button>
          <button className="btn outline sm" onClick={() => exportAll(false)}>엑셀로 내보내기</button>
        </div>
      </div>

      <div className="grid4">
        <div className="kpi"><span className="l">품목</span><span className="v">{items.length}</span><span className="s">공용 {items.filter((i) => i.kind === 'common').length} · 개인 {items.filter((i) => i.kind === 'personal').length}</span></div>
        <div className="kpi"><span className="l" style={{ color: '#3F2D8F' }}>견적 입력</span><span className="v">{quoted}/{active.length}</span><span className="s">견적 단계 품목 중</span></div>
        <div className="kpi" style={{ borderColor: '#E2BFD9' }}><span className="l" style={{ color: '#82206B' }}>승인자에게 돌려보냄</span><span className="v">{returned.length}</span><span className="s">수정 요청 · 반려</span></div>
        <div className="kpi"><span className="l" style={{ color: '#001871' }}>확정 금액</span><span className="v mono" style={{ fontSize: 24 }}>{won(confirmedTotal)}</span><span className="s">업체 확정 품목 합계</span></div>
      </div>

      <section className="card pad col" style={{ gap: 12 }}>
        <div className="row">
          <div className="seg" role="tablist">{([['', '전체'], ['common', '공용'], ['personal', '개인']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
          <select className="select sm" style={{ width: 'auto' }} value={fSite} onChange={(e) => setFSite(e.target.value)} aria-label="사이트"><option value="">모든 사이트</option>{me.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <select className="select sm" style={{ width: 'auto' }} value={fTeam} onChange={(e) => setFTeam(e.target.value)} aria-label="팀"><option value="">모든 팀</option>{me.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          <select className="select sm" style={{ width: 'auto' }} value={fStatus} onChange={(e) => setFStatus(e.target.value)} aria-label="상태"><option value="">모든 상태</option><option value="quote_wait">견적 대기</option><option value="quoting">견적 비교 중</option><option value="returned">돌려보냄</option><option value="ordered">주문 완료</option><option value="received">입고 완료</option></select>
          <select className="select sm" style={{ width: 'auto' }} value={fWho} onChange={(e) => setFWho(e.target.value)} aria-label="주문자"><option value="">모든 주문자</option>{requesters.map((u) => <option key={u} value={u}>{name(u)}</option>)}</select>
          <input className="input sm grow" style={{ maxWidth: 320 }} placeholder="품목명 · Cat# · 주문자 · 승인자 검색" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="btn outline sm" onClick={() => setExtraCols((n) => n + 1)} disabled={colCount >= 12}>+ 업체 열 추가</button>
        </div>
        {shown.length !== items.length && <div className="small muted">{shown.length}/{items.length}건 표시 · 업체별 합계와 주문 처리는 전체 품목 기준입니다. <button className="link-btn" onClick={() => { setKind(''); setFSite(''); setFTeam(''); setFStatus(''); setFWho(''); setSearch(''); }}>필터 지우기</button></div>}
        <div className="note">업체 이름은 머리글 칸에 직접 입력합니다. 한 번 쓴 이름은 다음 차수에 자동완성으로 뜹니다. 확정 업체 칸에도 바로 적을 수 있습니다. 품목 아래 기준 금액은 승인자가 조율할 때 본 금액입니다 (지난 주문 → 신청자 견적 → 승인자 입력 순). 없으면 ‘미정’으로 올라오니 견적을 받아 입력합니다.</div>
      </section>

      <datalist id="vendor-names">{(q.data?.vendorNames || []).map((v) => <option key={v.id} value={v.name} />)}</datalist>
      <section className="card clip">
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 760 + colCount * 150 }}>
            <thead>
              <tr>
                <th style={{ width: 40 }}><input type="checkbox" aria-label="주문 가능 품목 모두 선택" checked={ready.length > 0 && selReady.length === ready.length} onChange={(e) => setSel(e.target.checked ? new Set(ready.map((i) => i.id)) : new Set())} style={{ width: 18, height: 18 }} /></th>
                <th>품목</th>
                <th className="right">수량</th>
                {colNos.map((n) => (
                  <th key={n} className="qcell"><BlurInput label={`업체 ${n} 이름`} value={colName(n)} placeholder="업체명 입력" list="vendor-names" width={140} onSave={(v) => act('final.setColumn', { roundId, column_no: n, vendor_name: v })} /></th>
                ))}
                <th>확정 업체 · 금액</th>
                <th>상태 · 처리</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((it) => {
                const editable = it.status === 'quote_wait' || it.status === 'quoting';
                const prices = colNos.map((n) => quoteOf(it, n)?.unit_price ?? null).filter((p): p is number => p !== null);
                const best = prices.length > 1 ? Math.min(...prices) : null;
                const st = it.cat_no_norm ? q.data?.stock[`${it.site_id}|${it.cat_no_norm}`] || 0 : 0;
                const diff = it.unit_price !== null && it.ref_price !== null && it.ref_source !== 'admin' ? it.unit_price - it.ref_price : null;
                return (
                  <tr key={it.id} className={sel.has(it.id) ? 'sel' : ''} style={!editable && it.status !== 'ordered' && it.status !== 'received' ? { background: '#FCF6FA' } : undefined}>
                    <td>{editable && it.vendor_name && it.unit_price !== null && <input type="checkbox" aria-label={`${it.product_name} 선택`} checked={sel.has(it.id)} onChange={() => setSel((x) => { const s = new Set(x); s.has(it.id) ? s.delete(it.id) : s.add(it.id); return s; })} style={{ width: 18, height: 18 }} />}</td>
                    <td style={{ maxWidth: 320 }}>
                      <Kind kind={it.kind} suffix={it.kind === 'common' ? siteName(it.site_id) : `${teamName(it.team_id)} · ${siteName(it.site_id)}`} />
                      <div className="name"><button className="link-btn" style={{ color: '#141A2E', textDecoration: 'none', fontWeight: 600, textAlign: 'left' }} onClick={() => openDrawer(it.id)}>{it.product_name}</button></div>
                      <div className="sub"><span className="mono">{it.cat_no || 'Cat# 없음'}</span> · {[it.brand, it.size].filter(Boolean).join(' · ')}</div>
                      <div className="sub">신청 {name(it.requester_id)} · 승인 {name(it.approver_id)} {it.requester_id === it.approver_id && <Tag bg="#E3E8F5" fg="#001871">본인 승인</Tag>}</div>
                      {it.head_action && <div className="sub" style={{ color: '#3F2D8F' }}>{siteName(it.site_id)} 동장이 {it.head_action === 'edit' ? `수량 조정 · ${it.head_from_qty} → ${it.quantity}` : '반려'} · {mmdd(it.head_at)}{it.head_reason ? ` · “${it.head_reason}”` : ''}</div>}
                      <div className="row small" style={{ gap: 6, marginTop: 4 }}><SourceChip source={it.ref_source} /><span className="mono">{it.ref_price !== null ? won(it.ref_price) : '미정'}</span>{st > 0 && <Tag bg="#FFF1D6" fg="#7A4D00">재고 {st}</Tag>}</div>
                      {it.note && <div className="sub">비고: {it.note}</div>}
                      {it.admin_return_reason && <div className="sub" style={{ color: '#82206B' }}>사유: {it.admin_return_reason}</div>}
                    </td>
                    <td className="num">{it.quantity}</td>
                    {colNos.map((n) => {
                      const qt = quoteOf(it, n);
                      const picked = it.vendor_col === n;
                      return (
                        <td key={n} className="qcell">
                          {editable ? (
                            <div className={`box${picked ? ' picked' : ''}${best !== null && qt?.unit_price === best ? ' best' : ''}`}>
                              <BlurInput label={`${colName(n) || `업체 ${n}`} 단가`} value={qt?.unit_price != null ? String(qt.unit_price) : ''} mono placeholder="단가" onSave={(v) => act('final.setQuote', { itemId: it.id, column_no: n, unit_price: v, note: qt?.note || '' })} />
                              <BlurInput label={`${colName(n) || `업체 ${n}`} 메모`} value={qt?.note || ''} placeholder="납기 · 재고" onSave={(v) => act('final.setQuote', { itemId: it.id, column_no: n, unit_price: qt?.unit_price ?? '', note: v })} />
                              <div className="row between small" style={{ flexWrap: 'nowrap' }}>
                                {best !== null && qt?.unit_price === best ? <span style={{ color: '#145C36', fontWeight: 600 }}>최저</span> : <span />}
                                {qt?.unit_price != null && (
                                  <button className="link-btn small" onClick={() => act('final.select', { itemId: it.id, column_no: picked ? null : n }, picked ? '확정을 풀었습니다' : '업체를 확정했습니다')}>{picked ? '확정 해제' : '이 업체로 확정'}</button>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="mono small muted">{qt?.unit_price != null ? won(qt.unit_price) : '—'}</span>
                          )}
                        </td>
                      );
                    })}
                    <td style={{ minWidth: 190 }}>
                      {editable ? (
                        <div className="col" style={{ gap: 4 }}>
                          <BlurInput label="확정 업체" value={it.vendor_name} placeholder="업체명 직접 입력" list="vendor-names" onSave={(v) => act('final.confirm', { itemId: it.id, vendor_name: v })} />
                          <BlurInput label="확정 단가" value={it.unit_price != null ? String(it.unit_price) : ''} mono placeholder="확정 단가" onSave={(v) => act('final.confirm', { itemId: it.id, unit_price: v })} />
                          {it.unit_price !== null && <span className="small"><b className="mono">{won(it.unit_price * it.quantity)}</b>{diff !== null && diff !== 0 && <span style={{ color: diff > 0 ? '#9E1F17' : '#145C36' }}> · 기준 대비 {diff > 0 ? '+' : ''}{won(diff)}</span>}</span>}
                        </div>
                      ) : (
                        <div className="col" style={{ gap: 2 }}><span>{it.vendor_name || '—'}</span><span className="mono small">{it.amount !== null ? won(it.amount) : ''}</span></div>
                      )}
                    </td>
                    <td className="nowrap">
                      <div className="col" style={{ gap: 6, alignItems: 'flex-start' }}>
                        <StatusChip status={it.status} />
                        {editable && <button className="btn outline sm" onClick={() => returnDialog(it)}>수정 요청 · 반려</button>}
                        {it.status === 'revision_requested' && <span className="sub">승인자 확인 후 다시 올라옵니다</span>}
                        {it.status === 'ordered' && <span className="sub">{mmdd(it.ordered_at)} 주문</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {q.isLoading && <div className="empty">불러오는 중…</div>}
          {q.data && shown.length === 0 && <div className="empty"><b>조건에 맞는 품목이 없습니다</b>{items.length ? '사이트 · 팀 · 주문자 선택이나 검색어를 바꿔 보세요.' : '이 차수에 승인된 품목이 아직 없습니다.'}</div>}
        </div>
      </section>

      <div className="grid2">
        <section className="card pad col" style={{ gap: 10 }}>
          <h2>업체별 확정 내역</h2>
          {vendors.length === 0 && <span className="muted small">아직 확정한 업체가 없습니다.</span>}
          {vendors.map(([v, rows]) => (
            <div key={v} className="row between" style={{ borderBottom: '1px solid #ECE8DE', padding: '8px 0' }}>
              <span><b>{v}</b> <span className="small muted">{rows.length}건</span></span>
              <span className="row"><b className="mono">{won(sum(rows.map((i) => i.unit_price! * i.quantity)))}</b>
                <button className="btn outline sm" onClick={() => downloadXlsx(`${roundName}_${v}_발주.xlsx`, [{ name: v, rows: vendorSheet(rows) }])}>발주 리스트</button></span>
            </div>
          ))}
          <div className="row between"><span className="bold">합계</span><b className="mono" style={{ fontSize: 18 }}>{won(sum(vendors.flatMap(([, r]) => r.map((i) => i.unit_price! * i.quantity))))}</b></div>
        </section>
        <section className="card pad col" style={{ gap: 12 }}>
          <h2>주문 처리</h2>
          <p className="small muted" style={{ margin: 0 }}>업체와 단가가 확정된 품목을 골라 주문합니다. 주문일이 기록되고, 입고 대기 목록으로 넘어갑니다. 왼쪽 칸의 체크박스로 고르세요 (확정된 품목 {ready.length}건).</p>
          <label className="field" style={{ maxWidth: 220 }}><span className="lbl">주문일</span><input className="input" type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} /></label>
          <div className="row">
            <button className="btn outline" disabled={!ready.length} onClick={() => setSel(new Set(ready.map((i) => i.id)))}>확정 품목 모두 고르기</button>
            <button className="btn primary" disabled={!selReady.length} onClick={orderDialog}>선택 {selReady.length}건 주문 처리</button>
          </div>
        </section>
      </div>
    </>
  );
}
