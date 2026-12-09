// ⑩ Cell 보관: 보관 현황 · 박스 지도 / Put in · Take out 신청 · 빈 자리 추천 / 기록
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { Icon } from '../components/Icons';
import { useToast } from '../components/Toast';
import { todayKst } from '../lib/format';
import { exportList, ymd } from '../lib/xlsx';
import type { Building, CellLot, CellVial, PlacePick, StorageTank } from '../../../server/src/types';
import {
  BUILDINGS, buildingLabel, capacity, checkPutPlaces, freeIn, occupancy, placeCount, placeLabel, placeLines, rangeText,
  recommendCandidates, Recommendation, slotKey, unitWord, vialsToPlaces,
} from '../../../server/src/domain/storage';
import { BoxGrid, inPeriod, KIND_PILL, MyRequests, Period, PeriodControl, periodLabel, Pill, StorageData, Swatch, ts, usePeriod, useStorage } from '../components/StorageKit';

type Tab = 'status' | 'form' | 'log';
const isUpcoming = (d: StorageData, b: string) => !!d.settings.upcoming[b] || !d.tanks.some((t) => t.building === b && t.active !== false);

export function Cell() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: Tab = raw === 'form' || raw === 'mine' ? 'form' : raw === 'log' ? 'log' : 'status';
  const q = useStorage();
  const d = q.data;
  const [takeLot, setTakeLot] = useState<string | null>(null);
  const go = (t: Tab) => setParams({ tab: t });
  if (!d) return <div className="empty">{q.isLoading ? '불러오는 중…' : (q.error as Error)?.message}</div>;
  const st = d.settings;
  return (
    <>
      <div className="page-head">
        <div><h1>Cell 보관</h1><p>LN2 탱크에 보관하는 세포주입니다. 넣거나 꺼낼 때 신청서를 내고, 행정담당자나 사이트 관리자가 승인하면 기록이 남아 보관 현황과 박스 지도가 바뀝니다.</p></div>
        <div className="card small col" style={{ padding: '10px 14px', gap: 2 }}>
          <b>자동 기입</b>
          {BUILDINGS.map((b) => <span key={b}>{buildingLabel(b)} → {isUpcoming(d, b) ? <Pill bg="#FFF1D6" fg="#7A4D00" sm>업데이트 예정{st.upcoming[b] ? ` · ${st.upcoming[b]}` : ''}</Pill> : <span className="mono">{st.facility_no[b]}</span>}</span>)}
          <span>시설등급 {st.facility_grade} · 책임자 {st.manager}</span>
        </div>
      </div>
      <div className="seg" role="tablist" style={{ background: '#EAE6DC', alignSelf: 'flex-start' }}>
        {([['status', '보관 현황'], ['form', 'Put in / Take out 신청'], ['log', '기록']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => go(k)}>{l}</button>)}
      </div>
      {tab === 'status' && <StatusTab d={d} onPutIn={() => { setTakeLot(null); go('form'); }} onTake={(id) => { setTakeLot(id); go('form'); }} initialQ={params.get('q') || ''} />}
      {tab === 'form' && <FormTab d={d} takeLot={takeLot} />}
      {tab === 'log' && <LogTab d={d} />}
    </>
  );
}

/** 보관 중인 lot (활성 vial이 있는 것) */
function useLots(d: StorageData) {
  return useMemo(() => {
    const byLot = new Map<string, CellVial[]>();
    d.vials.forEach((v) => byLot.set(v.lot_id, [...(byLot.get(v.lot_id) || []), v]));
    const holds = new Map<string, number>();
    d.pending.filter((r) => r.target === 'cell' && r.action === 'take_out').forEach((r) => holds.set(r.lot_id, (holds.get(r.lot_id) || 0) + (r.vial_ids?.length || 0)));
    return d.lots.filter((l) => byLot.has(l.id)).map((l) => ({ lot: l, vials: byLot.get(l.id)!, held: holds.get(l.id) || 0 }))
      .sort((a, b) => b.lot.put_in_date.localeCompare(a.lot.put_in_date));
  }, [d]);
}

function StatusTab({ d, onPutIn, onTake, initialQ }: { d: StorageData; onPutIn: () => void; onTake: (lotId: string) => void; initialQ: string }) {
  const { me, name } = useSession();
  const lots = useLots(d);
  const [b, setB] = useState<'' | Building>('');
  const [term, setTerm] = useState(initialQ);
  const [mine, setMine] = useState(false);
  const [selLot, setSelLot] = useState<string | null>(null);
  const [selBox, setSelBox] = useState<string | null>(null);
  const occ = useMemo(() => occupancy(d.vials, d.pending), [d]);
  const t = term.trim().toLowerCase().replace(/\s+/g, '');
  const isMine = (l: CellLot) => l.created_by === me.user.id || (l.migrated && l.maker === me.user.name);
  // 검색용 글은 한 번만 만든다 (세포가 수천 종이어도 입력이 끊기지 않게)
  const hay = useMemo(() => new Map(lots.map((x) => [x.lot.id, `${x.lot.name}${x.lot.insert_gene}${x.lot.maker}${x.lot.note}${placeLines(vialsToPlaces(x.vials), d.tanks).map((p) => p.label).join('')}`.toLowerCase().replace(/\s+/g, '')])), [lots, d.tanks]);
  const shown = useMemo(() => lots.filter((x) => (!b || x.lot.building === b) && (!mine || isMine(x.lot)) && (!t || hay.get(x.lot.id)!.includes(t))), [lots, b, mine, t, hay]);
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [b, mine, t]);
  const pageRows = shown.slice(page * PAGE, page * PAGE + PAGE);
  const pendingCell = d.pending.filter((r) => r.target === 'cell');
  const vialsIn = (bb: string) => lots.filter((x) => !bb || x.lot.building === bb).reduce((n, x) => n + x.vials.length, 0);
  const current = lots.find((x) => x.lot.id === selLot) || shown[0];
  const boxes = current ? vialsToPlaces(current.vials) : [];
  const box = boxes.find((p) => `${p.tank_id}|${p.rack}|${p.box}` === selBox) || boxes[0];
  const tank = box ? d.tanks.find((x) => x.id === box.tank_id) : undefined;
  const lotName = (id: string) => { const l = d.lots.find((x) => x.id === id); return l ? `${l.name} ${l.passage}` : ''; };
  // 이 박스의 lot들
  const boxLots = useMemo(() => {
    if (!box) return [];
    const m = new Map<string, number[]>();
    d.vials.filter((v) => v.tank_id === box.tank_id && v.rack === box.rack && v.box === box.box).forEach((v) => m.set(v.lot_id, [...(m.get(v.lot_id) || []), v.position]));
    return Array.from(m.entries());
  }, [box, d]);
  const boxPending = box ? Array.from({ length: tank ? capacity(tank, box.rack, box.box) : 0 }, (_, i) => i + 1).filter((p) => occ.get(slotKey(box.tank_id, box.rack, box.box, p))?.state === 'put_pending') : [];
  const boxHolds = box ? Array.from({ length: tank ? capacity(tank, box.rack, box.box) : 0 }, (_, i) => i + 1).filter((p) => { const s = occ.get(slotKey(box.tank_id, box.rack, box.box, p)); return s?.state === 'stored' && s.hold; }) : [];

  return (
    <>
      <div className="row">
        <span className="small muted">보관 동</span>
        <button className="pill" aria-pressed={b === ''} onClick={() => setB('')}>전체 <span className="n mono">{vialsIn('')} vial</span></button>
        {BUILDINGS.map((x) => <button key={x} className="pill" aria-pressed={b === x} onClick={() => setB(x)}>{buildingLabel(x)} <span className="n">{isUpcoming(d, x) ? '업데이트 예정' : `${vialsIn(x)} vial`}</span></button>)}
        <input className="input" style={{ maxWidth: 420 }} placeholder="명칭 · 삽입유전자 · 생산자 · 보관위치" value={term} onChange={(e) => setTerm(e.target.value)} />
        <button className="pill" aria-pressed={mine} onClick={() => setMine(!mine)}><Icon name="user" size={14} />내가 넣은 것만 <span className="n">{lots.filter((x) => isMine(x.lot)).length}</span></button>
        <span className="small muted">{shown.length}종 · {shown.reduce((n, x) => n + x.vials.length, 0)} vial{mine ? ' · 내가 넣은 것만' : ''}</span>
        <div className="grow" />
        <button className="btn primary" onClick={onPutIn}>Put in 신청</button>
      </div>
      {pendingCell.length > 0 && (
        <div className="warn" style={{ background: '#FFF4DF', border: '1px solid #F0D7A6', color: '#5C3A00' }}>
          <b>승인 대기 {pendingCell.length}건 (Put in {pendingCell.filter((r) => r.action === 'put_in').length} · Take out {pendingCell.filter((r) => r.action === 'take_out').length})</b> 행정담당자나 사이트 관리자가 승인하면 보관 현황에 반영됩니다. 승인 대기 중인 자리는 박스 지도에 색으로 표시됩니다.
        </div>
      )}
      {/* 보관 현황 표와 박스 지도를 나란히 (지도는 화면에 붙어 따라 내려옴) */}
      <div className="row" style={{ alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
      <section className="card clip" style={{ flex: '1 1 560px', minWidth: 0 }}>
        <div className="card-head"><h2>Cell 보관 현황</h2><span className="small muted">명칭을 누르면 오른쪽 박스 지도에 그 세포가 든 박스가 보입니다</span></div>
        <div className="tbl-wrap">
          <table className="tbl compact" style={{ minWidth: 1510, fontSize: 13 }}>
            <thead><tr><th>일자</th><th>명칭</th><th>passage</th><th>Selection marker</th><th>숙주생물체</th><th>삽입유전자</th><th>공여생물체</th><th>보관장소 (시설번호)</th><th>시설등급</th><th>비고</th><th>Stable 여부</th><th>보관위치</th><th>생산자</th><th>책임자</th><th className="right">꺼내기</th></tr></thead>
            <tbody>
              {pageRows.map(({ lot, vials, held }) => {
                const remain = vials.length - held;
                return (
                  <tr key={lot.id} style={current?.lot.id === lot.id ? { background: '#F7F9FD' } : undefined}>
                    <td className="mono small nowrap">{lot.put_in_date}</td>
                    <td>
                      <button className="link-btn" title="박스 지도에서 보기" onClick={() => { setSelLot(lot.id); setSelBox(null); document.getElementById('boxmap')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }}>{lot.name}</button>
                      <div className="row" style={{ gap: 4, marginTop: 2 }}>
                        {isMine(lot) && <span className="tag5" style={{ background: '#E7ECF7', color: '#001871', fontSize: 11 }}>내가 넣음</span>}
                        {remain <= 1 && <span className="tag5" style={{ background: '#FBE3E0', color: '#9E1F17', fontSize: 11 }}>{remain <= 0 ? '남은 vial 없음 (Take out 승인 대기)' : '마지막 1 vial'}</span>}
                      </div>
                    </td>
                    <td className="mono small">{lot.passage}</td>
                    <td>{lot.selection_marker || '—'}</td>
                    <td><i>{lot.host}</i></td>
                    <td>{lot.insert_gene || '—'}</td>
                    <td><i>{lot.donor || '—'}</i></td>
                    <td><b>{buildingLabel(lot.building)}</b> <span className="mono small muted">{d.settings.facility_no[lot.building]}</span></td>
                    <td>{d.settings.facility_grade}</td>
                    <td>{lot.note || '—'}</td>
                    <td>{lot.stable ? <Pill bg="#E7ECF7" fg="#001871" sm>Stable</Pill> : <Pill bg="#F1EEE6" fg="#5E5646" sm>아님</Pill>}</td>
                    <td>
                      {placeLines(vialsToPlaces(vials), d.tanks).map((p) => <div key={p.label} className="mono small">{p.label}</div>)}
                      <b style={{ color: '#001871' }}>{vials.length} vial{vialsToPlaces(vials).length > 1 ? ` · 박스 ${vialsToPlaces(vials).length}개` : ''}</b>
                      {held > 0 && <> <span className="tag5" style={{ background: '#F6E4F1', color: '#82206B' }}>Take out 승인 대기 {held}</span></>}
                    </td>
                    <td>{lot.maker || (lot.migrated ? '' : name(lot.created_by))}</td>
                    <td>{d.settings.manager}</td>
                    <td className="right"><button className="btn outline sm" disabled={remain <= 0} onClick={() => onTake(lot.id)}>Take out</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!shown.length && (b && isUpcoming(d, b)
            ? <div className="empty"><b>{buildingLabel(b)} cell list는 업데이트 예정입니다</b>{d.settings.upcoming[b] || ''} 시설번호 · 탱크 구성 · 보관 목록을 올릴 예정입니다. 그때까지 {buildingLabel(b)}은 조회와 신청을 할 수 없습니다.</div>
            : <div className="empty"><b>조건에 맞는 세포가 없습니다</b>{lots.length ? '검색어나 동 선택을 바꿔 보세요.' : 'Put in 신청이 승인되면 여기에 나타납니다.'}</div>)}
        </div>
        <Pager total={shown.length} page={page} setPage={setPage} unit="종" />
      </section>
      {current && box && tank && (
        <section id="boxmap" className="card pad col" style={{ gap: 12, flex: '0 1 440px', minWidth: 320, position: 'sticky', top: 76, maxHeight: 'calc(100vh - 92px)', overflow: 'auto' }}>
          <div className="col" style={{ gap: 8 }}>
            <h2>박스 지도</h2>
            <b className="mono" style={{ color: '#001871', fontSize: 15 }}>{placeLabel(tank, box.rack, box.box, '').replace(/_$/, '').replace(/_site$/, '')}</b>
            <span className="small muted">{tank.layout === 'cane' ? 'Cane 하나에 site 1–5' : capacity(tank, box.rack, box.box) === 81 ? '81칸 박스 (9 × 9)' : `${capacity(tank, box.rack, box.box)}칸 박스`}</span>
            {boxes.length > 1 && (
              <div className="col" style={{ gap: 6 }}>
                <span className="small bold">여러 박스에 나뉘어 있습니다</span>
                <div className="pills">{boxes.map((p) => { const tk = d.tanks.find((x) => x.id === p.tank_id)!; const k = `${p.tank_id}|${p.rack}|${p.box}`; return <button key={k} className="pill" aria-pressed={k === `${box.tank_id}|${box.rack}|${box.box}`} onClick={() => setSelBox(k)}>{tk.name} · Rack{p.rack} · {unitWord(tk)}{p.box} <span className="n">{p.positions.length} vial</span></button>; })}</div>
              </div>
            )}
            <span className="small muted">승인된 Put in · Take out 기록으로 자동으로 그려집니다. 승인 대기 중인 자리는 색으로 구분합니다.</span>
          </div>
          <BoxGrid tank={tank} rack={box.rack} box={box.box} occ={occ}
            cellStyle={(p, s) => {
              if (!s) return { bg: '#fff', fg: '#9AA0B0', border: '1px dashed #D5D0C3' };
              if (s.state === 'put_pending') return { bg: '#FFF1D6', fg: '#7A4D00', border: '1px dashed #C98500', title: 'Put in 승인 대기' };
              if (s.hold) return { bg: '#F6E4F1', fg: '#82206B', border: '1px solid #82206B', title: `${lotName(s.lot_id)} · Take out 승인 대기` };
              if (s.lot_id === current.lot.id) return { bg: '#001871', fg: '#fff', border: '1px solid #001871', title: lotName(s.lot_id) };
              return { bg: '#E6E8EE', fg: '#454B5E', border: '1px solid #C9CFDF', title: lotName(s.lot_id) };
            }} />
          <div className="col" style={{ gap: 4, maxHeight: 220, overflow: 'auto', borderTop: '1px solid #ECE8DE', paddingTop: 8 }}>
              {boxLots.map(([lid, ps]) => <Swatch key={lid} bg={lid === current.lot.id ? '#001871' : '#E6E8EE'} border={lid === current.lot.id ? '1px solid #001871' : '1px solid #C9CFDF'} label={`${lotName(lid)}  ${rangeText(ps)}`} />)}
              {boxPending.length > 0 && <Swatch bg="#FFF1D6" border="1px dashed #C98500" label={`Put in 승인 대기 ${rangeText(boxPending)}`} />}
              {boxHolds.length > 0 && <Swatch bg="#F6E4F1" border="1px solid #82206B" label={`Take out 승인 대기 ${boxHolds.length}자리`} />}
              <Swatch bg="#fff" border="1px dashed #C9CFDF" label={`빈 자리 ${freeIn(tank, box.rack, box.box, occ)}자리`} />
            </div>
        </section>
      )}
      </div>
    </>
  );
}

function FormTab({ d, takeLot }: { d: StorageData; takeLot: string | null }) {
  const { me } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const lots = useLots(d);
  const [mode, setMode] = useState<'put_in' | 'take_out'>(takeLot ? 'take_out' : 'put_in');
  const [done, setDone] = useState('');
  const st = d.settings;
  const firstB = (BUILDINGS.find((b) => !isUpcoming(d, b)) || '20') as Building;
  const [f, setF] = useState({ date: todayKst(), name: '', passage: '', host: st.cell_host_options[0] || '', insert_gene: '', donor: '', selection_marker: st.cell_marker_options[0] || '', stable: false, source: '자체 제작', maker: me.user.name, note: '' });
  const [building, setBuilding] = useState<Building>(firstB);
  const tanksB = d.tanks.filter((t) => t.building === building && t.active !== false).sort((a, b) => a.sort_order - b.sort_order);
  const [tankId, setTankId] = useState(tanksB[0]?.id || '');
  const tank = d.tanks.find((t) => t.id === tankId);
  const [rack, setRack] = useState(tank?.racks[0] || 1);
  const [unit, setUnit] = useState(1);
  const [picks, setPicks] = useState<PlacePick[]>([]);
  const [want, setWant] = useState('');
  const [recs, setRecs] = useState<Recommendation[] | null>(null);
  const [recIdx, setRecIdx] = useState(0);
  // Take out
  const [lotId, setLotId] = useState<string | null>(takeLot);
  const [search, setSearch] = useState('');
  const [takeIds, setTakeIds] = useState<string[]>([]);
  const [takeNote, setTakeNote] = useState('');
  const [takeBox, setTakeBox] = useState<string | null>(null);
  useEffect(() => { if (takeLot) { setMode('take_out'); setLotId(takeLot); } }, [takeLot]);
  const occ = useMemo(() => occupancy(d.vials, d.pending), [d]);
  const upcoming = isUpcoming(d, building);
  const count = placeCount(picks);

  const selectBuilding = (b: Building) => { setBuilding(b); const t = d.tanks.filter((x) => x.building === b && x.active !== false).sort((a, c) => a.sort_order - c.sort_order)[0]; setTankId(t?.id || ''); setRack(t?.racks[0] || 1); setUnit(1); setPicks([]); setRecs(null); };
  const selectTank = (t: StorageTank) => { setTankId(t.id); setRack(t.racks[0]); setUnit(1); };
  const toggle = (pos: number) => {
    if (!tank) return;
    setRecs(null);
    setPicks((ps) => {
      const i = ps.findIndex((p) => p.tank_id === tank.id && p.rack === rack && p.box === unit);
      const cur = i >= 0 ? ps[i] : { tank_id: tank.id, rack, box: unit, positions: [] as number[] };
      const has = cur.positions.includes(pos);
      const next = { ...cur, positions: has ? cur.positions.filter((x) => x !== pos) : [...cur.positions, pos].sort((a, b) => a - b) };
      const out = ps.filter((_, j) => j !== i);
      return next.positions.length ? [...out, next] : out;
    });
  };
  const recommend = () => {
    const c = recommendCandidates({ tanks: d.tanks, building, tankId, count: Number(want), name: f.name, lots: d.lots, vials: d.vials, occ });
    setRecs(c); setRecIdx(0);
    if (c[0]) applyRec(c[0]);
  };
  const applyRec = (r: Recommendation) => {
    setPicks(r.places);
    const p = r.places[0];
    const t = d.tanks.find((x) => x.id === p.tank_id);
    if (t) { setTankId(t.id); setRack(p.rack); setUnit(p.box); }
  };
  const nextRec = () => { if (!recs?.length) return; const i = (recIdx + 1) % recs.length; setRecIdx(i); applyRec(recs[i]); };
  const putProblem = upcoming ? `${buildingLabel(building)}은 업데이트 예정이라 아직 신청을 받지 않습니다.` : checkPutPlaces(d.tanks, building, picks, occ);
  const missing = [!f.name && '명칭', !f.passage && 'passage', !count && '보관위치'].filter(Boolean) as string[];

  const lot = lots.find((x) => x.lot.id === lotId);
  const lotBoxes = lot ? vialsToPlaces(lot.vials) : [];
  const tb = lotBoxes.find((p) => `${p.tank_id}|${p.rack}|${p.box}` === takeBox) || lotBoxes[0];
  const tbTank = tb ? d.tanks.find((x) => x.id === tb.tank_id) : undefined;
  const takePlaces = lot ? vialsToPlaces(lot.vials.filter((v) => takeIds.includes(v.id))) : [];
  const leftAfter = lot ? lot.vials.length - lot.held - takeIds.length : 0;
  const tt = search.trim().toLowerCase().replace(/\s+/g, '');
  const found = lots.filter((x) => !tt || `${x.lot.name}${x.lot.passage}${x.lot.insert_gene}${x.lot.maker}${placeLines(vialsToPlaces(x.vials), d.tanks).map((p) => p.label).join('')}`.toLowerCase().replace(/\s+/g, '').includes(tt));

  const submitPut = () =>
    confirm({
      title: 'Put in 신청을 보낼까요?',
      lines: [
        `${f.name} · ${f.passage} · ${count} vial${picks.length > 1 ? ` · 박스 ${picks.length}개` : ''}`,
        ...placeLines(picks, d.tanks).map((l) => `보관위치 ${l.label}`),
        `보관장소 ${buildingLabel(building)} (${st.facility_no[building]}) · 시설등급 ${st.facility_grade} · 책임자 ${st.manager}`,
        `기입자 ${me.user.name} · 생산자 ${f.maker || '—'}`,
        '행정담당자나 사이트 관리자가 승인하면 반영됩니다. 그때까지 고른 자리는 예약됩니다.',
      ],
      email: { event: 'storage', preview: { groups: [{ type: 'role', id: 'admin_officer' }, { type: 'role', id: 'site_admin' }], user_ids: [] }, to: '행정담당자 · 사이트 관리자' },
      run: (r) => act('storage.request', { target: 'cell', action: 'put_in', payload: { ...f, building }, places: picks, email: r.email }, 'Put in 신청을 보냈습니다')
        .then(() => { setDone(`${f.name} ${count} vial Put in 신청을 보냈습니다`); setPicks([]); setRecs(null); setWant(''); setF({ ...f, name: '', passage: '', note: '' }); }),
    });
  const submitTake = () =>
    confirm({
      title: 'Take out 신청을 보낼까요?',
      lines: [
        `${lot!.lot.name} · ${lot!.lot.passage} · ${takeIds.length} vial`,
        ...placeLines(takePlaces, d.tanks).map((l) => `꺼낼 자리 ${l.label}`),
        leftAfter <= 0 ? '⚠ 남은 vial을 모두 꺼냅니다. 승인되면 0 vial이 되어 보관 현황에서 빠집니다.' : `승인되면 ${leftAfter} vial 남음`,
        `기입자 ${me.user.name}${takeNote ? ` · 비고: ${takeNote}` : ''}`,
        '행정담당자나 사이트 관리자가 승인하면 반영됩니다.',
      ],
      email: { event: 'storage', preview: { groups: [{ type: 'role', id: 'admin_officer' }, { type: 'role', id: 'site_admin' }], user_ids: [] }, to: '행정담당자 · 사이트 관리자' },
      run: (r) => act('storage.request', { target: 'cell', action: 'take_out', lot_id: lot!.lot.id, vial_ids: takeIds, payload: { note: takeNote }, email: r.email }, 'Take out 신청을 보냈습니다')
        .then(() => { setDone(`${lot!.lot.name} ${takeIds.length} vial Take out 신청을 보냈습니다`); setTakeIds([]); setTakeNote(''); }),
    });

  const F = (k: keyof typeof f, label: string, opts: { req?: boolean; ph?: string; mono?: boolean; hint?: string } = {}) => (
    <label className="field"><span className="lbl">{label}{opts.req && <em> *</em>}{opts.hint && <span className="muted small" style={{ fontWeight: 400 }}> {opts.hint}</span>}</span>
      <input className={`input${opts.mono ? ' mono' : ''}`} placeholder={opts.ph} value={String(f[k])} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  );
  const pickedOn = (u: number) => picks.find((p) => p.tank_id === tankId && p.rack === rack && p.box === u)?.positions.length || 0;
  const curPicks = picks.find((p) => p.tank_id === tankId && p.rack === rack && p.box === unit)?.positions || [];

  return (
    <>
      {done && <div className="ok row between"><span><b>{done}</b> 행정담당자나 사이트 관리자가 승인하면 보관 현황과 기록에 반영됩니다. 결과는 아래 ‘내 신청’과 홈 알림에서 볼 수 있습니다.</span><button className="btn ghost sm" onClick={() => setDone('')}>닫기</button></div>}
      <div className="split">
        <div className="a">
          <section className="card pad col" style={{ gap: 14 }}>
            <div className="row"><span className="step">1</span><h2>Put in 또는 Take out</h2></div>
            <div className="choice">
              <button className="common" aria-pressed={mode === 'put_in'} onClick={() => setMode('put_in')} style={mode === 'put_in' ? { background: '#001871', color: '#fff' } : undefined}>Put in<span className="s" style={mode === 'put_in' ? { color: '#D3DAF0' } : undefined}>새로 얼린 세포를 탱크에 넣습니다</span></button>
              <button className="common" aria-pressed={mode === 'take_out'} onClick={() => setMode('take_out')} style={mode === 'take_out' ? { background: '#82206B', color: '#fff', borderColor: '#82206B' } : undefined}>Take out<span className="s" style={mode === 'take_out' ? { color: '#F6E4F1' } : undefined}>보관 중인 세포를 꺼냅니다</span></button>
            </div>
          </section>
          {mode === 'put_in' ? (
            <>
              <section className="card pad col" style={{ gap: 14 }}>
                <div className="row"><span className="step">2</span><h2>세포 정보</h2></div>
                <div className="form-grid">
                  <label className="field"><span className="lbl">일자</span><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
                  {F('name', '명칭', { req: true, ph: '예: CHO-K1 hPD-1 (3rd sorted)' })}
                  {F('passage', 'passage', { req: true, ph: '예: P6', mono: true })}
                  <label className="field"><span className="lbl">숙주생물체 <em>*</em></span><select className="select" value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })}>{st.cell_host_options.map((o) => <option key={o} value={o}>{o === '기타' ? '기타 (비고에 적기)' : o}</option>)}</select></label>
                  {F('insert_gene', '삽입유전자', { hint: '없으면 ‘없음’', ph: '예: hPD-1' })}
                  {F('donor', '공여생물체', { hint: '삽입유전자의 출처', ph: '예: Homo sapiens' })}
                  <label className="field"><span className="lbl">Selection marker</span><select className="select" value={f.selection_marker} onChange={(e) => setF({ ...f, selection_marker: e.target.value })}>{st.cell_marker_options.map((o) => <option key={o} value={o}>{o === '기타' ? '기타 (비고에 적기)' : o}</option>)}</select></label>
                  <label className="field"><span className="lbl">Stable 여부</span><select className="select" value={f.stable ? '1' : ''} onChange={(e) => setF({ ...f, stable: !!e.target.value })}><option value="">Stable 아님</option><option value="1">Stable</option></select></label>
                  <label className="field"><span className="lbl">Cell 확보 경로</span><select className="select" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{['자체 제작', '분양 (KCLB · ATCC 등)', '구매', '다른 연구실에서 받음', '기타 (비고에 적기)'].map((o) => <option key={o}>{o}</option>)}</select></label>
                  {F('maker', '생산자')}
                </div>
                {F('note', '비고', { ph: '배지, 동결 조건, 참고할 내용' })}
              </section>
              <section className="card pad col" style={{ gap: 14 }}>
                <div className="row"><span className="step">3</span><h2>보관위치</h2><span className="small muted">넣을 수량을 적어 추천을 받거나, 빈 자리를 직접 눌러 고릅니다 · 고른 자리 수가 vial 수</span></div>
                <div className="col" style={{ gap: 8, background: '#FDF9EF', border: '1px solid #E6D9BC', borderRadius: 12, padding: 14 }}>
                  <div className="row">
                    <label className="row"><b>넣을 수량</b><input className="input num" style={{ width: 96, fontSize: 17, fontWeight: 700, borderColor: '#B8A27A' }} type="number" min={1} max={200} placeholder="예: 5" value={want} onChange={(e) => { setWant(e.target.value); setRecs(null); }} />vial</label>
                    <button className="btn" style={{ background: '#6B5233', color: '#fff' }} disabled={!(Number(want) >= 1) || upcoming} onClick={recommend}>★ 빈 자리 추천</button>
                    <span className="small" style={{ color: count && want && Number(want) !== count ? '#7A4D00' : '#4A5063' }}>
                      {upcoming ? `${buildingLabel(building)}은 업데이트 예정이라 추천할 수 없습니다.`
                        : !want ? '넣을 vial 수를 적고 ‘빈 자리 추천’을 누르면 그 수만큼 자리를 골라 줍니다. 같은 이름의 세포가 든 Box를 먼저 찾습니다.'
                        : !count ? `${want} vial이 들어갈 자리를 찾아 줍니다.`
                        : Number(want) === count ? `넣을 수량과 고른 자리 수가 같습니다 (${count} vial).`
                        : `넣을 수량 ${want} · 고른 자리 ${count} — 신청 수량은 고른 자리 수(${count} vial)로 들어갑니다.`}
                    </span>
                  </div>
                  {recs && (recs.length ? (
                    <div className="row between" style={{ background: '#F2FAF5', border: '1px solid #BFDCCB', borderRadius: 10, padding: '10px 12px' }}>
                      <span className="col" style={{ gap: 2 }}><b className="mono" style={{ color: '#145C36' }}>추천 {recIdx + 1} / {recs.length} · {placeLines(recs[recIdx].places, d.tanks).map((l) => l.label).join(' / ')}</b><span className="small">{recs[recIdx].reason}</span></span>
                      {recs.length > 1 && <button className="btn sm" style={{ background: '#fff', border: '1px solid #9CCBB0', color: '#145C36' }} onClick={nextRec}>다른 자리 추천</button>}
                    </div>
                  ) : (
                    <div className="err" style={{ background: '#FDF3F1', border: '1px solid #F0C4BE' }}><b>추천할 자리가 없습니다</b> {buildingLabel(building)}에는 {want}자리가 한 번에 들어갈 곳이 없습니다. 수량을 나누거나 직접 골라 주세요.</div>
                  ))}
                </div>
                <div className="row" style={{ alignItems: 'flex-start', gap: 24 }}>
                  <div className="col" style={{ gap: 10, flex: '1 1 320px' }}>
                    <span className="small bold">동</span>
                    <div className="pills">{BUILDINGS.map((b) => <button key={b} className="pill" style={{ borderRadius: 10 }} aria-pressed={building === b} onClick={() => selectBuilding(b)}>{buildingLabel(b)} · {isUpcoming(d, b) ? '업데이트 예정' : st.facility_no[b]}</button>)}</div>
                    {upcoming ? (
                      <div className="warn"><b>{buildingLabel(building)}은 업데이트 예정입니다{st.upcoming[building] ? ` (${st.upcoming[building]})` : ''}.</b> 시설번호 · 탱크 구성 · 보관 목록이 올라온 뒤부터 자리를 고르고 신청할 수 있습니다.</div>
                    ) : (
                      <>
                        <span className="small bold">탱크</span>
                        <div className="pills">{tanksB.map((t) => <button key={t.id} className="pill" style={{ borderRadius: 10 }} aria-pressed={tankId === t.id} onClick={() => selectTank(t)}>{t.name}</button>)}</div>
                        {tank && (
                          <>
                            <span className="small bold">Rack</span>
                            <div className="pills">{tank.racks.map((r) => <button key={r} className="pill" style={{ minHeight: 36, fontSize: 13 }} aria-pressed={rack === r} onClick={() => { setRack(r); setUnit(1); }}>Rack {r}</button>)}</div>
                            <span className="small bold">{unitWord(tank)} <span className="muted" style={{ fontWeight: 400 }}>{tank.layout === 'cane' ? `1–${tank.units_per_rack} · Cane 하나에 site ${tank.positions}개` : `Box당 ${tank.positions}칸${tank.box_overrides.length ? ' · 9 × 9 박스는 81칸' : ''}`}</span></span>
                            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${tank.layout === 'cane' ? 8 : 5}, 1fr)`, gap: 6, maxHeight: 260, overflow: 'auto' }}>
                              {Array.from({ length: tank.units_per_rack }, (_, i) => i + 1).map((u) => {
                                const free = freeIn(tank, rack, u, occ), mine = pickedOn(u), on = unit === u;
                                return (
                                  <button key={u} onClick={() => setUnit(u)} style={{ minHeight: 38, borderRadius: 8, padding: '2px 4px', fontSize: 12, border: `1px solid ${on || mine ? '#001871' : '#D5D0C3'}`, background: on ? '#001871' : mine ? '#E7ECF7' : free ? '#fff' : '#E6E8EE', color: on ? '#fff' : free ? '#141A2E' : '#7A8096' }}>
                                    {tank.layout === 'cane' ? u : `Box ${u}`}<br /><span className="mono" style={{ fontSize: 10, color: on ? '#D3DAF0' : mine ? '#001871' : undefined }}>{mine ? `고름 ${mine}` : `빈 ${free}`}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </>
                    )}
                    <div className="col" style={{ gap: 4, background: '#F7F9FD', border: '1px solid #CDD6EE', borderRadius: 10, padding: '10px 12px' }}>
                      <span className="small bold" style={{ color: '#001871' }}>고른 보관위치</span>
                      {placeLines(picks, d.tanks).map((l, i) => (
                        <span key={l.label} className="row between mono small"><span>{l.label}</span><button className="link-btn" title="이 박스에서 고른 자리 지우기" onClick={() => setPicks(picks.filter((_, j) => j !== i))}>×</button></span>
                      ))}
                      <span className="small muted">{count ? `${count} vial을 넣겠다고 신청합니다${picks.length > 1 ? ` · ${picks.some((p) => d.tanks.find((t) => t.id === p.tank_id)?.layout === 'cane') && picks.some((p) => d.tanks.find((t) => t.id === p.tank_id)?.layout === 'box') ? `박스 · Cane ${picks.length}곳` : `박스 ${picks.length}개`}` : ''}` : '오른쪽 그림에서 빈 자리를 눌러 주세요'}</span>
                    </div>
                    <span className="small muted">위치는 직접 적지 않고 고르기만 합니다. 한 번에 넣는 세포가 여러 곳에 나뉘면 탱크 · Rack · Box(또는 Cane)를 바꿔 가며 이어서 고르세요. 한 신청으로 들어갑니다(같은 동 안에서). 다른 세포가 있거나 다른 신청이 승인 대기 중인 자리는 고를 수 없습니다.</span>
                  </div>
                  {tank && !upcoming && (
                    <BoxGrid tank={tank} rack={rack} box={unit} occ={occ} onClick={toggle}
                      title={<><b className="mono" style={{ color: '#001871' }}>{placeLabel(tank, rack, unit, '').replace(/_(site)?$/, '')}</b><span className="small muted">{tank.layout === 'cane' ? `Cane 하나에 site 1–${capacity(tank, rack, unit)}` : `${capacity(tank, rack, unit)}칸`}</span>
                        <span className="row" style={{ gap: 10 }}><Swatch bg="#001871" border="1px solid #001871" label="고른 자리" /><Swatch bg="#E6E8EE" border="1px solid #C9CFDF" label="보관 중" /><Swatch bg="#FFF1D6" border="1px dashed #C98500" label="승인 대기" /><Swatch bg="#fff" border="1px dashed #C9CFDF" label="빈 자리" /></span></>}
                      cellStyle={(p, s) => {
                        if (curPicks.includes(p)) return { bg: '#001871', fg: '#fff', border: '1px solid #001871' };
                        if (s?.state === 'put_pending') return { bg: '#FFF1D6', fg: '#7A4D00', border: '1px dashed #C98500', disabled: true, title: 'Put in 승인 대기 중' };
                        if (s) return { bg: '#E6E8EE', fg: '#7A8096', border: '1px solid #C9CFDF', disabled: true, title: '보관 중' };
                        return { bg: '#fff', fg: '#9AA0B0', border: '1px dashed #C9CFDF' };
                      }} />
                  )}
                </div>
              </section>
            </>
          ) : (
            <section className="card pad col" style={{ gap: 14 }}>
              <div className="row"><span className="step">2</span><h2>꺼낼 세포</h2><span className="small muted">검색해서 찾고, 고르면 정보가 채워집니다</span></div>
              <input className="input" style={{ height: 44 }} placeholder="명칭 · passage · 삽입유전자 · 생산자 · 보관위치로 찾기" value={search} onChange={(e) => setSearch(e.target.value)} />
              <div className="col" style={{ gap: 6 }}>
                {found.slice(0, 6).map((x) => {
                  const pl = placeLines(vialsToPlaces(x.vials), d.tanks);
                  return (
                    <button key={x.lot.id} className="row between" onClick={() => { setLotId(x.lot.id); setTakeIds([]); setTakeBox(null); }}
                      style={{ minHeight: 48, padding: '6px 12px', borderRadius: 10, border: '1px solid #D5D0C3', background: lotId === x.lot.id ? '#001871' : '#fff', color: lotId === x.lot.id ? '#fff' : undefined, textAlign: 'left', flexWrap: 'nowrap' }}>
                      <span className="col" style={{ gap: 0 }}><b>{x.lot.name} {x.lot.passage}</b><span className="small" style={{ opacity: 0.8 }}>{pl[0]?.label}{pl.length > 1 ? ` 외 ${pl.length - 1}곳` : ''} · {x.lot.maker}</span></span>
                      <span className="mono">{x.vials.length} vial{x.held ? ` · 대기 ${x.held}` : ''}</span>
                    </button>
                  );
                })}
                {!found.length && <span className="muted small">찾는 세포가 없습니다. 검색어를 바꿔 보세요.</span>}
                <span className="small muted">{tt ? `검색 결과 ${found.length}종` : `보관 중 ${lots.length}종`}{found.length > 6 ? ' · 6종만 보여 줍니다. 검색어로 좁혀 보세요.' : ''}</span>
              </div>
              {lot && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8, background: '#FAF8F3', borderRadius: 10, padding: 12 }} className="small">
                    {[['명칭', lot.lot.name], ['passage', lot.lot.passage], ['Selection marker', lot.lot.selection_marker], ['숙주생물체', lot.lot.host], ['삽입유전자', lot.lot.insert_gene], ['공여생물체', lot.lot.donor], ['Stable 여부', lot.lot.stable ? 'Stable' : '아님'], ['생산자', lot.lot.maker], ['Cell 확보 경로', lot.lot.source], ['Put in 일자', lot.lot.put_in_date]].map(([k, v]) => <span key={k}><span className="muted">{k}</span><br /><b>{v || '—'}</b></span>)}
                  </div>
                  <div className="row" style={{ alignItems: 'flex-start', gap: 24 }}>
                    <div className="col" style={{ gap: 10, flex: '1 1 300px' }}>
                      <div className="col" style={{ gap: 4, background: '#FBF7FA', border: '1px solid #E2BFD9', borderRadius: 10, padding: '10px 12px' }}>
                        <span className="small bold" style={{ color: '#82206B' }}>꺼낼 자리</span>
                        {placeLines(takePlaces, d.tanks).map((l) => <span key={l.label} className="mono small">{l.label}</span>)}
                        <span className="small muted">{takeIds.length ? `${takeIds.length} vial을 꺼내겠다고 신청합니다 · 승인되면 ${leftAfter} vial 남음` : '오른쪽 그림에서 꺼낼 자리를 눌러 주세요'}</span>
                      </div>
                      {takeIds.length > 0 && leftAfter <= 0 && (
                        <div className="err" role="alert" style={{ background: '#FDF3F1', border: '1px solid #E8A9A1', color: '#7A1810' }}>⚠ <b>마지막 vial</b> — {lot.lot.name} {lot.lot.passage}의 남은 vial을 모두 꺼내는 신청입니다. 승인되면 보관 중인 수량이 0이 되어 보관 현황에서 빠집니다. 다시 얼려 둘 것이 있는지 확인한 뒤 신청하세요.</div>
                      )}
                      <label className="field"><span className="lbl">비고 <span className="muted small" style={{ fontWeight: 400 }}>꺼내는 이유</span></span><input className="input" placeholder="예: 해동해서 실험에 사용" value={takeNote} onChange={(e) => setTakeNote(e.target.value)} /></label>
                      <span className="small muted">이 세포가 든 자리만 누를 수 있습니다. 여러 박스에 나뉜 세포는 박스를 바꿔 가며 고르면 한 신청으로 들어갑니다. 승인되면 그 자리가 빈 자리가 됩니다.</span>
                    </div>
                    {tb && tbTank && (
                      <div className="col" style={{ gap: 8 }}>
                        {lotBoxes.length > 1 && <div className="pills" style={{ maxWidth: 396 }}>{lotBoxes.map((p) => { const tk = d.tanks.find((x) => x.id === p.tank_id)!; const k = `${p.tank_id}|${p.rack}|${p.box}`; return <button key={k} className="pill" aria-pressed={k === `${tb.tank_id}|${tb.rack}|${tb.box}`} onClick={() => setTakeBox(k)}>{tk.name} · Rack{p.rack} · {unitWord(tk)}{p.box} <span className="n">{p.positions.length} vial</span></button>; })}</div>}
                        <BoxGrid tank={tbTank} rack={tb.rack} box={tb.box} occ={occ}
                          title={<><b className="mono" style={{ color: '#001871' }}>{placeLabel(tbTank, tb.rack, tb.box, '').replace(/_(site)?$/, '')}</b><span className="row" style={{ gap: 10 }}><Swatch bg="#82206B" border="1px solid #82206B" label="꺼낼 자리" /><Swatch bg="#E7ECF7" border="1px solid #001871" label="이 세포" /><Swatch bg="#F6E4F1" border="1px dashed #C99ABE" label="Take out 승인 대기" /><Swatch bg="#E6E8EE" border="1px solid #C9CFDF" label="다른 세포" /></span></>}
                          onClick={(p) => { const v = lot.vials.find((x) => x.tank_id === tb.tank_id && x.rack === tb.rack && x.box === tb.box && x.position === p); if (v) setTakeIds((ids) => (ids.includes(v.id) ? ids.filter((i) => i !== v.id) : [...ids, v.id])); }}
                          cellStyle={(p, s) => {
                            const v = lot.vials.find((x) => x.tank_id === tb.tank_id && x.rack === tb.rack && x.box === tb.box && x.position === p);
                            if (v && takeIds.includes(v.id)) return { bg: '#82206B', fg: '#fff', border: '1px solid #82206B' };
                            if (s?.state === 'stored' && s.hold) return { bg: '#F6E4F1', fg: '#82206B', border: '1px dashed #C99ABE', disabled: true, title: 'Take out 승인 대기' };
                            if (v) return { bg: '#E7ECF7', fg: '#001871', border: '1px solid #001871' };
                            if (s) return { bg: '#E6E8EE', fg: '#7A8096', border: '1px solid #C9CFDF', disabled: true };
                            return { bg: '#fff', fg: '#B8BDC9', border: '1px dashed #E2DDD0', disabled: true };
                          }} />
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          )}
        </div>
        <aside className="b">
          <section className="card pad col" style={{ gap: 10 }}>
            <h2>신청 요약</h2>
            {mode === 'put_in' ? (
              <dl className="small" style={{ display: 'grid', gridTemplateColumns: '84px 1fr', gap: '6px 8px', margin: 0 }}>
                <dt className="muted">구분</dt><dd style={{ margin: 0 }}>Put in</dd>
                <dt className="muted">명칭</dt><dd style={{ margin: 0 }}>{f.name || '—'}</dd>
                <dt className="muted">passage</dt><dd style={{ margin: 0 }}>{f.passage || '—'}</dd>
                <dt className="muted">보관위치</dt><dd style={{ margin: 0 }} className="mono">{placeLines(picks, d.tanks).map((l) => l.label).join(' / ') || '—'}</dd>
                <dt className="muted">수량</dt><dd style={{ margin: 0 }}>{count ? `${count} vial${picks.length > 1 ? ` · 박스 ${picks.length}개` : ''}` : '—'}</dd>
              </dl>
            ) : (
              <dl className="small" style={{ display: 'grid', gridTemplateColumns: '84px 1fr', gap: '6px 8px', margin: 0 }}>
                <dt className="muted">구분</dt><dd style={{ margin: 0 }}>Take out</dd>
                <dt className="muted">명칭</dt><dd style={{ margin: 0 }}>{lot ? `${lot.lot.name} ${lot.lot.passage}` : '—'}</dd>
                <dt className="muted">꺼낼 자리</dt><dd style={{ margin: 0 }} className="mono">{placeLines(takePlaces, d.tanks).map((l) => l.label).join(' / ') || '—'}</dd>
                <dt className="muted">수량</dt><dd style={{ margin: 0 }}>{takeIds.length ? `${takeIds.length} vial · 승인되면 ${leftAfter} vial 남음` : '—'}</dd>
              </dl>
            )}
            <div className="note" style={{ background: '#F7F9FD' }}>
              <b style={{ color: '#001871' }}>자동으로 기입되는 항목</b><br />
              보관장소 {mode === 'put_in' ? (upcoming ? `${buildingLabel(building)} · 업데이트 예정` : `${buildingLabel(building)} · 시설번호 ${st.facility_no[building]}`) : lot ? `${buildingLabel(lot.lot.building)} · 시설번호 ${st.facility_no[lot.lot.building]}` : '—'} · 시설등급 {st.facility_grade} · 책임자 {st.manager} · 기입자 {me.user.name} · 타임스탬프 신청한 시각 · 승인 행정담당자 · 사이트 관리자
            </div>
            {mode === 'put_in' && (missing.length ? <span className="small" style={{ color: '#7A4D00' }}>아직 비어 있는 항목: {missing.join(' · ')}</span> : putProblem && <span className="small" style={{ color: '#9E1F17' }}>{putProblem}</span>)}
            {mode === 'take_out' && !takeIds.length && <span className="small" style={{ color: '#7A4D00' }}>{lot ? '오른쪽 그림에서 꺼낼 자리를 눌러 주세요.' : '꺼낼 세포를 골라 주세요.'}</span>}
            {mode === 'put_in'
              ? <button className="btn primary block" style={{ minHeight: 48 }} disabled={!!missing.length || !!putProblem} onClick={submitPut}>Put in 신청</button>
              : <button className="btn block" style={{ minHeight: 48, background: '#82206B', color: '#fff' }} disabled={!lot || !takeIds.length} onClick={submitTake}>Take out 신청</button>}
            <span className="small muted">확인 창에서 확인을 누르면 승인 대기로 올라갑니다. 행정담당자나 사이트 관리자가 승인하면 기록이 남고 보관 현황이 바뀝니다.</span>
          </section>
        </aside>
      </div>
      <MyRequests target="cell" d={d} />
    </>
  );
}

function LogTab({ d }: { d: StorageData }) {
  const { name } = useSession();
  const toast = useToast();
  const [period, setPeriod] = usePeriod();
  const [kind, setKind] = useState<'' | 'put_in' | 'take_out'>('');
  const [term, setTerm] = useState('');
  const t = term.trim().toLowerCase();
  const inP = d.cellLogs.filter((l) => inPeriod(period, l.created_at));
  const rows = inP.filter((l) => (!kind || l.action === kind) && (!t || `${name(l.user_id)} ${l.name} ${l.insert_gene}`.toLowerCase().includes(t)));
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [period, kind, t]);
  const exportRows = () => {
    const file = `Cell기록_${ymd()}.xlsx`;
    exportList('cell_logs', file, [{ name: 'User list', rows: [
      ['타임스탬프', '기입자', 'Put in or Take out', '명칭', 'passage', 'Selection marker', '숙주생물체', '삽입유전자', '공여생물체', '비고', '보관위치', 'vial 수', '승인자', '승인 시각'],
      ...rows.map((l) => [ts(l.created_at), name(l.user_id) || '이관', l.action === 'put_in' ? 'Put in' : 'Take out', l.name, l.passage, l.selection_marker, l.host, l.insert_gene, l.donor, l.note,
        placeLines(l.places, d.tanks).map((p) => p.label).join(' / '), l.count, name(l.approved_by), ts(l.approved_at)]),
    ] }]).then((n) => toast(`${file} · 지금 보이는 기록 ${n}건(${periodLabel(period)})을 받았습니다`));
  };
  return (
    <section className="card clip">
      <div className="card-head">
        <div className="row">
          <PeriodControl value={period} onChange={setPeriod as (p: Period) => void} />
          {([['', '전체'], ['put_in', 'Put in'], ['take_out', 'Take out']] as const).map(([k, l]) => <button key={k} className="pill" aria-pressed={kind === k} onClick={() => setKind(k)}>{l} <span className="n mono">{inP.filter((x) => !k || x.action === k).length}</span></button>)}
          <input className="input sm" style={{ width: 240 }} placeholder="기입자 · 명칭 · 삽입유전자" value={term} onChange={(e) => setTerm(e.target.value)} />
          <span className="small muted">{periodLabel(period)} · {rows.length}건</span>
        </div>
        <button className="btn outline sm" onClick={exportRows} disabled={!rows.length}><Icon name="download" />엑셀로 받기</button>
      </div>
      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: 1502, fontSize: 13 }}>
          <thead><tr><th>타임스탬프</th><th>기입자</th><th>Put in / Take out</th><th>명칭</th><th>passage</th><th>Selection marker</th><th>숙주생물체</th><th>삽입유전자</th><th>공여생물체</th><th>비고</th><th>보관위치 · vial 수</th><th>승인</th></tr></thead>
          <tbody>{rows.slice(page * PAGE, page * PAGE + PAGE).map((l) => (
            <tr key={l.id}>
              <td className="mono small">{ts(l.created_at)}</td><td>{name(l.user_id) || '이관'}</td>
              <td><Pill {...KIND_PILL[l.action]} sm>{KIND_PILL[l.action].label}</Pill></td>
              <td className="bold">{l.name}</td><td className="mono small">{l.passage}</td><td>{l.selection_marker}</td><td><i>{l.host}</i></td><td>{l.insert_gene}</td><td><i>{l.donor}</i></td><td>{l.note || '—'}</td>
              <td className="mono small">{placeLines(l.places, d.tanks).map((p) => <div key={p.label}>{p.label}</div>)} · {l.count} vial</td>
              <td><b>{name(l.approved_by)}</b><div className="mono small muted">{ts(l.approved_at).slice(5)}</div></td>
            </tr>
          ))}</tbody>
        </table>
        {!rows.length && <div className="empty"><b>조건에 맞는 기록이 없습니다</b>기간이나 검색어를 바꿔 보세요.</div>}
      </div>
      <Pager total={rows.length} page={page} setPage={setPage} unit="건" />
      <div className="note" style={{ margin: '0 24px 16px' }}>승인된 신청만 기록에 남습니다. 타임스탬프는 신청한 시각이고, 승인한 사람과 시각이 함께 남습니다. 기록은 고치거나 지울 수 없어서, 잘못된 기록은 반대 신청(Put in ↔ Take out)으로 바로잡습니다. 보관 현황은 이 기록을 차례로 적용한 결과입니다.</div>
    </section>
  );
}


const PAGE = 20;
/** 많은 줄을 100줄씩 나눠 보여 준다 */
function Pager({ total, page, setPage, unit }: { total: number; page: number; setPage: (n: number) => void; unit: string }) {
  if (total <= PAGE) return null;
  const last = Math.ceil(total / PAGE) - 1;
  return (
    <div className="row" style={{ padding: '12px 24px', borderTop: '1px solid #ECE8DE', gap: 8 }}>
      <span className="small muted">{total.toLocaleString()}{unit} 중 {(page * PAGE + 1).toLocaleString()}–{Math.min(total, page * PAGE + PAGE).toLocaleString()}</span>
      <div className="grow" />
      <button className="btn ghost sm" disabled={page === 0} onClick={() => setPage(0)}>처음</button>
      <button className="btn ghost sm" disabled={page === 0} onClick={() => setPage(page - 1)}>이전</button>
      <span className="small mono">{page + 1} / {last + 1}</span>
      <button className="btn outline sm" disabled={page >= last} onClick={() => setPage(page + 1)}>다음</button>
      <button className="btn ghost sm" disabled={page >= last} onClick={() => setPage(last)}>끝</button>
    </div>
  );
}
