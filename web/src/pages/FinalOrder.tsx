// ④ 최종 주문장 (행정담당자): 업체 열 · 견적 입력과 수정 · 견적서 엑셀 반영 · 업체 확정 · 발주 리스트 엑셀 · 주문 처리
import { parseLeadDays } from '../../../server/src/domain/lead';
import { BudgetChips, BudgetTable, budgetText, useBudgetFor } from '../components/TeamMonth';
import { RoundSelect } from '../components/RoundSelect';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { useCurrentRound } from '../components/AppShell';
import { Kind, SourceChip, StatusChip, Tag } from '../components/Chips';
import { Icon } from '../components/Icons';
import { useToast } from '../components/Toast';
import { useItemDrawer } from '../components/ItemDrawer';
import { mmdd, todayKst, won, sum } from '../lib/format';
import { downloadXlsx, exportList, ymd } from '../lib/xlsx';
import type { OrderItem, Quote, RoundVendorColumn, VendorName } from '../../../server/src/types';

type Data = { items: OrderItem[]; quotes: Quote[]; columns: RoundVendorColumn[]; vendorNames: VendorName[]; stock: Record<string, number> };
type ImportRow = { item_no: string; name: string; qty: number | ''; price: number | null; note: string; result: string; tone: 'new' | 'over' | 'same' | 'skip' | 'bad'; apply: boolean };

/** 칸을 벗어날 때 저장하는 입력 */
function BlurInput({ value, onSave, className = 'input sm', placeholder, mono, list, width, label, autoFocus }: { value: string; onSave: (v: string) => void; className?: string; placeholder?: string; mono?: boolean; list?: string; width?: number | string; label: string; autoFocus?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input className={`${className}${mono ? ' num' : ''}`} style={{ width }} value={v} placeholder={placeholder} list={list} aria-label={label} autoFocus={autoFocus}
      onChange={(e) => setV(mono ? e.target.value.replace(/[^\d]/g, '') : e.target.value)}
      onBlur={() => v !== value && onSave(v)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
  );
}

const TONE: Record<ImportRow['tone'], string> = { new: '#145C36', over: '#7A4D00', same: '#5E6273', skip: '#5E6273', bad: '#9E1F17' };

export function FinalOrder() {
  const { me, name, siteName, teamName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const toast = useToast();
  const openDrawer = useItemDrawer();
  const cur = useCurrentRound();
  const [params] = useSearchParams();
  const [roundId, setRoundId] = useState(params.get('round') ?? (cur?.round.id || me.rounds.filter((r) => r.status === 'closed').slice(-1)[0]?.id || ''));
  const q = useQuery({ queryKey: ['final', roundId], queryFn: () => api<Data>('finalOrder', { roundId }) });
  const [kind, setKind] = useState<'' | 'common' | 'personal'>('');
  const [fSite, setFSite] = useState('');
  const [fTeam, setFTeam] = useState('');
  const [fStatus, setFStatus] = useState('');
  // 위 숫자 카드를 누르면 그 품목만 표에 (all · quote: 견적 단계 · returned · confirmed)
  const [kpiF, setKpiF] = useState<'' | 'quote' | 'returned' | 'confirmed'>('');
  const tableRef = useRef<HTMLElement>(null);
  const [fWho, setFWho] = useState('');
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [orderDate, setOrderDate] = useState(todayKst());
  const [extraCols, setExtraCols] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [panel, setPanel] = useState<'' | 'import' | 'po'>(params.get('po') ? 'po' : '');
  const [importDone, setImportDone] = useState('');

  const items = q.data?.items || [];
  const quotes = q.data?.quotes || [];
  const cols = q.data?.columns || [];
  const colCount = Math.max(2, cols.reduce((m, c) => Math.max(m, c.column_no), 0)) + extraCols;
  const colNos = Array.from({ length: colCount }, (_, i) => i + 1);
  const colName = (n: number) => cols.find((c) => c.column_no === n)?.vendor_name || '';
  const quoteOf = (it: OrderItem, n: number) => quotes.find((x) => x.item_id === it.id && x.column_no === n);
  const active = items.filter((i) => i.status === 'quote_wait' || i.status === 'quoting');
  const returned = items.filter((i) => i.admin_return_mode || i.head_action === 'reject' || (i.status === 'rejected' && !!i.qr_by));
  const roundName = me.rounds.find((r) => r.id === roundId)?.name || '다음 차수(미정)';

  // 예전 데이터처럼 품목 번호가 없는 품목에는 번호를 붙인다 (견적서 엑셀 · 발주 리스트의 기준)
  const numbering = useRef('');
  useEffect(() => {
    if (q.data && items.some((i) => !i.item_no && ['quote_wait', 'quoting', 'ordered', 'received'].includes(i.status)) && numbering.current !== roundId) {
      numbering.current = roundId;
      act('final.assignNumbers', { roundId }).catch(() => {});
    }
  }, [q.data, roundId]); // eslint-disable-line

  const hasQuote = (i: OrderItem) => quotes.some((x) => x.item_id === i.id && x.unit_price !== null) || i.unit_price !== null;
  const term = search.trim().toLowerCase();
  const shown = items.filter((it) =>
    (!kind || it.kind === kind) && (!fSite || it.site_id === fSite) && (!fTeam || (it.kind === 'personal' && it.team_id === fTeam)) && (!fWho || it.requester_id === fWho) &&
    (!fStatus || (fStatus === 'returned' ? !!it.admin_return_mode : it.status === fStatus)) &&
    (!kpiF || (kpiF === 'quote' ? (it.status === 'quote_wait' || it.status === 'quoting') : kpiF === 'returned' ? returned.includes(it) : it.unit_price !== null && ['quote_wait', 'quoting', 'ordered', 'received'].includes(it.status))) &&
    (!term || `${it.product_name} ${it.cat_no} ${it.item_no} ${name(it.requester_id)} ${name(it.approver_id)}`.toLowerCase().includes(term)))
    .sort((a, b) => (kpiF === 'quote' ? Number(hasQuote(a)) - Number(hasQuote(b)) : 0) || (a.item_no || 'z').localeCompare(b.item_no || 'z'));
  const requesters = Array.from(new Set(items.map((i) => i.requester_id)));
  const ready = active.filter((i) => i.vendor_name && i.unit_price !== null);
  const selReady = ready.filter((i) => sel.has(i.id));
  const readyShown = ready.filter((i) => shown.includes(i));
  const [openVendor, setOpenVendor] = useState('');
  // 필터를 바꾸면 안 보이게 된 품목은 선택에서 뺀다 (보이지 않는 품목이 함께 주문되지 않게)
  useEffect(() => { setSel((x) => { const ids = new Set(shown.map((i) => i.id)); const n = new Set(Array.from(x).filter((id) => ids.has(id))); return n.size === x.size ? x : n; }); }, [kind, fSite, fTeam, fStatus, fWho, term, kpiF]); // eslint-disable-line
  // 견적 확인(승인자 재승인): 기다리는 품목은 주문에서 뺀다
  // 주문은 승인자 견적 확인을 받았고 그 뒤 금액이 그대로인 품목만
  const qrChanged = (i: OrderItem) => i.qr_state === 'approved' && i.qr_amount !== null && i.unit_price !== null && i.qr_amount !== i.unit_price * i.quantity;
  const qrOk = (i: OrderItem) => i.qr_state === 'approved' && !qrChanged(i);
  const selOrder = selReady.filter(qrOk);
  const selWaiting = selReady.filter((i) => i.qr_state === 'requested');
  const selWanted = selReady.filter((i) => !qrOk(i) && i.qr_state !== 'requested');
  const budgetFor = useBudgetFor();
  const amt = (i: OrderItem) => ({ kind: i.kind, team_id: i.team_id, site_id: i.site_id, amount: (i.unit_price ?? 0) * i.quantity });
  const selBudget = budgetFor((selReady.length ? selReady : readyShown).map(amt));
  const quoted = active.filter((i) => quotes.some((x) => x.item_id === i.id && x.unit_price !== null) || i.unit_price !== null).length;
  const confirmedTotal = sum(items.filter((i) => i.unit_price !== null && ['quote_wait', 'quoting', 'ordered', 'received'].includes(i.status)).map((i) => i.unit_price! * i.quantity));
  const filtersOn = !!(kind || fSite || fTeam || fStatus || fWho || term || kpiF);
  const clearFilters = () => { setKind(''); setFSite(''); setFTeam(''); setFStatus(''); setFWho(''); setSearch(''); setKpiF(''); };
  const pickKpi = (k: '' | 'quote' | 'returned' | 'confirmed') => { clearFilters(); setKpiF(k === kpiF ? '' : k); setTimeout(() => tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0); };

  const vendors = useMemo(() => {
    const m = new Map<string, OrderItem[]>();
    items.filter((i) => i.vendor_name && i.unit_price !== null && ['quote_wait', 'quoting', 'ordered', 'received'].includes(i.status)).forEach((i) => m.set(i.vendor_name, [...(m.get(i.vendor_name) || []), i]));
    return Array.from(m.entries());
  }, [items]);
  // 업체별 확정 내역: 주문 전(견적 단계) · 주문 완료로 나눠 보여 준다 (주문 전이 있는 업체 먼저)
  const vendorsSplit = vendors.map(([v, rows]) => ({ v, todo: rows.filter((i) => i.status === 'quote_wait' || i.status === 'quoting'), done: rows.filter((i) => i.status === 'ordered' || i.status === 'received') }))
    .sort((a, b) => Number(!a.todo.length) - Number(!b.todo.length) || a.v.localeCompare(b.v));

  // ── 엑셀 ──
  const poHead = ['주문일', '품목 번호', 'Product name', 'Cat#', 'Brand', 'Size', '수량', '단가', '금액', '납기', '배송지', '주문자', '구분', '비고'];
  const poRow = (i: OrderItem) => [i.ordered_at.slice(0, 10), i.item_no, i.product_name, i.cat_no, i.brand, i.size, i.quantity, i.unit_price, (i.unit_price || 0) * i.quantity, i.lead_time, i.ship_label, name(i.requester_id),
    i.kind === 'common' ? `공용 ${siteName(i.site_id)}` : `개인 ${teamName(i.team_id)}`, i.note];
  const poFile = `발주리스트_${roundName.replace(/\s/g, '')}_${ymd()}.xlsx`;
  const downloadPo = (rows: OrderItem[], split: boolean, file = poFile) => {
    const byV = new Map<string, OrderItem[]>();
    rows.forEach((i) => byV.set(i.vendor_name, [...(byV.get(i.vendor_name) || []), i]));
    const sorted = Array.from(byV.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    const sheets = split
      ? [...sorted.map(([v, xs]) => ({ name: v, rows: [poHead, ...xs.map(poRow)] })), { name: '전체', rows: [['업체', ...poHead], ...sorted.flatMap(([v, xs]) => xs.map((i) => [v, ...poRow(i)]))] }]
      : [{ name: '발주 리스트', rows: [['업체', ...poHead], ...sorted.flatMap(([v, xs]) => xs.map((i) => [v, ...poRow(i)]))] }];
    exportList('po_list', file, sheets).then((n) => toast(`${file} · ${n}줄을 받았습니다`));
  };
  const downloadRequestForm = () =>
    downloadXlsx(`견적요청서_${roundName.replace(/\s/g, '')}.xlsx`, [{
      name: '견적서',
      rows: [
        ['견적서'], [`서울대학교 분자병리학실험실 · ${roundName}`], [], ['업체 정보'], ['업체명', ''],
        ['작성일', '', '', '', '', '', '', '부가세', '별도'], [],
        ['품목 번호', 'Product name', 'Cat#', 'Brand', 'Size', '수량', '단가(원)', '금액(원)', '납기 · 재고', '비고'],
        ...active.slice().sort((a, b) => (a.item_no || '').localeCompare(b.item_no || '')).map((i) => [i.item_no, i.product_name, i.cat_no, i.brand, i.size, i.quantity, null, null, '', '']),
      ],
    }]);

  const returnDialog = (it: OrderItem) =>
    confirm({
      title: '수정 요청 · 반려',
      lines: [it.product_name, `돌아가는 곳: ${name(it.approver_id)} · ${it.approver_role === 'team_lead' ? `${teamName(it.team_id)} 팀장` : `${siteName(it.site_id)} ${it.approver_role === 'site_head' ? '동장' : '공용물품 관리자'}`} 승인함`, `신청자 ${name(it.requester_id)}에게도 알림`],
      modes: [
        { value: 'revise', label: '수정 요청', desc: '승인자에게 돌려보냅니다. 승인자가 고쳐서 다시 승인하거나, 주문자에게 수정을 요청합니다.' },
        { value: 'reject', label: '반려', desc: '이번 주문에서 제외하고 승인자에게 반려로 돌려보냅니다. 주문자에게도 알립니다.', danger: true },
      ],
      reason: { label: '사유', required: true, quick: 'final_order', placeholder: '예: 재고가 2개 있습니다. 수량을 줄일 수 있는지 확인해 주세요.' },
      email: { event: 'admin_return', preview: { event: 'admin_reject', ids: [it.id] }, to: `${name(it.approver_id)} · 신청자 ${name(it.requester_id)}` },
      run: (r) => act('final.return', { ids: [it.id], mode: r.mode, reason: r.reason, email: r.email }, r.mode === 'reject' ? '반려했습니다' : '승인자에게 돌려보냈습니다'),
    });

  const orderDialog = () =>
    confirm({
      title: `선택한 ${selOrder.length}건을 주문 처리할까요?`,
      wide: selOrder.length > 5,
      warn: [selWaiting.length ? `승인자 견적 확인을 기다리는 ${selWaiting.length}건은 빼고 주문합니다.` : '', selWanted.length ? `아직 승인자 견적 확인을 받지 않은 ${selWanted.length}건은 빼고 주문합니다. ‘견적 확인 요청’을 보내 주세요.` : '', ...budgetFor(selOrder.map(amt)).filter((b) => b.over).map((b) => `${b.label} 이번 달 예산을 ${won(b.sum - b.budget!)} 넘습니다.`)].filter(Boolean).join(' ') || undefined,
      lines: [`업체 확정 품목 ${selOrder.length}건 · 합계 ${won(sum(selOrder.map((i) => i.unit_price! * i.quantity)))}`, ...selOrder.map((i) => `· ${i.item_no} ${i.product_name} × ${i.quantity} — ${i.vendor_name} ${won(i.unit_price! * i.quantity)}${i.qr_state === 'approved' ? ' · 승인자 견적 확인함' : ''}${qrChanged(i) ? ' (확인 뒤 금액 바뀜)' : ''}`),
        '— 이번 달 팀 · 사이트 예산 (진행 중 · 승인 대기 포함) —', ...budgetFor(selOrder.map(amt)).map(budgetText),
        `주문일 ${orderDate}로 기록됩니다.`, '입고 대기 목록으로 넘어가고, 주문자의 홈 알림에 표시됩니다.', '발주 리스트 엑셀은 주문 처리 뒤 ‘발주 리스트 엑셀 받기’에서 받을 수 있습니다.'],
      irreversible: true,
      email: { event: 'ordered', preview: { event: 'ordered', ids: selOrder.map((i) => i.id) }, to: `주문자 ${Array.from(new Set(selOrder.map((i) => name(i.requester_id)))).join(' · ')}` },
      run: (r) => act('final.order', { ids: selOrder.map((i) => i.id), ordered_at: orderDate, email: r.email }, `${selOrder.length}건 주문 처리했습니다`).then(() => setSel(new Set())),
    });

  const approverText = (i: OrderItem) => i.kind === 'personal' ? `${teamName(i.team_id)} 팀장` : `${siteName(i.site_id)} 공용물품 관리자 · 동장`;
  const reviewDialog = () =>
    confirm({
      title: `선택한 ${selReady.length}건의 견적 확인을 요청할까요?`,
      wide: selReady.length > 5,
      lines: [...selReady.map((i) => `· ${i.item_no} ${i.product_name} × ${i.quantity} — ${i.vendor_name} ${won(i.unit_price)} = ${won(i.unit_price! * i.quantity)} → ${approverText(i)}`),
        '승인자 승인함의 ‘견적 확인’ 탭에 올라갑니다. 승인자는 견적가를 보고 승인 · 수량 조정 · 반려할 수 있습니다.', '확인을 받기 전에는 주문 처리할 수 없습니다.',
        '— 이번 달 팀 · 사이트 예산 —', ...budgetFor(selReady.map(amt)).map(budgetText)],
      reason: { label: '승인자에게 남길 말 · 선택', placeholder: '예: 지난 주문보다 20% 올랐습니다. 수량을 줄일지 확인해 주세요.' },
      email: { event: 'quote_review', preview: { event: 'quote_review', ids: selReady.map((i) => i.id) }, to: Array.from(new Set(selReady.map(approverText))).join(' · ') },
      run: (r) => act('final.requestReview', { ids: selReady.map((i) => i.id), note: r.reason, email: r.email }, `${selReady.length}건 견적 확인을 요청했습니다`).then(() => setSel(new Set())),
    });
  const cancelReview = () =>
    confirm({
      title: `견적 확인 요청 ${selWaiting.length}건을 거둘까요?`,
      lines: selWaiting.map((i) => `· ${i.item_no} ${i.product_name}`),
      run: () => act('final.cancelReview', { ids: selWaiting.map((i) => i.id) }, '요청을 거뒀습니다').then(() => setSel(new Set())),
    });

  /** 오늘 주문하면 들어올 날 (M.D) */
  const expDate = (days: number) => { const t = new Date(new Date(`${orderDate}T00:00:00+09:00`).getTime() + days * 86400_000 + 9 * 3600_000); return `${t.getUTCMonth() + 1}.${t.getUTCDate()}`; };
  const editedNote = (it: OrderItem) => {
    const qs = quotes.filter((x) => x.item_id === it.id).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const lastQ = qs[0];
    if (!lastQ) return '';
    return lastQ.source === 'excel' ? `엑셀 반영 · ${mmdd(lastQ.updated_at)} ${colName(lastQ.column_no)}` : `견적 입력 · ${mmdd(lastQ.updated_at)} ${name(lastQ.updated_by)}`;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <div className="row" style={{ gap: 12 }}>
            <h1>최종 주문장</h1>
            <RoundSelect style={{ width: 'auto', fontWeight: 700, height: 38, minHeight: 38 }} value={roundId} onChange={(v) => { setRoundId(v); setSel(new Set()); setExtraCols(0); setEditing(null); }} extra={{ bottom: [{ value: '', label: '다음 차수(미정)' }] }} />
          </div>
          <p>승인된 품목이 자동으로 모입니다. 업체 이름과 단가를 직접 입력하거나 <b>업체가 보낸 견적서 엑셀을 올려</b> 채우고, 칸을 눌러 업체를 확정합니다. 넣은 견적은 주문 처리 전까지 ‘견적 수정’으로 고칠 수 있습니다. 여기서 확정한 단가가 그 품목의 새 금액이 됩니다. 문제가 있는 품목은 수정 요청 · 반려로 승인자에게 돌려보냅니다.</p>
        </div>
        <div className="row">
          <Link to={`/summary?round=${roundId}`} className="btn beige sm" title="팀별 · 사이트별 · 업체별 금액 합계">차수 요약</Link>
          <button className="btn outline sm" title="업체에 보낼 양식: 이번 차수 품목이 채워진 견적 요청서" onClick={downloadRequestForm} disabled={!active.length}>견적 요청서 엑셀 받기</button>
          <button className="btn outline sm" onClick={() => setPanel(panel === 'import' ? '' : 'import')}><Icon name="upload" />견적서 엑셀 올리기</button>
          <button className="btn primary sm" onClick={() => setPanel(panel === 'po' ? '' : 'po')}><Icon name="download" />발주 리스트 엑셀 받기</button>
        </div>
      </div>

      {importDone && <div className="ok row between"><span>{importDone}</span><button className="btn ghost sm" onClick={() => setImportDone('')}>닫기</button></div>}
      {panel === 'import' && <ImportPanel roundId={roundId} items={items} quotes={quotes} colNos={colNos} colName={colName} onClose={() => setPanel('')} onDone={(msg) => { setImportDone(msg); setPanel(''); }} />}
      {panel === 'po' && <PoPanel vendors={vendors} active={active} returned={returned} file={poFile} onClose={() => setPanel('')} onDownload={downloadPo} />}

      <details className="card" style={{ padding: 0 }} open>
        <summary style={{ cursor: 'pointer', padding: '14px 24px', fontWeight: 700 }}>팀별 · 공용물품 이번 달 주문 금액과 예산 보기</summary>
        <BudgetTable />
      </details>
      <div className="grid4">
        <button className="kpi" aria-pressed={!filtersOn} title="누르면 아래 표에 이 차수 품목을 모두 보여 줍니다" onClick={() => pickKpi('')}><span className="l">품목</span><span className="v">{items.length}</span><span className="s">공용 {items.filter((i) => i.kind === 'common').length} · 개인 {items.filter((i) => i.kind === 'personal').length}</span></button>
        <button className="kpi" aria-pressed={kpiF === 'quote'} title="누르면 견적 단계 품목만 (견적 없는 품목 먼저)" onClick={() => pickKpi('quote')}><span className="l" style={{ color: '#3F2D8F' }}>견적 입력</span><span className="v">{quoted} / {active.length}</span><span className="s">견적 단계 품목 중{active.length - quoted > 0 ? ` · 견적 없음 ${active.length - quoted}건` : ''}</span></button>
        <button className="kpi" aria-pressed={kpiF === 'returned'} title="누르면 승인자에게 돌려보낸 품목만" style={{ borderColor: kpiF === 'returned' ? undefined : '#E2BFD9' }} onClick={() => pickKpi('returned')}><span className="l" style={{ color: '#82206B' }}>승인자에게 돌려보냄</span><span className="v">{returned.length}건</span><span className="s">수정 요청 · 반려</span></button>
        <button className="kpi" aria-pressed={kpiF === 'confirmed'} title="누르면 업체 · 단가가 정해진 품목만" onClick={() => pickKpi('confirmed')}><span className="l" style={{ color: '#001871' }}>확정 금액</span><span className="v mono" style={{ fontSize: 24 }}>{won(confirmedTotal)}</span><span className="s">업체 확정 품목 합계</span></button>
      </div>

      <section className="card pad col" style={{ gap: 12 }}>
        <div className="row">
          <div className="seg" role="tablist">{([['', '전체'], ['common', '공용'], ['personal', '개인']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
          <select className="select sm" value={fSite} onChange={(e) => setFSite(e.target.value)} aria-label="사이트"><option value="">모든 사이트</option>{me.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <select className="select sm" value={fTeam} onChange={(e) => setFTeam(e.target.value)} aria-label="팀"><option value="">모든 팀</option>{me.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          <select className="select sm" value={fStatus} onChange={(e) => setFStatus(e.target.value)} aria-label="상태"><option value="">모든 상태</option><option value="quote_wait">견적 대기</option><option value="quoting">견적 비교 중</option><option value="returned">수정 요청</option><option value="ordered">주문 완료</option><option value="received">입고 완료</option></select>
          <select className="select sm" value={fWho} onChange={(e) => setFWho(e.target.value)} aria-label="주문자"><option value="">모든 주문자</option>{requesters.map((u) => <option key={u} value={u}>{name(u)}</option>)}</select>
          <input className="input sm grow" style={{ maxWidth: 320 }} placeholder="품목명 · Cat# · 주문자 · 승인자 검색" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="btn sm" style={{ border: '1px dashed #A9B4D6', background: '#F7F9FD', color: '#001871' }} onClick={() => setExtraCols((n) => n + 1)} disabled={colCount >= 12}>+ 업체 열 추가</button>
        </div>
        {filtersOn && <div className="row small" style={{ background: '#E7ECF7', borderRadius: 8, padding: '8px 12px' }}>{kpiF && <b style={{ marginRight: 6 }}>{kpiF === 'quote' ? '견적 단계 품목' : kpiF === 'returned' ? '승인자에게 돌려보낸 품목' : '업체 확정 품목'}만 보는 중 ·</b>}{items.length}건 중 {shown.length}건 표시 · 업체별 합계와 주문 처리는 전체 품목 기준입니다. <button className="link-btn" onClick={clearFilters}>{kpiF ? '모두 보기' : '필터 지우기'}</button></div>}
      </section>

      <datalist id="vendor-names">{(q.data?.vendorNames || []).map((v) => <option key={v.id} value={v.name} />)}</datalist>
      <section className="card clip" ref={tableRef} style={{ scrollMarginTop: 16 }}>
        <div className="note" style={{ margin: '16px 24px 0', background: '#F7F9FD', color: '#2A3A6E' }}>
          <Icon name="pencil" size={14} /> <b>업체 이름은 머리글 칸에 직접 입력합니다.</b> 한 번 쓴 이름은 다음 차수에 자동완성으로 뜹니다. 확정 업체 칸에도 바로 적을 수 있습니다.<br />
          품목 아래 <b>기준 금액</b>은 승인자가 조율할 때 본 금액입니다 (지난 주문 → 신청자 견적 → 승인자 입력 순). 없으면 ‘미정’으로 올라오니 견적을 받아 입력합니다. 단가를 넣으면 최저가가 기본 확정 업체가 되고, 칸을 눌러 다른 업체로 바꿀 수 있습니다.
        </div>
        <div className="tbl-wrap" style={{ marginTop: 12 }}>
          <table className="tbl" style={{ minWidth: 760 + colCount * 150 }}>
            <thead>
              <tr>
                <th style={{ width: 40 }}><input type="checkbox" aria-label="주문 가능 품목 모두 선택" checked={readyShown.length > 0 && readyShown.every((i) => sel.has(i.id))} onChange={(e) => setSel(e.target.checked ? new Set(readyShown.map((i) => i.id)) : new Set())} title={filtersOn ? '지금 보이는 품목 중 주문 가능한 것만 고릅니다' : ''} style={{ width: 18, height: 18 }} /></th>
                <th>품목</th>
                <th className="right">수량</th>
                {colNos.map((n) => (
                  <th key={n} className="qcell">
                    <BlurInput label={`업체 ${n} 이름`} value={colName(n)} placeholder="업체명 입력" list="vendor-names" width={134} onSave={(v) => act('final.setColumn', { roundId, column_no: n, vendor_name: v })} />
                    {(colName(n) || quotes.some((q) => q.column_no === n && q.unit_price !== null)) && (
                      <button className="link-btn small" style={{ display: 'block', marginTop: 4, fontWeight: 400, color: '#9E1F17' }} onClick={() => confirm({
                        title: `${n}열${colName(n) ? ` · ${colName(n)}` : ''}을(를) 비울까요?`,
                        lines: ['이 차수에서 아직 주문하지 않은 품목의 이 열 단가 · 메모를 모두 지우고 업체명도 지웁니다.', '이 열로 확정돼 있던 품목은 남은 견적 중 최저가로 다시 확정됩니다.'],
                        irreversible: true,
                        run: () => act('final.clearColumn', { roundId, column_no: n }, (r: any) => `${n}열을 비웠습니다 (${r.cleared}칸)`),
                      })}>열 비우기</button>
                    )}
                  </th>
                ))}
                <th>확정 업체 · 금액</th>
                <th>상태 · 처리</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((it) => {
                const editable = it.status === 'quote_wait' || it.status === 'quoting';
                const hasQuote = quotes.some((x) => x.item_id === it.id && x.unit_price !== null);
                const inputs = editable && (editing === it.id || !hasQuote);
                const prices = colNos.map((n) => quoteOf(it, n)?.unit_price ?? null).filter((p): p is number => p !== null);
                const best = prices.length > 1 ? Math.min(...prices) : null;
                // 납기: 견적마다 일 수로 읽어 가장 빠른 곳 표시, 입고 예상일
                const daysOf = (n: number) => { const x = quoteOf(it, n); return x && x.unit_price !== null ? x.lead_days ?? parseLeadDays(x.note) : null; };
                const allDays = colNos.map(daysOf).filter((v): v is number => v !== null);
                const fastest = allDays.length > 1 && new Set(allDays).size > 1 ? Math.min(...allDays) : null;
                const pickedDays = it.vendor_col !== null ? daysOf(it.vendor_col) : parseLeadDays(it.lead_time);
                const st = it.cat_no_norm ? q.data?.stock[`${it.site_id}|${it.cat_no_norm}`] || 0 : 0;
                const diff = it.unit_price !== null && it.ref_price !== null && it.ref_source !== 'admin' ? it.unit_price - it.ref_price : null;
                const isReturned = !editable && it.status !== 'ordered' && it.status !== 'received';
                return (
                  <tr key={it.id} className={sel.has(it.id) ? 'sel' : ''} style={isReturned ? { background: '#FAF8F3' } : undefined}>
                    <td>{editable && it.vendor_name && it.unit_price !== null && <input type="checkbox" aria-label={`${it.product_name} 선택`} checked={sel.has(it.id)} onChange={() => setSel((x) => { const s = new Set(x); s.has(it.id) ? s.delete(it.id) : s.add(it.id); return s; })} style={{ width: 18, height: 18 }} />}</td>
                    <td style={{ maxWidth: 330 }}>
                      <Kind kind={it.kind} suffix={it.kind === 'common' ? siteName(it.site_id) : `${teamName(it.team_id)} · ${siteName(it.site_id)} 배송`} />
                      <div className="name"><button className="link-btn" style={{ color: '#141A2E', textDecoration: 'none', fontWeight: 600, textAlign: 'left' }} onClick={() => openDrawer(it.id)}>{it.product_name}</button></div>
                      <div className="sub"><span className="mono">{it.cat_no || 'Cat# 없음'}</span> · {[it.brand, it.size].filter(Boolean).join(' · ')}</div>
                      {it.item_no && <div className="mono" style={{ fontSize: 11, color: '#4A5063' }}>품목 번호 {it.item_no}</div>}
                      <div className="sub">신청 <b>{name(it.requester_id)}</b> · 승인 <b>{name(it.approver_id)}</b>{' '}
                        {it.requester_id === it.approver_id && <Tag bg="#E7ECF7" fg="#001871">본인 승인</Tag>}
                        {it.acted_for && <Tag bg="#F9F5EC" fg="#5C4425">대리 승인 · {name(it.approver_id)} ({name(it.acted_for)} 대신)</Tag>}
                      </div>
                      {(it.qr_state === '' || it.qr_state === 'wanted') && (it.status === 'quote_wait' || it.status === 'quoting') && <span className="tag5" style={{ background: '#F1EEE6', border: '1px solid #E2DCCB', color: '#5E5646', marginTop: 2 }}>견적을 넣고 ‘견적 확인 요청’을 보내 주세요 · 승인자 확인 뒤 주문</span>}
                      {it.qr_state === 'requested' && (it.status === 'quote_wait' || it.status === 'quoting') && <span className="tag5" style={{ background: '#FFF4D6', border: '1px solid #EFD58F', color: '#7A4D00', marginTop: 2 }}>승인자 견적 확인 대기 · {mmdd(it.qr_at)} 요청</span>}
                      {it.status === 'rejected' && it.qr_by && <span className="tag5" style={{ background: '#FDECEA', border: '1px solid #F3C7C1', color: '#8A1C12', marginTop: 2 }}>{name(it.qr_by)} 견적 보고 반려 · {mmdd(it.qr_at)} · “{it.decision_reason}”</span>}
                      {it.qr_state === 'approved' && it.status !== 'rejected' && <span className="tag5" style={{ background: qrChanged(it) ? '#FDECEA' : '#E8F4EC', border: `1px solid ${qrChanged(it) ? '#F3C7C1' : '#BFDCC8'}`, color: qrChanged(it) ? '#8A1C12' : '#1E5C35', marginTop: 2 }}>{name(it.qr_by)} 견적 확인 · {mmdd(it.qr_at)}{it.qr_from_qty !== null ? ` · 수량 ${it.qr_from_qty} → ${it.quantity}` : ''}{qrChanged(it) ? ' · 그 뒤 금액이 바뀜, 다시 요청하세요' : ''}</span>}
                      {it.head_action && <span className="tag5" style={{ background: '#F9F5EC', border: '1px solid #E6D9BC', color: '#5C4425', marginTop: 2 }}>{siteName(it.site_id)} 동장이 {it.head_action === 'edit' ? `수량 조정 · ${it.head_from_qty} → ${it.quantity}` : '반려'} · {mmdd(it.head_at)}</span>}
                      <div className="row small" style={{ gap: 6, marginTop: 4 }}><SourceChip source={it.ref_source} /><b className="mono">{it.ref_price !== null ? won(it.ref_price) : ''}</b><span className="muted">{it.ref_price === null ? '기준 금액 없음 · 견적을 받아 입력' : ''}</span></div>
                      {(it.exp_name || it.exp_purpose) && <div className="sub">{it.exp_name ? `실험명: ${it.exp_name}` : ''}{it.exp_name && it.exp_purpose ? ' · ' : ''}{it.exp_purpose ? `목적: ${it.exp_purpose}` : ''}</div>}
                      {it.note && <span className="tag5" style={{ background: '#F3EEE3', color: '#5C4425', marginTop: 2 }}>💬 {it.note}</span>}
                      {st > 0 && <span className="tag5" style={{ background: '#FFF1D6', color: '#7A4D00', marginTop: 2 }}>{siteName(it.site_id)} 재고 {st}개{it.inventory_ack ? ' · 주문자 확인함' : ''}</span>}
                      {it.admin_return_reason && isReturned && <div className="sub" style={{ color: '#82206B' }}>사유: {it.admin_return_reason}</div>}
                    </td>
                    <td className="num">{it.quantity}</td>
                    {colNos.map((n) => {
                      const qt = quoteOf(it, n);
                      const picked = it.vendor_col === n;
                      if (isReturned) return <td key={n} className="qcell muted">—</td>;
                      if (inputs) return (
                        <td key={n} className="qcell">
                          <div className="box">
                            <BlurInput label={`${colName(n) || `업체 ${n}`} 단가`} value={qt?.unit_price != null ? String(qt.unit_price) : ''} mono placeholder="단가" onSave={(v) => act('final.setQuote', { itemId: it.id, column_no: n, unit_price: v, note: qt?.note || '' })} />
                            <BlurInput label={`${colName(n) || `업체 ${n}`} 납기 · 재고`} value={qt?.note || ''} placeholder="납기 · 재고" onSave={(v) => act('final.setQuote', { itemId: it.id, column_no: n, unit_price: qt?.unit_price ?? '', note: v })} />
                          </div>
                        </td>
                      );
                      if (!qt || qt.unit_price === null) return <td key={n} className="qcell"><div className="box" style={{ borderStyle: 'dashed', color: '#9AA0B0', minHeight: 64, justifyContent: 'center', alignItems: 'center', fontSize: 13 }}>견적 없음</div></td>;
                      return (
                        <td key={n} className="qcell">
                          <button className={`box${picked ? ' picked' : ''}`} disabled={!editable} style={{ minHeight: 64, width: '100%', textAlign: 'left', cursor: editable ? 'pointer' : 'default' }}
                            title={editable ? (picked ? '확정한 업체입니다. 다시 누르면 확정이 풀립니다' : '이 업체로 확정') : ''}
                            onClick={() => editable && act('final.select', { itemId: it.id, column_no: picked ? null : n }, picked ? '확정을 풀었습니다' : `${colName(n) || `업체 ${n}`}로 확정했습니다`)}>
                            <span className="row between" style={{ flexWrap: 'nowrap', gap: 4 }}><b className="mono">{won(qt.unit_price)}</b><span className="row" style={{ gap: 3, flexWrap: 'nowrap' }}>{best !== null && qt.unit_price === best && <span className="tag5" style={{ border: '1px solid #8B6F4E', color: '#5C4425', fontWeight: 700, fontSize: 11 }}>최저</span>}{fastest !== null && daysOf(n) === fastest && <span className="tag5" style={{ border: '1px solid #2E7D4F', color: '#1E5C35', fontWeight: 700, fontSize: 11 }}>빠름</span>}</span></span>
                            <span className="small" style={{ color: qt.note ? '#4A5063' : '#9AA0B0' }}>납기 {qt.note || '미기재'}</span>
                            {daysOf(n) !== null && <span className="small muted">입고 예상 {expDate(daysOf(n)!)}</span>}
                          </button>
                        </td>
                      );
                    })}
                    <td style={{ minWidth: 172, background: it.unit_price !== null && !isReturned ? '#F7F9FD' : undefined }}>
                      {isReturned ? <span className="small muted">승인자 확인 후 다시 올라옵니다</span> : editable ? (
                        <div className="col" style={{ gap: 4 }}>
                          <BlurInput label="확정 업체" value={it.vendor_name} placeholder="업체명 직접 입력" list="vendor-names" onSave={(v) => act('final.confirm', { itemId: it.id, vendor_name: v })} />
                          {it.unit_price !== null && !inputs ? (
                            <span className="col" style={{ gap: 0 }}><b className="mono">{won(it.unit_price * it.quantity)}</b><span className="small muted mono">{won(it.unit_price)} × {it.quantity}</span>
                              <span className="small" style={{ color: it.lead_time ? '#4A5063' : '#B42318' }}>납기 {it.lead_time || '미기재'}{pickedDays !== null ? ` · 입고 예상 ${expDate(pickedDays)}` : ''}</span>
                              {fastest !== null && pickedDays !== null && pickedDays > fastest && <span className="small" style={{ color: '#9E5B00' }}>가장 빠른 업체보다 {pickedDays - fastest}일 늦음</span>}</span>
                          ) : (
                            <BlurInput label="확정 단가" value={it.unit_price != null ? String(it.unit_price) : ''} mono placeholder="확정 단가" onSave={(v) => act('final.confirm', { itemId: it.id, unit_price: v })} />
                          )}
                          {diff !== null && <span className="small" style={{ color: diff > 0 ? '#9E1F17' : diff < 0 ? '#145C36' : '#5E6273' }}>{diff === 0 ? '지난 주문 금액과 같음' : `${it.ref_source === 'last_order' ? '지난 주문' : '기준 금액'}보다 ${diff > 0 ? '+' : '−'}${won(Math.abs(diff))}`}</span>}
                        </div>
                      ) : (
                        <div className="col" style={{ gap: 2 }}><span className="bold">{it.vendor_name || '—'}</span><span className="mono small">{it.amount !== null ? won(it.amount) : ''}</span></div>
                      )}
                    </td>
                    <td className="nowrap">
                      <div className="col" style={{ gap: 6, alignItems: 'flex-start' }}>
                        <StatusChip status={it.status} />
                        {editable && hasQuote && (editing === it.id
                          ? <span className="row" style={{ gap: 4 }}><button className="btn primary sm" onClick={() => { (document.activeElement as HTMLElement)?.blur(); setTimeout(() => setEditing(null), 50); }}>견적 저장</button><button className="btn ghost sm" onClick={() => setEditing(null)}>취소</button></span>
                          : <button className="btn outline sm" onClick={() => setEditing(it.id)}>견적 수정</button>)}
                        {editable && editedNote(it) && <span className="sub">{editedNote(it)}</span>}
                        {editable && <button className="btn outline sm" onClick={() => returnDialog(it)}>수정 요청 · 반려</button>}
                        {isReturned && it.admin_returned_at && <span className="sub">{name(it.approver_id)}에게 {it.admin_return_mode === 'reject' ? '반려 통보' : '반송'} · {mmdd(it.admin_returned_at)}</span>}
                        {it.status === 'ordered' && <span className="sub">{mmdd(it.ordered_at)} 주문{it.expected_on ? ` · 입고 예상 ${mmdd(it.expected_on)}` : ''}</span>}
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

      <div className="split">
        <section className="card pad col a" style={{ gap: 10, flex: '2 1 480px' }}>
          <h2>업체별 확정 내역</h2>
          {vendorsSplit.length === 0 && <span className="muted small">아직 업체를 확정한 품목이 없습니다.</span>}
          {vendorsSplit.map(({ v, todo, done }) => {
            const amt = (xs: OrderItem[]) => sum(xs.map((i) => i.unit_price! * i.quantity));
            const shownRows = openVendor === `${v}|todo` ? todo : openVendor === `${v}|done` ? done : [];
            const tog = (k: string) => setOpenVendor(openVendor === k ? '' : k);
            const po = todo.length ? todo : done;
            return (
            <div key={v} style={{ borderBottom: '1px solid #ECE8DE', padding: '8px 0', opacity: todo.length ? 1 : 0.75 }}>
              <div className="row between">
                <span className="row" style={{ gap: 8 }}><b>{v}</b>
                  {todo.length > 0 && <button className="link-btn small" aria-expanded={openVendor === `${v}|todo`} title="누르면 주문 전 품목을 봅니다" onClick={() => tog(`${v}|todo`)}>주문 전 {todo.length}품목 {openVendor === `${v}|todo` ? '▲' : '▼'}</button>}
                  {done.length > 0 && <button className="link-btn small muted" aria-expanded={openVendor === `${v}|done`} title="누르면 이미 주문한 품목을 봅니다" onClick={() => tog(`${v}|done`)}>주문 완료 {done.length}품목 {openVendor === `${v}|done` ? '▲' : '▼'}</button>}</span>
                <span className="row"><span className="col" style={{ gap: 0, alignItems: 'flex-end' }}>{todo.length > 0 && <b className="mono">{won(amt(todo))}</b>}{done.length > 0 && <span className="small muted mono">주문 완료 {won(amt(done))}</span>}</span>
                  <button className="btn outline sm" title={todo.length ? '주문 전 품목으로 발주 리스트를 만듭니다' : '이미 주문한 품목의 발주 리스트'} onClick={() => downloadPo(po, false, `발주리스트_${roundName.replace(/\s/g, '')}_${v}_${ymd()}.xlsx`)}>발주 리스트 엑셀</button></span>
              </div>
              {shownRows.length > 0 && ((rows: OrderItem[]) => (
                <table className="tbl" style={{ marginTop: 8, background: '#FAF8F3', borderRadius: 10 }}>
                  <thead><tr><th>품목 번호</th><th>품목</th><th>구분</th><th className="right">수량</th><th className="right">단가</th><th className="right">금액</th><th>납기</th><th>상태</th></tr></thead>
                  <tbody>{rows.slice().sort((a, b) => (a.item_no || '').localeCompare(b.item_no || '')).map((i) => (
                    <tr key={i.id}>
                      <td className="mono small">{i.item_no || '—'}</td>
                      <td><button className="link-btn" style={{ color: '#141A2E', textDecoration: 'none', fontWeight: 600, textAlign: 'left' }} onClick={() => openDrawer(i.id)}>{i.product_name}</button><div className="sub"><span className="mono">{i.cat_no || 'Cat# 없음'}</span>{i.size ? ` · ${i.size}` : ''} · 신청 {name(i.requester_id)}</div></td>
                      <td className="small">{i.kind === 'common' ? `공용 · ${siteName(i.site_id)}` : `개인 · ${teamName(i.team_id)}`}</td>
                      <td className="num">{i.quantity}</td>
                      <td className="num">{won(i.unit_price)}</td>
                      <td className="num bold">{won(i.unit_price! * i.quantity)}</td>
                      <td className="small">{i.lead_time || '—'}</td>
                      <td><StatusChip status={i.status} />{i.qr_state === 'requested' && <div className="sub">승인자 확인 대기</div>}{i.qr_state === 'wanted' && <div className="sub">견적 확인 요청 필요</div>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              ))(shownRows)}
            </div>
            );
          })}
          <div className="row between" style={{ borderTop: '2px solid #141A2E', paddingTop: 8 }}><span className="bold">주문 전 합계</span><b className="mono" style={{ fontSize: 18 }}>{won(sum(vendorsSplit.flatMap((x) => x.todo.map((i) => i.unit_price! * i.quantity))))}</b></div>
          {vendorsSplit.some((x) => x.done.length) && <div className="row between small muted"><span>이번 차수 주문 완료</span><span className="mono">{won(sum(vendorsSplit.flatMap((x) => x.done.map((i) => i.unit_price! * i.quantity))))}</span></div>}
        </section>
        <section className="col" style={{ gap: 12, flex: '1 1 320px', background: '#001871', color: '#fff', borderRadius: 16, padding: 24 }}>
          <h2 style={{ color: '#fff' }}>주문 처리</h2>
          <div style={{ background: '#fff', borderRadius: 10, padding: 8 }}><div className="small bold" style={{ color: '#001871', margin: '0 0 4px 2px' }}>{selReady.length ? `선택한 ${selReady.length}건 · ${won(sum(selReady.map((i) => i.unit_price! * i.quantity)))}` : filtersOn ? '지금 보이는 확정 품목' : '확정 품목 전체'}의 팀 · 사이트 이번 달 예산</div>{selBudget.length ? <BudgetChips rows={selBudget} /> : <div className="small muted" style={{ padding: '2px 4px' }}>확정된 품목이 없습니다.</div>}</div>
          <label className="field" style={{ maxWidth: 220 }}><span className="lbl" style={{ color: '#D3DAF0' }}>주문일</span><input className="input" type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} style={{ background: '#0D2580', borderColor: '#3A4F9A', color: '#fff' }} /></label>
          <div className="row">
            <button className="btn sm" style={{ background: 'transparent', border: '1px solid #3A4F9A', color: '#D3DAF0' }} disabled={!readyShown.length} onClick={() => setSel(new Set(readyShown.map((i) => i.id)))}>{filtersOn ? `보이는 확정 품목 모두 고르기 (${readyShown.length})` : '확정 품목 모두 고르기'}</button>
            <button className="btn sm" style={{ background: 'transparent', border: '1px solid #EFD58F', color: '#FFE7A8' }} disabled={!selReady.length} title="견적가를 승인자(팀장 · 공용물품 관리자)에게 다시 확인받습니다. 승인 · 수량 조정 · 반려 결과는 품목에 표시됩니다." onClick={reviewDialog}>선택 {selReady.length}건 견적 확인 요청</button>
            {selWaiting.length > 0 && <button className="btn sm" style={{ background: 'transparent', border: '1px solid #3A4F9A', color: '#D3DAF0' }} onClick={cancelReview}>확인 요청 거두기 {selWaiting.length}</button>}
            <button className="btn" style={{ background: '#fff', color: '#001871' }} disabled={!selOrder.length} title="승인자 견적 확인을 받은 품목만 주문할 수 있습니다" onClick={orderDialog}>확인 받은 {selOrder.length}건 주문 처리</button>
          </div>
        </section>
      </div>
    </>
  );
}

/** ④-3 발주 리스트 엑셀 */
function PoPanel({ vendors, active, returned, file, onClose, onDownload }: { vendors: [string, OrderItem[]][]; active: OrderItem[]; returned: OrderItem[]; file: string; onClose: () => void; onDownload: (rows: OrderItem[], split: boolean) => void }) {
  const [split, setSplit] = useState(true);
  const [orderedOnly, setOrderedOnly] = useState(false);
  const rows = vendors.flatMap(([, xs]) => xs).filter((i) => !orderedOnly || i.status === 'ordered' || i.status === 'received');
  const waitN = active.filter((i) => !i.vendor_name || i.unit_price === null).length;
  return (
    <section className="card pad col" style={{ gap: 14, borderColor: '#B4C0E0' }}>
      <div className="row between"><div className="col" style={{ gap: 2 }}><h2>발주 리스트 엑셀</h2><span className="small muted">업체를 확정한 {rows.length}품목 · {won(sum(rows.map((i) => i.unit_price! * i.quantity)))} · 견적 대기 {waitN}건과 돌려보낸 {returned.length}건은 들어가지 않습니다</span></div><button className="btn ghost sm" onClick={onClose}>닫기</button></div>
      <div className="split">
        <div className="col a" style={{ gap: 6, flex: '1 1 320px' }}>
          {vendors.length === 0 && <span className="muted small">아직 업체를 확정한 품목이 없습니다.</span>}
          {vendors.map(([v, xs]) => {
            const ys = xs.filter((i) => !orderedOnly || i.status === 'ordered' || i.status === 'received');
            return <div key={v} className="row between" style={{ borderBottom: '1px solid #ECE8DE', padding: '6px 0' }}><b>{v}</b><span className="small muted">{ys.length}품목</span><b className="mono">{won(sum(ys.map((i) => i.unit_price! * i.quantity)))}</b></div>;
          })}
        </div>
        <div className="col" style={{ gap: 8, flex: '1 1 320px' }}>
          <label className="check"><input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} />업체별로 시트 나누기</label>
          <label className="check"><input type="checkbox" checked={orderedOnly} onChange={(e) => setOrderedOnly(e.target.checked)} />주문 처리한 품목만 넣기</label>
          <div className="note"><b>들어가는 열</b> 주문일 · 품목 번호 · Product name · Cat# · Brand · Size · 수량 · 단가 · 금액 · 납기 · 배송지 · 주문자 · 구분(공용 사이트 / 개인 팀) · 비고</div>
          <div className="row"><button className="btn primary" disabled={!rows.length} onClick={() => onDownload(rows, split)}><Icon name="download" />엑셀 파일 받기</button><span className="mono small">{file}</span></div>
          <span className="small muted">{split ? '업체마다 시트 하나 + 전체 시트' : '시트 하나에 업체 순으로'}{orderedOnly ? ` · 주문 처리한 ${rows.length}건만` : ''}</span>
        </div>
      </div>
    </section>
  );
}

/** ④-2 견적서 엑셀 반영: 품목 번호로 맞춰 줄마다 결과를 미리 보고 반영 */
function ImportPanel({ roundId, items, quotes, colNos, colName, onClose, onDone }: {
  roundId: string; items: OrderItem[]; quotes: Quote[]; colNos: number[]; colName: (n: number) => string; onClose: () => void; onDone: (msg: string) => void;
}) {
  const act = useAct();
  const confirm = useConfirm();
  const [file, setFile] = useState<{ name: string; vendor: string; rows: { item_no: string; price: number | null; note: string; name: string; qty: number | '' }[] } | null>(null);
  // 여러 업체를 한 파일에 나란히 적은 견적서 (단가 열이 여럿)
  type Group = { vendor: string; rows: { item_no: string; price: number | null; note: string }[] };
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [gcol, setGcol] = useState<Record<number, number>>({});
  const [col, setCol] = useState<number | null>(null);
  const [err, setErr] = useState('');
  // 새 업체 열: 지금 열 다음 번호로 만들고, 반영할 때 업체명을 붙인다
  const nextCol = Math.max(0, ...colNos) + 1;
  const [newName, setNewName] = useState('');
  const isNew = col !== null && !colNos.includes(col);
  const inputRef = useRef<HTMLInputElement>(null);
  const read = async (f: File) => {
    setErr('');
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const ws = wb.Sheets['견적서'] || wb.Sheets[wb.SheetNames[0]];
      const aoa: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
      const hi = aoa.findIndex((r) => r.some((c) => String(c).replace(/\s/g, '') === '품목번호'));
      if (hi < 0) throw new Error('‘품목 번호’ 머리글을 찾지 못했습니다. 견적 요청서 양식인지 확인하세요.');
      const head = aoa[hi].map((c) => String(c).replace(/\s/g, ''));
      const ix = (...names: string[]) => head.findIndex((h) => names.some((n) => h.startsWith(n)));
      const iNo = ix('품목번호'), iPrice = ix('단가'), iLead = ix('납기'), iNote = ix('비고'), iName = ix('Productname', '품목'), iQty = ix('수량');
      const vendor = String(ws['B5']?.v ?? '').trim();
      const priceIdx = head.map((h, i) => (h.startsWith('단가') ? i : -1)).filter((i) => i >= 0);
      if (priceIdx.length > 1) {
        // 업체 이름은 머리글 바로 윗줄(같은 열 또는 그 묶음 안)에서 찾는다
        const up = aoa[hi - 1] || [];
        const gs: Group[] = priceIdx.map((pi, gi) => {
          const end = priceIdx[gi + 1] ?? head.length;
          let name = '';
          for (let j = pi; j < end && !name; j++) name = String(up[j] ?? '').trim();
          for (let j = pi - 1; j > (priceIdx[gi - 1] ?? -1) && !name; j--) name = String(up[j] ?? '').trim();
          const li = head.findIndex((h, j) => j > pi && j < end && h.startsWith('납기'));
          return {
            vendor: name || `업체 ${gi + 1}`,
            rows: aoa.slice(hi + 1).filter((r) => String(r[iNo] ?? '').trim()).map((r) => {
              const p = String(r[pi] ?? '').replace(/[,\s원₩]/g, '');
              return { item_no: String(r[iNo]).trim(), price: p && Number.isFinite(Number(p)) ? Number(p) : null, note: li >= 0 ? String(r[li] ?? '').trim() : '' };
            }),
          };
        });
        // 견적서에 적힌 업체 순서대로 1열, 2열, 3열 … (열 이름도 파일의 업체 이름으로 맞춘다)
        const map: Record<number, number> = {};
        gs.forEach((_g, gi) => { map[gi] = Math.min(12, gi + 1); });
        setGroups(gs);
        setGcol(map);
        setFile({ name: f.name, vendor: '', rows: [] });
        return;
      }
      setGroups(null);
      const rows = aoa.slice(hi + 1).filter((r) => String(r[iNo] ?? '').trim()).map((r) => {
        const p = String(r[iPrice] ?? '').replace(/[,\s원₩]/g, '');
        const lead = iLead >= 0 ? String(r[iLead] ?? '').trim() : '';
        const extra = iNote >= 0 ? String(r[iNote] ?? '').trim() : '';
        return { item_no: String(r[iNo]).trim(), price: p && Number.isFinite(Number(p)) ? Number(p) : null, note: [lead, extra].filter(Boolean).join(' · '), name: iName >= 0 ? String(r[iName] ?? '') : '', qty: iQty >= 0 && r[iQty] !== '' ? Number(r[iQty]) : '' as const };
      });
      setFile({ name: f.name, vendor, rows });
      const same = colNos.find((n) => vendor && colName(n) === vendor);
      setCol(same ?? null);
      setNewName(vendor);
    } catch (e: any) {
      setErr(e.message || '파일을 읽지 못했습니다.');
    }
  };
  const byNo = new Map(items.map((i) => [i.item_no, i]));
  const preview: ImportRow[] = (file?.rows || []).map((r) => {
    const it = byNo.get(r.item_no);
    const base = { item_no: r.item_no, name: it?.product_name || r.name || '—', qty: it?.quantity ?? r.qty, price: r.price, note: r.note };
    if (!it) return { ...base, result: '이번 차수에 없는 품목 번호 · 건너뜀', tone: 'bad', apply: false };
    if (r.price === null) return { ...base, result: '단가 빈칸 · 건너뜀', tone: 'skip', apply: false };
    if (it.status === 'revision_requested' || it.status === 'rejected') return { ...base, result: '승인자에게 돌려보낸 품목 · 건너뜀', tone: 'skip', apply: false };
    if (it.status === 'ordered' || it.status === 'received') return { ...base, result: '이미 주문 처리한 품목 · 건너뜀', tone: 'skip', apply: false };
    const cur = col ? quotes.find((x) => x.item_id === it.id && x.column_no === col) : undefined;
    if (cur?.unit_price === r.price && (cur?.note || '') === r.note) return { ...base, result: '지금 값과 같음', tone: 'same', apply: false };
    if (cur?.unit_price != null) return { ...base, result: `덮어씀 · 지금 ${won(cur.unit_price)}`, tone: 'over', apply: true };
    return { ...base, result: '새로 넣음', tone: 'new', apply: true };
  });
  const applyN = preview.filter((p) => p.apply).length;
  const sameN = preview.filter((p) => p.tone === 'same').length;
  const vendorName = col ? (isNew ? newName.trim() : colName(col) || file?.vendor || '') : '';
  const apply = () =>
    confirm({
      title: `${applyN}줄을 반영할까요?`,
      lines: [`${file!.name} → ${col}열 · ${vendorName || `업체 ${col}`}`, `새로 넣음 ${preview.filter((p) => p.tone === 'new').length}줄 · 덮어씀 ${preview.filter((p) => p.tone === 'over').length}줄 · 건너뜀 ${preview.length - applyN - sameN}줄`, '반영 뒤에도 칸마다 ‘견적 수정’으로 고칠 수 있습니다.'],
      run: () => act('final.importQuotes', { roundId, column_no: col, vendor_name: isNew ? newName.trim() : colName(col!) ? '' : file!.vendor, file: file!.name, rows: preview.filter((p) => p.apply).map((p) => ({ item_no: p.item_no, unit_price: p.price, note: p.note })) }, '견적서를 반영했습니다')
        .then((r: any) => onDone(`${file!.name}에서 ${r.applied}줄을 ‘${vendorName || `${col}열`}’ 열에 반영했습니다. 반영한 칸은 ‘견적 수정’으로 고칠 수 있습니다.`)),
    });
  return (
    <section className="card pad col" style={{ gap: 14, borderColor: '#B4C0E0' }}>
      <div className="row between">
        <div className="col" style={{ gap: 2, maxWidth: 860 }}><h2>견적서 엑셀 반영</h2><span className="small muted">업체가 ‘견적 요청서’ 양식에 단가와 납기를 채워 보낸 파일을 올리면, <b>품목 번호</b>로 맞춰 고른 업체 열에 넣습니다. 반영하기 전에 아래에서 줄마다 결과를 확인합니다.</span></div>
        <button className="btn ghost sm" onClick={onClose}>닫기</button>
      </div>
      <div className="row" style={{ alignItems: 'flex-start' }}><span className="step">1</span><b>올린 파일</b></div>
      <div className="dashed row" style={{ padding: '14px 16px' }}>
        <input ref={inputRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
        {file ? (
          <><span style={{ color: '#145C36' }}><Icon name="list" /></span><span className="col" style={{ gap: 0 }}><b className="mono">{file.name}</b><span className="small muted">{groups ? `업체 ${groups.length}곳이 나란히 있는 견적서 · ${groups.map((g) => g.vendor).join(', ')}` : `파일에 적힌 업체명: ${file.vendor || '(없음)'} · ${file.rows.length}줄`}</span></span><div className="grow" /><button className="btn outline sm" onClick={() => inputRef.current?.click()}>다른 파일 고르기</button></>
        ) : (
          <><span className="muted small">업체가 보낸 견적서(.xlsx)를 고르세요.</span><div className="grow" /><button className="btn primary sm" onClick={() => inputRef.current?.click()}><Icon name="upload" />파일 고르기</button></>
        )}
      </div>
      {err && <div className="err">{err}</div>}
      {file && groups && (() => {
        const byNo = new Map(items.map((i) => [i.item_no, i]));
        const ok = (r: Group['rows'][number]) => { const it = byNo.get(r.item_no); return !!it && r.price !== null && (it.status === 'quote_wait' || it.status === 'quoting'); };
        // 줄이 빠지는 이유 (업체마다)
        const why = (r: Group['rows'][number]) => {
          const it = byNo.get(r.item_no);
          if (!it) return '이번 차수에 없는 품목 번호';
          if (r.price === null) return '단가 빈칸';
          if (it.status === 'ordered' || it.status === 'received') return '이미 주문 처리한 품목';
          if (it.status === 'revision_requested' || it.status === 'rejected') return '승인자에게 돌려보낸 품목';
          if (it.status !== 'quote_wait' && it.status !== 'quoting') return '아직 견적 단계가 아닌 품목';
          return '';
        };
        const reasons = (g: Group) => {
          const m = new Map<string, number>();
          g.rows.forEach((x) => { const w = why(x); if (w) m.set(w, (m.get(w) || 0) + 1); });
          return [...m].map(([k, n]) => `${k} ${n}`).join(' · ');
        };
        const used = Object.values(gcol);
        const dup = used.some((v, i) => used.indexOf(v) !== i);
        const normV = (v: string) => v.replace(/\s/g, '').toLowerCase();
        // 그 열에 다른 업체가 있으면 먼저 비우고 넣는다 (값이 섞이지 않게)
        const replaces = (gi: number) => { const c = gcol[gi]; return !!colName(c) && normV(colName(c)) !== normV(groups[gi].vendor); };
        const applyAll = () => confirm({
          title: `업체 ${groups.length}곳의 견적을 한꺼번에 넣을까요?`,
          lines: [
            ...groups.map((g, gi) => `${gcol[gi]}열 ← ${g.vendor} · ${g.rows.filter(ok).length}줄${replaces(gi) ? ` (지금 ${colName(gcol[gi])} 열 → 값을 지우고 ${g.vendor}(으)로 바꿈)` : !colName(gcol[gi]) ? ' (새 열)' : ''}`),
            ...(groups.some((_g, gi) => replaces(gi)) ? ['이름이 바뀌는 열은 이 차수에서 아직 주문하지 않은 품목의 기존 단가를 먼저 지웁니다.'] : []),
          ],
          run: async () => {
            let n = 0;
            for (const [gi, g] of groups.entries()) {
              const c = gcol[gi];
              if (replaces(gi)) await act('final.clearColumn', { roundId, column_no: c });
              const r: any = await act('final.importQuotes', { roundId, column_no: c, vendor_name: g.vendor, file: file!.name, rows: g.rows.filter(ok).map((x) => ({ item_no: x.item_no, unit_price: x.price, note: x.note })) });
              n += r.applied;
            }
            onDone(`${file!.name}에서 업체 ${groups.length}곳 · ${n}칸을 넣었습니다. 칸마다 ‘견적 수정’으로 고칠 수 있습니다.`);
          },
        });
        return (
          <>
            <div className="row"><span className="step">2</span><b>업체별로 넣을 열</b><span className="small muted">한 파일에 업체 {groups.length}곳이 나란히 있습니다. 파일에 적힌 순서대로 1열부터 넣고, 열 이름도 그 업체 이름으로 맞춥니다</span></div>
            <div style={{ border: '1px solid #ECE8DE', borderRadius: 12, overflow: 'auto' }}>
              <table className="tbl" style={{ minWidth: 720 }}>
                <thead><tr><th>파일의 업체</th><th>넣을 열</th><th className="right">넣을 줄</th><th>단가 (품목 번호 순)</th></tr></thead>
                <tbody>{groups.map((g, gi) => (
                  <tr key={gi}>
                    <td className="bold">{g.vendor}</td>
                    <td>
                      <select className="select sm" style={{ width: 'auto' }} value={gcol[gi]} onChange={(e) => setGcol({ ...gcol, [gi]: Number(e.target.value) })}>
                        {Array.from({ length: Math.min(12, Math.max(0, ...colNos.filter((c) => colName(c))) + groups.length) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}열 · {!colName(n) ? `새 열 (${g.vendor})` : normV(colName(n)) === normV(g.vendor) ? colName(n) : `${colName(n)} → ${g.vendor}(으)로 바꿈`}</option>)}
                      </select>
                    </td>
                    <td className="num">{g.rows.filter(ok).length} / {g.rows.length}{reasons(g) && <div className="small" style={{ color: '#9E1F17', fontWeight: 600, textAlign: 'left', whiteSpace: 'normal', minWidth: 160 }}>빠짐: {reasons(g)}</div>}</td>
                    <td className="small mono">{g.rows.slice(0, 4).map((x) => `${x.item_no} ${x.price !== null ? won(x.price) : '—'}`).join(' · ')}{g.rows.length > 4 ? ' …' : ''}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="row between">
              <span className="small">{dup ? <b style={{ color: '#9E1F17' }}>두 업체가 같은 열을 고르고 있습니다. 열을 다르게 골라 주세요.</b> : !groups.some((g) => g.rows.some(ok)) ? <b style={{ color: '#9E1F17' }}>넣을 수 있는 줄이 없습니다. 위 ‘빠짐’ 이유를 확인하세요. 이번 차수에 없는 품목 번호라면 위쪽에서 고른 차수가 맞는지, 이 차수의 ‘견적 요청서 엑셀 받기’로 받은 파일인지 확인해 주세요.</b> : <span className="muted">이미 값이 있는 칸은 파일 값으로 덮어씁니다. 주문 처리한 품목 · 돌려보낸 품목 · 단가가 빈 칸은 건너뜁니다</span>}</span>
              <button className="btn primary" disabled={dup || !groups.some((g) => g.rows.some(ok))} onClick={applyAll}>업체 {groups.length}곳 한꺼번에 넣기</button>
            </div>
          </>
        );
      })()}
      {file && !groups && (
        <>
          <div className="row"><span className="step">2</span><b>넣을 업체 열</b><span className="small muted">파일의 업체명과 같은 열을 먼저 골라 둡니다</span></div>
          <div className="pills">
            {colNos.map((n) => <button key={n} className="pill" aria-pressed={col === n} onClick={() => setCol(n)}>{n}열 · {colName(n) || (n === colNos.length && file.vendor ? `${file.vendor} (새 열)` : '이름 없음')}</button>)}
            {nextCol <= 12 && (
              <button className="pill" aria-pressed={isNew} style={isNew ? undefined : { borderStyle: 'dashed', color: '#001871' }} onClick={() => setCol(nextCol)}>+ 새 업체 열 ({nextCol}열)</button>
            )}
          </div>
          {isNew && (
            <div className="row" style={{ gap: 8 }}>
              <span className="small bold">{col}열 업체명</span>
              <input className="input sm" style={{ width: 240 }} list="vendor-names" autoFocus placeholder="예: 셀라티스" value={newName} onChange={(e) => setNewName(e.target.value)} />
              <span className="small muted">반영하면 최종 주문장에 {col}열이 이 이름으로 생깁니다</span>
            </div>
          )}
          {col && (
            <div style={{ border: '1px solid #ECE8DE', borderRadius: 12, overflow: 'auto' }}>
              <table className="tbl" style={{ minWidth: 820 }}>
                <thead><tr><th>품목 번호</th><th>품목</th><th className="right">수량</th><th className="right">읽은 단가</th><th>납기 · 재고</th><th>결과</th></tr></thead>
                <tbody>{preview.map((p, i) => (
                  <tr key={i} style={p.apply ? undefined : { background: '#FAF8F3' }}>
                    <td className="mono small">{p.item_no}</td><td>{p.name}</td><td className="num">{p.qty}</td><td className="num">{p.price !== null ? won(p.price) : '—'}</td><td className="small">{p.note || '—'}</td>
                    <td className="small" style={{ color: TONE[p.tone], fontWeight: 600 }}>{p.result}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <div className="row between">
            <span className="small">{col ? `파일 ${preview.length}줄 중 ${applyN}줄 반영 · ${sameN}줄 같은 값 · ${preview.length - applyN - sameN}줄 건너뜀` : '넣을 업체 열을 고르세요.'} <span className="muted">반영 뒤에도 칸마다 ‘견적 수정’으로 고칠 수 있습니다</span></span>
            <button className="btn primary" disabled={!col || !applyN || (isNew && !newName.trim())} title={isNew && !newName.trim() ? '새 업체 열의 업체명을 적어 주세요' : ''} onClick={apply}>{applyN}줄 반영하기</button>
          </div>
        </>
      )}
    </section>
  );
}

