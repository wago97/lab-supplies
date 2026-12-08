// ⑬ 통합 검색: 재고 · 주문 이력 · Cell 보관 · E.coli stock
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useSession } from '../lib/session';
import { Icon } from '../components/Icons';
import { Kind, StatusChip, Tag, TempChip } from '../components/Chips';
import { mmdd } from '../lib/format';
import { progressText } from './Home';
import type { CellLot, CellVial, EcoliStock, InventoryItem, OrderItem, StorageTank } from '../../../server/src/types';
import { placeLines, vialsToPlaces, buildingLabel } from '../../../server/src/domain/storage';

type Result = {
  q: string;
  inventory: (InventoryItem & { onOrder: number })[];
  orders: OrderItem[];
  cells: (CellLot & { vials: CellVial[] })[];
  ecoli: EcoliStock[];
};
type Tab = 'all' | 'inv' | 'ord' | 'cell' | 'eco';
const EXAMPLES = ['CHO', 'Lipofectamine', 'GSP0010', 'pcDNA3.1', 'A549', 'TAE'];

export function Search() {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const { me, name, siteName, teamName } = useSession();
  const [q, setQ] = useState(params.get('q') || '');
  const [tab, setTab] = useState<Tab>('all');
  const term = (params.get('q') || '').trim();
  useEffect(() => setQ(params.get('q') || ''), [params]);
  const r = useQuery({ queryKey: ['search', term], queryFn: () => api<Result>('search', { q: term }), enabled: term.length >= 2 });
  const tanks = useQuery({ queryKey: ['storage'], queryFn: () => api<{ tanks: StorageTank[] }>('storageData'), enabled: term.length >= 2 }).data?.tanks || [];
  const d = r.data;
  const counts = { inv: d?.inventory.length || 0, ord: d?.orders.length || 0, cell: d?.cells.length || 0, eco: d?.ecoli.length || 0 };
  const total = counts.inv + counts.ord + counts.cell + counts.eco;
  const run = (v: string) => { setTab('all'); setParams({ q: v }); };
  const show = (t: Tab) => tab === 'all' || tab === t;
  const place = (id: string) => me.places.find((p) => p.id === id)?.name || '미지정';
  const shownCount = tab === 'all' ? total : counts[tab as keyof typeof counts];

  return (
    <>
      <div className="page-head"><div><h1>통합 검색</h1><p>품목명 · Cat# · Brand · 세포 이름 · plasmid 이름 하나로 재고, 주문 이력, 보관 위치를 한 번에 찾습니다.</p></div></div>
      <section className="card pad col" style={{ gap: 14 }}>
        <form className="row" style={{ flexWrap: 'nowrap', height: 52, border: '2px solid #001871', borderRadius: 12, padding: '0 14px', background: '#fff' }} onSubmit={(e) => { e.preventDefault(); run(q.trim()); }}>
          <span style={{ color: '#001871' }}><Icon name="search" size={20} /></span>
          <input aria-label="통합 검색어" style={{ flex: 1, border: 0, outline: 0, fontSize: 17, height: '100%' }} placeholder="두 글자 이상 입력하세요 (예: CHO, Lipofectamine, GSP0010, pcDNA3.1)" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          <button className="btn primary sm" type="submit">검색</button>
        </form>
        <div className="row small"><span className="muted">이렇게도 찾아보세요</span>{EXAMPLES.map((x) => <button key={x} className="pill" onClick={() => { setQ(x); run(x); }}>{x}</button>)}</div>
        {term.length >= 2 && (
          <>
            <div className="seg" role="tablist" style={{ background: '#EAE6DC', alignSelf: 'flex-start' }}>
              {([['all', '전체', total], ['inv', '재고', counts.inv], ['ord', '주문 이력', counts.ord], ['cell', 'Cell 보관', counts.cell], ['eco', 'E.coli stock', counts.eco]] as const).map(([k, l, n]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l} <span className="mono">{n}</span></button>
              ))}
            </div>
            <div className="small muted">{r.isLoading ? '찾는 중…' : `“${term}” 검색 결과 ${total}건 — 재고 ${counts.inv} · 주문 이력 ${counts.ord} · Cell 보관 ${counts.cell} · E.coli stock ${counts.eco}`}</div>
          </>
        )}
      </section>

      {term.length < 2 && <div className="dashed empty">검색어를 두 글자 이상 넣으면 결과가 나옵니다.</div>}

      {d && show('inv') && counts.inv > 0 && (
        <section className="card clip">
          <div className="card-head"><h2>재고 {counts.inv}건</h2><Link to={`/inventory/${d.inventory[0].site_id}?q=${encodeURIComponent(term)}`} className="small">재고 화면에서 보기 ›</Link></div>
          <div className="tbl-wrap"><table className="tbl" style={{ minWidth: 900 }}>
            <thead><tr><th>사이트</th><th>품목 · Brand</th><th>Cat#</th><th className="right">수량</th><th>보관 온도</th><th>보관 장소</th><th>주문</th></tr></thead>
            <tbody>{d.inventory.map((x) => {
              const zero = x.quantity <= 0; const low = !zero && x.min_qty !== null && x.quantity <= x.min_qty;
              return (
                <tr key={x.id}>
                  <td><Link to={`/inventory/${x.site_id}?q=${encodeURIComponent(term)}`} className="tag5" style={{ border: '1px solid #B4C0E0', background: '#F7F9FD', color: '#001871', textDecoration: 'none', height: 26 }}>{siteName(x.site_id)}</Link></td>
                  <td><span className="name">{x.product_name}</span> {zero && <Tag bg="#FBE3E0" fg="#9E1F17">재고 0</Tag>}{low && <Tag bg="#FFF1D6" fg="#7A4D00">권장 수량 이하 · 최소 {x.min_qty}</Tag>}<div className="sub">{x.brand}</div></td>
                  <td className="mono small">{x.cat_no}</td>
                  <td className="num" style={{ color: zero ? '#9E1F17' : low ? '#7A4D00' : undefined, fontWeight: 600 }}>{x.quantity}</td>
                  <td><TempChip temp={x.storage_temp} /></td>
                  <td>{place(x.storage_place_id)}</td>
                  <td style={{ color: x.onOrder ? '#001871' : '#5E6273' }}>{x.onOrder ? `주문 중 · ${x.onOrder}개` : '—'}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </section>
      )}

      {d && show('ord') && counts.ord > 0 && (
        <section className="card clip">
          <div className="card-head"><h2>주문 이력 {counts.ord}건</h2><Link to="/" className="small">내 주문 요청에서 보기 ›</Link></div>
          <div className="tbl-wrap"><table className="tbl" style={{ minWidth: 960 }}>
            <thead><tr><th>요청일</th><th>품목</th><th>Cat#</th><th>구분 · 주문자</th><th className="right">수량</th><th>상태</th><th>진행</th></tr></thead>
            <tbody>{d.orders.map((it) => (
              <tr key={it.id}>
                <td className="muted">{mmdd(it.requested_at || it.created_at)}</td>
                <td className="name">{it.product_name}</td>
                <td className="mono small">{it.cat_no}</td>
                <td><Kind kind={it.kind} suffix={it.kind === 'common' ? siteName(it.site_id) : teamName(it.team_id)} /><div className="sub">{name(it.requester_id)}</div></td>
                <td className="num">{it.quantity}</td>
                <td><StatusChip status={it.status} /></td>
                <td className="muted small">{progressText(it, name, teamName, siteName)}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <div className="note" style={{ margin: '0 24px 16px' }}>주문 이력은 내가 볼 수 있는 범위만 나옵니다. 일반사용자는 내 요청과 내 사이트의 공용물품, 팀장 · 공용물품 관리자 · 동장은 자기 범위, 행정담당자와 사이트 관리자는 전체입니다.</div>
        </section>
      )}

      {d && show('cell') && counts.cell > 0 && (
        <section className="card clip">
          <div className="card-head"><h2>Cell 보관 {counts.cell}건</h2><Link to={`/cell?q=${encodeURIComponent(term)}`} className="small">Cell 보관에서 보기 ›</Link></div>
          <div className="tbl-wrap"><table className="tbl" style={{ minWidth: 900 }}>
            <thead><tr><th>세포 이름</th><th>Passage</th><th>사이트</th><th>보관 위치</th><th className="right">수량</th><th>기입자 · 넣은 날</th></tr></thead>
            <tbody>{d.cells.map((l) => (
              <tr key={l.id}>
                <td className="name">{l.name}<div className="sub">{l.insert_gene}</div></td>
                <td className="mono small">{l.passage}</td>
                <td style={{ color: '#001871', fontWeight: 600 }}>{buildingLabel(l.building)}</td>
                <td className="mono small">{placeLines(vialsToPlaces(l.vials), tanks).map((p) => <div key={p.label}>{p.label}</div>)}</td>
                <td className="num">{l.vials.length} vial</td>
                <td className="small">{l.migrated ? '이관' : name(l.created_by)} · {l.put_in_date}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}

      {d && show('eco') && counts.eco > 0 && (
        <section className="card clip">
          <div className="card-head"><h2>E.coli stock {counts.eco}건</h2><Link to={`/ecoli?q=${encodeURIComponent(term)}`} className="small">E.coli stock에서 보기 ›</Link></div>
          <div className="tbl-wrap"><table className="tbl" style={{ minWidth: 860 }}>
            <thead><tr><th>Stock 이름</th><th>숙주생물체</th><th>사이트</th><th>보관 위치</th><th className="right">수량</th><th>기입자 · 넣은 날</th></tr></thead>
            <tbody>{d.ecoli.map((e) => (
              <tr key={e.id}>
                <td className="name">{e.name}<div className="sub">{e.insert_gene}</div></td>
                <td><i>{e.host}</i></td>
                <td>{siteName(e.site_id)}</td>
                <td>{e.place_detail}</td>
                <td className="num">{e.quantity} vial</td>
                <td className="small">{e.maker || name(e.created_by)} · {e.date}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}

      {d && tab === 'all' && total > 0 && (['inv', 'ord', 'cell', 'eco'] as const).filter((k) => !counts[k]).map((k) => (
        <div key={k} className="small muted">{{ inv: '재고', ord: '주문 이력', cell: 'Cell 보관', eco: 'E.coli stock' }[k]}에는 일치하는 것이 없습니다.</div>
      ))}

      {d && shownCount === 0 && (
        <section className="card pad empty">
          <b>“{term}”와 일치하는 것이 없습니다{tab !== 'all' && total ? ` (다른 종류에는 ${total}건 있습니다)` : ''}</b>
          철자를 줄여 보거나 Cat#로 찾아보세요. 어디에도 없으면 새로 주문할 수 있습니다.
          <div style={{ marginTop: 12 }}><button className="btn primary" onClick={() => nav('/order')}>주문 요청하기</button></div>
        </section>
      )}

      <p className="small muted" style={{ margin: 0 }}>
        <b>찾는 범위</b> — 재고는 다섯 사이트 전체, 보관은 Cell과 E.coli stock의 현재 보관분(승인된 기록 기준)입니다. 품목명 · Cat# · Brand · 세포 이름 · 삽입 유전자 · 숙주 이름에서 찾고, 대소문자와 띄어쓰기는 구분하지 않습니다.
      </p>
    </>
  );
}
