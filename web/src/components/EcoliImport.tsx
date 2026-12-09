// 기존 E.coli stock 엑셀(‘통합목록’ 탭) 가져오기 — 사이트 관리자
import { useState } from 'react';
import { useSession, useAct } from '../lib/session';
import { useConfirm } from './Confirm';
import { useStorage } from './StorageKit';
import { downloadXlsx } from '../lib/xlsx';
import { Section } from '../pages/SettingsExtras';
import type { SheetRows } from '../../../server/src/domain/cellImport';
import { convertEcoliSheet } from '../../../server/src/domain/ecoliImport';
import { kstIso } from '../../../server/src/util';

export function EcoliImport() {
  const { me, siteName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const q = useStorage();
  const [sheets, setSheets] = useState<SheetRows[] | null>(null);
  const [file, setFile] = useState('');
  const [err, setErr] = useState('');
  const [replace, setReplace] = useState(false);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!me.scope.siteAdmin || !q.data) return null;
  const already = q.data.stocks.filter((x) => x.id.startsWith('migeco_')).length;

  const load = async (f: File) => {
    setErr('');
    if (!/\.(xlsx|xls)$/i.test(f.name)) { setErr('엑셀(.xlsx) 파일만 올릴 수 있습니다.'); return; }
    setBusy(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      setSheets(wb.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '', raw: true }) })));
      setFile(f.name);
    } catch {
      setErr('파일을 읽지 못했습니다. 다른 프로그램에서 열려 있으면 닫고 다시 해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  const conv = sheets ? convertEcoliSheet(sheets, me.sites, me.directory.filter((u) => !u.off), kstIso(new Date())) : null;
  const noSheet = conv && !conv.sheet;
  const bySite = new Map<string, number>();
  conv?.stocks.forEach((x) => bySite.set(x.site_id, (bySite.get(x.site_id) || 0) + 1));
  const needReplace = already > 0 && !replace;

  const run = () => {
    if (!conv) return;
    confirm({
      title: `E.coli stock ${conv.stocks.length.toLocaleString()}건 (${conv.vials.toLocaleString()} vial)을 가져올까요?`,
      lines: [
        `‘${conv.sheet}’ 탭 · 졸업생 ${conv.stocks.filter((x) => x.migrated_kind === '졸업').length}건 · 재학생 ${conv.stocks.filter((x) => x.migrated_kind === '재학').length}건`,
        [...bySite].map(([id, n]) => `${siteName(id) || '사이트 없음'} ${n}`).join(' · '),
        ...(replace ? [`전에 가져온 ${already.toLocaleString()}건은 지우고 새로 넣습니다.`] : []),
        'E.coli stock 보관 현황에 바로 나타납니다. 가져온 줄은 기록 탭에는 나오지 않습니다.',
      ],
      confirmLabel: '가져오기',
      run: () => act('storage.importEcoli', { stocks: conv.stocks, logs: conv.logs, replace }, (r: any) => `E.coli stock ${r.stocks.toLocaleString()}건을 가져왔습니다`).then(() => { setSheets(null); setFile(''); setReplace(false); }),
    });
  };

  return (
    <Section title="기존 E.coli stock 엑셀 가져오기" tag="한 번만 · 사이트 관리자" full desc={<>지금까지 정리한 E.coli stock 엑셀(‘통합목록’ 탭: 구분 · 명칭 · 숙주생물체 · 삽입유전자 · 공여생물체 · Selection marker · 보관장소 · 세부 위치 · 보관량 · 취급자 · 일자 · 비고)을 올리면, 넣기 전에 결과를 먼저 보여 줍니다.</>}>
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
      {noSheet && <div className="note" style={{ background: '#FDECEA', color: '#8A1C12' }}>명칭 · 보관량 머리글이 있는 탭을 찾지 못했습니다. ‘통합목록’ 탭이 있는 파일인지 확인해 주세요.</div>}
      {already > 0 && (
        <label className="row small" style={{ gap: 8 }}>
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          이미 가져온 stock {already.toLocaleString()}건이 있습니다. <b>전에 가져온 것을 지우고 다시 넣기</b> (그 사이 Take out한 것이 있으면 다시 넣을 수 없습니다)
        </label>
      )}
      {conv && conv.sheet && (
        <div className="col" style={{ gap: 12 }}>
          <div className="note" style={{ background: '#F7F9FD', color: '#2A3A6E' }}>
            ‘{conv.sheet}’ 탭 {conv.rows.toLocaleString()}줄 → <b>{conv.stocks.length.toLocaleString()}건 · {conv.vials.toLocaleString()} vial</b>
            {' '}({[...bySite].map(([id, n]) => `${siteName(id) || '사이트 없음'} ${n}`).join(' · ')})
            <br />보관장소의 동 이름으로 사이트를 정하고(‘Abion’은 에이비온), 나머지는 세부 위치로 넣습니다. 재학생 줄은 취급자 이름이 사용자 등록과 하나로 맞으면 그 사람과 연결합니다({conv.stocks.filter((x) => x.maker_user_id).length}건).
            {conv.problems.length > 0 && <> 확인할 줄 <b>{conv.problems.length}</b>건 · <button className="link-btn" onClick={() => downloadXlsx('Ecoli_가져오기_확인할_줄.xlsx', [{ name: '확인할 줄', rows: [['탭', '행', '명칭', '보관장소 · 세부 위치', '구분', '내용'], ...conv.problems.map((p) => [p.sheet, p.row, p.name, p.where, p.level === 'skip' ? '안 넣음' : '넣음 · 확인', p.msg])] }])}>엑셀로 받기</button></>}
          </div>
          <div className="row">
            <button className="btn primary" disabled={needReplace || !conv.stocks.length} onClick={run}>{conv.stocks.length.toLocaleString()}건 가져오기</button>
            {needReplace && <span className="small" style={{ color: '#B42318' }}>이미 가져온 것이 있습니다. 위에서 ‘지우고 다시 넣기’를 골라야 합니다.</span>}
          </div>
        </div>
      )}
    </Section>
  );
}
