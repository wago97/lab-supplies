// 예전 주문장에서 수령한 품목으로 사이트 재고 채우기 — 행정담당자 · 사이트 관리자
import { useState } from 'react';
import { useSession, useAct } from '../lib/session';
import { useConfirm } from './Confirm';
import { Section } from '../pages/SettingsExtras';
import type { SheetRows } from '../../../server/src/domain/cellImport';
import { convertStock } from '../../../server/src/domain/stockImport';
import { isAdminish } from '../../../server/src/domain/scope';

export function StockImport() {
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
      setSheets(wb.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '', raw: true }) })));
      setFile(f.name);
    } catch { setErr('파일을 읽지 못했습니다.'); }
  };
  const conv = sheets ? convertStock(sheets, me.sites) : null;
  const bySite = new Map<string, number>();
  conv?.items.forEach((x) => bySite.set(x.site_id, (bySite.get(x.site_id) || 0) + 1));
  const picked = conv ? conv.items.filter((x) => only[x.site_id] !== false) : [];
  const run = () => confirm({
    title: `재고 ${picked.length.toLocaleString()}개 품목을 넣을까요?`,
    lines: [
      [...bySite].filter(([id]) => only[id] !== false).map(([id, n]) => `${siteName(id)} ${n}`).join(' · '),
      '같은 사이트에 이미 있는 품목(같은 Cat# 또는 품목명)은, 이 파일의 수령일이 더 최근이면 그때 받은 수량으로 바꾸고 아니면 그대로 둡니다.',
      '수량은 가장 최근에 받은 수량입니다. 이미 다 쓴 품목은 재고 화면에서 ‘다 씀’을 눌러 재고 소진으로 바꾸거나, 재고 실사로 실제 수량을 맞춰 주세요.',
    ],
    confirmLabel: '넣기',
    run: () => act('inventory.import', { items: picked }, (r: any) => `재고 ${r.added.toLocaleString()}개를 새로 넣었습니다${r.updated ? ` · ${r.updated}개는 더 최근 수령 수량으로 바꿈` : ''}${r.skipped ? ` · ${r.skipped}개는 그대로` : ''}`).then(() => { setSheets(null); setFile(''); }),
  });
  return (
    <Section title="주문장으로 재고 채우기" tag="재고" full desc={<>주문장 엑셀에서 <b>수령일(Received date)이 있는 줄</b>만 골라, 배송위치에 맞는 사이트 재고에 넣습니다. 같은 사이트에서 같은 품목을 여러 번 받았으면 <b>가장 최근에 받은 것</b> 한 줄로, 그때 받은 수량을 넣습니다.</>}>
      <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) load(f); }}
        style={{ border: `2px dashed ${drag ? '#001871' : '#D5D0C3'}`, background: drag ? '#F2F5FB' : '#FAF8F3', borderRadius: 12, padding: 18 }} className="row">
        <label className="btn outline sm" style={{ cursor: 'pointer' }}>엑셀 파일 고르기
          <input type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) load(f); }} />
        </label>
        <span className="small muted">{file ? `${file} 읽음` : '또는 파일을 여기에 끌어다 놓으세요'}</span>
      </div>
      {err && <div className="note" style={{ background: '#FDECEA', color: '#8A1C12' }}>{err}</div>}
      {conv && !conv.sheet && <div className="note" style={{ background: '#FDECEA', color: '#8A1C12' }}>Product name과 수령일 머리글이 있는 탭을 찾지 못했습니다.</div>}
      {conv && conv.sheet && (
        <div className="col" style={{ gap: 10 }}>
          <div className="note" style={{ background: '#F7F9FD', color: '#2A3A6E' }}>
            ‘{conv.sheet}’ 탭 {conv.rows.toLocaleString()}줄 중 수령한 {conv.received.toLocaleString()}줄 → <b>재고 {conv.items.length.toLocaleString()}개 품목</b>
            {conv.problems.length > 0 && <> · 배송위치를 몰라 뺀 줄 {conv.problems.length}건</>}
            <br />{conv.items.some((x) => x.storage_temp) ? '보관온도 열이 있어 함께 넣습니다.' : '보관 온도는 주문장에 없어서 비어 있게 들어갑니다.'} 보관 장소는 재고 화면의 ‘수정’에서 채울 수 있습니다. 이미 있는 품목은 이 파일의 수령일이 더 최근일 때만 수량이 바뀝니다.
          </div>
          <div className="row" style={{ gap: 8 }}>
            <span className="small muted">넣을 사이트</span>
            {[...bySite].map(([id, n]) => (
              <label key={id} className="row small" style={{ gap: 4 }}><input type="checkbox" checked={only[id] !== false} onChange={(e) => setOnly({ ...only, [id]: e.target.checked })} />{siteName(id)} {n}</label>
            ))}
          </div>
          <div><button className="btn primary" disabled={!picked.length} onClick={run}>재고 {picked.length.toLocaleString()}개 넣기</button></div>
        </div>
      )}
    </Section>
  );
}
