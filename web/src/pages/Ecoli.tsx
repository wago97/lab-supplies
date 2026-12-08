// ⑪ E.coli stock: 보관 현황 / Put in · Take out 신청 / 기록
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { Icon } from '../components/Icons';
import { useToast } from '../components/Toast';
import { todayKst } from '../lib/format';
import { exportList, ymd } from '../lib/xlsx';
import type { EcoliStock } from '../../../server/src/types';
import { inPeriod, KIND_PILL, MyRequests, PeriodControl, periodLabel, Pill, StorageData, ts, usePeriod, useStorage } from '../components/StorageKit';

type Tab = 'status' | 'form' | 'log';
const PAGE = 50;

/** 구분: 생산자 계정의 재학 · 졸업 (계정이 없으면 이관 값) */
const kindOf = (d: StorageData, s: EcoliStock) => (s.maker_user_id ? (d.enrollment[s.maker_user_id] === 'graduated' ? '졸업' : '재학') : s.migrated_kind || '재학');
const KIND_CHIP = { 재학: { bg: '#DDF1E5', fg: '#145C36' }, 졸업: { bg: '#F1EEE6', fg: '#5E5646' } } as Record<string, { bg: string; fg: string }>;

export function Ecoli() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: Tab = raw === 'form' || raw === 'mine' ? 'form' : raw === 'log' ? 'log' : 'status';
  const q = useStorage();
  const d = q.data;
  const [takeId, setTakeId] = useState<string | null>(null);
  if (!d) return <div className="empty">{q.isLoading ? '불러오는 중…' : (q.error as Error)?.message}</div>;
  return (
    <>
      <div className="page-head">
        <div><h1>E.coli stock</h1><p>딥프리저에 보관하는 E.coli glycerol stock입니다. 넣거나 꺼낼 때 신청서를 내고, 행정담당자나 사이트 관리자가 승인하면 보관 현황이 바뀌고 기록이 남습니다.</p></div>
        <div className="card small col" style={{ padding: '10px 14px', gap: 2 }}><b>자동 기입</b><span>시설등급 {d.settings.facility_grade}</span><span>책임자 {d.settings.manager}</span><span>구분은 생산자의 재학 · 졸업 상태</span></div>
      </div>
      <div className="seg" role="tablist" style={{ background: '#EAE6DC', alignSelf: 'flex-start' }}>
        {([['status', '보관 현황'], ['form', 'Put in / Take out 신청'], ['log', '기록']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setParams({ tab: k })}>{l}</button>)}
      </div>
      {tab === 'status' && <StatusTab d={d} initialQ={params.get('q') || ''} onPutIn={() => { setTakeId(null); setParams({ tab: 'form' }); }} onTake={(id) => { setTakeId(id); setParams({ tab: 'form' }); }} />}
      {tab === 'form' && <FormTab d={d} takeId={takeId} />}
      {tab === 'log' && <LogTab d={d} />}
    </>
  );
}

function held(d: StorageData, id: string) {
  return d.pending.filter((r) => r.target === 'ecoli' && r.action === 'take_out' && r.stock_id === id).reduce((n, r) => n + (r.quantity || 0), 0);
}

function StatusTab({ d, onPutIn, onTake, initialQ }: { d: StorageData; onPutIn: () => void; onTake: (id: string) => void; initialQ: string }) {
  const { me, siteName } = useSession();
  const [site, setSite] = useState('');
  const [kind, setKind] = useState('');
  const [term, setTerm] = useState(initialQ);
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(0);
  const isMine = (s: EcoliStock) => s.created_by === me.user.id || (!s.created_by && s.maker === me.user.name);
  const t = term.trim().toLowerCase().replace(/\s+/g, '');
  const rows = d.stocks.filter((s) => (!site || s.site_id === site) && (!kind || kindOf(d, s) === kind) && (!mine || isMine(s)) &&
    (!t || `${s.name}${s.insert_gene}${s.maker}${s.place_detail}`.toLowerCase().replace(/\s+/g, '').includes(t)))
    .sort((a, b) => b.date.localeCompare(a.date));
  const pageRows = rows.slice(page * PAGE, page * PAGE + PAGE);
  const pend = d.pending.filter((r) => r.target === 'ecoli');
  return (
    <>
      <div className="row">
        <span className="small muted">보관장소</span>
        <button className="pill" aria-pressed={site === ''} onClick={() => { setSite(''); setPage(0); }}>전체 <span className="n mono">{d.stocks.length.toLocaleString()}</span></button>
        {me.sites.filter((s) => s.active).map((s) => <button key={s.id} className="pill" aria-pressed={site === s.id} onClick={() => { setSite(s.id); setPage(0); }}>{s.name} <span className="n mono">{d.stocks.filter((x) => x.site_id === s.id).length.toLocaleString()}</span></button>)}
        <select className="select sm" aria-label="구분" value={kind} onChange={(e) => { setKind(e.target.value); setPage(0); }}><option value="">구분 전체</option><option>재학</option><option>졸업</option></select>
        <input className="input" style={{ maxWidth: 420 }} placeholder="명칭 · 삽입유전자 · 생산자 · 세부 위치" value={term} onChange={(e) => { setTerm(e.target.value); setPage(0); }} />
        <button className="pill" aria-pressed={mine} onClick={() => { setMine(!mine); setPage(0); }}><Icon name="user" size={14} />내가 넣은 것만 <span className="n">{d.stocks.filter(isMine).length}</span></button>
        <div className="grow" />
        <button className="btn primary" onClick={onPutIn}>Put in 신청</button>
      </div>
      {pend.length > 0 && <div className="warn" style={{ background: '#FFF4DF', border: '1px solid #F0D7A6', color: '#5C3A00' }}><b>승인 대기 {pend.length}건 (Put in {pend.filter((r) => r.action === 'put_in').length} · Take out {pend.filter((r) => r.action === 'take_out').length})</b> 행정담당자나 사이트 관리자가 승인하면 보관 현황에 반영됩니다.</div>}
      <section className="card clip">
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 1560, fontSize: 13 }}>
            <thead><tr><th>일자</th><th>구분</th><th>명칭</th><th>숙주생물체</th><th>삽입유전자</th><th>공여생물체</th><th>Selection marker</th><th>보관장소</th><th className="right">보관량</th><th>생산자</th><th>시설등급</th><th>비고</th><th>책임자</th><th className="right">꺼내기</th></tr></thead>
            <tbody>{pageRows.map((s) => {
              const h = held(d, s.id);
              const k = kindOf(d, s);
              return (
                <tr key={s.id}>
                  <td className="mono small">{s.date}</td>
                  <td><Pill {...KIND_CHIP[k]} sm>{k}</Pill></td>
                  <td><b style={{ fontSize: 14 }}>{s.name}</b>{h > 0 && <div><span className="tag5" style={{ background: '#F6E4F1', color: '#82206B' }}>Take out 승인 대기 {h} vial</span></div>}</td>
                  <td><i>{s.host}</i></td><td>{s.insert_gene || '—'}</td><td>{s.donor || '—'}</td><td>{s.selection_marker || '—'}</td>
                  <td><b>{siteName(s.site_id)}</b><div className="small muted">{s.place_detail || '세부 위치 없음'}</div></td>
                  <td className="num"><b style={{ fontSize: 15 }}>{s.quantity}</b> vial</td>
                  <td>{s.maker}</td><td>{d.settings.facility_grade}</td><td>{s.note || '—'}</td><td>{d.settings.manager}</td>
                  <td className="right"><button className="btn outline sm" disabled={s.quantity - h <= 0} onClick={() => onTake(s.id)}>Take out</button></td>
                </tr>
              );
            })}</tbody>
          </table>
          {!rows.length && (mine ? <div className="empty"><b>내가 넣은 stock이 없습니다</b>Put in 신청이 승인되면 여기에 모입니다. 승인 대기 · 반려된 신청은 ‘신청’ 탭의 내 신청에서 봅니다.</div> : <div className="empty"><b>조건에 맞는 stock이 없습니다</b>검색어나 보관장소 · 구분 선택을 바꿔 보세요.</div>)}
        </div>
        <div className="row" style={{ background: '#FAF8F3', padding: '10px 24px' }}>
          <span className="small">{rows.length === d.stocks.length ? `${rows.length.toLocaleString()}건 중 ${rows.length ? page * PAGE + 1 : 0}–${Math.min(rows.length, page * PAGE + PAGE)}` : `조건에 맞는 stock ${rows.length}건`}</span>
          <div className="grow" />
          <span className="mono small">{rows.length === d.stocks.length ? `전체 ${d.stocks.reduce((n, s) => n + s.quantity, 0).toLocaleString()} vial` : `이 쪽 ${pageRows.reduce((n, s) => n + s.quantity, 0)} vial`}</span>
          <button className="btn ghost sm" disabled={page === 0} onClick={() => setPage(page - 1)}>이전</button>
          <button className="btn outline sm" disabled={(page + 1) * PAGE >= rows.length} onClick={() => setPage(page + 1)}>다음</button>
        </div>
      </section>
    </>
  );
}

function FormTab({ d, takeId }: { d: StorageData; takeId: string | null }) {
  const { me, siteName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const st = d.settings;
  const [mode, setMode] = useState<'put_in' | 'take_out'>(takeId ? 'take_out' : 'put_in');
  const [done, setDone] = useState('');
  const [f, setF] = useState({ date: todayKst(), name: '', host: st.ecoli_host_options[0] || '', insert_gene: '', donor: '', selection_marker: st.ecoli_marker_options[0] || '', maker: me.user.name, note: '', site_id: me.user.work_site_id || me.sites[0]?.id || '', place_detail: '' });
  const [qty, setQty] = useState(1);
  const [stockId, setStockId] = useState<string | null>(takeId);
  const [search, setSearch] = useState('');
  const [takeQty, setTakeQty] = useState(1);
  const [takeNote, setTakeNote] = useState('');
  const placeSuggest = useMemo(() => Array.from(new Set(d.stocks.filter((s) => s.site_id === f.site_id && s.place_detail).map((s) => s.place_detail.split('/')[0].trim()))).slice(0, 3), [d, f.site_id]);
  const stock = d.stocks.find((s) => s.id === stockId);
  const avail = stock ? stock.quantity - held(d, stock.id) : 0;
  const t = search.trim().toLowerCase().replace(/\s+/g, '');
  const found = d.stocks.filter((s) => !t || `${s.name}${s.insert_gene}${s.maker}`.toLowerCase().replace(/\s+/g, '').includes(t)).slice(0, 5);
  const missing = [!f.name && '명칭', !f.place_detail && '보관장소 세부 위치'].filter(Boolean) as string[];
  const myKind = me.user.enrollment === 'graduated' ? '졸업' : '재학';
  const emailOpt = { event: 'storage' as const, preview: { groups: [{ type: 'role', id: 'admin_officer' }, { type: 'role', id: 'site_admin' }], user_ids: [] }, to: '행정담당자 · 사이트 관리자' };

  const submitPut = () =>
    confirm({
      title: 'Put in 신청을 보낼까요?',
      lines: [`${f.name} · ${qty} vial`, `${f.host} · ${f.selection_marker}`, `보관장소 ${siteName(f.site_id)} · ${f.place_detail}`, `구분 ${myKind} · 시설등급 ${st.facility_grade} · 책임자 ${st.manager} · 생산자 ${f.maker}`, '행정담당자나 사이트 관리자가 승인하면 보관 현황에 들어갑니다.'],
      email: emailOpt,
      run: (r) => act('storage.request', { target: 'ecoli', action: 'put_in', quantity: qty, payload: f, email: r.email }, 'Put in 신청을 보냈습니다')
        .then(() => { setDone(`${f.name} ${qty} vial Put in 신청을 보냈습니다`); setF({ ...f, name: '', insert_gene: '', note: '' }); setQty(1); }),
    });
  const submitTake = () =>
    confirm({
      title: 'Take out 신청을 보낼까요?',
      lines: [`${stock!.name} · ${takeQty} vial`, `보관장소 ${siteName(stock!.site_id)} · ${stock!.place_detail}`, avail - takeQty <= 0 ? '⚠ 남은 vial을 모두 꺼냅니다. 승인되면 0 vial이 되어 보관 현황에서 빠집니다.' : `승인되면 ${stock!.quantity - held(d, stock!.id) - takeQty} vial 남음`, `신청자 ${me.user.name}${takeNote ? ` · 비고: ${takeNote}` : ''}`, '행정담당자나 사이트 관리자가 승인하면 보관량이 줄어듭니다.'],
      email: emailOpt,
      run: (r) => act('storage.request', { target: 'ecoli', action: 'take_out', stock_id: stock!.id, quantity: takeQty, payload: { note: takeNote }, email: r.email }, 'Take out 신청을 보냈습니다')
        .then(() => { setDone(`${stock!.name} ${takeQty} vial Take out 신청을 보냈습니다`); setTakeNote(''); setTakeQty(1); }),
    });
  const Stepper = ({ v, set, max }: { v: number; set: (n: number) => void; max: number }) => (
    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
      <button className="btn outline sm" style={{ width: 42 }} onClick={() => set(Math.max(1, v - 1))}>−</button>
      <input className="input num" style={{ width: 64, fontSize: 18 }} type="number" min={1} max={max} value={v} onChange={(e) => set(Math.max(1, Math.min(max, Number(e.target.value) || 1)))} />
      <button className="btn outline sm" style={{ width: 42 }} onClick={() => set(Math.min(max, v + 1))}>+</button> vial
    </span>
  );
  return (
    <>
      {done && <div className="ok row between"><span><b>{done}</b> 행정담당자나 사이트 관리자가 승인하면 보관 현황에 반영됩니다. 결과는 아래 ‘내 신청’과 홈 알림에서 볼 수 있습니다.</span><button className="btn ghost sm" onClick={() => setDone('')}>닫기</button></div>}
      <div className="split">
        <div className="a">
          <section className="card pad col" style={{ gap: 14 }}>
            <div className="row"><span className="step">1</span><h2>Put in 또는 Take out</h2></div>
            <div className="choice">
              <button className="common" aria-pressed={mode === 'put_in'} onClick={() => setMode('put_in')} style={mode === 'put_in' ? { background: '#001871', color: '#fff' } : undefined}>Put in<span className="s" style={mode === 'put_in' ? { color: '#D3DAF0' } : undefined}>새로 만든 stock을 딥프리저에 넣습니다</span></button>
              <button className="common" aria-pressed={mode === 'take_out'} onClick={() => setMode('take_out')} style={mode === 'take_out' ? { background: '#82206B', color: '#fff', borderColor: '#82206B' } : undefined}>Take out<span className="s" style={mode === 'take_out' ? { color: '#F6E4F1' } : undefined}>보관 중인 stock을 꺼냅니다</span></button>
            </div>
          </section>
          {mode === 'put_in' ? (
            <>
              <section className="card pad col" style={{ gap: 14 }}>
                <div className="row"><span className="step">2</span><h2>Stock 정보</h2></div>
                <div className="form-grid">
                  <label className="field"><span className="lbl">일자</span><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
                  <label className="field"><span className="lbl">명칭 <em>*</em></span><input className="input" placeholder="예: pcDNA3.1-hPD1" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
                  <label className="field"><span className="lbl">숙주생물체 <em>*</em></span><select className="select" value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })}>{st.ecoli_host_options.map((o) => <option key={o} value={o}>{o === '기타' ? '기타 (비고에 적기)' : o}</option>)}</select></label>
                  <label className="field"><span className="lbl">삽입유전자 <span className="muted small" style={{ fontWeight: 400 }}>없으면 ‘없음’</span></span><input className="input" placeholder="예: hPD-1" value={f.insert_gene} onChange={(e) => setF({ ...f, insert_gene: e.target.value })} /></label>
                  <label className="field"><span className="lbl">공여생물체 <span className="muted small" style={{ fontWeight: 400 }}>삽입유전자의 출처</span></span><input className="input" placeholder="예: Homo sapiens" value={f.donor} onChange={(e) => setF({ ...f, donor: e.target.value })} /></label>
                  <label className="field"><span className="lbl">Selection marker <em>*</em></span><select className="select" value={f.selection_marker} onChange={(e) => setF({ ...f, selection_marker: e.target.value })}>{st.ecoli_marker_options.map((o) => <option key={o} value={o}>{o === '기타' ? '기타 (비고에 적기)' : o}</option>)}</select></label>
                  <label className="field"><span className="lbl">생산자</span><input className="input" value={f.maker} onChange={(e) => setF({ ...f, maker: e.target.value })} /></label>
                  <div className="field"><span className="lbl">보관량 <em>*</em></span><Stepper v={qty} set={setQty} max={200} /></div>
                </div>
                <label className="field"><span className="lbl">비고</span><input className="input" placeholder="예: vial당 1.5 mL, 보관 box 이름" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
              </section>
              <section className="card pad col" style={{ gap: 12 }}>
                <div className="row"><span className="step">3</span><h2>보관장소 <em style={{ color: '#9E1F17', fontStyle: 'normal' }}>*</em></h2></div>
                <div className="pills">{me.sites.filter((s) => s.active).map((s) => <button key={s.id} className="pill" style={{ borderRadius: 10 }} aria-pressed={f.site_id === s.id} onClick={() => setF({ ...f, site_id: s.id })}>{s.name}</button>)}</div>
                <label className="field"><span className="lbl">세부 위치 <span className="muted small" style={{ fontWeight: 400 }}>딥프리저 · 층 · 행열 · box</span></span><input className="input" placeholder="예: 423호 딥프리저 / 2층 / 3행 4열 / 4번째 box" value={f.place_detail} onChange={(e) => setF({ ...f, place_detail: e.target.value })} /></label>
                {placeSuggest.length > 0 && <div className="row small"><span className="muted">이 사이트에서 쓰는 위치</span>{placeSuggest.map((p) => <button key={p} className="pill" style={{ minHeight: 30, background: '#F7F9FD', borderColor: '#C9CFDF', color: '#001871' }} onClick={() => setF({ ...f, place_detail: p })}>{p}</button>)}</div>}
              </section>
            </>
          ) : (
            <section className="card pad col" style={{ gap: 12 }}>
              <div className="row"><span className="step">2</span><h2>꺼낼 stock</h2><span className="small muted">보관 현황에서 찾아 고릅니다</span></div>
              <input className="input" placeholder="명칭 · 삽입유전자 · 생산자로 찾기" value={search} onChange={(e) => setSearch(e.target.value)} />
              {found.map((s) => (
                <button key={s.id} className="row between" onClick={() => { setStockId(s.id); setTakeQty(1); }}
                  style={{ minHeight: 48, padding: '6px 12px', borderRadius: 10, border: '1px solid #D5D0C3', background: stockId === s.id ? '#001871' : '#fff', color: stockId === s.id ? '#fff' : undefined, textAlign: 'left', flexWrap: 'nowrap' }}>
                  <span className="col" style={{ gap: 0 }}><b>{s.name}</b><span className="small" style={{ opacity: 0.8 }}>{siteName(s.site_id)} · {s.place_detail} · {s.maker}</span></span>
                  <span className="mono">{s.quantity} vial{held(d, s.id) ? ` · 대기 ${held(d, s.id)}` : ''}</span>
                </button>
              ))}
              {!found.length && <span className="muted small">찾는 stock이 없습니다. 검색어를 바꿔 보세요.</span>}
              {stock && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8, background: '#FAF8F3', borderRadius: 10, padding: 12 }} className="small">
                    {[['명칭', stock.name], ['구분', kindOf(d, stock)], ['숙주생물체', stock.host], ['삽입유전자', stock.insert_gene], ['공여생물체', stock.donor], ['Selection marker', stock.selection_marker], ['보관장소', `${siteName(stock.site_id)} · ${stock.place_detail}`], ['생산자', stock.maker], ['Put in 일자', stock.date], ['보관량', `${stock.quantity} vial${held(d, stock.id) ? ` (Take out 승인 대기 ${held(d, stock.id)})` : ''}`]].map(([k, v]) => <span key={k}><span className="muted">{k}</span><br /><b>{v || '—'}</b></span>)}
                  </div>
                  <div className="form-grid">
                    <div className="field"><span className="lbl">꺼낼 수량 <span className="muted small" style={{ fontWeight: 400 }}>{held(d, stock.id) ? `보관량 ${stock.quantity} vial 중 승인 대기 ${held(d, stock.id)} · ${avail} vial까지` : `보관량 ${stock.quantity} vial까지`}</span></span>{avail > 0 ? <Stepper v={takeQty} set={setTakeQty} max={avail} /> : <span className="small" style={{ color: '#9E1F17' }}>이 stock은 남은 수량이 모두 Take out 승인 대기 중입니다.</span>}</div>
                    <label className="field"><span className="lbl">비고 <span className="muted small" style={{ fontWeight: 400 }}>꺼내는 이유</span></span><input className="input" placeholder="예: plasmid prep" value={takeNote} onChange={(e) => setTakeNote(e.target.value)} /></label>
                  </div>
                  {avail > 0 && avail - takeQty <= 0 && <div className="err" role="alert" style={{ background: '#FDF3F1', border: '1px solid #E8A9A1', color: '#7A1810' }}>⚠ <b>마지막 vial</b> — {stock.name}의 남은 vial을 모두 꺼내는 신청입니다. 승인되면 보관량이 0이 되어 보관 현황에서 빠집니다. 다시 만들어 둘 것이 있는지 확인한 뒤 신청하세요.</div>}
                </>
              )}
            </section>
          )}
        </div>
        <aside className="b">
          <section className="card pad col" style={{ gap: 10 }}>
            <h2>신청 요약</h2>
            <dl className="small" style={{ display: 'grid', gridTemplateColumns: '84px 1fr', gap: '6px 8px', margin: 0 }}>
              {mode === 'put_in' ? (<>
                <dt className="muted">구분</dt><dd style={{ margin: 0 }}>Put in</dd>
                <dt className="muted">명칭</dt><dd style={{ margin: 0 }}>{f.name || '—'}</dd>
                <dt className="muted">숙주생물체</dt><dd style={{ margin: 0 }}>{f.host}</dd>
                <dt className="muted">보관장소</dt><dd style={{ margin: 0 }}>{siteName(f.site_id)}{f.place_detail ? ` · ${f.place_detail}` : ''}</dd>
                <dt className="muted">보관량</dt><dd style={{ margin: 0 }}>{qty} vial</dd>
              </>) : (<>
                <dt className="muted">구분</dt><dd style={{ margin: 0 }}>Take out</dd>
                <dt className="muted">명칭</dt><dd style={{ margin: 0 }}>{stock?.name || '—'}</dd>
                <dt className="muted">보관장소</dt><dd style={{ margin: 0 }}>{stock ? `${siteName(stock.site_id)} · ${stock.place_detail}` : '—'}</dd>
                <dt className="muted">수량</dt><dd style={{ margin: 0 }}>{stock ? `${takeQty} vial · 승인되면 ${Math.max(0, avail - takeQty)} vial 남음` : '—'}</dd>
              </>)}
            </dl>
            <div className="note" style={{ background: '#F7F9FD' }}><b style={{ color: '#001871' }}>자동으로 기입되는 항목</b><br />구분 {myKind} · 시설등급 {st.facility_grade} · 책임자 {st.manager} · 승인 행정담당자 · 사이트 관리자</div>
            {mode === 'put_in' && missing.length > 0 && <span className="small" style={{ color: '#7A4D00' }}>아직 비어 있는 항목: {missing.join(' · ')}</span>}
            {mode === 'take_out' && !stock && <span className="small" style={{ color: '#7A4D00' }}>꺼낼 stock을 골라 주세요.</span>}
            {mode === 'put_in'
              ? <button className="btn primary block" style={{ minHeight: 48 }} disabled={!!missing.length} onClick={submitPut}>Put in 신청</button>
              : <button className="btn block" style={{ minHeight: 48, background: '#82206B', color: '#fff' }} disabled={!stock || avail <= 0} onClick={submitTake}>Take out 신청</button>}
            <span className="small muted">확인 창에서 확인을 누르면 승인 대기로 올라갑니다. 행정담당자나 사이트 관리자가 승인하면 보관 현황이 바뀝니다.</span>
          </section>
        </aside>
      </div>
      <MyRequests target="ecoli" d={d} />
    </>
  );
}

function LogTab({ d }: { d: StorageData }) {
  const { name, siteName } = useSession();
  const toast = useToast();
  const [period, setPeriod] = usePeriod();
  const [kind, setKind] = useState<'' | 'put_in' | 'take_out' | 'migrated'>('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(0);
  const t = term.trim().toLowerCase();
  const inP = d.ecoliLogs.filter((l) => inPeriod(period, l.created_at));
  const rows = inP.filter((l) => (!kind || l.action === kind) && (!t || `${name(l.user_id)} ${l.name} ${l.insert_gene}`.toLowerCase().includes(t)));
  const exportRows = () => {
    const file = `Ecoli기록_${ymd()}.xlsx`;
    exportList('ecoli_logs', file, [{ name: 'E.coli 기록', rows: [
      ['타임스탬프', '기입자', '구분', '명칭', '숙주생물체', '삽입유전자', '공여생물체', 'Selection marker', '보관장소', '수량', '비고', '승인자', '승인 시각'],
      ...rows.map((l) => [ts(l.created_at), name(l.user_id), KIND_PILL[l.action].label, l.name, l.host, l.insert_gene, l.donor, l.selection_marker, `${siteName(l.site_id)} · ${l.place_detail}`, l.quantity, l.note, name(l.approved_by) || (l.action === 'migrated' ? '이관' : ''), ts(l.approved_at)]),
    ] }]).then((n) => toast(`${file} · 조건에 맞는 기록 ${n}건(${periodLabel(period)})을 받았습니다`));
  };
  return (
    <section className="card clip">
      <div className="card-head">
        <div className="row">
          <PeriodControl value={period} onChange={(p) => { setPeriod(p); setPage(0); }} />
          {([['', '전체'], ['put_in', 'Put in'], ['take_out', 'Take out'], ['migrated', '이관']] as const).map(([k, l]) => <button key={k} className="pill" aria-pressed={kind === k} onClick={() => { setKind(k); setPage(0); }}>{l} <span className="n mono">{inP.filter((x) => !k || x.action === k).length}</span></button>)}
          <input className="input sm" style={{ width: 240 }} placeholder="기입자 · 명칭 · 삽입유전자" value={term} onChange={(e) => { setTerm(e.target.value); setPage(0); }} />
        </div>
        <button className="btn outline sm" onClick={exportRows} disabled={!rows.length}><Icon name="download" />엑셀로 받기</button>
      </div>
      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: 1500, fontSize: 13 }}>
          <thead><tr><th>타임스탬프</th><th>기입자</th><th>구분</th><th>명칭</th><th>숙주생물체</th><th>삽입유전자</th><th>공여생물체</th><th>Selection marker</th><th>보관장소</th><th className="right">수량</th><th>비고</th><th>승인</th></tr></thead>
          <tbody>{rows.slice(page * PAGE, page * PAGE + PAGE).map((l) => (
            <tr key={l.id}>
              <td className="mono small">{ts(l.created_at)}</td><td>{name(l.user_id)}</td>
              <td><Pill {...KIND_PILL[l.action]} sm>{KIND_PILL[l.action].label}</Pill></td>
              <td className="bold">{l.name}</td><td><i>{l.host}</i></td><td>{l.insert_gene}</td><td>{l.donor}</td><td>{l.selection_marker}</td>
              <td>{siteName(l.site_id)} / {l.place_detail}</td><td className="num">{l.quantity} vial</td><td>{l.note || '—'}</td>
              <td><b>{name(l.approved_by) || (l.action === 'migrated' ? '이관' : '')}</b><div className="mono small muted">{ts(l.approved_at).slice(5)}</div></td>
            </tr>
          ))}</tbody>
        </table>
        {!rows.length && <div className="empty"><b>조건에 맞는 기록이 없습니다</b>기간이나 검색어를 바꿔 보세요.</div>}
      </div>
      <div className="row" style={{ background: '#FAF8F3', padding: '10px 24px' }}>
        <span className="small">{periodLabel(period)} · {rows.length.toLocaleString()}건 중 {rows.length ? page * PAGE + 1 : 0}–{Math.min(rows.length, page * PAGE + PAGE)}</span>
        <div className="grow" />
        <button className="btn ghost sm" disabled={page === 0} onClick={() => setPage(page - 1)}>이전</button>
        <button className="btn outline sm" disabled={(page + 1) * PAGE >= rows.length} onClick={() => setPage(page + 1)}>다음</button>
      </div>
      <div className="note" style={{ margin: '0 24px 16px' }}>승인된 Put in · Take out이 기록으로 남습니다. 타임스탬프는 신청한 시각이고, 승인한 사람과 시각이 함께 남습니다. 엑셀에서 옮긴 stock은 ‘이관’ 기록으로 한 줄씩 남겨 처음 상태를 알 수 있게 합니다. 기록은 고치거나 지울 수 없습니다.</div>
    </section>
  );
}
