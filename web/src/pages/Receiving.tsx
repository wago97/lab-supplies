import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { Kind, Tag, TempChip } from '../components/Chips';
import { Icon } from '../components/Icons';
import { dateKo, ISSUE, mmdd, TEMP, todayKst } from '../lib/format';
import type { InventoryItem, OrderItem } from '../../../server/src/types';

export function Receiving() {
  const { me, name, siteName, teamName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ['receiving'], queryFn: () => api<{ items: OrderItem[]; inventory: InventoryItem[] }>('receivingList') });
  const items = q.data?.items || [];
  const sites = Array.from(new Set(items.map((i) => i.site_id)));
  const [site, setSite] = useState('');
  const [vendor, setVendor] = useState('');
  const [who, setWho] = useState('');
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<string | null>(null);
  const term = search.trim().toLowerCase();
  const filt = (it: OrderItem) => (!site || it.site_id === site) && (!vendor || it.vendor_name === vendor) && (!who || it.requester_id === who) && (!term || `${it.product_name} ${it.cat_no} ${name(it.requester_id)}`.toLowerCase().includes(term));
  const waiting = items.filter((i) => i.status === 'ordered').filter(filt).sort((a, b) => a.ordered_at.localeCompare(b.ordered_at));
  const today = todayKst();
  const recent = items.filter((i) => i.status === 'received' || i.received_qty > 0).filter(filt).filter((i) => (i.received_at || '') >= new Date(Date.now() - 14 * 86400_000).toISOString().slice(0, 10)).sort((a, b) => b.received_at.localeCompare(a.received_at));
  const selected = waiting.filter((i) => sel.has(i.id));
  const invOf = (it: OrderItem) => q.data?.inventory.find((v) => v.id === it.inventory_item_id);
  const remain = (it: OrderItem) => it.quantity - (it.received_qty || 0);

  const receive = (xs: OrderItem[]) =>
    confirm({
      title: xs.length > 1 ? `${xs.length}건을 물품 수령으로 처리할까요?` : '물품 수령으로 처리할까요?',
      wide: xs.length > 5,
      lines: xs.length === 1
        ? [xs[0].product_name, `주문자 ${name(xs[0].requester_id)} · ${xs[0].kind === 'common' ? '공용' : '개인'}`, `수령 수량 ${remain(xs[0])}${xs[0].received_qty ? ` (이미 ${xs[0].received_qty} 수령)` : ' (주문 수량 전량)'}`, `보관 온도 ${TEMP[xs[0].storage_temp]?.long || '모름'}`, `수령일 ${dateKo(today, false)} · 수령자 ${me.user.name}`, `${siteName(xs[0].site_id)} 재고에 자동 추가 · 분류 ${xs[0].product_group || '없음'}`]
        : [...xs.map((i) => `· ${i.product_name} × ${remain(i)} — ${siteName(i.site_id)} · ${name(i.requester_id)}`), `수령일 ${dateKo(today, false)} · 수령자 ${me.user.name} · 각 사이트 재고에 자동 추가`],
      email: { event: 'received', preview: { event: 'received', ids: xs.map((i) => i.id) } },
      run: (r) => act('receive.full', { ids: xs.map((i) => i.id), email: r.email }, `${xs.length}건 수령 처리했습니다`).then(() => setSel(new Set())),
    });
  const partial = (it: OrderItem) =>
    confirm({
      title: '부분 수령으로 기록할까요?',
      lines: [it.product_name, `주문 ${it.quantity} · 이미 수령 ${it.received_qty || 0}`, `${siteName(it.site_id)} 재고에 받은 수량만큼 추가`],
      qty: { label: '이번에 받은 수량', initial: 1, min: 1, max: remain(it), after: (n) => `남은 수량 ${remain(it) - n}` },
      email: { event: 'received', preview: { event: 'received', ids: [it.id] } },
      run: (r) => act('receive.partial', { id: it.id, qty: r.qty, email: r.email }, '부분 수령을 기록했습니다'),
    });
  const issue = (it: OrderItem, flag: string) =>
    confirm({
      title: flag ? `‘${ISSUE[flag]}’로 표시할까요?` : '이슈 표시를 지울까요?',
      lines: [it.product_name, `${it.vendor_name} · ${mmdd(it.ordered_at)} 주문`],
      reason: { label: '메모 · 선택' },
      run: (r) => act('receive.issue', { id: it.id, flag, note: r.reason }, '표시했습니다'),
    });
  const undo = (it: OrderItem) => {
    const inv = invOf(it);
    confirm({
      title: '수령을 되돌릴까요?',
      lines: [it.product_name, `수령 ${it.received_qty}개 취소 · 입고 대기로 돌아갑니다`, inv ? `${siteName(it.site_id)} 재고 ${inv.quantity} → ${Math.max(0, inv.quantity - it.received_qty)}` : ''],
      irreversible: true,
      run: () => act('receive.undo', { id: it.id }, '수령을 되돌렸습니다'),
    });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>입고</h1>
          <p>물품이 도착하면 보관 온도를 확인하고 물품 수령을 누른 뒤 확인하면 끝입니다. 수령일과 수령자가 기록되고, 해당 사이트 재고에 자동으로 추가됩니다.</p>
        </div>
      </div>
      <div className="grid4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))' }}>
        {[['1', '수령 기록', '수령일은 오늘, 수령자는 누른 사람으로 자동 입력'], ['2', '재고 자동 추가', '배송 사이트 재고에 수령 수량만큼. 같은 Cat#는 수량 합산'], ['3', '주문자 알림', '앱 알림은 항상, 이메일은 확인 창에서 선택']].map(([n, t, d]) => (
          <div key={n} className="card pad row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', padding: 18 }}><span className="step">{n}</span><div><b>{t}</b><div className="small muted">{d}</div></div></div>
        ))}
      </div>

      <section className="card clip">
        <div className="card-head">
          <h2>입고 대기 {waiting.length}</h2>
          <div className="row">
            <select className="select sm" style={{ width: 'auto' }} value={site} onChange={(e) => setSite(e.target.value)} aria-label="사이트"><option value="">모든 사이트</option>{sites.map((s) => <option key={s} value={s}>{siteName(s)}</option>)}</select>
            <select className="select sm" style={{ width: 'auto' }} value={vendor} onChange={(e) => setVendor(e.target.value)} aria-label="업체"><option value="">모든 업체</option>{Array.from(new Set(items.map((i) => i.vendor_name))).map((v) => <option key={v} value={v}>{v}</option>)}</select>
            <select className="select sm" style={{ width: 'auto' }} value={who} onChange={(e) => setWho(e.target.value)} aria-label="주문자"><option value="">모든 주문자</option>{Array.from(new Set(items.map((i) => i.requester_id))).map((u) => <option key={u} value={u}>{name(u)}</option>)}</select>
            <input className="input sm" style={{ width: 220 }} placeholder="품목명 · Cat# · 주문자" value={search} onChange={(e) => setSearch(e.target.value)} />
            <button className="btn primary sm" disabled={!selected.length} onClick={() => receive(selected)}>선택 {selected.length}건 수령</button>
          </div>
        </div>
        {waiting.map((it) => (
          <div key={it.id} className="row" style={{ padding: '16px 24px', borderTop: '1px solid #ECE8DE', alignItems: 'flex-start', flexWrap: 'nowrap', background: sel.has(it.id) ? '#F3F5FB' : undefined }}>
            <input type="checkbox" aria-label={`${it.product_name} 선택`} checked={sel.has(it.id)} onChange={() => setSel((x) => { const s = new Set(x); s.has(it.id) ? s.delete(it.id) : s.add(it.id); return s; })} style={{ width: 18, height: 18, marginTop: 4 }} />
            <div className="grow col" style={{ gap: 4, minWidth: 0 }}>
              <b>{it.product_name}</b>
              <span className="small muted"><span className="mono">{it.cat_no}</span> · {[it.brand, it.size].filter(Boolean).join(' · ')}</span>
              <span className="row small" style={{ gap: 6 }}>{it.product_group && <Tag>{it.product_group}</Tag>}<span>보관</span><TempChip temp={it.storage_temp} /><Kind kind={it.kind} suffix={it.kind === 'common' ? siteName(it.site_id) : `${teamName(it.team_id)} · ${siteName(it.site_id)}`} />{it.issue_flag && <Tag bg="#FBE3E0" fg="#9E1F17">{ISSUE[it.issue_flag]}</Tag>}</span>
              <span className="small muted">주문자 {name(it.requester_id)} · {it.vendor_name} · {dateKo(it.ordered_at, false)} 주문{it.lead_time ? ` · 납기 ${it.lead_time}` : ''}</span>
            </div>
            <div className="col right" style={{ gap: 0, minWidth: 64 }}><span className="small muted">수량</span><b className="mono">{it.received_qty ? `${it.received_qty}/` : ''}{it.quantity}</b></div>
            <button className="btn primary sm" onClick={() => receive([it])}>물품 수령</button>
            <div style={{ position: 'relative' }}>
              <button className="btn ghost sm" aria-label="더 보기" aria-expanded={menu === it.id} onClick={() => setMenu(menu === it.id ? null : it.id)}><Icon name="more" /></button>
              {menu === it.id && (
                <div className="ac-list" style={{ left: 'auto', right: 0, width: 200 }} onMouseLeave={() => setMenu(null)}>
                  <button onClick={() => { setMenu(null); partial(it); }}>부분 수령</button>
                  {Object.entries(ISSUE).map(([k, l]) => <button key={k} onClick={() => { setMenu(null); issue(it, k); }}>이슈: {l}</button>)}
                  {it.issue_flag && <button onClick={() => { setMenu(null); issue(it, ''); }}>이슈 표시 지우기</button>}
                </div>
              )}
            </div>
          </div>
        ))}
        {q.data && waiting.length === 0 && <div className="empty"><b>입고 대기 품목이 없습니다</b>{items.length ? '주문자 선택이나 검색어를 바꿔 보세요.' : '행정담당자가 주문 처리한 품목이 여기에 나타납니다.'}</div>}
        <div className="note" style={{ margin: '0 24px 20px' }}>일부만 도착했거나 문제가 있으면 ⋯ 에서 부분 수령 또는 이슈 표시(백오더 · 단종 · 수량 불일치 · 주문 취소)를 고릅니다. 보이는 범위: 공용물품 관리자와 동장은 담당 사이트로 배송되는 품목, 팀장은 자기 팀 개인물품, 행정담당자와 사이트 관리자는 전체.</div>
      </section>

      {recent.length > 0 && (
        <section className="card clip">
          <div className="card-head"><h2>최근 수령 (14일)</h2><span className="small muted">보관 장소를 지정해 두면 재고에서 찾기 쉽습니다.</span></div>
          {recent.map((it) => {
            const inv = invOf(it);
            const places = me.places.filter((p) => p.site_id === it.site_id).sort((a, b) => Number(b.temp === it.storage_temp) - Number(a.temp === it.storage_temp));
            return (
              <div key={it.id} className="row" style={{ padding: '14px 24px', borderTop: '1px solid #ECE8DE', flexWrap: 'wrap' }}>
                <div className="grow col" style={{ gap: 2, minWidth: 240 }}>
                  <b>{it.product_name}</b>
                  <span className="small" style={{ color: '#145C36' }}>{it.status === 'received' ? '수령 완료' : `부분 수령 ${it.received_qty}/${it.quantity}`} · {dateKo(it.received_at, false)} · {name(it.receiver_id)} · {siteName(it.site_id)} 재고{inv ? ` ${inv.quantity}개` : ''}</span>
                </div>
                {inv && (
                  <label className="row small">보관 장소 · <TempChip temp={it.storage_temp} />
                    <select className="select sm" style={{ width: 'auto' }} value={inv.storage_place_id} onChange={(e) => act('receive.setPlace', { inventoryId: inv.id, placeId: e.target.value }, '보관 장소를 지정했습니다')}>
                      <option value="">미지정</option>
                      {places.map((p) => <option key={p.id} value={p.id}>{p.name} ({TEMP[p.temp]?.label})</option>)}
                    </select>
                  </label>
                )}
                <button className="btn ghost sm" onClick={() => undo(it)}>되돌리기</button>
              </div>
            );
          })}
        </section>
      )}
      {sites.length === 1 && <Link to={`/inventory/${sites[0]}`} className="small">{siteName(sites[0])} 재고 보기</Link>}
    </>
  );
}
