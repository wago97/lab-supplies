import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { Tag, TempChip } from '../components/Chips';
import { mmdd, relTime, TEMP, TEMP_OPTIONS } from '../lib/format';
import type { InventoryItem, InventoryUsage, Temp } from '../../../server/src/types';
import { isAdminish } from '../../../server/src/domain/scope';

type Data = { items: InventoryItem[]; myUsages: InventoryUsage[]; frequent: string[] };

export function Inventory() {
  const { siteId } = useParams();
  const q = useQuery({ queryKey: ['inventory'], queryFn: () => api<Data>('inventory') });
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
  return (
    <>
      <div className="page-head"><div><h1>재고</h1><p>어느 사이트의 재고를 볼까요? 사이트를 고르면 그 사이트의 재고를 물품 분류별로 볼 수 있습니다.</p></div></div>
      <div className="grid4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))' }}>
        {me.sites.filter((s) => s.active).map((s) => (
          <button key={s.id} className="kpi" style={{ gap: 8 }} onClick={() => nav(`/inventory/${s.id}`)}>
            <span style={{ fontSize: 22, fontWeight: 700, color: '#001871' }}>{s.name}</span>
            <span className="s">{s.hint || '보관 장소 미등록'}</span>
            <span className="s">공용물품 관리자 {s.manager_user_id ? name(s.manager_user_id) : '지정 필요'} · 품목 {(data?.items || []).filter((r) => r.site_id === s.id).length}</span>
            <span className="bold small" style={{ color: '#001871' }}>재고 보기 →</span>
          </button>
        ))}
      </div>
      <section className="card clip">
        <div className="card-head" style={{ alignItems: 'flex-end' }}>
          <div className="col" style={{ gap: 2 }}><h2>모든 사이트에서 찾기</h2><span className="small muted">어디에 있는지 모를 때는 여기서 찾으세요. 어느 사이트 어느 보관 장소에 몇 개 있는지 알려 줍니다.</span></div>
          <input className="input" style={{ maxWidth: 420 }} aria-label="모든 사이트 재고 검색" placeholder="품목명 · Cat# · Brand (예: Lipofectamine, TR2002)" value={term} onChange={(e) => setTerm(e.target.value)} />
        </div>
        {t.length >= 2 && (
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 900 }}>
              <thead><tr><th>사이트</th><th>품목</th><th>Cat#</th><th>용량(규격)</th><th>분류</th><th className="right">수량</th><th>보관 온도</th><th>보관 장소</th></tr></thead>
              <tbody>
                {found.map((r) => (
                  <tr key={r.id}>
                    <td><Link to={`/inventory/${r.site_id}`} className="bold">{siteName(r.site_id)}</Link></td>
                    <td className="name">{r.product_name}</td><td className="mono small">{r.cat_no}</td><td>{r.size}</td><td>{r.category}</td>
                    <td className="num">{r.quantity}</td><td><TempChip temp={r.storage_temp} /></td><td>{placeText(me, r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {found.length === 0 && <div className="empty">어느 사이트 재고에도 없습니다. <Link to="/order">주문 요청하기</Link></div>}
          </div>
        )}
      </section>
    </>
  );
}

function SiteInventory({ siteId, data, loading }: { siteId: string; data?: Data; loading: boolean }) {
  const { me, name, siteName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const nav = useNavigate();
  const site = me.sites.find((s) => s.id === siteId);
  const s = me.scope;
  const canManage = isAdminish(s) || s.managerSiteIds.includes(siteId) || s.headSiteIds.includes(siteId);
  const [cat, setCat] = useState<string>('');
  const [term, setTerm] = useState('');
  const [amt, setAmt] = useState<Record<string, string>>({});
  const [edit, setEdit] = useState<InventoryItem | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = (data?.items || []).filter((r) => r.site_id === siteId);
  const freq = new Set((data?.frequent || []).filter((k) => k.startsWith(`${siteId}|`)).map((k) => k.split('|')[1]));
  const cats = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => m.set(r.category || '미분류', (m.get(r.category || '미분류') || 0) + 1));
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);
  const t = term.trim().toLowerCase();
  const shown = rows
    .filter((r) => !cat || (cat === '__freq' ? freq.has(r.cat_no_norm) : (r.category || '미분류') === cat))
    .filter((r) => !t || `${r.product_name} ${r.cat_no} ${r.brand} ${placeText(me, r)} ${TEMP[r.storage_temp]?.long}`.toLowerCase().includes(t))
    .sort((a, b) => a.product_name.localeCompare(b.product_name));
  const myUsages = (data?.myUsages || []).filter((u) => rows.some((r) => r.id === u.inventory_item_id));

  const use = (r: InventoryItem) =>
    confirm({
      title: '소모 처리할까요?',
      lines: [r.product_name, `${siteName(siteId)} · ${placeText(me, r)}`],
      qty: { label: '소모 수량', initial: Math.min(r.quantity, Number(amt[r.id] || 1) || 1), min: 1, max: r.quantity, after: (n) => `재고 ${r.quantity} → ${r.quantity - n}` },
      run: (res) => act('inventory.use', { id: r.id, qty: res.qty }, '소모 처리했습니다').then(() => setAmt({ ...amt, [r.id]: '1' })),
    });
  const undo = (u: InventoryUsage) => {
    const r = rows.find((x) => x.id === u.inventory_item_id);
    confirm({
      title: '내 소모 처리를 되돌릴까요?',
      lines: [r?.product_name || '', `소모 ${u.quantity}개 취소 · 재고 ${r?.quantity} → ${(r?.quantity || 0) + u.quantity}`],
      run: () => act('inventory.undoUse', { usageId: u.id }, '되돌렸습니다'),
    });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <button className="link-btn small" onClick={() => nav('/inventory')}>← 사이트 선택</button>
          <h1>{site?.name} 재고</h1>
          <p>공용물품 관리자 {site?.manager_user_id ? name(site.manager_user_id) : '지정 필요'} · 물품을 쓰면 쓴 수량을 적고 ‘소모’를 눌러 주세요.</p>
        </div>
        <div className="row">
          <div className="seg">{me.sites.filter((x) => x.active).map((x) => <button key={x.id} aria-selected={x.id === siteId} onClick={() => nav(`/inventory/${x.id}`)}>{x.name}</button>)}</div>
          {canManage && <button className="btn outline sm" onClick={() => setAdding(true)}>재고 직접 추가</button>}
        </div>
      </div>
      <section className="card pad col" style={{ gap: 12 }}>
        <label className="field" style={{ maxWidth: 520 }}><span className="lbl">이 사이트 재고 검색</span><input className="input" placeholder="품목명 · Cat# · Brand · 보관 장소 · 보관 온도" value={term} onChange={(e) => setTerm(e.target.value)} /></label>
        <div className="col" style={{ gap: 6 }}>
          <span className="lbl small bold">물품 분류</span>
          <div className="pills">
            <button className="pill" aria-pressed={cat === ''} onClick={() => setCat('')}>전체<span className="n">{rows.length}</span></button>
            <button className="pill" aria-pressed={cat === '__freq'} onClick={() => setCat('__freq')} style={cat === '__freq' ? undefined : { borderColor: '#C9B48A', color: '#5C4425' }}>자주 주문<span className="n">{rows.filter((r) => freq.has(r.cat_no_norm)).length}</span></button>
            {cats.map(([c, n]) => <button key={c} className="pill" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}<span className="n">{n}</span></button>)}
          </div>
          <span className="small muted">자주 주문: 최근 {me.settings.freq_window_months}개월 동안 이 사이트로 {me.settings.freq_min_orders}번 이상 주문한 품목이 자동으로 들어옵니다. 분류는 주문할 때 고른 Product group을 그대로 씁니다.</span>
        </div>
      </section>
      <section className="card clip">
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 1080 }}>
            <thead><tr><th>Product name · Brand</th><th>Cat#</th><th>용량(규격)</th><th>분류 · 실험</th><th className="right">수량</th><th>보관 온도</th><th>보관 장소</th><th>소모</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} style={r.quantity === 0 ? { color: '#5E6273' } : undefined}>
                  <td style={{ maxWidth: 320 }}>
                    <div className="name">{r.product_name}</div>
                    <div className="sub">{r.brand}</div>
                    <div className="row small" style={{ gap: 6, marginTop: 2 }}>
                      {freq.has(r.cat_no_norm) && <Tag bg="#F3EEE3" fg="#5C4425">자주 주문</Tag>}
                      {r.last_received_at && <span className="sub">최근 입고 {mmdd(r.last_received_at)}</span>}
                      {r.quantity === 0 && <Tag bg="#FBE3E0" fg="#9E1F17">재고 0{r.zero_since ? ` · ${mmdd(r.zero_since)}부터` : ''}</Tag>}
                    </div>
                  </td>
                  <td className="mono small">{r.cat_no}</td>
                  <td>{r.size}</td>
                  <td>{r.category}<div className="sub">{r.exp_category}</div></td>
                  <td className="num" style={{ fontWeight: 600 }}>{r.quantity}</td>
                  <td><TempChip temp={r.storage_temp} /></td>
                  <td>{placeText(me, r)}</td>
                  <td className="nowrap">
                    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <input className="input sm num" style={{ width: 64 }} type="number" min={1} max={r.quantity} aria-label={`${r.product_name} 소모 수량`} value={amt[r.id] ?? '1'} onChange={(e) => setAmt({ ...amt, [r.id]: e.target.value })} disabled={r.quantity === 0} />
                      <button className="btn outline sm" disabled={r.quantity === 0} onClick={() => use(r)}>소모</button>
                      {canManage && <button className="btn ghost sm" onClick={() => setEdit(r)}>수정</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading && <div className="empty">불러오는 중…</div>}
          {!loading && rows.length === 0 && <div className="empty"><b>아직 등록된 재고가 없습니다</b>이 사이트로 배송된 물품을 입고에서 수령 처리하면 여기에 자동으로 쌓입니다.</div>}
          {!loading && rows.length > 0 && shown.length === 0 && <div className="empty"><b>조건에 맞는 재고가 없습니다</b>검색어를 줄이거나 다른 분류를 골라 보세요. 다른 사이트에 있을 수도 있습니다.</div>}
        </div>
      </section>
      <section className="card pad col" style={{ gap: 6 }}>
        <h2>내가 소모 처리한 내역</h2>
        <span className="small muted">잘못 눌렀으면 되돌릴 수 있습니다. 내가 처리한 것만 되돌릴 수 있습니다. 다른 사람이 처리한 것은 공용물품 관리자나 동장에게 수량 조정을 요청하세요.</span>
        {myUsages.length === 0 && <span className="small muted">아직 없습니다.</span>}
        {myUsages.map((u) => {
          const r = rows.find((x) => x.id === u.inventory_item_id);
          return (
            <div key={u.id} className="list-row" style={{ alignItems: 'center' }}>
              <div className="grow"><b>{r?.product_name}</b><div className="small muted">{placeText(me, r!)} · {relTime(u.used_at)}</div></div>
              <span className="mono">−{u.quantity}</span>
              {u.undone_at ? <span className="small muted">되돌림 · 재고 복구</span> : <button className="btn ghost sm" onClick={() => undo(u)}>되돌리기</button>}
            </div>
          );
        })}
      </section>
      {edit && <EditDialog r={edit} onClose={() => setEdit(null)} />}
      {adding && <EditDialog siteId={siteId} onClose={() => setAdding(false)} />}
    </>
  );
}

/** 관리 역할: 수량 조정 · 보관 장소 · 온도 수정, 또는 직접 추가 */
function EditDialog({ r, siteId, onClose }: { r?: InventoryItem; siteId?: string; onClose: () => void }) {
  const { me } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const sid = r?.site_id || siteId!;
  const [v, setV] = useState({
    product_name: r?.product_name || '', cat_no: r?.cat_no || '', brand: r?.brand || '', size: r?.size || '', category: r?.category || '',
    quantity: String(r?.quantity ?? 1), storage_place_id: r?.storage_place_id || '', storage_temp: (r?.storage_temp || '') as Temp, location2: r?.location2 || '',
  });
  const places = me.places.filter((p) => p.site_id === sid);
  const save = () => {
    const lines = r
      ? [r.product_name, ...(Number(v.quantity) !== r.quantity ? [`수량 ${r.quantity} → ${v.quantity}`] : []), `보관 장소 ${places.find((p) => p.id === v.storage_place_id)?.name || '미지정'} · ${TEMP[v.storage_temp].long}`]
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
          {!r && F('product_name', '품목명 *')}
          {!r && F('cat_no', 'Cat#')}
          {!r && F('brand', 'Brand')}
          {!r && F('size', '용량(규격)')}
          {!r && F('category', '분류')}
          {F('quantity', '수량', { type: 'number', min: 0 })}
          <label className="field"><span className="lbl">보관 장소</span>
            <select className="select" value={v.storage_place_id} onChange={(e) => setV({ ...v, storage_place_id: e.target.value })}>
              <option value="">미지정</option>{places.map((p) => <option key={p.id} value={p.id}>{p.name} ({TEMP[p.temp]?.label})</option>)}
            </select></label>
          {F('location2', '세부 위치')}
          <label className="field"><span className="lbl">보관 온도</span>
            <select className="select" value={v.storage_temp} onChange={(e) => setV({ ...v, storage_temp: e.target.value as Temp })}>{TEMP_OPTIONS.map((t) => <option key={t} value={t}>{TEMP[t].long}</option>)}</select></label>
        </div>
        <div className="acts"><button className="btn ghost" onClick={onClose}>취소</button><button className="btn primary" disabled={!r && !v.product_name.trim()} onClick={save}>저장</button></div>
      </div>
    </div>
  );
}
