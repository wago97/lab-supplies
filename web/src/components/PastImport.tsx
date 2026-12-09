// 예전 주문 목록 엑셀 가져오기 — 주문 요청 품목명 자동완성(품목명 · Cat# · 보관 온도)에 쓰인다
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useSession, useAct } from '../lib/session';
import { useConfirm } from './Confirm';
import { Section } from '../pages/SettingsExtras';
import type { SheetRows } from '../../../server/src/domain/cellImport';
import { convertPastOrders } from '../../../server/src/domain/pastImport';
import { isAdminish } from '../../../server/src/domain/scope';

export function PastImport() {
  const { me } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const cnt = useQuery({ queryKey: ['pastCount'], queryFn: () => api<{ count: number; source: string }>('pastCount'), enabled: isAdminish(me.scope) });
  const [sheets, setSheets] = useState<SheetRows[] | null>(null);
  const [file, setFile] = useState('');
  const [err, setErr] = useState('');
  const [drag, setDrag] = useState(false);
  const [merge, setMerge] = useState(true);
  if (!isAdminish(me.scope)) return null;

  const load = async (f: File) => {
    setErr('');
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) { setErr('엑셀(.xlsx) 파일만 올릴 수 있습니다.'); return; }
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      setSheets(wb.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '', raw: true }) })));
      setFile(f.name);
    } catch {
      setErr('파일을 읽지 못했습니다. 다른 프로그램에서 열려 있으면 닫고 다시 해 주세요.');
    }
  };
  const conv = sheets ? convertPastOrders(sheets, file) : null;
  const run = () => {
    if (!conv) return;
    confirm({
      title: `예전 주문 품목 ${conv.items.length.toLocaleString()}개를 가져올까요?`,
      lines: [
        `‘${conv.sheet}’ 탭 ${conv.rows.toLocaleString()}줄 → 품목 ${conv.items.length.toLocaleString()}개 (같은 품목은 가장 최근 주문 하나)`,
        ...(cnt.data?.count ? [merge ? `지금 들어 있는 ${cnt.data.count.toLocaleString()}개에 더합니다. 같은 품목은 더 최근 주문으로 바꾸고, 비어 있던 칸(온도 등)은 채웁니다.` : `지금 들어 있는 ${cnt.data.count.toLocaleString()}개는 이 파일 내용으로 통째로 바뀝니다.`] : []),
        '주문 요청에서 품목명이나 Cat#를 적으면 찾아 주고, 고르면 품목명 · Cat# · Brand · 용량 · Product group · 실험 분류 · 보관 온도가 채워집니다. 승인함 · 주문장 · 금액에는 쓰이지 않습니다.',
      ],
      confirmLabel: '가져오기',
      run: () => act('past.import', { items: conv.items, merge: merge && !!cnt.data?.count }, (r: any) => r.merged ? `예전 주문 목록에 더했습니다 · 새 품목 ${r.added} · 바뀐 품목 ${r.updated} · 모두 ${r.items.toLocaleString()}개` : `예전 주문 품목 ${r.items.toLocaleString()}개를 가져왔습니다`).then(() => { setSheets(null); setFile(''); cnt.refetch(); }),
    });
  };
  return (
    <Section title="예전 주문 목록 가져오기" tag="주문 요청 자동완성" full desc={<>예전 주문장 엑셀(Product name · Cat# · Order Date 열)을 올리면, 주문 요청에서 품목명을 적을 때 이 목록에서도 찾아 줍니다. 고르면 <b>품목명 · Cat# · Brand · 용량 · Product group · 실험 분류 · 보관 온도</b>가 채워지고, 같은 품목이 여러 번 있으면 <b>가장 최근 주문</b>을 씁니다. 파일을 더 올리면 지금 목록에 더하거나(기본) 통째로 바꿀 수 있습니다.</>}>
      {cnt.data && <div className="small muted">지금 들어 있는 예전 주문 품목: <b>{cnt.data.count.toLocaleString()}개</b>{cnt.data.source ? ` (${cnt.data.source})` : ''}</div>}
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) load(f); }}
        style={{ border: `2px dashed ${drag ? '#001871' : '#D5D0C3'}`, background: drag ? '#F2F5FB' : '#FAF8F3', borderRadius: 12, padding: 18 }}
        className="row">
        <label className="btn outline sm" style={{ cursor: 'pointer' }}>
          엑셀 파일 고르기
          <input type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) load(f); }} />
        </label>
        <span className="small muted">{file ? `${file} 읽음` : '또는 파일을 여기에 끌어다 놓으세요'}</span>
      </div>
      {err && <div className="note" style={{ background: '#FDECEA', color: '#8A1C12' }}>{err}</div>}
      {conv && !conv.sheet && <div className="note" style={{ background: '#FDECEA', color: '#8A1C12' }}>Product name(품목명)과 Cat# 머리글이 있는 탭을 찾지 못했습니다.</div>}
      {conv && conv.sheet && (
        <div className="col" style={{ gap: 12 }}>
          <div className="note" style={{ background: '#F7F9FD', color: '#2A3A6E' }}>
            ‘{conv.sheet}’ 탭 {conv.rows.toLocaleString()}줄 → <b>품목 {conv.items.length.toLocaleString()}개</b> (Cat# 없는 품목 {conv.items.filter((x) => !x.cat_no).length}개는 품목명으로 묶음)
            {!conv.hasTemp && <><br /><b>이 파일에는 보관 온도 열이 없어</b> 보관 온도는 비어 있게 들어갑니다. ‘보관 온도’ 열(실온 · 4℃ · −20℃ · −80℃ · −196℃)을 추가해 다시 올리면 함께 채워집니다. 앱에서 같은 품목을 더 최근에 주문하면 그 주문의 온도가 쓰입니다.</>}
            {conv.problems.length > 0 && <><br />Cat#와 Brand가 바뀐 것 같은 줄 {conv.problems.length}건은 서로 바꿔 넣었습니다: {conv.problems.map((p) => `${p.row}행 ${p.name}`).join(', ')}</>}
          </div>
          {!!cnt.data?.count && (
            <div className="row" style={{ gap: 16 }}>
              <label className="row small" style={{ gap: 6 }}><input type="radio" checked={merge} onChange={() => setMerge(true)} /><span><b>지금 목록에 더하기</b> (같은 품목은 더 최근 주문으로, 비어 있던 칸은 채움)</span></label>
              <label className="row small" style={{ gap: 6 }}><input type="radio" checked={!merge} onChange={() => setMerge(false)} /><span>통째로 바꾸기</span></label>
            </div>
          )}
          <div><button className="btn primary" disabled={!conv.items.length} onClick={run}>품목 {conv.items.length.toLocaleString()}개 {merge && cnt.data?.count ? '더하기' : '가져오기'}</button></div>
        </div>
      )}
    </Section>
  );
}
