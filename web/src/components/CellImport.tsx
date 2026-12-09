// 기존 구글 시트(cell list total · 세부)를 Cell 보관으로 가져오기 — 사이트 관리자
import { useState } from 'react';
import { useSession, useAct } from '../lib/session';
import { useConfirm } from './Confirm';
import { useStorage } from './StorageKit';
import { downloadXlsx } from '../lib/xlsx';
import { Section } from '../pages/SettingsExtras';
import { convertCellSheets, type SheetRows } from '../../../server/src/domain/cellImport';
import { kstIso } from '../../../server/src/util';

export function CellImport() {
  const { me } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const q = useStorage();
  const [sheets, setSheets] = useState<SheetRows[] | null>(null);
  const [file, setFile] = useState('');
  const [err, setErr] = useState('');
  const [mapOnly, setMapOnly] = useState(true);
  const [replace, setReplace] = useState(false);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!me.scope.siteAdmin || !q.data) return null;
  const d = q.data;
  const migratedLots = new Set(d.lots.filter((l) => l.migrated).map((l) => l.id));

  const load = async (f: File) => {
    setErr('');
    if (!/\.(xlsx|xls)$/i.test(f.name)) { setErr('엑셀(.xlsx) 파일만 올릴 수 있습니다. 구글 시트에서 파일 → 다운로드 → Microsoft Excel(.xlsx)로 받아 주세요.'); return; }
    setBusy(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      const out = wb.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '', raw: true }) }));
      if (!out.some((s) => /(20|81)\s*동/.test(s.name) && /cell\s*list/i.test(s.name))) { setErr('‘20동 cell list total’ · ‘81동 cell list total’ 탭을 찾지 못했습니다. 기존 Cell 시트 파일이 맞는지 확인해 주세요.'); return; }
      setSheets(out);
      setFile(f.name);
    } catch {
      setErr('파일을 읽지 못했습니다. 다른 프로그램에서 열려 있으면 닫고 다시 해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  // 앱에 이미 있는 자리 (다시 넣기면 전에 가져온 것은 빼고 계산)
  const occupied = new Set<string>();
  d.vials.filter((v) => !(replace && migratedLots.has(v.lot_id))).forEach((v) => occupied.add(`${v.tank_id}|${v.rack}|${v.box}|${v.position}`));
  d.pending.filter((r) => r.target === 'cell' && r.action === 'put_in').forEach((r) => (r.places || []).forEach((pl) => pl.positions.forEach((pos) => occupied.add(`${pl.tank_id}|${pl.rack}|${pl.box}|${pos}`))));
  const conv = sheets ? convertCellSheets(sheets, d.tanks, kstIso(new Date()), { mapOnly, occupied }) : null;
  const skip = conv ? conv.problems.filter((p) => p.level === 'skip') : [];
  const warn = conv ? conv.problems.filter((p) => p.level === 'warn') : [];
  const needReplace = migratedLots.size > 0 && !replace;

  const run = () => {
    if (!conv) return;
    confirm({
      title: `Cell ${conv.lots.length.toLocaleString()}종 · ${conv.vials.length.toLocaleString()} vial을 가져올까요?`,
      lines: [
        ...conv.stats.map((s) => `${s.sheet}: ${s.lots.toLocaleString()}종 · ${s.vials.toLocaleString()} vial (건너뜀 ${s.skipped}줄)`),
        ...(mapOnly && conv.mapOnly ? [`세부 지도에만 있던 자리 ${conv.mapOnly.toLocaleString()}곳 (이름만)`] : []),
        ...(replace ? [`전에 가져온 ${migratedLots.size.toLocaleString()}종은 지우고 새로 넣습니다.`] : []),
        '보관 현황 · 박스 지도 · 기록에 바로 나타납니다. 기록에는 ‘기존 시트 이관’으로 남습니다.',
      ],
      confirmLabel: '가져오기',
      run: () => act('storage.importCells', { lots: conv.lots, vials: conv.vials, logs: conv.logs, replace }, (r: any) => `${r.lots.toLocaleString()}종 · ${r.vials.toLocaleString()} vial을 가져왔습니다`).then(() => { setSheets(null); setFile(''); setReplace(false); }),
    });
  };

  const problemsXlsx = () => {
    if (!conv) return;
    downloadXlsx('Cell_가져오기_확인할_줄.xlsx', [{
      name: '확인할 줄',
      rows: [['탭', '행', '명칭', '위치', '구분', '내용'], ...conv.problems.map((p) => [p.sheet, p.row, p.name, p.where, p.level === 'skip' ? '안 넣음' : '넣음 · 확인', p.msg])],
    }]);
  };

  return (
    <Section title="기존 Cell 시트 가져오기" tag="한 번만 · 사이트 관리자" full desc={<>지금까지 쓰던 구글 시트(‘20동 cell list total’ · ‘81동 cell list total’ · ‘세부’ 탭)를 Cell 보관으로 옮깁니다. 구글 시트에서 <b>파일 → 다운로드 → Microsoft Excel(.xlsx)</b>로 받은 파일을 올리면, 넣기 전에 결과를 먼저 보여 줍니다.</>}>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) load(f); }}
        style={{ border: `2px dashed ${drag ? '#001871' : '#D5D0C3'}`, background: drag ? '#F2F5FB' : '#FAF8F3', borderRadius: 12, padding: 18 }}
        className="row">
        <label className="btn outline sm" style={{ cursor: 'pointer' }}>
          엑셀 파일 고르기
          <input type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) load(f); }} />
        </label>
        <span className="small muted">{busy ? '읽는 중…' : file ? `${file} 읽음` : '또는 파일을 여기에 끌어다 놓으세요'}</span>
      </div>
      {err && <div className="note" style={{ background: '#FDECEA', color: '#8A1C12' }}>{err}</div>}
      {migratedLots.size > 0 && (
        <label className="row small" style={{ gap: 8 }}>
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          이미 가져온 세포 {migratedLots.size.toLocaleString()}종이 있습니다. <b>전에 가져온 것을 지우고 다시 넣기</b> (그 사이 Take out한 것이 있으면 다시 넣을 수 없습니다)
        </label>
      )}
      {conv && (
        <div className="col" style={{ gap: 12 }}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>탭</th><th className="right">줄</th><th className="right">넣을 세포</th><th className="right">vial</th><th className="right">안 넣는 줄</th></tr></thead>
              <tbody>
                {conv.stats.map((s) => (
                  <tr key={s.sheet}><td className="bold">{s.sheet}</td><td className="right">{s.rows.toLocaleString()}</td><td className="right">{s.lots.toLocaleString()}</td><td className="right">{s.vials.toLocaleString()}</td><td className="right">{s.skipped}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="row small" style={{ gap: 8 }}>
            <input type="checkbox" checked={mapOnly} onChange={(e) => setMapOnly(e.target.checked)} />
            <span><b>세부 지도에만 있는 자리 {conv.mapOnly.toLocaleString()}곳도 넣기</b> — 목록(cell list total)에는 없고 박스 지도에만 이름이 적힌 자리입니다. 이름만 들어가고, 비고에 ‘세부 지도에만 있던 자리’로 표시됩니다.</span>
          </label>
          <div className="note" style={{ background: '#F7F9FD', color: '#2A3A6E' }}>
            같은 자리를 여러 줄이 적었으면 <b>세부 지도에 적힌 이름과 맞는 줄</b>에 자리를 줍니다. 보관량과 위치의 자리 수가 다르면 <b>위치에 적힌 자리</b>를 기준으로 넣습니다.
            {' '}안 넣는 줄 <b>{skip.length}</b>건 · 넣지만 확인할 줄 <b>{warn.length}</b>건
            {conv.problems.length > 0 && <> · <button className="link-btn" onClick={problemsXlsx}>확인할 줄 엑셀로 받기</button></>}
          </div>
          {skip.length > 0 && (
            <div className="lines" style={{ maxHeight: 180, overflow: 'auto' }}>
              {skip.slice(0, 60).map((p, i) => <div key={i}>{p.sheet.replace(' cell list total', '')} {p.row}행 · {p.name} · <span className="mono small">{p.where}</span> — {p.msg}</div>)}
              {skip.length > 60 && <div className="muted">외 {skip.length - 60}건 (엑셀로 받아 확인)</div>}
            </div>
          )}
          <div className="row">
            <button className="btn primary" disabled={needReplace || !conv.lots.length} onClick={run}>
              {conv.lots.length.toLocaleString()}종 · {conv.vials.length.toLocaleString()} vial 가져오기
            </button>
            {needReplace && <span className="small" style={{ color: '#B42318' }}>이미 가져온 것이 있습니다. 위에서 ‘지우고 다시 넣기’를 골라야 합니다.</span>}
          </div>
        </div>
      )}
    </Section>
  );
}
