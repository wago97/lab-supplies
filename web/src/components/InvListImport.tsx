// 사이트별 재고 list 엑셀 가져오기 — 행정담당자 · 사이트 관리자
import { useState } from 'react';
import { useSession, useAct } from '../lib/session';
import { useConfirm } from './Confirm';
import { Section } from '../pages/SettingsExtras';
import { downloadXlsx } from '../lib/xlsx';
import type { SheetRows } from '../../../server/src/domain/cellImport';
import { convertInvList } from '../../../server/src/domain/invListImport';
import { isAdminish } from '../../../server/src/domain/scope';
import { TEMP } from '../lib/format';

export function InvListImport() {
  const { me, siteName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const [sheets, setSheets] = useState<SheetRows[] | null>(null);
  const [file, setFile] = useState('');
  const [err, setErr] = useState('');
  const [drag, setDrag] = useState(false);
  const [only, setOnly] = useState<Record<string, boolean>>({});
  if (!isAdminish(me.scope)) return null;
  const load = async (f: File) => {
    setErr('');
    if (!/\.(xlsx|xls)$/i.test(f.name)) { setErr('엑셀(.xlsx) 파일만 올릴 수 있습니다.'); return; }
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      setSheets(wb.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '', raw: false }) })));
      setFile(f.name);
    } catch { setErr('파일을 읽지 못했습니다.'); }
  };
  const conv = sheets ? convertInvList(sheets, me.sites) : null;
  const picked = conv ? conv.items.filter((x) => only[x.site_id] !== false) : [];
  const places = new Set(picked.map((x) => `${x.site_id}|${x.place_name}`).filter((k) => !k.endsWith('|')));
  const run = () => confirm({
    title: `재고 ${picked.length.toLocaleString()}개 품목을 넣을까요?`,
    lines: [
      (conv?.sheets || []).filter((x) => only[x.site_id] !== false).map((x) => `${siteName(x.site_id)} ${x.items}`).join(' · '),
      `보관 장소 ${places.size}곳(Location 1)을 사이트 보관 장소로 연결하고, 없는 곳은 새로 만듭니다.`,
      '이미 있는 품목(같은 Cat# 또는 품목명)은 재고 list의 수량 · 위치로 바꿉니다.',
    ],
    confirmLabel: '넣기',
    run: () => act('inventory.importList', { items: picked }, (r: any) => `재고 list를 넣었습니다 · 새로 ${r.added} · 바꿈 ${r.updated}${r.placesMade ? ` · 새 보관 장소 ${r.placesMade}곳` : ''}`).then(() => { setSheets(null); setFile(''); }),
  });
  return (
    <Section title="사이트 재고 list 가져오기" tag="재고 · 실제 현황" full desc={<>‘20동 재고 list’ · ‘81동 재고 list’ · ‘에이비온 재고 list’ · ‘구로(LBx) 재고 list’ 시트가 있는 엑셀을 올리면 시트 이름으로 사이트를 정해 넣습니다. <b>Location 1은 보관 장소</b>(이름으로 온도를 짐작), Location 2 · 3은 세부 위치, Experimental Categories는 실험 분류로 들어갑니다. 재고 list가 실제 현황이므로 <b>이미 있는 품목은 list의 수량 · 위치로 바뀝니다.</b></>}>
      <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) load(f); }}
        style={{ border: `2px dashed ${drag ? '#001871' : '#D5D0C3'}`, background: drag ? '#F2F5FB' : '#FAF8F3', borderRadius: 12, padding: 18 }} className="row">
        <label className="btn outline sm" style={{ cursor: 'pointer' }}>엑셀 파일 고르기
          <input type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) load(f); }} />
        </label>
        <span className="small muted">{file ? `${file} 읽음` : '또는 파일을 여기에 끌어다 놓으세요'}</span>
      </div>
      {err && <div className="note" style={{ background: '#FDECEA', color: '#8A1C12' }}>{err}</div>}
      {conv && !conv.sheets.length && <div className="note" style={{ background: '#FDECEA', color: '#8A1C12' }}>‘○○ 재고 list’ 시트를 찾지 못했습니다. 시트 이름이 사이트 이름(20동 · 81동 · 에이비온 · 구로)으로 시작하는지 확인해 주세요.</div>}
      {conv && conv.sheets.length > 0 && (
        <div className="col" style={{ gap: 10 }}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th></th><th>시트</th><th>사이트</th><th className="right">줄</th><th className="right">품목</th><th>보관 온도 (짐작)</th></tr></thead>
              <tbody>{conv.sheets.map((x) => {
                const its = conv.items.filter((i) => i.site_id === x.site_id);
                const t: Record<string, number> = {};
                its.forEach((i) => (t[i.storage_temp] = (t[i.storage_temp] || 0) + 1));
                return (
                  <tr key={x.sheet}>
                    <td><input type="checkbox" checked={only[x.site_id] !== false} onChange={(e) => setOnly({ ...only, [x.site_id]: e.target.checked })} aria-label={`${x.sheet} 넣기`} /></td>
                    <td className="bold">{x.sheet}</td><td>{siteName(x.site_id)}</td><td className="right">{x.rows}</td><td className="right">{x.items}</td>
                    <td className="small">{Object.entries(t).map(([k, n]) => `${k ? TEMP[k]?.label : '모름(장소 설정 따름)'} ${n}`).join(' · ')}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          <div className="note" style={{ background: '#F7F9FD', color: '#2A3A6E' }}>
            같은 Cat#가 여러 줄(여러 위치)에 있으면 수량을 더해 한 품목으로 넣고, 다른 위치는 세부 위치에 ‘또 있음’으로 적어 둡니다.
            {conv.problems.length > 0 && <> 수량을 숫자로 읽지 못한 줄 {conv.problems.length}건은 1로 넣습니다 · <button className="link-btn" onClick={() => downloadXlsx('재고list_확인할_줄.xlsx', [{ name: '확인할 줄', rows: [['시트', '행', '품목', 'Location 1', '내용'], ...conv.problems.map((p) => [p.sheet, p.row, p.name, p.where, p.msg])] }])}>엑셀로 받기</button></>}
          </div>
          <div><button className="btn primary" disabled={!picked.length} onClick={run}>재고 {picked.length.toLocaleString()}개 넣기</button></div>
        </div>
      )}
    </Section>
  );
}
