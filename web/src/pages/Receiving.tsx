// ⑤ 입고: 줄마다 수령 수량 · 덜 받았을 때 나머지 처리 · 예상 입고일과 지연
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { Kind, StatusChip, Tag, TempChip } from '../components/Chips';
import { Icon } from '../components/Icons';
import { dateKo, ISSUE, mmdd, TEMP, todayKst } from '../lib/format';
import type { InventoryItem, OrderItem } from '../../../server/src/types';
import { hasApproval, isAdminish } from '../../../server/src/domain/scope';
import { matchSlip } from '../../../server/src/domain/slipMatch';

const dayDiff = (a: string, b: string) => Math.round((new Date(`${a}T00:00:00Z`).getTime() - new Date(`${b}T00:00:00Z`).getTime()) / 86400_000);

function ShortChoice({ value, onChange, short }: { value: string; onChange: (v: string) => void; short: number }) {
  return (
    <div className="col" style={{ gap: 8 }}>
      <b style={{ fontSize: 14 }}>주문 수량보다 {short}개 적게 받습니다. 나머지는 어떻게 할까요?</b>
      <div className="choice">
        <button type="button" className="common" aria-pressed={value === 'wait'} onClick={() => onChange('wait')}>나머지는 계속 입고 대기<span className="s">부분 입고로 남깁니다. 나머지가 오면 다시 수령합니다.</span></button>
        <button type="button" className="common" aria-pressed={value === 'close'} onClick={() => onChange('close')}>이 수량으로 입고 완료<span className="s">나머지는 오지 않는 것으로 하고 이 주문을 끝냅니다.</span></button>
      </div>
    </div>
  );
}

export function Receiving() {
  const { me } = useSession();
  // 입고 처리 역할이 없으면 내가 신청한 물품의 입고 현황(보기 전용)
  if (!hasApproval(me.scope) && !isAdminish(me.scope) && !me.scope.workSiteId) return <MyReceiving />;
  return <ReceivingDesk />;
}

/** 일반 사용자: 내가 신청한 물품 — 입고 대기(예상 입고일) · 입고 완료(보관 장소) */
function MyReceiving() {
  const { me, siteName, teamName } = useSession();
  const q = useQuery({ queryKey: ['receiving'], queryFn: () => api<{ items: OrderItem[]; inventory: InventoryItem[] }>('receivingList') });
  const items = (q.data?.items || []).slice().sort((a, b) => (b.received_at || b.ordered_at || '').localeCompare(a.received_at || a.ordered_at || ''));
  const waiting = items.filter((i) => i.status === 'ordered');
  const done = items.filter((i) => i.status === 'received');
  const today = todayKst();
  const place = (it: OrderItem) => {
    const inv = q.data?.inventory.find((r) => r.id === it.inventory_item_id);
    if (!inv) return siteName(it.site_id);
    const p = me.places.find((x) => x.id === inv.storage_place_id);
    return [siteName(inv.site_id), p?.name, inv.location2].filter(Boolean).join(' · ');
  };
  const Table = ({ rows, kind }: { rows: OrderItem[]; kind: 'wait' | 'done' }) => (
    <div className="tbl-wrap">
      <table className="tbl" style={{ minWidth: 900 }}>
        <thead><tr><th>품목</th><th>구분</th><th className="right">수량</th><th>업체</th><th>주문일</th>{kind === 'wait' ? <th>예상 입고일</th> : <><th>입고일</th><th>보관 장소</th></>}</tr></thead>
        <tbody>{rows.map((it) => {
          const late = kind === 'wait' && it.expected_on && it.expected_on < today;
          return (
            <tr key={it.id}>
              <td><div className="name">{it.product_name}</div><div className="sub"><span className="mono">{it.cat_no}</span>{it.size ? ` · ${it.size}` : ''}</div></td>
              <td><Kind kind={it.kind} suffix={it.kind === 'common' ? siteName(it.site_id) : teamName(it.team_id)} /></td>
              <td className="num">{kind === 'wait' && it.received_qty ? `${it.received_qty}/${it.quantity}` : it.quantity}</td>
              <td>{it.vendor_name || '—'}{it.lead_time && <div className="sub">납기 {it.lead_time}</div>}</td>
              <td className="small">{mmdd(it.ordered_at)}</td>
              {kind === 'wait'
                ? <td>{it.expected_on ? <span style={{ color: late ? '#B42318' : undefined, fontWeight: late ? 700 : undefined }}>{dateKo(it.expected_on, false)}{late ? ' · 늦어짐' : ''}</span> : <span className="muted">—</span>}{it.issue_flag && <div className="sub" style={{ color: '#9E1F17' }}>{ISSUE[it.issue_flag] || it.issue_flag}</div>}</td>
                : <><td className="small">{mmdd(it.received_at)}</td><td className="small">{place(it)}</td></>}
            </tr>
          );
        })}</tbody>
      </table>
      {q.data && rows.length === 0 && <div className="empty">{kind === 'wait' ? '입고를 기다리는 물품이 없습니다.' : '입고된 물품이 없습니다.'}</div>}
    </div>
  );
  return (
    <>
      <div className="page-head"><div><h1>입고 현황</h1><p>내가 신청한 물품이 언제 들어오는지, 들어와서 어디에 보관됐는지 봅니다. 수령 처리는 공용물품 관리자 · 팀장 · 행정담당자가 합니다. 들어오면 알림도 옵니다.</p></div></div>
      <section className="card clip"><div className="card-head"><h2>입고 대기 · {waiting.length}건</h2></div><Table rows={waiting} kind="wait" /></section>
      <section className="card clip"><div className="card-head"><h2>입고 완료 · {done.length}건</h2></div><Table rows={done} kind="done" /></section>
    </>
  );
}

function ReceivingDesk() {
  const { me, name, siteName, teamName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const [params] = useSearchParams();
  const q = useQuery({ queryKey: ['receiving'], queryFn: () => api<{ items: OrderItem[]; inventory: InventoryItem[] }>('receivingList') });
  const items = q.data?.items || [];
  const sites = Array.from(new Set(items.map((i) => i.site_id)));
  const [site, setSite] = useState('');
  const [vendor, setVendor] = useState('');
  const [who, setWho] = useState('');
  const [search, setSearch] = useState('');
  const [delayedOnly, setDelayedOnly] = useState(params.get('delayed') === '1');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [qty, setQty] = useState<Record<string, string>>({});
  const [menu, setMenu] = useState<string | null>(null);
  const [slipOpen, setSlipOpen] = useState(false);
  const today = todayKst();
  const remain = (it: OrderItem) => it.quantity - (it.received_qty || 0);
  const delay = (it: OrderItem) => (it.status === 'ordered' && it.expected_on && it.expected_on < today ? dayDiff(today, it.expected_on) : 0);
  const term = search.trim().toLowerCase();
  const filt = (it: OrderItem) => (!site || it.site_id === site) && (!vendor || it.vendor_name === vendor) && (!who || it.requester_id === who) && (!term || `${it.product_name} ${it.cat_no} ${name(it.requester_id)}`.toLowerCase().includes(term));
  const waitingAll = items.filter((i) => i.status === 'ordered');
  const delayedN = waitingAll.filter((i) => delay(i) > 0).length;
  const waiting = waitingAll.filter(filt).filter((i) => !delayedOnly || delay(i) > 0).sort((a, b) => (a.expected_on || a.ordered_at).localeCompare(b.expected_on || b.ordered_at));
  const recent = items.filter((i) => i.status === 'received' || i.received_qty > 0).filter(filt).filter((i) => (i.received_at || '') >= new Date(Date.now() - 14 * 86400_000).toISOString().slice(0, 10)).sort((a, b) => b.received_at.localeCompare(a.received_at));
  const selected = waiting.filter((i) => sel.has(i.id));
  const invOf = (it: OrderItem) => q.data?.inventory.find((v) => v.id === it.inventory_item_id);
  const qOf = (it: OrderItem) => { const v = Number(qty[it.id] ?? remain(it)); return Number.isFinite(v) ? v : 0; };
  const qtyNote = (it: OrderItem) => {
    const v = qOf(it), r = remain(it);
    const base = it.received_qty ? `부분 입고 ${it.received_qty}/${it.quantity} · 남은 ${r}` : `주문 ${it.quantity}`;
    if (v === r) return { text: base, off: !!it.received_qty };
    return { text: v < r ? `${base} · ${r - v}개 덜 받음` : `${base} · ${v - r}개 더 받음`, off: true };
  };
  const filtersOn = !!(site || vendor || who || term || delayedOnly);
  const tempLine = (it: OrderItem) => `보관 온도 ${TEMP[it.storage_temp]?.long || '모름'}${it.storage_temp === '4C' || it.storage_temp === '-20C' || it.storage_temp === '-80C' || it.storage_temp === '-196C' ? ' · 수령 후 바로 넣어 주세요' : ''}`;
  const doneLine = `${recent.filter((i) => i.status === 'received').length ? `수령 완료 ${recent.filter((i) => i.status === 'received').length}건 · 재고에 추가됨` : ''}${waitingAll.some((i) => i.received_qty > 0) ? `${recent.length ? ' · ' : ''}부분 입고 ${waitingAll.filter((i) => i.received_qty > 0).length}건` : ''}`;

  const receiveOne = (it: OrderItem) => {
    const v = qOf(it), r = remain(it);
    let mode = 'wait';
    confirm({
      title: '물품 수령으로 처리할까요?',
      lines: [
        it.product_name,
        `주문자 ${name(it.requester_id)} · ${it.kind === 'common' ? '공용' : `개인 · ${teamName(it.team_id)}`}`,
        `수령 수량 ${v} ${v === r && !it.received_qty ? '(주문 수량 전량)' : `(주문 ${it.quantity}${it.received_qty ? ` · 이미 받은 ${it.received_qty}` : ''}${v < r ? ` · ${r - v}개 덜 받음` : v > r ? ` · ${v - r}개 더 받음` : ''})`}`,
        tempLine(it),
        `수령일 ${dateKo(today, false)} · 수령자 ${me.user.name}`,
        `${siteName(it.site_id)} 재고에 ${v}개 추가 · 분류 ${it.product_group || '미분류'}`,
      ],
      body: v < r ? <ShortChoiceHolder short={r - v} onChange={(m) => (mode = m)} /> : undefined,
      email: { event: 'received', preview: { event: 'received', ids: [it.id] }, to: `주문자 ${name(it.requester_id)}` },
      run: (res) => act('receive.lines', { lines: [{ id: it.id, qty: v, mode }], email: res.email }, '수령 처리했습니다').then(() => setQty((x) => { const n = { ...x }; delete n[it.id]; return n; })),
    });
  };
  const receiveMany = (xs: OrderItem[]) => {
    const short = xs.filter((i) => qOf(i) < remain(i)).length;
    confirm({
      title: `선택한 ${xs.length}건을 수령 처리할까요?`,
      wide: xs.length > 4,
      lines: [
        ...xs.map((i) => `${i.product_name} · ${qOf(i)}개 (주문 ${i.quantity}) · 보관 ${TEMP[i.storage_temp]?.label || '모름'} · 주문자 ${name(i.requester_id)}`),
        `수령일 ${dateKo(today, false)} · 수령자 ${me.user.name}`,
        `받은 수량만큼 각 사이트 재고에 자동 추가${short ? ` · 덜 받은 ${short}건은 부분 입고로 남음` : ''}`,
      ],
      email: { event: 'received', preview: { event: 'received', ids: xs.map((i) => i.id) }, to: `주문자 ${Array.from(new Set(xs.map((i) => name(i.requester_id)))).join(' · ')}` },
      run: (res) => act('receive.lines', { lines: xs.map((i) => ({ id: i.id, qty: qOf(i), mode: 'wait' })), email: res.email }, `${xs.length}건 수령 처리했습니다`).then(() => { setSel(new Set()); setQty({}); }),
    });
  };
  const issue = (it: OrderItem, flag: string) =>
    confirm({
      title: flag ? `‘${ISSUE[flag]}’로 표시할까요?` : '이슈 표시를 지울까요?',
      lines: [it.product_name, `${it.vendor_name} · ${mmdd(it.ordered_at)} 주문`],
      reason: { label: '메모 · 선택' },
      run: (r) => act('receive.issue', { id: it.id, flag, note: r.reason }, '표시했습니다'),
    });
  const setExpected = (it: OrderItem) =>
    confirm({
      title: '예상 입고일을 고칠까요?',
      lines: [it.product_name, `${it.vendor_name} · ${dateKo(it.ordered_at, false)} 주문 · 납기 ${it.lead_time || '—'}`],
      date: { label: '예상 입고일', initial: it.expected_on || today },
      run: (r) => act('receive.setExpected', { id: it.id, date: r.date }, '예상 입고일을 고쳤습니다'),
    });
  const undo = (it: OrderItem) => {
    const inv = invOf(it);
    confirm({
      title: '수령을 되돌릴까요?',
      lines: [it.product_name, `${siteName(it.site_id)} 재고에서 ${it.received_qty}개가 다시 빠지고 입고 대기로 돌아갑니다.`, inv ? `재고 ${inv.quantity} → ${Math.max(0, inv.quantity - it.received_qty)}` : ''],
      irreversible: true,
      run: () => act('receive.undo', { id: it.id }, '수령을 되돌렸습니다'),
    });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>입고</h1>
          <p>물품이 도착하면 <b>보관 온도</b>를 확인하고 <b>물품 수령</b>을 누른 뒤 확인하면 끝입니다. 수령일과 수령자가 기록되고, 해당 사이트 재고에 자동으로 추가됩니다.</p>
        </div>
        <div className="col" style={{ gap: 8, alignItems: 'flex-end' }}>
          <button className="btn primary" disabled={!waitingAll.some((i) => (i as any).can_receive !== false)} onClick={() => setSlipOpen(true)} title="업체 거래명세서(납품서)를 찍어 올리면 주문 품목과 맞춰 한 번에 수령합니다">📷 거래명세서 사진으로 수령</button>
          <span className="chip" style={{ background: '#fff', border: '1px solid #E2DDD0', color: '#4A5063', height: 32 }}>그 동(근무 사이트) 사람이면 누구나 · 담당 공용물품 관리자 · 동장 · 팀장 · 행정</span>
        </div>
      </div>
      {slipOpen && <SlipReceive items={waitingAll.filter((i) => (i as any).can_receive !== false)} onClose={() => setSlipOpen(false)} />}
      <div className="grid4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))' }}>
        {[['1', '수령 기록 · 예상 입고일', '수령일은 오늘, 수령자는 누른 사람으로 자동 입력. 예상 입고일은 주문일에 견적서의 납기를 더한 날이고, 지나면 ‘지연’으로 표시'],
          ['2', '재고 자동 추가', '배송 사이트 재고에 실제로 받은 수량만큼. 수령 수량은 줄마다 고칠 수 있음(기본값은 주문 수량). 같은 Cat#는 수량 합산'],
          ['3', '주문자 알림', '도착 사실은 주문자의 홈 알림에 표시. 이메일은 수령할 때 ‘이메일도 보내기’를 골라야 발송(기본은 보내지 않음)']].map(([n, t, d]) => (
          <div key={n} className="card pad row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', padding: 18 }}><span className="step">{n}</span><div><b>{t}</b><div className="small muted">{d}</div></div></div>
        ))}
      </div>

      <section className="card clip">
        <div className="card-head">
          <div className="row">
            <h2>입고 대기 <span className="mono">{waitingAll.length}</span></h2>
            {doneLine && <span className="small" style={{ color: '#145C36' }}>{doneLine}</span>}
            {delayedN > 0 && (
              <button className="pill" aria-pressed={delayedOnly} onClick={() => setDelayedOnly((v) => !v)}
                style={delayedOnly ? { background: '#9E1F17', borderColor: '#9E1F17', color: '#fff' } : { background: '#FDF3F1', borderColor: '#E8A9A1', color: '#9E1F17' }}>
                <Icon name="clock" size={14} />지연 {delayedN}건 · {delayedOnly ? '지연만 보는 중' : '지연만 보기'}
              </button>
            )}
          </div>
          <div className="row">
            <select className="select sm" style={{ width: 'auto' }} value={site} onChange={(e) => setSite(e.target.value)} aria-label="사이트"><option value="">모든 사이트</option>{sites.map((s) => <option key={s} value={s}>{siteName(s)}</option>)}</select>
            <select className="select sm" style={{ width: 'auto' }} value={vendor} onChange={(e) => setVendor(e.target.value)} aria-label="업체"><option value="">업체 전체</option>{Array.from(new Set(waitingAll.map((i) => i.vendor_name))).map((v) => <option key={v} value={v}>{v}</option>)}</select>
            <select className="select sm" style={{ width: 'auto' }} value={who} onChange={(e) => setWho(e.target.value)} aria-label="주문자"><option value="">주문자 전체</option>{Array.from(new Set(waitingAll.map((i) => i.requester_id))).map((u) => <option key={u} value={u}>{name(u)}</option>)}</select>
            <input className="input sm" style={{ width: 220 }} placeholder="품목명 · Cat# · 주문자" value={search} onChange={(e) => setSearch(e.target.value)} />
            <button className="btn outline sm" disabled={!selected.length} onClick={() => receiveMany(selected)}>{selected.length ? `선택 ${selected.length}건 수령` : '선택 수령'}</button>
          </div>
        </div>
        {filtersOn && <div className="row small" style={{ background: '#E7ECF7', padding: '8px 24px' }}>{waitingAll.length}건 중 {waiting.length}건 표시{delayedOnly ? ' · 지연만' : ''}{who ? ` · 주문자 ${name(who)}` : ''}{term ? ` · “${search}” 검색` : ''}<button className="link-btn" onClick={() => { setSite(''); setVendor(''); setWho(''); setSearch(''); setDelayedOnly(false); }}>필터 지우기</button></div>}
        {waiting.map((it) => {
          const d = delay(it);
          const left = it.expected_on ? dayDiff(it.expected_on, today) : null;
          const note = qtyNote(it);
          const changed = qOf(it) !== remain(it);
          return (
            <div key={it.id} className="row" style={{ padding: '16px 24px', borderTop: '1px solid #ECE8DE', alignItems: 'flex-start', flexWrap: 'wrap', background: sel.has(it.id) ? '#F3F5FB' : undefined }}>
              {(it as any).can_receive === false ? <span style={{ width: 18 }} /> : <input type="checkbox" aria-label={`${it.product_name} 선택`} checked={sel.has(it.id)} onChange={() => setSel((x) => { const s = new Set(x); s.has(it.id) ? s.delete(it.id) : s.add(it.id); return s; })} style={{ width: 18, height: 18, marginTop: 4 }} />}
              <div className="col" style={{ gap: 4, minWidth: 0, flex: '2 1 300px' }}>
                <b>{it.product_name}</b>
                <span className="small muted"><span className="mono">{it.cat_no}</span> · {[it.brand, it.size].filter(Boolean).join(' · ')}</span>
                <span className="row small" style={{ gap: 6 }}>
                  {it.product_group && <span className="tag5" style={{ background: '#EEF2FA', color: '#1E2F66' }}>{it.product_group}</span>}
                  <span className="tag5" style={{ background: TEMP[it.storage_temp]?.bg, color: TEMP[it.storage_temp]?.fg }}>보관 {TEMP[it.storage_temp]?.long || '모름'}</span>
                  <Kind kind={it.kind} suffix={it.kind === 'common' ? siteName(it.site_id) : `${teamName(it.team_id)} · ${siteName(it.site_id)}`} />
                  {d > 0 && <span className="tag5" style={{ background: '#FBE3E0', color: '#9E1F17', fontWeight: 700 }}>지연 {d}일</span>}
                  {it.issue_flag && <Tag bg="#FBE3E0" fg="#9E1F17">{ISSUE[it.issue_flag]}</Tag>}
                </span>
              </div>
              <div className="small col" style={{ gap: 2, flex: '1 1 220px' }}>
                <span>주문자 <b>{name(it.requester_id)}</b></span>
                <span className="muted">{it.vendor_name} · {dateKo(it.ordered_at, false)} 주문</span>
                {it.lead_time && <span className="muted">납기 {it.lead_time}</span>}
                <span style={{ color: d > 0 ? '#9E1F17' : undefined, fontWeight: d > 0 ? 600 : undefined }}>
                  {it.expected_on ? `예상 입고 ${dateKo(it.expected_on, false)} · ${left === 0 ? '오늘' : left! > 0 ? `${left}일 남음` : `${-left!}일 지남`}` : '예상 입고일 미정'}
                  {isAdminish(me.scope) && <button className="link-btn small" style={{ marginLeft: 6 }} onClick={() => setExpected(it)}>고치기</button>}
                </span>
              </div>
              {(it as any).can_receive === false ? <div className="small muted" style={{ width: 300, textAlign: 'right' }}>내가 신청한 물품 · {siteName(it.site_id)}으로 배송<br />그 동 사람이 수령합니다</div> : <>
              <div className="col" style={{ gap: 2, alignItems: 'flex-end', width: 124 }}>
                <span className="small muted">수령 수량</span>
                <input className="input num" type="number" min={1} aria-label={`${it.product_name} 수령 수량`} style={{ width: 84, height: 40, fontSize: 16, fontWeight: 700, borderColor: changed ? '#C98500' : undefined }}
                  value={qty[it.id] ?? remain(it)} onChange={(e) => setQty({ ...qty, [it.id]: e.target.value })} />
                <span className="small" style={{ color: note.off ? '#7A4D00' : '#5E6273', textAlign: 'right' }}>{note.text}</span>
              </div>
              <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <button className="btn primary" disabled={qOf(it) < 1} onClick={() => receiveOne(it)}><Icon name="check" />물품 수령</button>
                <div style={{ position: 'relative' }}>
                  <button className="btn ghost" aria-label="이슈 표시" aria-expanded={menu === it.id} onClick={() => setMenu(menu === it.id ? null : it.id)} style={{ width: 44, padding: 0 }}><Icon name="more" /></button>
                  {menu === it.id && (
                    <div className="ac-list" style={{ left: 'auto', right: 0, width: 210 }} onMouseLeave={() => setMenu(null)}>
                      {Object.entries(ISSUE).map(([k, l]) => <button key={k} onClick={() => { setMenu(null); issue(it, k); }}>이슈: {l}</button>)}
                      {it.issue_flag && <button onClick={() => { setMenu(null); issue(it, ''); }}>이슈 표시 지우기</button>}
                      {isAdminish(me.scope) && <button onClick={() => { setMenu(null); setExpected(it); }}>예상 입고일 고치기</button>}
                    </div>
                  )}
                </div>
              </div>
              </>}
            </div>
          );
        })}
        {q.data && waiting.length === 0 && <div className="empty"><b>조건에 맞는 입고 대기 품목이 없습니다</b>{items.length ? '주문자 선택이나 검색어를 바꿔 보세요.' : '행정담당자가 주문 처리한 품목이 여기에 나타납니다.'}</div>}
        <div className="note" style={{ margin: '0 24px 20px' }}>일부만 도착했으면 수령 수량을 고쳐 적고 물품 수령을 누르세요. 문제가 있으면 <b>⋯</b> 에서 이슈 표시(백오더 · 단종 · 수량 불일치 · 주문 취소)를 고릅니다.{sites.length === 1 && <> <Link to={`/inventory/${sites[0]}`}>{siteName(sites[0])} 재고 보기</Link></>}</div>
      </section>

      {recent.length > 0 && (
        <section className="card clip">
          <div className="card-head"><h2>최근 수령 (14일)</h2><span className="small muted">보관 장소를 지정해 두면 재고에서 찾기 쉽습니다.</span></div>
          {recent.map((it) => {
            const inv = invOf(it);
            const places = me.places.filter((p) => p.site_id === it.site_id).sort((a, b) => Number(b.temp === it.storage_temp) - Number(a.temp === it.storage_temp));
            return (
              <div key={it.id} className="row" style={{ padding: '14px 24px', borderTop: '1px solid #ECE8DE', background: '#F2FAF5' }}>
                <div className="grow col" style={{ gap: 2, minWidth: 240 }}>
                  <b>{it.product_name}</b>
                  <span className="row small" style={{ gap: 8 }}>
                    <StatusChip status={it.status === 'received' ? 'received' : 'ordered'} label={it.status === 'received' ? '수령 완료' : `부분 입고 ${it.received_qty}/${it.quantity}`} small />
                    <span style={{ color: '#145C36' }}>{siteName(it.site_id)} 재고에 {it.received_qty}개 추가됨 · {mmdd(it.received_at)} {name(it.receiver_id)}{it.receive_closed ? ` · 주문 ${it.quantity} · ${it.quantity - it.received_qty}개 덜 받고 끝냄` : ''}</span>
                  </span>
                </div>
                {inv && (
                  <label className="row small">보관 장소 (선택) · <TempChip temp={it.storage_temp} />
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
      <p className="small muted" style={{ margin: 0 }}>보이는 범위: 공용물품 관리자와 동장은 담당 사이트로 배송되는 품목, 팀장은 자기 팀 품목, 행정담당자와 사이트 관리자는 전체. 주문자 이름으로 골라 볼 수 있습니다.</p>
    </>
  );
}

/** 확인 창 안에서 나머지 처리 선택 (상태를 창 안에 둔다) */
function ShortChoiceHolder({ short, onChange }: { short: number; onChange: (m: string) => void }) {
  const [v, setV] = useState('wait');
  return <ShortChoice short={short} value={v} onChange={(m) => { setV(m); onChange(m); }} />;
}

/** 사진을 줄여 JPEG base64로 (긴 변 2000px) — 글자 인식에 충분하고 올리기 가볍게 */
async function shrinkImage(file: File): Promise<{ b64: string; mime: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('사진을 열지 못했습니다. JPG · PNG로 다시 찍어 주세요.')); i.src = url; });
    const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return { b64: c.toDataURL('image/jpeg', 0.85).split(',')[1], mime: 'image/jpeg' };
  } finally { URL.revokeObjectURL(url); }
}

/** 거래명세서 사진 → 글자 인식 → 주문 품목과 맞추기 → 사람이 확인 → 수령 */
function SlipReceive({ items, onClose }: { items: OrderItem[]; onClose: () => void }) {
  const { siteName, teamName, name } = useSession();
  const act = useAct();
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState('');
  const [preview, setPreview] = useState('');
  const [manual, setManual] = useState(false);
  const [rows, setRows] = useState<{ on: boolean; itemId: string; qty: string; line: string; why: string }[] | null>(null);
  const [meta, setMeta] = useState<{ vendor: string; date: string; unmatched: string[] }>({ vendor: '', date: '', unmatched: [] });
  const [date, setDate] = useState(todayKst());
  const remain = (it: OrderItem) => it.quantity - (it.received_qty || 0);
  const byId = (id: string) => items.find((i) => i.id === id);

  const analyze = (t: string) => {
    const r = matchSlip(t, items.map((i) => ({ id: i.id, product_name: i.product_name, cat_no: i.cat_no, size: i.size, vendor_name: i.vendor_name, quantity: i.quantity, received_qty: i.received_qty || 0 })));
    setRows(r.matches.map((m) => ({ on: true, itemId: m.itemId, qty: String(m.qty), line: m.line, why: m.why })));
    setMeta({ vendor: r.vendor, date: r.date, unmatched: r.unmatched });
    const t0 = todayKst(), min = new Date(Date.now() - 30 * 86400_000 + 9 * 3600_000).toISOString().slice(0, 10);
    setDate(r.date && r.date <= t0 && r.date >= min ? r.date : t0);
  };
  const pick = async (f: File) => {
    setErr(''); setRows(null); setBusy('사진을 줄이는 중…');
    try {
      setPreview(URL.createObjectURL(f));
      const { b64, mime } = await shrinkImage(f);
      setBusy('글자를 읽는 중… (10초쯤 걸립니다)');
      const r = await api<{ text: string; fileId: string; url: string }>('receive.ocr', { image: b64, mime });
      setText(r.text); setPhoto(r.url); analyze(r.text);
    } catch (e: any) {
      setErr(e.message || String(e)); setManual(true);
    } finally { setBusy(''); }
  };
  const chosen = (rows || []).filter((r) => r.on && byId(r.itemId) && Number(r.qty) > 0);
  const save = async () => {
    setBusy('수령 처리하는 중…'); setErr('');
    try {
      await act('receive.lines', { lines: chosen.map((r) => ({ id: r.itemId, qty: Number(r.qty), mode: Number(r.qty) < remain(byId(r.itemId)!) ? 'wait' : undefined })), received_on: date, slip_photo: photo, email: false }, `거래명세서로 ${chosen.length}건 수령했습니다`);
      onClose();
    } catch (e: any) { setErr(e.message || String(e)); setBusy(''); }
  };
  const usedIds = new Set((rows || []).map((r) => r.itemId));
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="dialog wide" role="dialog" aria-modal="true" aria-labelledby="slip-t" style={{ maxWidth: 1000 }}>
        <h2 id="slip-t">📷 거래명세서 사진으로 수령</h2>
        <p className="small muted" style={{ margin: 0 }}>업체 거래명세서(납품서)를 반듯하게 찍어 올리면 품목명 · Cat# · 수량을 읽어 주문 품목과 맞춥니다. <b>맞춘 결과를 확인하고 ‘수령’을 눌러야</b> 처리됩니다. 사진은 기록으로 남습니다.</p>
        <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
          <label className="btn outline" style={{ cursor: busy ? 'default' : 'pointer' }}>
            {preview ? '다른 사진 고르기' : '사진 찍기 · 고르기'}
            <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pick(f); }} />
          </label>
          <button className="link-btn small" onClick={() => setManual(!manual)}>{manual ? '붙여넣기 칸 닫기' : '글자를 직접 붙여넣기'}</button>
          {busy && <span className="small" style={{ color: '#001871' }}>{busy}</span>}
          {preview && <img src={preview} alt="올린 거래명세서" style={{ marginLeft: 'auto', width: 120, height: 90, objectFit: 'cover', borderRadius: 8, border: '1px solid #E2DDD0' }} />}
        </div>
        {err && <div className="err" role="alert">{err}</div>}
        {manual && (
          <div className="col" style={{ gap: 6 }}>
            <textarea className="input" rows={5} placeholder="명세서의 글자를 붙여넣으세요 (품목명 · Cat# · 수량이 한 줄에 오면 좋습니다)" value={text} onChange={(e) => setText(e.target.value)} />
            <div><button className="btn outline sm" disabled={!text.trim()} onClick={() => analyze(text)}>이 글자로 맞추기</button></div>
          </div>
        )}
        {rows && (
          <>
            <div className="row small" style={{ gap: 16 }}>
              {meta.vendor && <span>업체 <b>{meta.vendor}</b></span>}
              <label className="row" style={{ gap: 6 }}>입고일 <input className="input sm" type="date" value={date} max={todayKst()} onChange={(e) => setDate(e.target.value)} style={{ width: 160 }} />{meta.date && <span className="muted">(명세서 {meta.date})</span>}</label>
              <span className="muted">맞춘 품목 {rows.length}건 · 주문 완료 품목 {items.length}건 중</span>
            </div>
            <div className="tbl-wrap" style={{ maxHeight: 360, overflow: 'auto' }}>
              <table className="tbl">
                <thead><tr><th style={{ width: 36 }}></th><th>명세서에서 읽은 줄</th><th>맞춘 주문 품목</th><th className="right">받은 수량</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => {
                    const it = byId(r.itemId);
                    return (
                      <tr key={i} style={{ opacity: r.on ? 1 : 0.5 }}>
                        <td><input type="checkbox" checked={r.on} aria-label="이 줄 수령" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))} style={{ width: 18, height: 18 }} /></td>
                        <td className="small" style={{ maxWidth: 300 }}><span className="mono">{r.line}</span><div className="sub">{r.why}</div></td>
                        <td>
                          <select className="select sm" value={r.itemId} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, itemId: e.target.value } : x)))} aria-label="주문 품목">
                            {items.filter((o) => o.id === r.itemId || !usedIds.has(o.id)).map((o) => <option key={o.id} value={o.id}>{o.product_name} · {o.cat_no} · {o.kind === 'common' ? siteName(o.site_id) : teamName(o.team_id)} · {name(o.requester_id)}</option>)}
                          </select>
                          {it && <div className="sub">{it.vendor_name} · 주문 {it.quantity}{it.received_qty ? ` · 이미 받은 ${it.received_qty}` : ''} · 보관 {TEMP[it.storage_temp]?.long || '모름'}</div>}
                        </td>
                        <td className="right"><input className="input sm num" type="number" min={0} style={{ width: 76 }} aria-label="받은 수량" value={r.qty} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
                          {it && Number(r.qty) > 0 && Number(r.qty) !== remain(it) && <div className="sub" style={{ color: '#7A4D00' }}>{Number(r.qty) < remain(it) ? `${remain(it) - Number(r.qty)}개 덜 받음 · 나머지 계속 대기` : `${Number(r.qty) - remain(it)}개 더 받음`}</div>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length === 0 && <div className="empty"><b>맞춘 주문 품목이 없습니다</b>사진을 더 반듯하게 다시 찍거나, ‘글자를 직접 붙여넣기’로 고쳐 보세요. 아래 ‘품목 추가’로 직접 고를 수도 있습니다.</div>}
            </div>
            <div className="row" style={{ gap: 8 }}>
              <select className="select sm" style={{ width: 'auto' }} value="" aria-label="품목 추가" onChange={(e) => { const it = byId(e.target.value); if (it) setRows([...rows, { on: true, itemId: it.id, qty: String(remain(it)), line: '(직접 추가)', why: '' }]); }}>
                <option value="">+ 명세서에 있는데 못 맞춘 품목 직접 추가</option>
                {items.filter((o) => !usedIds.has(o.id)).map((o) => <option key={o.id} value={o.id}>{o.product_name} · {o.cat_no} · {o.vendor_name}</option>)}
              </select>
            </div>
            {meta.unmatched.length > 0 && <div className="note small"><b>주문 기록을 찾지 못한 줄</b> (주문하지 않은 물품이거나 글자를 잘못 읽은 것일 수 있습니다)<br />{meta.unmatched.map((l, i) => <div key={i} className="mono">· {l}</div>)}</div>}
          </>
        )}
        <div className="acts">
          <button className="btn ghost" disabled={!!busy && busy.startsWith('수령')} onClick={onClose}>닫기</button>
          <button className="btn primary" disabled={!chosen.length || !!busy} onClick={save}>{chosen.length ? `${chosen.length}건 수령` : '수령할 품목 없음'}</button>
        </div>
      </div>
    </div>
  );
}
