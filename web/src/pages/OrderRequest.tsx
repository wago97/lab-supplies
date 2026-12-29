import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { pastCatalogQuery } from '../lib/pastCatalog';
import { BudgetLine } from '../components/TeamMonth';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { useCurrentRound } from '../components/AppShell';
import { Kind, SourceChip, StatusChip, Tag } from '../components/Chips';
import { Icon } from '../components/Icons';
import { amountOf, dateKo, mmdd, sum, TEMP, TEMP_OPTIONS, won } from '../lib/format';
import { catNorm } from '../../../server/src/domain/catNorm';
import type { InventoryItem, OrderItem, Temp } from '../../../server/src/types';
import { teamLeads } from '../../../server/src/types';

type Form = {
  product_name: string; cat_no: string; brand: string; size: string; quantity: string; product_group: string; exp_type: string;
  project_tag: string; storage_temp: Temp; note: string; requester_quote_price: string; exp_name: string; exp_purpose: string;
};
const EMPTY: Form = { product_name: '', cat_no: '', brand: '', size: '', quantity: '1', product_group: '', exp_type: '', project_tag: '', storage_temp: '', note: '', requester_quote_price: '', exp_name: '', exp_purpose: '' };
/** 친 글자로 찾기: 품목명이 그 글자로 시작 → 단어가 시작 → 품목명에 들어 있음 → Cat# · Brand, 같은 단계는 최근 주문 먼저 */
function searchPast(list: Past[], term: string): Past[] {
  const q = term.toLowerCase();
  const out: [number, Past][] = [];
  for (const g of list) {
    const n = g.product_name.toLowerCase();
    let r = -1;
    if (n.startsWith(q)) r = 0;
    else if (n.split(/[\s,()/\-_]+/).some((w) => w.startsWith(q))) r = 1;
    else if (n.includes(q)) r = 2;
    else if (`${g.cat_no} ${g.brand}`.toLowerCase().includes(q)) r = 3;
    if (r >= 0) out.push([r, g]);
  }
  // 목록은 이미 최근 주문 순이므로 단계만 맞추면 된다 (stable sort)
  return out.sort((a, b) => a[0] - b[0]).slice(0, 15).map((x) => x[1]);
}

type Past = { mine_at?: string; src?: 'order' | 'past'; product_name: string; cat_no: string; brand: string; size: string; product_group: string; storage_temp: Temp; exp_type: string; last_price: number | null; last_at: string };

export function OrderRequest() {
  const { me, name, siteName, teamName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const cur = useCurrentRound();
  const [params, setParams] = useSearchParams();
  const q = useQuery({ queryKey: ['myItems'], queryFn: () => api<{ items: OrderItem[]; stock: Record<string, number> }>('myItems') });
  const items = q.data?.items || [];
  const stock = q.data?.stock || {};
  const cart = items.filter((i) => i.status === 'cart').sort((a, b) => a.created_at.localeCompare(b.created_at));
  const fixable = items.filter((i) => i.status === 'revision_requested' && i.revision_to === 'requester');
  const pending = items.filter((i) => i.status === 'pending');

  const activeSites = me.sites.filter((s) => s.active);
  const activeTeams = me.teams.filter((t) => t.active);
  const [kind, setKind] = useState<'common' | 'personal'>('personal');
  const [siteId, setSiteId] = useState(me.user.work_site_id || activeSites[0]?.id || '');
  const [teamId, setTeamId] = useState(me.user.team_id || activeTeams[0]?.id || '');
  const [f, setF] = useState<Form>(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [fixId, setFixId] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const [past, setPast] = useState<Past[]>([]);
  const [pastPick, setPastPick] = useState<Past | null>(null);
  const [acOpen, setAcOpen] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(0);
  const set = (k: keyof Form, v: string) => setF((x) => ({ ...x, [k]: v }));
  const opts = (type: string) => me.options.filter((o) => o.type === type && o.active);

  // 이전 주문 찾기 (품명 · Cat# · Brand): 화면을 열 때 전체 목록을 한 번 받아 두고 브라우저에서 바로 찾는다
  const catalog = useQuery(pastCatalogQuery<Past>());
  useEffect(() => {
    const term = f.product_name.trim();
    if (term.length < 2 || pastPick?.product_name === term) { setPast([]); return; }
    if (catalog.data) { setPast(searchPast(catalog.data, term)); return; }
    if (!catalog.isError) return; // 목록을 받는 중이면 받은 뒤 다시 찾는다
    // 서버가 옛 버전이면 예전 방식(칠 때마다 서버에서 찾기)
    const t = setTimeout(() => api<{ results: Past[] }>('pastLookup', { q: term }).then((r) => setPast(r.results)).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [f.product_name, pastPick, catalog.data, catalog.isError]);

  // 재고의 '주문 신청'으로 들어온 경우: 구분 공용 · 그 사이트 · 재고 값으로 채운다
  // 여러 개(from=a,b,c)면 차례로: 하나 담으면 다음 품목이 채워진다
  const fromId = params.get('from');
  const [queue, setQueue] = useState<{ id: string; qty: string }[]>([]);
  const [queueTotal, setQueueTotal] = useState(0);
  const invQ = useQuery({ queryKey: ['inventory'], queryFn: () => api<{ items: InventoryItem[] }>('inventory'), enabled: !!fromId || queue.length > 0 });
  const fillFromInv = (id: string, qty: string) => {
    const inv = invQ.data?.items.find((r) => r.id === id);
    if (!inv) return;
    setKind('common'); setSiteId(inv.site_id);
    setF({ ...EMPTY, product_name: inv.product_name, cat_no: inv.cat_no, brand: inv.brand, size: inv.size, quantity: qty || '1',
      product_group: inv.category, exp_type: inv.exp_category, storage_temp: inv.storage_temp });
    setEditId(null); setFixId(null);
    setAck(true);
    api<{ results: Past[] }>('pastLookup', { q: inv.cat_no || inv.product_name }).then((r) => setPastPick(r.results.find((x) => x.cat_no === inv.cat_no) || null)).catch(() => {});
  };
  useEffect(() => {
    if (!fromId || !invQ.data) return;
    const ids = fromId.split(',').filter(Boolean);
    const qtys = (params.get('qty') || '').split(',');
    const q = ids.map((id, i) => ({ id, qty: qtys[i] || '1' }));
    setQueue(q.length > 1 ? q : []);
    setQueueTotal(q.length > 1 ? q.length : 0);
    if (q[0]) fillFromInv(q[0].id, q[0].qty);
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromId, invQ.data]);
  const nextInQueue = () => {
    const rest = queue.slice(1);
    setQueue(rest);
    if (rest[0]) fillFromInv(rest[0].id, rest[0].qty);
    else setQueueTotal(0);
  };

  // 홈에서 '수정하기'로 들어온 경우
  useEffect(() => {
    const id = params.get('fix');
    const it = id && fixable.find((i) => i.id === id);
    if (it) { loadInto(it, 'fix'); setParams({}, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, fixable.length]);

  function loadInto(it: OrderItem, mode: 'edit' | 'fix') {
    setKind(it.kind); setSiteId(it.site_id); setTeamId(it.team_id);
    setF({
      product_name: it.product_name, cat_no: it.cat_no, brand: it.brand, size: it.size, quantity: String(it.quantity), product_group: it.product_group,
      exp_type: it.exp_type, project_tag: it.project_tag, storage_temp: it.storage_temp, note: it.note, exp_name: it.exp_name || '', exp_purpose: it.exp_purpose || '',
      requester_quote_price: it.requester_quote_price === null ? '' : String(it.requester_quote_price),
    });
    setAck(it.inventory_ack);
    setEditId(mode === 'edit' ? it.id : null);
    setFixId(mode === 'fix' ? it.id : null);
    setPastPick(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  /** 이전 주문에서 고른 품목으로 칸 채우기 (비어 있는 값은 그대로 둠) */
  const pickPast = (g: Past) => {
    setF((x) => ({ ...x, product_name: g.product_name, cat_no: g.cat_no, brand: g.brand || x.brand, size: g.size || x.size, product_group: g.product_group || x.product_group, exp_type: g.exp_type || x.exp_type, storage_temp: g.storage_temp || x.storage_temp }));
    setPastPick(g.src === 'past' ? null : g);
    setAcOpen(false);
    setMineOpen(false);
  };
  const [mineOpen, setMineOpen] = useState(false);
  const [mineTerm, setMineTerm] = useState('');
  const mineList = useMemo(() => (catalog.data || []).filter((g) => g.mine_at).sort((a, b) => (b.mine_at || '').localeCompare(a.mine_at || '')), [catalog.data]);
  // 실험명 · 실험 목적은 다음 품목에도 그대로 둔다 (한 실험에 여러 품목을 주문하는 경우가 많음)
  const reset = () => { setF((x) => ({ ...EMPTY, exp_name: x.exp_name, exp_purpose: x.exp_purpose })); setEditId(null); setFixId(null); setAck(false); setPastPick(null); setErr(''); };
  const [expOpen, setExpOpen] = useState(false);
  const [freqOpen, setFreqOpen] = useState(false);
  const [freqTerm, setFreqTerm] = useState('');
  const freq = useQuery({ queryKey: ['frequentList'], queryFn: () => api<{ months: number; min: number; strict: boolean; items: (Past & { count: number; recent_at: string })[] }>('frequentList'), enabled: freqOpen });
  const expMissing = !f.exp_name.trim() || !f.exp_purpose.trim();

  const shipSite = siteId;
  const dupQty = f.cat_no ? stock[`${shipSite}|${catNorm(f.cat_no)}`] || 0 : 0;
  const needAck = dupQty > 0 && !ack;
  const site = me.sites.find((s) => s.id === siteId);
  const payload = () => ({
    kind, site_id: siteId, team_id: kind === 'personal' ? teamId : me.user.team_id || teamId, ...f, inventory_ack: ack,
    requester_quote_price: f.requester_quote_price,
  });
  // 과제 태그 · 비고 · 내가 알아본 견적 단가 말고는 모두 필수 (실험명 · 실험 목적은 품목명 옆 팝업, Product group은 화면에서 뺐고 예전 주문 · 재고에서 고르면 자동으로 따라감)
  const missing = ([['product_name', '품목명'], ['cat_no', 'Cat#'], ['brand', 'Brand'], ['size', '용량'], ['exp_type', '실험 분류'], ['storage_temp', '보관 온도']] as const)
    .filter(([k]) => !String(f[k] || '').trim()).map(([, l]) => l as string).concat(Number(f.quantity) > 0 ? [] : ['수량']);
  const valid = !missing.length && siteId && (kind === 'common' || teamId);

  const add = async () => {
    setErr('');
    if (!valid) { setErr(missing.length ? `${missing.join(' · ')}을(를) 입력하세요. (과제 태그 · 비고 · 내가 알아본 견적 단가는 비워 둘 수 있습니다)` : '구분 · 사이트 · 팀을 고르세요.'); return; }
    if (expMissing) { setExpOpen(true); return; }
    if (needAck) { setErr('재고 중복을 확인하고 ‘확인했고 그래도 요청’을 체크하세요.'); return; }
    if (fixId) {
      const it = fixable.find((i) => i.id === fixId)!;
      confirm({
        title: '고친 내용으로 다시 승인 요청할까요?',
        lines: [f.product_name, `수량 ${it.quantity} → ${f.quantity}`, `승인자: ${approverText(kind, siteId, teamId)}`],
        email: { event: 'submit', preview: { event: 'submit', ids: [fixId] } },
        run: (r) => act('order.resubmit', { id: fixId, patch: payload(), email: r.email }, '다시 승인 요청했습니다').then(reset),
      });
      return;
    }
    if (editId) await act('cart.update', { id: editId, patch: payload() }, '고쳤습니다');
    else await act('cart.add', payload(), queue.length > 1 ? '담았습니다 · 다음 품목을 채웠습니다' : '담았습니다');
    reset();
    if (queue.length) nextInQueue();
  };

  function approverText(k: string, s: string, t: string) {
    if (k === 'personal') {
      const team = me.teams.find((x) => x.id === t);
      return `${team?.name || ''} 팀장${teamLeads(team).length ? ` ${teamLeads(team).map(name).join(' · ')}` : ' (지정 필요)'}`;
    }
    const st = me.sites.find((x) => x.id === s);
    const who = [st?.manager_user_id, st?.head_user_id].filter(Boolean).map((id) => name(id!));
    return `${st?.name || ''} 공용물품 관리자 · 동장${who.length ? ` (${who.join(', ')})` : ' (지정 필요)'}`;
  }

  const routes = useMemo(() => {
    const m = new Map<string, number>();
    cart.forEach((c) => { const k = approverText(c.kind, c.site_id, c.team_id); m.set(k, (m.get(k) || 0) + 1); });
    return Array.from(m.entries());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, me]);
  const total = sum(cart.map(amountOf));
  const unknown = cart.filter((c) => c.ref_price === null).length;
  const unacked = cart.filter((c) => c.cat_no_norm && (stock[`${c.site_id}|${c.cat_no_norm}`] || 0) > 0 && !c.inventory_ack);
  const missingApprover = cart.filter((c) => approverText(c.kind, c.site_id, c.team_id).includes('지정 필요'));

  const submit = () =>
    confirm({
      title: `담은 품목 ${cart.length}건을 승인 요청할까요?`,
      wide: cart.length > 6,
      lines: [
        `주문 차수: ${cur ? `${cur.round.name} · ${dateKo(cur.round.deadline_at)} 마감` : '다음 차수(미정)'}`,
        ...routes.map(([k, n]) => `${k} · ${n}건`),
        `예상 금액 ${won(total)}${unknown ? ` · 미정 ${unknown}건` : ''}`,
        ...cart.map((c) => `· ${c.product_name} × ${c.quantity}`),
      ],
      body: missingApprover.length ? <div className="warn">승인자가 지정되지 않은 품목 {missingApprover.length}건이 있습니다. 행정담당자가 지정할 때까지 승인 대기로 남습니다.</div> : undefined,
      email: { event: 'submit', preview: { event: 'submit', ids: cart.map((c) => c.id) }, to: `승인자 ${routes.map(([k]) => k.replace(/ \(.*\)$/, '')).join(' · ')}` },
      run: (r) => act('order.submit', { ids: cart.map((c) => c.id), email: r.email }, (x: any) => `승인 요청했습니다 · ${x.items.length}건`).then((x: any) => setSent(x.items.length)),
    });

  const clearAll = () =>
    confirm({
      title: '담은 품목을 모두 비울까요?',
      lines: [`${cart.length}건`, ...cart.map((c) => `· ${c.product_name} × ${c.quantity}`)],
      irreversible: true,
      run: () => act('cart.clear', {}, '모두 비웠습니다').then(reset),
    });

  const cancelReq = (it: OrderItem) =>
    confirm({
      title: '이 요청을 취소할까요?',
      lines: [it.product_name, `${it.quantity}개 · ${STATUS_TXT(it)}`],
      irreversible: true,
      run: () => act('order.cancel', { ids: [it.id] }, '요청을 취소했습니다'),
    });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>주문 요청</h1>
          <p>
            {cur ? `${cur.round.name} 주문에 들어갑니다 · 마감 ${dateKo(cur.round.deadline_at)}. ` : '지금 열린 차수가 없어 ‘다음 차수(미정)’로 들어갑니다. '}
            품목을 하나씩 담아 두었다가 한 번에 승인 요청을 보냅니다. 공용물품은 사이트별 공용물품 관리자, 개인물품은 팀장이 승인합니다.
          </p>
        </div>
      </div>

      {sent > 0 && (
        <div className="ok row between"><span><b>품목 {sent}개의 승인 요청을 보냈습니다.</b> 홈의 ‘내 요청’에서 진행 상태를 볼 수 있습니다.</span><button className="btn ghost sm" onClick={() => setSent(0)}>닫기</button></div>
      )}
      {(fixable.length > 0 || pending.length > 0) && (
        <section className="card clip">
          <div className="card-head"><h2>보낸 요청 · 승인 전</h2><span className="small muted">수정 요청 받은 품목은 고쳐서 다시 요청하고, 승인 전에는 취소할 수 있습니다.</span></div>
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 760 }}>
              <tbody>
                {[...fixable, ...pending].map((it) => (
                  <tr key={it.id} className={it.status === 'revision_requested' ? 'hl' : ''}>
                    <td><StatusChip status={it.status} /></td>
                    <td><div className="name">{it.product_name}</div><div className="sub"><span className="mono">{it.cat_no}</span> · {it.size} × {it.quantity}</div></td>
                    <td className="muted">{it.status === 'revision_requested' ? `${name(it.approver_id)} · “${it.decision_reason}”` : `${mmdd(it.requested_at)} 요청`}</td>
                    <td className="right nowrap">
                      {it.status === 'revision_requested' && <button className="btn outline sm" onClick={() => loadInto(it, 'fix')}>고쳐서 다시 요청</button>}{' '}
                      <button className="btn ghost sm" onClick={() => cancelReq(it)}>요청 취소</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="split">
        <div className="a">
          <section className="card pad col" style={{ gap: 14 }}>
            <div className="row"><span className="step">1</span><h2>구분</h2></div>
            <div className="choice">
              <button className="common" aria-pressed={kind === 'common'} onClick={() => setKind('common')} disabled={!!fixId}>공용물품<span className="s">사이트별로 모아 공용물품 관리자가 승인</span></button>
              <button className="personal" aria-pressed={kind === 'personal'} onClick={() => setKind('personal')} disabled={!!fixId}>개인물품<span className="s">팀별로 모아 팀장이 승인</span></button>
            </div>
          </section>

          <section className="card pad col" style={{ gap: 14 }}>
            <div className="row"><span className="step">2</span><h2>{kind === 'common' ? '수합 사이트' : '팀 · 배송지'}</h2></div>
            {kind === 'common' ? (
              <div className="choice">
                {activeSites.map((s) => (
                  <button key={s.id} className="common" aria-pressed={siteId === s.id} onClick={() => setSiteId(s.id)}>
                    {s.name}<span className="s">관리자 {s.manager_user_id ? name(s.manager_user_id) : '지정 필요'}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="choice">
                {activeTeams.map((t) => (
                  <button key={t.id} className="personal" aria-pressed={teamId === t.id} onClick={() => setTeamId(t.id)}>
                    {t.name}<span className="s">팀장 {teamLeads(t).length ? teamLeads(t).map(name).join(' · ') : '지정 필요'} 승인</span>
                  </button>
                ))}
              </div>
            )}
            <label className="field" style={{ maxWidth: 520 }}>
              <span className="lbl">배송지{kind === 'common'
                ? <span className="muted small" style={{ fontWeight: 400 }}> · 사이트를 고르면 자동 입력</span>
                : <span className="small" style={{ color: '#C0392B', fontWeight: 700, marginLeft: 8 }}>주의: 배송지 확인해 주세요</span>}</span>
              {kind === 'common' ? (
                <div className="input" style={{ display: 'flex', alignItems: 'center', background: '#FAF8F3' }}>{site?.ship_label}</div>
              ) : (
                <select className="select" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                  {activeSites.map((s) => <option key={s.id} value={s.id}>{s.ship_label || s.name}</option>)}
                </select>
              )}
            </label>
            {/* 이번 달 금액: 개인물품은 팀, 공용물품은 사이트 (담아 둔 품목을 더해 보여 줌) */}
            {kind === 'personal' && teamId && <BudgetLine kind="team" id={teamId} extra={sum(cart.filter((c) => c.kind === 'personal' && c.team_id === teamId).map(amountOf))} extraLabel="담아 둔 품목" />}
            {kind === 'common' && siteId && <BudgetLine kind="site" id={siteId} extra={sum(cart.filter((c) => c.kind === 'common' && c.site_id === siteId).map(amountOf))} extraLabel="담아 둔 품목" />}
          </section>

          <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <Link to="/inventory" className="btn outline" title="주문하기 전에 사이트 재고에 같은 품목이 있는지 먼저 확인하세요"><Icon name="box" />재고 먼저 확인</Link>
            <button className="btn outline" disabled={!catalog.data} title="내가 예전에 주문한 품목에서 골라 채웁니다" onClick={() => { setMineTerm(''); setMineOpen(true); }}>이전 주문 다시 담기</button>
            <button className="btn outline" title="연구실에서 자주 주문하는 물품에서 골라 채웁니다" onClick={() => { setFreqTerm(''); setFreqOpen(true); }}>⟳ 자주 주문하는 물품</button>
            <button className="btn primary" title="입력 칸을 비우고 새 품목을 적습니다" onClick={() => { reset(); setTimeout(() => { const el = document.getElementById('pn'); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.focus(); }, 0); }}><Icon name="add" />새 주문 요청</button>
          </div>
          <section className="card pad col" style={{ gap: 16 }}>
            <div className="row between">
              <div className="row"><span className="step">3</span><h2>품목 정보</h2></div>
              <button className="btn outline sm" onClick={() => { setMineTerm(''); setMineOpen(true); }} disabled={!catalog.data}
                title={catalog.data ? '내가 예전에 주문한 품목에서 골라 채웁니다' : '목록을 불러오는 중입니다'}>
                <Icon name="clock" />내가 주문했던 품목{catalog.data ? ` ${mineList.length}` : ''}
              </button>
            </div>
            {queue.length > 0 && (
              <div className="note row between" style={{ background: '#F7F9FD', color: '#2A3A6E' }}>
                <span><b>재고에서 고른 품목 다시 주문 중 · {queueTotal - queue.length + 1} / {queueTotal}</b> — 빈 칸(실험 분류 등)을 채우고 담기를 누르면 다음 품목이 채워집니다.</span>
                <span className="row" style={{ gap: 6 }}>
                  <button className="btn ghost sm" onClick={() => { reset(); nextInQueue(); }}>이 품목 건너뛰기</button>
                  <button className="btn ghost sm" onClick={() => { setQueue([]); setQueueTotal(0); }}>그만하기</button>
                </span>
              </div>
            )}
            {(editId || fixId) && (
              <div className="warn row between">
                <span>{fixId ? '수정 요청 받은 품목을 고치는 중입니다' : '담은 품목을 고치는 중입니다'} · {f.product_name}</span>
                <button className="btn ghost sm" onClick={reset}>고치기 취소</button>
              </div>
            )}
            <div className="form-grid">
              <div className="field ac" style={{ gridColumn: '1 / -1' }}>
                <div className="row between" style={{ flexWrap: 'nowrap' }}>
                  <label className="lbl" htmlFor="pn" style={{ fontSize: 14, fontWeight: 600 }}>품목명 <em style={{ color: '#9E1F17', fontStyle: 'normal' }}>*</em></label>
                  <button type="button" className={`btn sm ${expMissing ? 'outline' : 'ghost'}`} style={expMissing ? { color: '#9E1F17', borderColor: '#F3C7C1' } : { color: '#1E5C35' }}
                    title="실험명 · 실험 목적(필수) · 비고 적기" onClick={() => setExpOpen(true)}>📝 실험 정보{expMissing ? ' · 적어 주세요 *' : ' ✓'}</button>
                </div>
                <input id="pn" className="input" placeholder="적으면 이전 주문에서 찾아 줍니다" value={f.product_name} autoComplete="off"
                  onChange={(e) => { set('product_name', e.target.value); setPastPick(null); setAcOpen(true); }} onFocus={() => setAcOpen(true)} onBlur={() => setTimeout(() => setAcOpen(false), 150)} />
                {acOpen && past.length > 0 && (
                  <div className="ac-list" role="listbox">
                    <div className="small muted" style={{ padding: '4px 10px' }}>이전 주문에서 찾음 · 같은 품목은 가장 최근 주문 기준 · 고르면 품목명 · Cat# · Brand · 용량 · 실험 분류 · 보관 온도가 채워집니다</div>
                    {past.map((g, i) => (
                      <button key={i} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickPast(g)}>
                        <b>{g.product_name}</b><span className="mono small">{g.cat_no}</span><span className="small muted">{[g.brand, g.size].filter(Boolean).join(' · ')}</span>
                        <span className="small" style={{ marginLeft: 'auto' }}>{g.src === 'past' ? <span className="muted">예전 주문{g.last_at ? ` · ${g.last_at}` : ''}{g.storage_temp ? ` · ${TEMP[g.storage_temp]?.label}` : ''}</span> : g.last_price !== null ? `지난 주문 ${won(g.last_price)}` : ''}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <Field label="Cat#" req><input className="input mono" placeholder="예: GSP0010" value={f.cat_no} onChange={(e) => set('cat_no', e.target.value)} /></Field>
              <Field label="Brand" req><input className="input" value={f.brand} onChange={(e) => set('brand', e.target.value)} /></Field>
              <Field label="용량" req><input className="input" placeholder="예: 500 mL" value={f.size} onChange={(e) => set('size', e.target.value)} /></Field>
              <Field label="수량" req><input className="input num" type="number" min={1} value={f.quantity} onChange={(e) => set('quantity', e.target.value)} /></Field>
              <Field label="실험 분류" req><Sel value={f.exp_type} onChange={(v) => set('exp_type', v)} options={opts('exp_type').map((o) => o.label)} /></Field>
              <Field label="과제 태그 · 선택"><Sel value={f.project_tag} onChange={(v) => set('project_tag', v)} options={opts('project_tag').map((o) => o.label)} empty="없음" /></Field>
              <Field label="보관 온도" req>
                <select className="select" value={f.storage_temp} onChange={(e) => set('storage_temp', e.target.value as Temp)}>
                  <option value="" disabled hidden>보관 온도 고르기</option>
                  {TEMP_OPTIONS.map((t) => <option key={t} value={t}>{TEMP[t].long}</option>)}
                </select>
              </Field>
              {(f.exp_name || f.exp_purpose || f.note) && (
                <div className="small" style={{ gridColumn: '1 / -1', background: '#F7F9FD', borderRadius: 8, padding: '8px 12px', color: '#2A3A6E' }}>
                  {f.exp_name && <span><b>실험명</b> {f.exp_name}</span>}{f.exp_purpose && <span> · <b>목적</b> {f.exp_purpose}</span>}{f.note && <span> · <b>비고</b> {f.note}</span>}
                  {' '}<button type="button" className="link-btn small" onClick={() => setExpOpen(true)}>고치기</button>
                </div>
              )}
            </div>
            <div className="form-grid">
              <div className="note col" style={{ gap: 2 }}>
                <span className="bold" style={{ color: '#141A2E' }}>지난 주문 최신 금액</span>
                {pastPick?.last_price != null ? <span>{won(pastPick.last_price)} · {dateKo(pastPick.last_at, false)} 주문</span> : <span>이전 주문을 고르면 표시됩니다</span>}
              </div>
              <Field label="내가 알아본 견적 · 선택 · 단가">
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <input className="input num" inputMode="numeric" placeholder="알아본 금액이 있으면 입력" value={f.requester_quote_price} onChange={(e) => set('requester_quote_price', e.target.value.replace(/[^\d]/g, ''))} />
                  <span>원</span>
                </div>
                <span className="small muted">비워 두어도 됩니다. 비우면 승인자나 행정담당자가 채웁니다.</span>
              </Field>
            </div>
            {dupQty > 0 && (
              <div className="warn col" style={{ gap: 6 }}>
                <span><b>{siteName(shipSite)} 재고에 같은 Cat#가 {dupQty}개 있습니다</b> · <a href={`#/inventory/${shipSite}?q=${encodeURIComponent(f.cat_no)}`} target="_blank" rel="noopener" title="새 탭에서 이 Cat# 재고만 보여 줍니다 (지금 쓰는 주문 요청은 그대로)">이 품목 재고 보기 (새 탭)</a></span>
                <label className="check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />확인했고 그래도 요청</label>
              </div>
            )}
            {err && <div className="err" role="alert">{err}</div>}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              {(missing.length > 0 || expMissing) && <span className="small" style={{ color: '#B42318', marginRight: 'auto' }}>아직 비어 있는 필수 칸: {[...missing, ...(f.exp_name.trim() ? [] : ['실험명']), ...(f.exp_purpose.trim() ? [] : ['실험 목적'])].join(' · ')}{expMissing && <> · <button type="button" className="link-btn small" style={{ color: '#B42318' }} onClick={() => setExpOpen(true)}>📝 실험 정보 적기</button></>}</span>}
              <button className="btn ghost" onClick={reset}>입력 지우기</button>
              <button className="btn primary" onClick={add} disabled={!valid || needAck}>{fixId ? '고쳐서 다시 요청' : editId ? '고친 내용 저장' : <><Icon name="add" />담기</>}</button>
            </div>
          </section>
        </div>

        <div className="b">
          <section className="card pad col" style={{ gap: 12 }}>
            <h2>요청 요약</h2>
            <Row k="담은 품목" v={`${cart.length}건`} />
            <div className="col" style={{ gap: 4 }}>
              <span className="small muted">승인자</span>
              {routes.length ? routes.map(([k, n]) => <span key={k} className="small">{k} · <b>{n}건</b></span>) : <span className="small muted">—</span>}
            </div>
            <Row k="주문 차수" v={cur ? `${cur.round.name} · ${dateKo(cur.round.deadline_at, false)} 마감` : '다음 차수(미정)'} />
            <div className="col" style={{ gap: 2 }}>
              <Row k="예상 금액" v={<span className="mono" style={{ fontSize: 18, fontWeight: 700 }}>{won(total)}</span>} />
              {unknown > 0 && <span className="small muted">금액 미정 {unknown}건 포함</span>}
              <span className="small muted">지난 주문 금액과 내가 적은 견적 기준입니다. 금액이 없어도 요청할 수 있습니다.</span>
            </div>
            {unacked.length > 0 && <div className="warn small">재고 중복 미확인 {unacked.length}건 · 품목을 눌러 확인하세요</div>}
            <button className="btn primary block" disabled={!cart.length || unacked.length > 0} onClick={submit}>{cart.length ? `${cart.length}건 승인 요청` : '담은 품목이 없습니다'}</button>
            <p className="small muted" style={{ margin: 0 }}>담은 품목은 자동으로 저장되어 나중에 이어서 담을 수 있습니다. 승인 요청을 누르면 담은 품목이 한 번에 나가고, 구분에 따라 각 승인자에게 전달됩니다.</p>
          </section>
          <section className="card clip">
            <div className="card-head"><h2>담은 품목 {cart.length}</h2>{cart.length > 0 && <button className="btn ghost sm" onClick={clearAll}>모두 비우기</button>}</div>
            {cart.length === 0 && <div className="empty"><b>아직 담은 품목이 없습니다</b>왼쪽에서 품목을 적고 ‘담기’를 누르세요.</div>}
            {cart.map((c) => {
              const dup = c.cat_no_norm && (stock[`${c.site_id}|${c.cat_no_norm}`] || 0) > 0 && !c.inventory_ack;
              return (
                <div key={c.id} className="row" style={{ padding: '12px 20px', borderTop: '1px solid #ECE8DE', alignItems: 'flex-start', flexWrap: 'nowrap', background: editId === c.id ? '#F3F5FB' : undefined }}>
                  <div className="grow col" style={{ gap: 2, minWidth: 0 }}>
                    <span className="bold">{c.product_name}</span>
                    <span className="small muted">{c.size} × {c.quantity} · {c.ref_price !== null ? won(amountOf(c)) : '금액 미정'} {c.ref_price !== null && <SourceChip source={c.ref_source} />}</span>
                    <span className="row small" style={{ gap: 6 }}><Kind kind={c.kind} suffix={c.kind === 'common' ? siteName(c.site_id) : teamName(c.team_id)} />{dup && <Tag bg="#FFF1D6" fg="#7A4D00">재고 중복 미확인</Tag>}</span>
                  </div>
                  <button className="btn ghost sm" onClick={() => loadInto(c, 'edit')}>고치기</button>
                  <button className="btn ghost sm" aria-label={`${c.product_name} 빼기`} onClick={() => act('cart.remove', { ids: [c.id] }, '뺐습니다')}><Icon name="x" /></button>
                </div>
              );
            })}
          </section>
        </div>
      </div>
      {freqOpen && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setFreqOpen(false)}>
          <div className="dialog wide" role="dialog" aria-modal="true" aria-labelledby="freq-t" style={{ maxWidth: 820 }}>
            <h2 id="freq-t">⟳ 자주 주문하는 물품</h2>
            <p className="small muted" style={{ margin: 0 }}>{freq.data ? (freq.data.strict ? `연구실 전체에서 최근 ${freq.data.months}개월 동안 ${freq.data.min}번 이상 주문한 물품입니다.` : `최근 ${freq.data.months}개월 동안 ${freq.data.min}번 이상 주문한 물품이 아직 없어, 2번 이상 주문한 물품을 보여 줍니다.`) : '불러오는 중…'} 많이 주문한 순서이고, 고르면 품목 칸이 채워집니다.</p>
            <input className="input" autoFocus placeholder="품목명 · Cat# · Brand로 찾기" value={freqTerm} onChange={(e) => setFreqTerm(e.target.value)} />
            <div className="lines" style={{ maxHeight: 420, overflow: 'auto', padding: 0 }}>
              {(freq.data?.items || []).filter((g) => !freqTerm.trim() || `${g.product_name} ${g.cat_no} ${g.brand}`.toLowerCase().includes(freqTerm.trim().toLowerCase())).map((g, i) => (
                <button key={i} type="button" className="row" style={{ width: '100%', textAlign: 'left', padding: '10px 12px', border: 'none', borderBottom: '1px solid #ECE8DE', background: '#fff', gap: 10, cursor: 'pointer' }} onClick={() => { pickPast(g); setFreqOpen(false); }}>
                  <span className="tag5" style={{ background: '#F9F5EC', color: '#5C4425', fontWeight: 700, minWidth: 44, justifyContent: 'center' }}>{g.count}회</span>
                  <b style={{ flex: 1 }}>{g.product_name}</b>
                  <span className="mono small">{g.cat_no}</span>
                  <span className="small muted">{[g.brand, g.size].filter(Boolean).join(' · ')}</span>
                  <span className="small muted mono" style={{ width: 84, textAlign: 'right' }}>{g.recent_at}</span>
                </button>
              ))}
              {freq.data && freq.data.items.length === 0 && <div className="empty"><b>아직 자주 주문한 기록이 없습니다</b>주문이 쌓이거나 예전 주문 엑셀을 가져오면 여기에 나옵니다.</div>}
            </div>
            <div className="acts"><button className="btn ghost" onClick={() => setFreqOpen(false)}>닫기</button></div>
          </div>
        </div>
      )}
      {expOpen && <ExpDialog value={{ exp_name: f.exp_name, exp_purpose: f.exp_purpose, note: f.note }} onClose={() => setExpOpen(false)}
        onSave={(v) => { setF((x) => ({ ...x, ...v })); setExpOpen(false); }} />}
      {mineOpen && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setMineOpen(false)}>
          <div className="dialog wide" role="dialog" aria-modal="true" aria-labelledby="mine-t" style={{ maxWidth: 820 }}>
            <h2 id="mine-t">내가 주문했던 품목</h2>
            <p className="small muted" style={{ margin: 0 }}>앱에서 내가 요청한 주문과, 예전 주문장에서 주문자가 ‘{me.user.name}’인 품목입니다. 최근에 주문한 것부터 보입니다. 고르면 품목 칸이 채워집니다.</p>
            <input className="input" autoFocus placeholder="품목명 · Cat# · Brand로 찾기" value={mineTerm} onChange={(e) => setMineTerm(e.target.value)} />
            <div className="lines" style={{ maxHeight: 420, overflow: 'auto', padding: 0 }}>
              {(mineTerm.trim().length >= 1 ? searchPast(mineList, mineTerm.trim()) : mineList).slice(0, 200).map((g, i) => (
                <button key={i} type="button" className="row" style={{ width: '100%', textAlign: 'left', padding: '10px 12px', border: 'none', borderBottom: '1px solid #ECE8DE', background: '#fff', gap: 10, cursor: 'pointer' }} onClick={() => pickPast(g)}>
                  <span className="mono small muted" style={{ width: 84 }}>{g.mine_at && g.mine_at !== '-' ? g.mine_at : ''}</span>
                  <b style={{ flex: 1 }}>{g.product_name}</b>
                  <span className="mono small">{g.cat_no}</span>
                  <span className="small muted">{[g.brand, g.size].filter(Boolean).join(' · ')}</span>
                </button>
              ))}
              {!mineList.length && <div className="empty"><b>내가 주문한 품목을 찾지 못했습니다</b>앱에서 주문하면 여기에 쌓입니다. 예전 주문장의 주문자 이름이 사용자 등록 이름과 같아야 함께 보입니다.</div>}
            </div>
            <div className="acts"><button className="btn ghost" onClick={() => setMineOpen(false)}>닫기</button></div>
          </div>
        </div>
      )}
    </>
  );
}

const STATUS_TXT = (it: OrderItem) => (it.status === 'pending' ? '승인 대기' : '수정 요청');

function Field({ label, req, children }: { label: string; req?: boolean; children: React.ReactNode }) {
  return (
    <label className="field">
      <span className="lbl">{label}{req && <em> *</em>}</span>
      {children}
    </label>
  );
}
function Sel({ value, onChange, options, empty = '선택' }: { value: string; onChange: (v: string) => void; options: string[]; empty?: string }) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
      {value && !options.includes(value) && <option value={value}>{value}</option>}
    </select>
  );
}
function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="row between" style={{ flexWrap: 'nowrap' }}><span className="small muted">{k}</span><span className="bold right">{v}</span></div>;
}

/** 실험 정보 팝업: 실험명 · 실험 목적(필수) · 비고 */
function ExpDialog({ value, onSave, onClose }: { value: { exp_name: string; exp_purpose: string; note: string }; onSave: (v: { exp_name: string; exp_purpose: string; note: string }) => void; onClose: () => void }) {
  const [v, setV] = useState(value);
  const ok = !!v.exp_name.trim() && !!v.exp_purpose.trim();
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="exp-t" style={{ maxWidth: 560 }}>
        <h2 id="exp-t">📝 실험 정보</h2>
        <p className="small muted" style={{ margin: 0 }}>무슨 실험에 왜 필요한지 적어 주세요. 팀장 승인함과 행정 최종 주문장에 함께 보입니다. 다음 품목을 담을 때도 그대로 남아 있습니다.</p>
        <label className="field"><span className="lbl">실험명 <em style={{ color: '#9E1F17', fontStyle: 'normal' }}>*</em></span>
          <input className="input" autoFocus placeholder="예: PD-L1 발현 세포주 확립" value={v.exp_name} onChange={(e) => setV({ ...v, exp_name: e.target.value })} /></label>
        <label className="field"><span className="lbl">실험 목적 <em style={{ color: '#9E1F17', fontStyle: 'normal' }}>*</em></span>
          <textarea className="input" rows={3} placeholder="예: 신규 항체 후보 결합력 확인용 세포 배양" value={v.exp_purpose} onChange={(e) => setV({ ...v, exp_purpose: e.target.value })} /></label>
        <label className="field"><span className="lbl">비고 · 선택</span>
          <input className="input" placeholder="링크, 대체품, 급한 이유 등" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></label>
        {!ok && <div className="small" style={{ color: '#B42318' }}>실험명과 실험 목적은 꼭 적어야 합니다.</div>}
        <div className="acts"><button className="btn ghost" onClick={onClose}>취소</button><button className="btn primary" disabled={!ok} onClick={() => onSave({ exp_name: v.exp_name.trim(), exp_purpose: v.exp_purpose.trim(), note: v.note.trim() })}>저장</button></div>
      </div>
    </div>
  );
}
