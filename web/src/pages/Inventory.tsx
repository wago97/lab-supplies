import { catNorm } from '../../../server/src/domain/catNorm';
import { useEffect, useMemo, useState } from 'react';
import { shrinkImage } from '../lib/image';
import { matchLabel } from '../../../server/src/domain/labelMatch';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { Tag, TempChip } from '../components/Chips';
import { dateKo, mmdd, relTime, TEMP, TEMP_OPTIONS, todayKst } from '../lib/format';
import { Icon } from '../components/Icons';
import { useToast } from '../components/Toast';
import { exportList, ymd } from '../lib/xlsx';
import type { InventoryItem, InventoryUsage, Temp } from '../../../server/src/types';
import { isAdminish } from '../../../server/src/domain/scope';

type Data = { items: InventoryItem[]; myUsages: InventoryUsage[]; frequent: string[]; onOrder: Record<string, any>; lastAudit: Record<string, { at: string; user_id: string; checked_count: number; changed_count: number }> };

export function Inventory() {
  const { siteId } = useParams();
  const [params] = useSearchParams();
  const { me } = useSession();
  const q = useQuery({ queryKey: ['inventory'], queryFn: () => api<Data>('inventory') });
  if (!siteId && params.get('need') === '1') {
    // 홈 '주문이 필요한 재고'에서 왔을 때: 실제로 주문이 필요한 품목이 있는 내 담당 사이트로 (여러 곳이면 가장 많은 곳)
    if (!q.data) return <div className="empty">불러오는 중…</div>;
    const mineSites = needSitesFor(me, q.data.items);
    const go = mineSites[0]?.[0] || me.scope.managerSiteIds[0] || me.scope.headSiteIds[0] || me.user.work_site_id || me.sites[0]?.id;
    if (go) return <Navigate to={`/inventory/${go}?need=1`} replace />;
  }
  return siteId ? <SiteInventory siteId={siteId} data={q.data} loading={q.isLoading} /> : <SitePicker data={q.data} />;
}

function placeText(me: ReturnType<typeof useSession>['me'], r: InventoryItem) {
  const p = me.places.find((x) => x.id === r.storage_place_id);
  return [p?.name, r.location2, r.location3].filter(Boolean).join(' · ') || '미지정';
}

function SitePicker({ data }: { data?: Data }) {
  const { me, name, siteName } = useSession();
  const nav = useNavigate();
  const [term, setTerm] = useState('');
  const t = term.trim().toLowerCase();
  const found = t.length >= 2 ? (data?.items || []).filter((r) => `${r.product_name} ${r.cat_no} ${r.brand}`.toLowerCase().includes(t)) : [];
  // 찾은 품목을 사이트(동) 순서로 묶어 보여 준다
  const order = new Map(me.sites.map((x, i) => [x.id, i]));
  const foundSorted = found.slice().sort((a, b) => (order.get(a.site_id) ?? 99) - (order.get(b.site_id) ?? 99) || a.product_name.localeCompare(b.product_name));
  const bySite = Array.from(foundSorted.reduce((m, r) => m.set(r.site_id, (m.get(r.site_id) || 0) + 1), new Map<string, number>()).entries());
  return (
    <>
      <div className="page-head"><div><h1>재고</h1><p>찾는 품목이 어느 동에 있는지 먼저 검색해 보세요. 사이트를 고르면 그 사이트의 재고를 물품 분류별로 볼 수 있습니다.</p></div></div>
      <section className="card clip">
        <div className="card-head" style={{ alignItems: 'flex-end' }}>
          <div className="col" style={{ gap: 2 }}><h2>모든 사이트에서 찾기</h2><span className="small muted">어디에 있는지 모를 때는 여기서 찾으세요. 어느 사이트 어느 보관 장소에 몇 개 있는지 알려 줍니다.</span></div>
          <input className="input" style={{ maxWidth: 420 }} aria-label="모든 사이트 재고 검색" placeholder="품목명 · Cat# · Brand (예: Lipofectamine, TR2002)" value={term} onChange={(e) => setTerm(e.target.value)} />
        </div>
        {t.length >= 2 && (
          <div className="tbl-wrap">
            {found.length > 0 && <div className="row small" style={{ gap: 6, padding: '10px 24px', flexWrap: 'wrap' }}><b>‘{term.trim()}’ {found.length}개</b>{bySite.map(([sid, n]) => <Link key={sid} to={`/inventory/${sid}`} className="tag5" style={{ background: '#E7ECF7', color: '#001871', textDecoration: 'none', fontWeight: 600 }}>{siteName(sid)} {n}개</Link>)}</div>}
            <table className="tbl" style={{ minWidth: 900 }}>
              <thead><tr><th>사이트</th><th>품목</th><th>Cat#</th><th>용량(규격)</th><th>분류</th><th className="right">수량</th><th>보관 온도</th><th>세부 보관 장소</th></tr></thead>
              <tbody>
                {foundSorted.map((r) => (
                  <tr key={r.id}>
                    <td><Link to={`/inventory/${r.site_id}`} className="bold">{siteName(r.site_id)}</Link></td>
                    <td className="name"><Link to={`/inventory/${r.site_id}?q=${encodeURIComponent(r.cat_no || r.product_name)}&hl=${r.id}`} style={{ color: '#141A2E', fontWeight: 600 }} title="그 동 재고에서 이 품목을 바로 봅니다 (− · + · 다 씀 · 수정)">{r.product_name}</Link></td><td className="mono small">{r.cat_no}</td><td>{r.size}</td><td>{r.category}</td>
                    <td className="num">{r.quantity}</td><td><TempChip temp={r.storage_temp} /></td><td>{placeText(me, r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {found.length === 0 && <div className="empty">어느 사이트 재고에도 없습니다. <Link to="/order">주문 요청하기</Link></div>}
          </div>
        )}
      </section>
      <div className="grid4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))' }}>
        {me.sites.filter((s) => s.active).map((s) => (
          <button key={s.id} className="kpi" style={{ gap: 8 }} onClick={() => nav(`/inventory/${s.id}`)}>
            <span style={{ fontSize: 22, fontWeight: 700, color: '#001871' }}>{s.name}</span>
            <span className="s">{s.hint || '보관 장소 미등록'}</span>
            <span className="s">공용물품 관리자 {s.manager_user_id ? name(s.manager_user_id) : '지정 필요'} · 품목 {(data?.items || []).filter((r) => r.site_id === s.id).length}</span>
            {t.length >= 2 && <span className="small bold" style={{ color: found.some((r) => r.site_id === s.id) ? '#1E5C35' : '#9AA0B0' }}>{found.some((r) => r.site_id === s.id) ? `‘${term.trim()}’ ${found.filter((r) => r.site_id === s.id).length}개 있음` : `‘${term.trim()}’ 없음`}</span>}
            <span className="bold small" style={{ color: '#001871' }}>재고 보기 →</span>
          </button>
        ))}
      </div>
    </>
  );
}

type OnOrder = { qty: number; pending: number; ordered: number; expected_on: string; lines: { round_id: string; requester_id: string; vendor_name: string; status: string; quantity: number; expected_on: string }[] };
/** 주문 필요: 재고 소진(0) 또는 ‘거의 떨어짐’ 신고 */
const INV_PAGE = 10;
const needsOrder = (r: InventoryItem) => r.quantity <= 0 || !!r.low_at;
/** 왼쪽 물품 분류: 분류(Product group), 없으면 실험 분류, 둘 다 없을 때만 '미분류' */
const groupOf = (r: InventoryItem) => r.category || r.exp_category || '미분류';
/** 내가 관리하는 사이트(공용물품 관리자 · 동장, 행정 · 사이트 관리자는 전체) 중 주문이 필요한 품목이 있는 곳: [사이트, 개수] 많은 순 */
function needSitesFor(me: ReturnType<typeof useSession>['me'], items: InventoryItem[]): [string, number][] {
  const s = me.scope;
  const manage = new Set(s.siteAdmin || s.adminOfficer ? me.sites.map((x) => x.id) : [...s.managerSiteIds, ...s.headSiteIds]);
  const m = new Map<string, number>();
  for (const r of items) if (manage.has(r.site_id) && needsOrder(r)) m.set(r.site_id, (m.get(r.site_id) || 0) + 1);
  return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
}
const TEMP_WORDS: Record<string, string> = { RT: '실온 rt 상온', '4C': '4도 냉장 4c 4℃', '-20C': '-20 영하20 냉동 −20℃', '-80C': '-80 영하80 초저온 deep −80℃', '-196C': '-196 영하196 ln2 질소 탱크 −196℃', '': '모름 미지정' };

function SiteInventory({ siteId, data, loading }: { siteId: string; data?: Data; loading: boolean }) {
  const { me, name, siteName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const toast = useToast();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const site = me.sites.find((s) => s.id === siteId);
  const s = me.scope;
  const canManage = isAdminish(s) || s.managerSiteIds.includes(siteId) || s.headSiteIds.includes(siteId) || (s.leadTeamIds.length > 0 && me.user.work_site_id === siteId);
  const [cat, setCat] = useState<string>(params.get('need') === '1' ? '__need' : '');
  const [term, setTerm] = useState(params.get('q') || '');
  // '모든 사이트에서 찾기'에서 품목을 눌러 왔으면 그 줄을 노랗게 표시하고 그 자리로
  const hl = params.get('hl') || '';
  useEffect(() => { setTerm(params.get('q') || ''); }, [params]); // eslint-disable-line
  useEffect(() => { if (hl && data) setTimeout(() => document.getElementById(`inv-${hl}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); }, [hl, !!data]); // eslint-disable-line
  const [pick, setPick] = useState<string[]>([]);
  const [edit, setEdit] = useState<InventoryItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [labelOpen, setLabelOpen] = useState(false);
  const [audit, setAudit] = useState(false);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ file: string; n: number } | null>(null);
  const rows = (data?.items || []).filter((r) => r.site_id === siteId);
  const onOrder = (r: InventoryItem): OnOrder | undefined => (r.cat_no_norm ? data?.onOrder?.[`${siteId}|${r.cat_no_norm}`] : undefined);
  const freqCount = useMemo(() => {
    const m: Record<string, number> = {};
    (data?.frequent || []).filter((k) => k.startsWith(`${siteId}|`)).forEach((k) => (m[k.split('|')[1]] = 1));
    return m;
  }, [data, siteId]);
  const isFreq = (r: InventoryItem) => !!freqCount[r.cat_no_norm];
  const usedByMe = (r: InventoryItem) => (data?.myUsages || []).filter((u) => u.inventory_item_id === r.id && !u.undone_at).reduce((n, u) => n + u.quantity, 0);
  const cats = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => m.set(groupOf(r), (m.get(groupOf(r)) || 0) + 1));
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);
  const t = term.trim().toLowerCase();
  // Cat#는 하이픈 · 띄어쓰기를 무시하고도 맞춘다 (11965-092 = 11965092)
  const tCat = catNorm(term);
  const match = (r: InventoryItem) => !t || (tCat.length >= 3 && r.cat_no_norm.includes(tCat)) || `${r.product_name} ${r.cat_no} ${r.brand} ${r.size} ${placeText(me, r)} ${TEMP_WORDS[r.storage_temp] || ''} ${isFreq(r) ? '자주 주문' : ''}`.toLowerCase().includes(t);
  const inCat = (r: InventoryItem) => !cat || (cat === '__freq' ? isFreq(r) : cat === '__need' ? needsOrder(r) : cat === '__used' ? r.quantity <= 0 : groupOf(r) === cat);
  let shown = rows.filter(inCat).filter(match);
  shown = audit
    ? shown.sort((a, b) => placeText(me, a).localeCompare(placeText(me, b), 'ko') || a.product_name.localeCompare(b.product_name, 'ko'))
    // 주문이 필요한 품목(거의 떨어짐 · 재고 소진)을 위로
    : shown.sort((a, b) => Number(needsOrder(b)) - Number(needsOrder(a)) || a.product_name.localeCompare(b.product_name));
  // 한 쪽에 10개씩 (분류 · 검색 · 실사를 바꾸면 첫 쪽으로)
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [cat, term, audit, siteId]);
  const lastPage = Math.max(0, Math.ceil(shown.length / INV_PAGE) - 1);
  const pageRows = shown.slice(Math.min(page, lastPage) * INV_PAGE, Math.min(page, lastPage) * INV_PAGE + INV_PAGE);
  const myUsages = (data?.myUsages || []).filter((u) => rows.some((r) => r.id === u.inventory_item_id));
  const catLabel = cat === '' ? '전체' : cat === '__freq' ? `자주 주문 (${me.settings.freq_window_months}개월 ${me.settings.freq_min_orders}회 이상)` : cat === '__need' ? '주문이 필요한 품목' : cat === '__used' ? '재고 소진' : cat;
  const last = data?.lastAudit?.[siteId];
  // 재고 실사
  const changed = rows.filter((r) => counts[r.id] !== undefined && counts[r.id] !== '' && Number(counts[r.id]) !== r.quantity);
  const badCounts = rows.filter((r) => counts[r.id] !== undefined && counts[r.id] !== '' && !(Number(counts[r.id]) >= 0));

  const suggest = (_r: InventoryItem) => 1;
  const orderFrom = (r: InventoryItem) => nav(`/order?from=${r.id}&qty=${suggest(r)}`);
  // 여러 품목을 차례로 주문 요청에 담기
  const orderMany = (list: InventoryItem[]) => nav(`/order?from=${list.map((x) => x.id).join(',')}&qty=${list.map(suggest).join(',')}`);
  const minusOne = (r: InventoryItem) => act('inventory.use', { id: r.id, qty: 1 }, r.quantity - 1 <= 0 ? `${r.product_name} · 재고 소진으로 바뀌었습니다` : `${r.product_name} · 1개 뺐습니다 (남은 ${r.quantity - 1})`);
  const plusOne = (r: InventoryItem) => act('inventory.plus', { id: r.id }, `${r.product_name} · 1개 더했습니다`);
  const allUsed = (r: InventoryItem) =>
    confirm({
      title: '다 썼나요?',
      lines: [r.product_name, `남은 ${r.quantity}개를 모두 소모 처리하고 ‘재고 소진’으로 바꿉니다.`, '재고 소진 목록에서 ‘주문 담기’로 바로 다시 주문할 수 있습니다. 잘못 눌렀으면 아래 내역에서 되돌리세요.'],
      run: () => act('inventory.use', { id: r.id, qty: r.quantity }, '재고 소진으로 바꿨습니다'),
    });
  /** 수량 칸에서 바로 고치기: 줄이면 내 소모로 기록(되돌리기 가능), 늘리기는 관리 역할 */
  const saveQty = (r: InventoryItem, q: number) => {
    if (q > r.quantity && !canManage) { toast('수량을 늘리는 것은 공용물품 관리자 · 동장 · 행정담당자가 합니다. 잘못 뺐으면 아래 ‘내가 소모 처리한 내역’에서 되돌리세요.', true); return Promise.resolve(false); }
    return act('inventory.remain', { id: r.id, qty: q }, `${r.product_name} · 수량 ${r.quantity} → ${q}${q === 0 ? ' (재고 소진)' : ''}`).then(() => true).catch(() => false);
  };
  /** 남은 수량 적기 — '거의 떨어짐'이면 신고도 함께 */
  const askRemaining = (r: InventoryItem, low: boolean) =>
    confirm({
      title: low ? '거의 떨어졌나요? 지금 남은 수량을 적어 주세요' : '지금 남은 수량을 적어 주세요',
      lines: [r.product_name, `${siteName(siteId)} · ${placeText(me, r)} · 지금 기록된 수량 ${r.quantity}${r.size ? ` (${r.size})` : ''}`,
        ...(low ? ['‘주문 필요’로 표시되어 목록 위쪽에 모이고, 입고되면 표시가 지워집니다.'] : [])],
      qty: {
        label: '남은 수량', initial: low ? Math.min(r.quantity, 1) : r.quantity, min: 0, max: canManage ? 9999 : r.quantity,
        after: (n) => n === r.quantity ? '수량은 그대로 둡니다' : n < r.quantity ? `${r.quantity} → ${n} (${r.quantity - n}개 소모로 기록, 되돌릴 수 있음)${n === 0 ? ' · 재고 소진' : ''}` : `${r.quantity} → ${n} (관리 역할 수량 조정)`,
      },
      confirmLabel: low ? '거의 떨어짐 표시' : '저장',
      run: (res) => act('inventory.remain', { id: r.id, qty: res.qty, low }, low ? `${r.product_name} · 거의 떨어짐 (남은 ${res.qty})` : `${r.product_name} · 남은 수량 ${res.qty}`),
    });
  const toggleLow = (r: InventoryItem) =>
    r.low_at
      ? act('inventory.low', { id: r.id, on: false }, '‘거의 떨어짐’ 신고를 취소했습니다')
      : askRemaining(r, true);
  const undo = (u: InventoryUsage) => {
    const r = rows.find((x) => x.id === u.inventory_item_id);
    confirm({
      title: '소모 처리를 되돌릴까요?',
      lines: [r?.product_name || '', `${u.quantity}개 소모 · ${relTime(u.used_at)}`, `재고가 ${r?.quantity}개 → ${(r?.quantity || 0) + u.quantity}개로 돌아갑니다.`],
      run: () => act('inventory.undoUse', { usageId: u.id }, '되돌렸습니다'),
    });
  };
  const saveAudit = () =>
    confirm({
      title: '재고 실사를 저장할까요?',
      lines: [
        `${siteName(siteId)} · ${dateKo(todayKst(), false)} · 실사 ${me.user.name}`,
        `수량이 바뀌는 줄 ${changed.length}개`,
        ...changed.slice(0, 6).map((r) => `· ${r.product_name}  ${r.quantity} → ${counts[r.id]} (${Number(counts[r.id]) - r.quantity > 0 ? '+' : ''}${Number(counts[r.id]) - r.quantity})`),
        ...(changed.length > 6 ? [`· 외 ${changed.length - 6}줄`] : []),
        `나머지 ${rows.length - changed.length}줄은 수량 그대로 ‘확인함’으로 기록됩니다.`,
      ],
      run: () => act('inventory.audit', { site_id: siteId, lines: changed.map((r) => ({ id: r.id, qty: Number(counts[r.id]) })), checked_ids: rows.map((r) => r.id) }, `재고 실사를 저장했습니다 · ${rows.length}줄 확인, ${changed.length}줄 조정`).then(() => { setAudit(false); setCounts({}); }),
    });
  const cancelAudit = () => {
    if (!changed.length) { setAudit(false); setCounts({}); return; }
    confirm({ title: '재고 실사를 취소할까요?', lines: [`적어 둔 ${changed.length}줄의 실제 수량이 사라집니다.`, '재고 수량은 바뀌지 않습니다.'], run: async () => { setAudit(false); setCounts({}); } });
  };
  const exportRows = () => {
    const file = `재고_${siteName(siteId)}_${ymd()}.xlsx`;
    exportList('inventory', file, [{ name: siteName(siteId), rows: [
      ['Product name', 'Brand', 'Cat#', '용량', '분류', '실험', '수량', '상태', '보관 온도', '보관 장소', '주문 중'],
      ...shown.map((r) => [r.product_name, r.brand, r.cat_no, r.size, r.category, r.exp_category, r.quantity, r.quantity <= 0 ? '재고 소진' : r.low_at ? '거의 떨어짐' : '', TEMP[r.storage_temp]?.long || '', placeText(me, r), onOrder(r) ? `${onOrder(r)!.qty}개` : '']),
    ] }]).then((n) => setBanner({ file, n }));
  };

  return (
    <>
      <div className="row between">
        <button className="btn outline sm" onClick={() => nav('/inventory')}>← 사이트 선택</button>
        <div className="seg" aria-label="사이트 바꾸기" style={{ background: '#EAE6DC' }}>{me.sites.filter((x) => x.active).map((x) => <button key={x.id} aria-selected={x.id === siteId} onClick={() => nav(`/inventory/${x.id}`)}>{x.name}</button>)}</div>
      </div>
      <div className="page-head">
        <div>
          <h1>{site?.name} 재고</h1>
          <p>공용물품 관리자 {site?.manager_user_id ? name(site.manager_user_id) : '지정 필요'} · 물품을 하나 쓰면 ‘−’, 마지막 것을 쓰면 ‘다 씀’, 얼마 안 남았으면 ‘거의 떨어짐’을 눌러 주세요.</p>
          {cat === '__need' && data && (() => {
            const others = needSitesFor(me, data.items).filter(([sid]) => sid !== siteId);
            return others.length > 0 && <p className="small" style={{ margin: '0 0 4px', color: '#9E1F17', fontWeight: 600 }}>다른 사이트에도 주문이 필요한 품목이 있습니다: {others.map(([sid, n], i) => <span key={sid}>{i > 0 && ' · '}<button className="link-btn small" style={{ color: '#9E1F17' }} onClick={() => nav(`/inventory/${sid}?need=1`)}>{siteName(sid)} {n}개</button></span>)}</p>;
          })()}
          <p className="small" style={{ margin: 0 }}>{last ? `마지막 재고 실사 ${mmdd(last.at)} · ${name(last.user_id)} (${last.checked_count}줄 확인 · ${last.changed_count}줄 조정)` : '재고 실사 기록 없음'}</p>
        </div>
      </div>
      <div className="row">
        <input className="input grow" style={{ maxWidth: 520, height: 48 }} aria-label="이 사이트 재고 검색" placeholder="품목명 · Cat# · Brand · 보관 장소 · 보관 온도" value={term} onChange={(e) => setTerm(e.target.value)} />
        <div className="grow" />
        <button className="btn primary" onClick={() => setLabelOpen(true)} title="시약병 라벨(Cat# · 용량)을 찍으면 재고에서 찾아 바로 사용(−) 처리합니다">📷 시약병 사진으로 찾기</button>
        <button className="btn outline" onClick={exportRows} disabled={!shown.length}><Icon name="download" />엑셀로 받기</button>
        {canManage && !audit && <button className="btn beige" onClick={() => { setAudit(true); setCat(''); }}><Icon name="check" />재고 실사</button>}
        {canManage && !audit && <button className="btn outline" onClick={() => setAdding(true)}>재고 직접 추가</button>}
      </div>
      {banner && (
        <div className="ok row between" style={{ background: '#F2FAF5', border: '1px solid #BFDCCB' }}>
          <span><b className="mono">{banner.file}</b> 지금 보이는 {banner.n}줄({catLabel}{t ? ` · “${term}” 검색` : ''})을 받았습니다. <span className="muted small">열: Product name · Brand · Cat# · 용량 · 분류 · 실험 · 수량 · 상태(재고 소진 · 거의 떨어짐) · 보관 온도 · 보관 장소 · 주문 중 여부</span></span>
          <button className="btn ghost sm" onClick={() => setBanner(null)}>닫기</button>
        </div>
      )}
      {audit && (
        <section className="row between" style={{ border: '2px solid #8B6F4E', background: '#FDF9EF', borderRadius: 14, padding: '14px 18px' }}>
          <div className="col" style={{ gap: 2, maxWidth: 820 }}>
            <b style={{ fontSize: 17, color: '#5C4425' }}>재고 실사 중 · {site?.name}</b>
            <span className="small">보관 장소 순서로 줄을 세웠습니다. 실제로 센 수량을 ‘실제 수량’에 적으세요. 다른 줄은 그대로 두면 됩니다. 실사하는 동안 이 화면에서는 소모 처리 · 주문 담기를 하지 않습니다.</span>
            <b className="small">{rows.length}줄 중 {changed.length}줄 변경{badCounts.length ? ` · 숫자가 아닌 줄 ${badCounts.length}개를 먼저 고쳐 주세요` : ''}</b>
          </div>
          <span className="row"><button className="btn ghost" onClick={cancelAudit}>실사 취소</button><button className="btn primary" disabled={!!badCounts.length} onClick={saveAudit}>실사 저장</button></span>
        </section>
      )}
      <div className="split">
        <aside className="card pad col" style={{ gap: 6, flex: '1 1 220px', maxWidth: 280, alignSelf: 'flex-start' }}>
          <h3>물품 분류</h3>
          <button className="pill" style={{ justifyContent: 'space-between', borderRadius: 10, minHeight: 44 }} aria-pressed={cat === ''} onClick={() => setCat('')}>전체<span className="n mono">{rows.filter(match).length}</span></button>
          <button className="pill" style={{ justifyContent: 'space-between', borderRadius: 10, minHeight: 44, ...(cat === '__freq' ? { background: '#6B5233', borderColor: '#6B5233', color: '#fff' } : { background: '#F9F5EC', borderColor: '#E6D9BC', color: '#5C4425' }) }} aria-pressed={cat === '__freq'} onClick={() => setCat('__freq')}>⟳ 자주 주문<span className="n mono">{rows.filter(isFreq).filter(match).length}</span></button>
          <span className="small" style={{ color: '#5C4425' }}>최근 {me.settings.freq_window_months}개월 동안 {me.settings.freq_min_orders}번 이상 주문한 품목이 자동으로 들어옵니다. 아래 분류와 겹쳐서 표시됩니다.</span>
          <button className="pill" style={{ justifyContent: 'space-between', borderRadius: 10, minHeight: 44 }} aria-pressed={cat === '__need'} onClick={() => setCat('__need')}>⚠ 주문이 필요한 품목<span className="n mono">{rows.filter(needsOrder).filter(match).length}</span></button>
          <span className="small muted">‘거의 떨어짐’으로 표시했거나 재고가 소진된(0) 품목입니다. ‘주문 담기’를 누르면 주문 요청이 그 품목으로 채워져 열립니다. 누가 이미 신청했으면 ‘주문 중’ 표시가 붙습니다.</span>
          <button className="pill" style={{ justifyContent: 'space-between', borderRadius: 10, minHeight: 44 }} aria-pressed={cat === '__used'} onClick={() => setCat('__used')}>✓ 재고 소진<span className="n mono">{rows.filter((r) => r.quantity <= 0).filter(match).length}</span></button>
          <span className="small muted">마지막에 쓴 사람이 ‘−’나 ‘다 씀’으로 0을 만들면 재고 소진으로 여기에 모입니다. 골라서 한꺼번에 ‘주문 담기’를 할 수 있습니다.</span>
          <hr style={{ border: 0, borderTop: '1px solid #ECE8DE', width: '100%' }} />
          {cats.map(([c]) => <button key={c} className="pill" style={{ justifyContent: 'space-between', borderRadius: 10, minHeight: 44 }} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}<span className="n mono">{rows.filter((r) => groupOf(r) === c).filter(match).length}</span></button>)}
          <span className="small muted">분류는 주문할 때 고른 Product group을 그대로 씁니다. 입고하면 자동으로 분류됩니다. 줄마다 ‘수정’에서 분류 · 실험 분류 · 용량 등을 고칠 수 있습니다.</span>
          {canManage && rows.some((r) => !r.category || !r.size || !r.brand) && (
            <button className="btn outline sm" title="같은 Cat#로 주문했던 기록에서 빈 칸(분류 · 실험 분류 · 용량 · Brand)만 채웁니다. 이미 적힌 값은 바꾸지 않습니다."
              onClick={() => confirm({ title: '빈 칸을 예전 주문에서 채울까요?', lines: [`${site?.name} 재고 중 분류 · 실험 분류 · 용량 · Brand가 비어 있는 품목을, 같은 Cat#로 주문했던 기록(앱 주문 · 예전 주문 목록)의 가장 최근 값으로 채웁니다.`, '이미 적힌 값은 그대로 둡니다. Cat#가 없거나 주문 기록이 없는 품목은 ‘수정’에서 직접 고쳐 주세요.'],
                run: () => act('inventory.fillInfo', { site_id: siteId }, (r: any) => r.filled ? `${r.filled}개 품목의 빈 칸을 채웠습니다` : '채울 수 있는 품목이 없었습니다 (같은 Cat# 주문 기록 없음)') })}>예전 주문에서 분류 · 용량 채우기</button>
          )}
        </aside>
        <section className="card clip a">
          <div className="card-head">
            <h2>{catLabel} · {shown.length}개 품목{t ? ` · “${term}” 검색` : ''}</h2>
            <div className="row" style={{ gap: 8 }}>
              {(cat === '__need' || cat === '__used') && !audit && shown.length > 0 && (
                <>
                  <button className="btn ghost sm" onClick={() => setPick(pick.length === shown.length ? [] : shown.map((x) => x.id))}>{pick.length === shown.length ? '선택 해제' : '모두 고르기'}</button>
                  <button className="btn primary sm" disabled={!pick.length} onClick={() => orderMany(shown.filter((x) => pick.includes(x.id)))}>선택한 {pick.length}개 주문 담기</button>
                </>
              )}
              {(cat || t) && <button className="btn ghost sm" onClick={() => { setCat(''); setTerm(''); setPick([]); }}>필터 지우기</button>}
            </div>
          </div>
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 880 }}>
              <thead><tr><th>Product name · Brand</th><th>Cat#</th><th>용량(규격)</th><th>분류 · 실험</th><th className="right">수량</th><th>보관 온도</th><th>세부 보관 장소</th><th>{audit ? '실제 수량' : '소모 · 주문'}</th></tr></thead>
              <tbody>
                {pageRows.map((r) => {
                  const zero = r.quantity <= 0, low = false;
                  const oo = onOrder(r);
                  const mine = usedByMe(r);
                  const recentIn = r.last_received_at && r.last_received_at.slice(0, 10) >= new Date(Date.now() - 3 * 86400_000).toISOString().slice(0, 10);
                  const cv = counts[r.id];
                  const isChanged = cv !== undefined && cv !== '' && Number(cv) !== r.quantity;
                  const isBad = cv !== undefined && cv !== '' && !(Number(cv) >= 0);
                  return (
                    <tr key={r.id} id={`inv-${r.id}`} style={hl === r.id ? { background: '#FFF4D6', boxShadow: 'inset 4px 0 0 #C98500' } : audit && isChanged ? { background: '#FFF8E6' } : needsOrder(r) && !audit ? { background: '#FDF0EE' } : recentIn ? { background: '#F2FAF5' } : undefined}>
                      <td style={{ maxWidth: 340 }}>
                        {(cat === '__need' || cat === '__used') && !audit && <input type="checkbox" style={{ marginRight: 8 }} aria-label={`${r.product_name} 고르기`} checked={pick.includes(r.id)} onChange={(e) => setPick(e.target.checked ? [...pick, r.id] : pick.filter((x) => x !== r.id))} />}
                        <span className="name">{r.product_name}</span>{' '}
                        {needsOrder(r) && <span className="tag5" style={{ background: '#C0392B', color: '#fff' }}>주문 필요</span>}{' '}
                        <span className="row" style={{ gap: 4, display: 'inline-flex' }}>
                          {isFreq(r) && <span className="tag5" style={{ background: '#F3EEE3', color: '#5C4425' }}>자주 주문</span>}
                          {mine > 0 && <span className="tag5" style={{ background: '#E7ECF7', color: '#001871' }}>내가 소모 −{mine}</span>}
                          {recentIn && <span className="tag5" style={{ background: '#DDF1E5', color: '#145C36' }}>최근 입고 {mmdd(r.last_received_at)}</span>}
                          {zero && <span className="tag5" style={{ background: '#FBE3E0', color: '#9E1F17' }}>재고 소진{r.zero_since ? ` · ${mmdd(r.zero_since)}부터` : ''}</span>}
                          {oo && <span className="tag5" title={oo.lines.map((l) => `${me.rounds.find((x) => x.id === l.round_id)?.name || '다음 차수'} · ${name(l.requester_id)} 신청 · ${l.status === 'ordered' ? `${l.vendor_name} 주문 · 입고 대기` : '승인 · 견적 진행 중'}`).join('\n')}
                            style={{ background: '#E7ECF7', border: '1px solid #B4C0E0', color: '#001871' }}><Icon name="truck" size={12} />&nbsp;{oo.ordered ? `주문 중 · ${oo.qty}개${oo.expected_on ? ` · 입고 예상 ${mmdd(oo.expected_on)}` : ''}` : `주문 중 · 승인 대기 ${oo.pending}개`}</span>}
                        </span>
                        {r.low_at && <div className="small" style={{ color: '#B42318' }}>거의 떨어짐 — {r.low_at.slice(0, 16).replace('T', ' ')} {name(r.low_by || '')} 신고</div>}
                        <div className="sub">{r.brand || '—'}</div>
                      </td>
                      <td className="mono small">{r.cat_no}</td>
                      <td>{r.size || <span className="muted">미입력</span>}</td>
                      <td>{r.category && <span className="tag5" style={{ background: '#EEF2FA', color: '#1E2F66' }}>{r.category}</span>}{r.exp_category && <div className="sub">{r.exp_category}</div>}{!r.category && !r.exp_category && <span className="tag5" style={{ background: '#F1EEE6', color: '#5E5646' }}>미분류</span>}</td>
                      <td className="num" style={{ fontWeight: 700, color: zero ? '#9E1F17' : low ? '#7A4D00' : undefined }}>
                        {audit ? r.quantity : <QtyCell r={r} canManage={canManage} onSave={(q) => saveQty(r, q)} />}
                      </td>
                      <td><TempChip temp={r.storage_temp} /></td>
                      <td className="small">{placeText(me, r)}</td>
                      <td className="nowrap">
                        {audit ? (
                          <div className="col" style={{ gap: 2 }}>
                            <input className="input num" style={{ width: 72, height: 40, borderWidth: 2, borderColor: isBad ? '#C0392B' : isChanged ? '#C98500' : '#D5D0C3' }} aria-label={`${r.product_name} 실제 수량`}
                              value={cv ?? r.quantity} onChange={(e) => setCounts({ ...counts, [r.id]: e.target.value })} />
                            <span className="small" style={{ color: isBad ? '#C0392B' : isChanged ? '#7A4D00' : '#5E6273' }}>{isBad ? '숫자를 적어 주세요' : isChanged ? `${r.quantity} → ${cv} (${Number(cv) - r.quantity > 0 ? '+' : ''}${Number(cv) - r.quantity})` : '그대로'}</span>
                          </div>
                        ) : (
                          <div className="col" style={{ gap: 6 }}>
                            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                              <button className="btn outline sm" style={{ minWidth: 36 }} disabled={zero} title="1개 쓰기" aria-label={`${r.product_name} 1개 빼기`} onClick={() => minusOne(r)}>−</button>
                              {canManage && <button className="btn outline sm" style={{ minWidth: 36 }} title="1개 더하기 (관리 역할)" aria-label={`${r.product_name} 1개 더하기`} onClick={() => plusOne(r)}>+</button>}
                              {r.quantity > 1 && <button className="btn ghost sm" onClick={() => allUsed(r)}>다 씀</button>}
                            </div>
                            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                              <button className={`btn sm ${needsOrder(r) && !oo ? 'primary' : 'outline'}`} onClick={() => orderFrom(r)}
                                title={`${oo ? `이미 주문 중입니다 (${oo.qty}개). 더 필요할 때만 누르세요. ` : ''}주문 요청 화면이 이 품목으로 채워져 열립니다 (공용 · ${siteName(siteId)} · 수량 ${suggest(r)})`}>
                                {oo ? '추가 주문' : '주문 담기'}
                              </button>
                              <button className={`btn sm ${r.low_at ? 'ghost' : 'outline'}`} style={r.low_at ? undefined : { color: '#B42318', borderColor: '#F3C7C1' }} onClick={() => toggleLow(r)}>{r.low_at ? '신고 취소' : '거의 떨어짐'}</button>
                            </div>
                            {canManage && <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setEdit(r)}>수정</button>}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {loading && <div className="empty">불러오는 중…</div>}
            {!loading && rows.length === 0 && <div className="empty"><b>아직 등록된 재고가 없습니다</b>이 사이트로 배송된 물품을 입고에서 수령 처리하면 여기에 자동으로 쌓입니다.</div>}
            {!loading && rows.length > 0 && shown.length === 0 && <div className="empty"><b>조건에 맞는 재고가 없습니다</b>검색어를 줄이거나 다른 분류를 골라 보세요. 다른 사이트에 있을 수도 있습니다.</div>}
          </div>
          {shown.length > INV_PAGE && (
            <div className="row" style={{ padding: '12px 24px', borderTop: '1px solid #ECE8DE', gap: 8 }}>
              <span className="small muted">{shown.length.toLocaleString()}개 중 {(Math.min(page, lastPage) * INV_PAGE + 1).toLocaleString()}–{Math.min(shown.length, Math.min(page, lastPage) * INV_PAGE + INV_PAGE).toLocaleString()}</span>
              <div className="grow" />
              <button className="btn ghost sm" disabled={page === 0} onClick={() => setPage(0)}>처음</button>
              <button className="btn ghost sm" disabled={page === 0} onClick={() => setPage(page - 1)}>이전</button>
              <span className="small mono">{Math.min(page, lastPage) + 1} / {lastPage + 1}</span>
              <button className="btn outline sm" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>다음</button>
              <button className="btn ghost sm" disabled={page >= lastPage} onClick={() => setPage(lastPage)}>끝</button>
            </div>
          )}
        </section>
      </div>
      <section className="card clip" style={{ borderColor: '#B4C0E0' }}>
        <div className="card-head" style={{ background: '#F7F9FD' }}><div className="col" style={{ gap: 2 }}><h2>내가 소모 처리한 내역</h2><span className="small muted">잘못 눌렀으면 되돌릴 수 있습니다. 내가 처리한 것만 되돌릴 수 있습니다. 다른 사람이 처리한 것은 공용물품 관리자나 동장에게 수량 조정을 요청하세요.</span></div></div>
        <div className="card-body col" style={{ gap: 0 }}>
          {myUsages.length === 0 && <span className="small muted">아직 없습니다.</span>}
          {myUsages.map((u) => {
            const r = rows.find((x) => x.id === u.inventory_item_id);
            return (
              <div key={u.id} className="list-row" style={{ alignItems: 'center', background: u.undone_at ? '#FAF8F3' : undefined }}>
                <div className="grow"><b>{r?.product_name}</b><div className="small muted">{siteName(siteId)} · {r ? placeText(me, r) : ''} · {r?.cat_no}</div></div>
                <span className="mono">−{u.quantity}개</span>
                <span className="small muted">{relTime(u.used_at)} · {me.user.name}</span>
                {u.undone_at ? <span className="chip sm" style={{ background: '#F1EEE6', color: '#5E5646' }}>되돌림 · 재고 복구</span> : <button className="btn ghost sm" onClick={() => undo(u)}>되돌리기</button>}
              </div>
            );
          })}
        </div>
      </section>
      <p className="small muted" style={{ margin: 0 }}><b>소모 처리</b>는 누구나 할 수 있고, 내가 한 소모 처리는 되돌릴 수 있습니다. 수량이 0이 되어도 품목은 목록에 남아 0으로 보이고, 0이 된 날짜가 함께 표시됩니다. 임의의 수량 조정과 보관 장소 · 보관 온도 수정은 공용물품 관리자 · 동장 · 팀장 · 행정담당자 · 사이트 관리자만 할 수 있습니다. ‘엑셀로 받기’는 누구나 쓸 수 있고, 지금 보이는 목록(분류 · 검색 반영)을 그대로 받습니다.</p>
      {edit && <EditDialog r={edit} onClose={() => setEdit(null)} />}
      {labelOpen && data && <LabelUse items={data.items} siteId={siteId} onClose={() => setLabelOpen(false)} />}
      {adding && <EditDialog siteId={siteId} onClose={() => setAdding(false)} />}
    </>
  );
  void toast;
}

/** 관리 역할: 수량 조정 · 보관 장소 · 온도 수정, 또는 직접 추가 */
function EditDialog({ r, siteId, onClose }: { r?: InventoryItem; siteId?: string; onClose: () => void }) {
  const { me } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const sid = r?.site_id || siteId!;
  const [v, setV] = useState({
    product_name: r?.product_name || '', cat_no: r?.cat_no || '', brand: r?.brand || '', size: r?.size || '', category: r?.category || '', exp_category: r?.exp_category || '',
    quantity: String(r?.quantity ?? 1), storage_place_id: r?.storage_place_id || '', storage_temp: (r?.storage_temp || '') as Temp, location2: r?.location2 || '',
  });
  const places = me.places.filter((p) => p.site_id === sid);
  const save = () => {
    const INFO: [keyof typeof v, string][] = [['product_name', '품목명'], ['cat_no', 'Cat#'], ['brand', 'Brand'], ['size', '용량'], ['category', '분류'], ['exp_category', '실험 분류'], ['location2', '세부 위치']];
    const lines = r
      ? [r.product_name, ...INFO.filter(([k]) => String((r as any)[k] || '') !== v[k]).map(([k, l]) => `${l}: ${(r as any)[k] || '(빈칸)'} → ${v[k] || '(빈칸)'}`),
        ...(Number(v.quantity) !== r.quantity ? [`수량 ${r.quantity} → ${v.quantity}`] : []), `보관 장소 ${places.find((p) => p.id === v.storage_place_id)?.name || '미지정'} · ${v.storage_temp ? TEMP[v.storage_temp].long : '온도 미지정'}`]
      : [v.product_name, `수량 ${v.quantity}`];
    confirm({
      title: r ? '재고를 수정할까요?' : '재고를 추가할까요?',
      lines,
      reason: r && Number(v.quantity) !== r.quantity ? { label: '수량 조정 사유', placeholder: '예: 실사 결과' } : undefined,
      run: (res) => (r ? act('inventory.adjust', { id: r.id, ...v, reason: res.reason }, '수정했습니다') : act('inventory.create', { site_id: sid, ...v }, '추가했습니다')).then(onClose),
    });
  };
  const F = (k: keyof typeof v, label: string, props: any = {}) => (
    <label className="field"><span className="lbl">{label}</span><input className="input" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} {...props} /></label>
  );
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog wide" role="dialog" aria-modal="true" aria-labelledby="inv-edit">
        <h2 id="inv-edit">{r ? '재고 수정' : '재고 직접 추가'}</h2>
        <div className="form-grid">
          {F('product_name', '품목명 *')}
          {F('cat_no', 'Cat#')}
          {F('brand', 'Brand')}
          {F('size', '용량(규격)')}
          {F('category', '분류 (Product group)', { list: 'inv-groups', placeholder: '목록에서 고르거나 적기' })}
          {F('exp_category', '실험 분류', { list: 'inv-exps', placeholder: '목록에서 고르거나 적기' })}
          <datalist id="inv-groups">{me.options.filter((o) => o.type === 'product_group' && o.active).map((o) => <option key={o.id} value={o.label} />)}</datalist>
          <datalist id="inv-exps">{me.options.filter((o) => o.type === 'exp_type' && o.active).map((o) => <option key={o.id} value={o.label} />)}</datalist>
          {F('quantity', '수량', { type: 'number', min: 0 })}
          <label className="field"><span className="lbl">보관 장소</span>
            <select className="select" value={v.storage_place_id} onChange={(e) => setV({ ...v, storage_place_id: e.target.value })}>
              <option value="">미지정</option>{places.map((p) => <option key={p.id} value={p.id}>{p.name} ({TEMP[p.temp]?.label})</option>)}
            </select></label>
          {F('location2', '세부 위치')}
          <label className="field"><span className="lbl">보관 온도</span>
            <select className="select" value={v.storage_temp} onChange={(e) => setV({ ...v, storage_temp: e.target.value as Temp })}>{!v.storage_temp && <option value="" disabled>온도 선택</option>}{TEMP_OPTIONS.map((t) => <option key={t} value={t}>{TEMP[t].long}</option>)}</select></label>
        </div>
        <div className="acts"><button className="btn ghost" onClick={onClose}>취소</button><button className="btn primary" disabled={!v.product_name.trim()} onClick={save}>저장</button></div>
      </div>
    </div>
  );
}

/** 수량 칸: 숫자를 바로 고치고 Enter(또는 칸 밖을 누르면) 저장, Esc는 취소 */
function QtyCell({ r, canManage, onSave }: { r: InventoryItem; canManage: boolean; onSave: (q: number) => Promise<boolean> }) {
  const [v, setV] = useState(String(r.quantity));
  const [busy, setBusy] = useState(false);
  useEffect(() => setV(String(r.quantity)), [r.quantity]);
  const commit = async () => {
    const q = Number(v);
    if (v.trim() === '' || !Number.isInteger(q) || q < 0) { setV(String(r.quantity)); return; }
    if (q === r.quantity) return;
    setBusy(true);
    const ok = await onSave(q);
    setBusy(false);
    if (!ok) setV(String(r.quantity));
  };
  return (
    <input className="input sm num" style={{ width: 64, fontWeight: 700, color: 'inherit', textAlign: 'right' }} inputMode="numeric"
      aria-label={`${r.product_name} 수량`} title={canManage ? '숫자를 고치고 Enter' : '남은 수량으로 줄이고 Enter (늘리기는 관리 역할)'}
      value={v} disabled={busy} onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ''))}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); } if (e.key === 'Escape') { setV(String(r.quantity)); (e.target as HTMLInputElement).blur(); } }}
      onBlur={commit} />
  );
}

/** 시약병 사진(또는 직접 적은 Cat#) → 재고에서 찾기 → 사용 수량만큼 빼기 */
function LabelUse({ items, siteId, onClose }: { items: InventoryItem[]; siteId: string; onClose: () => void }) {
  const { me, siteName } = useSession();
  const act = useAct();
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const [preview, setPreview] = useState('');
  const [hits, setHits] = useState<{ id: string; score: number; why: string }[] | null>(null);
  const [qty, setQty] = useState<Record<string, string>>({});
  const run = (t: string) => {
    const h = matchLabel(t, items.map((r) => ({ id: r.id, product_name: r.product_name, cat_no: r.cat_no, size: r.size, brand: r.brand })), 12);
    // 지금 보고 있는 동의 재고를 먼저
    const byId = new Map(items.map((r) => [r.id, r]));
    h.sort((a, b) => Number(byId.get(b.id)?.site_id === siteId) - Number(byId.get(a.id)?.site_id === siteId) || b.score - a.score);
    setHits(h);
  };
  const pick = async (f: File) => {
    setErr(''); setHits(null); setBusy('사진을 줄이는 중…');
    try {
      setPreview(URL.createObjectURL(f));
      const { b64, mime } = await shrinkImage(f);
      setBusy('글자를 읽는 중… (10초쯤 걸립니다)');
      const r = await api<{ text: string }>('ocr.label', { image: b64, mime });
      setText(r.text); run(r.text);
    } catch (e: any) { setErr(e.message || String(e)); } finally { setBusy(''); }
  };
  const use = (r: InventoryItem, n: number) => act('inventory.use', { id: r.id, qty: n }, r.quantity - n <= 0 ? `${r.product_name} · 재고 소진으로 바뀌었습니다` : `${r.product_name} · ${n}개 뺐습니다 (남은 ${r.quantity - n})`).then(onClose);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="dialog wide" role="dialog" aria-modal="true" aria-labelledby="lbl-t" style={{ maxWidth: 900 }}>
        <h2 id="lbl-t">📷 시약병 사진으로 찾기</h2>
        <p className="small muted" style={{ margin: 0 }}>병 라벨의 <b>Cat#와 용량</b>이 잘 보이게 찍으면 재고에서 찾아 줍니다. 찾은 품목에서 쓴 수량만큼 빼면 됩니다. 사진이 안 되면 Cat#나 품목명을 직접 적어도 됩니다.</p>
        <div className="row" style={{ gap: 12, alignItems: 'center' }}>
          <label className="btn outline" style={{ cursor: busy ? 'default' : 'pointer' }}>
            {preview ? '다른 사진' : '사진 찍기 · 고르기'}
            <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pick(f); }} />
          </label>
          <input className="input" style={{ flex: 1 }} placeholder="또는 Cat# · 품목명 적기 (예: 25200-056)" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) run(text); }} />
          <button className="btn outline sm" disabled={!text.trim()} onClick={() => run(text)}>찾기</button>
          {preview && <img src={preview} alt="찍은 시약병" style={{ width: 90, height: 90, objectFit: 'cover', borderRadius: 8, border: '1px solid #E2DDD0' }} />}
        </div>
        {busy && <div className="small" style={{ color: '#001871' }}>{busy}</div>}
        {err && <div className="err" role="alert">{err}</div>}
        {hits && (hits.length === 0
          ? <div className="empty"><b>재고에서 찾지 못했습니다</b>라벨을 더 가까이, 반듯하게 다시 찍거나 Cat#를 직접 적어 보세요.</div>
          : <div className="tbl-wrap" style={{ maxHeight: 420, overflow: 'auto' }}>
            <table className="tbl">
              <thead><tr><th>품목</th><th>동 · 보관 장소</th><th className="right">남은 수량</th><th className="right">쓴 수량</th><th></th></tr></thead>
              <tbody>{hits.map((h) => {
                const r = items.find((x) => x.id === h.id)!;
                const n = Math.max(1, Math.min(r.quantity, Number(qty[r.id] ?? 1) || 1));
                const p = me.places.find((x) => x.id === r.storage_place_id);
                return (
                  <tr key={r.id} style={r.site_id === siteId ? undefined : { opacity: 0.75 }}>
                    <td><b>{r.product_name}</b><div className="sub"><span className="mono">{r.cat_no || 'Cat# 없음'}</span>{r.size ? ` · ${r.size}` : ''}{r.brand ? ` · ${r.brand}` : ''}</div><div className="sub" style={{ color: '#1E5C35' }}>{h.why}</div></td>
                    <td className="small">{siteName(r.site_id)}{r.site_id !== siteId && ' (다른 동)'}<div className="sub">{[p?.name, r.location2].filter(Boolean).join(' · ') || '보관 장소 미지정'}</div></td>
                    <td className="num" style={{ color: r.quantity <= 0 ? '#B42318' : undefined }}>{r.quantity}</td>
                    <td className="right"><input className="input sm num" type="number" min={1} max={r.quantity} style={{ width: 70 }} aria-label="쓴 수량" disabled={r.quantity <= 0} value={qty[r.id] ?? '1'} onChange={(e) => setQty({ ...qty, [r.id]: e.target.value })} /></td>
                    <td className="nowrap">{r.quantity > 0
                      ? <><button className="btn primary sm" onClick={() => use(r, n)}>−{n} 사용</button>{' '}<button className="btn ghost sm" onClick={() => use(r, r.quantity)}>다 씀</button></>
                      : <span className="small muted">재고 소진</span>}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>)}
        <div className="acts"><button className="btn ghost" onClick={onClose}>닫기</button></div>
      </div>
    </div>
  );
}
