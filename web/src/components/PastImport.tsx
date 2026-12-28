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
import { TEMP, TEMP_OPTIONS } from '../lib/format';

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

/** 예전 주문 목록 고치기: 품목명 · Cat# · Brand · 용량 등 잘못 들어간 글자를 고치거나 지운다 (행정 · 사이트 관리자) */
type PastRow = { id: string; product_name: string; cat_no: string; brand: string; size: string; product_group: string; exp_type: string; storage_temp: string; ordered_at: string; source: string };
const EDIT_FIELDS: [keyof PastRow, string, number][] = [['product_name', '품목명', 260], ['cat_no', 'Cat#', 120], ['brand', 'Brand', 110], ['size', '용량', 90], ['product_group', 'Product group', 110], ['exp_type', '실험 분류', 110]];
export function PastEdit() {
  const { me } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [draft, setDraft] = useState<Record<string, Partial<PastRow>>>({});
  const list = useQuery({ queryKey: ['pastList', term], queryFn: () => api<{ items: PastRow[]; total: number }>('pastList', { q: term }), enabled: isAdminish(me.scope) && term.length >= 2 });
  if (!isAdminish(me.scope)) return null;
  const val = (r: PastRow, k: keyof PastRow) => (draft[r.id]?.[k] ?? r[k]) as string;
  const dirty = (r: PastRow) => !!draft[r.id] && Object.entries(draft[r.id]).some(([k, v]) => v !== (r as any)[k]);
  const set = (r: PastRow, k: keyof PastRow, v: string) => setDraft({ ...draft, [r.id]: { ...draft[r.id], [k]: v } });
  const save = (r: PastRow) => {
    const d = draft[r.id] || {};
    const changes = Object.entries(d).filter(([k, v]) => v !== (r as any)[k]);
    confirm({
      title: '이 품목을 고칠까요?',
      lines: [...changes.map(([k, v]) => `${EDIT_FIELDS.find((f) => f[0] === k)?.[1] || '보관 온도'}: ${(r as any)[k] || '(빈칸)'} → ${v || '(빈칸)'}`), '주문 요청의 품목명 자동완성에 바로 반영됩니다.'],
      run: () => act('past.update', { id: r.id, ...Object.fromEntries(changes) }, '고쳤습니다').then(() => setDraft((x) => { const n = { ...x }; delete n[r.id]; return n; })),
    });
  };
  const remove = (r: PastRow) => confirm({
    title: '이 품목을 예전 주문 목록에서 지울까요?',
    lines: [`${r.product_name} · ${r.cat_no || 'Cat# 없음'} · ${r.ordered_at || '날짜 없음'}`, '자동완성에서 더 이상 나오지 않습니다. 앱에서 한 주문 기록은 그대로 남습니다.'],
    irreversible: true,
    run: () => act('past.remove', { ids: [r.id] }, '지웠습니다'),
  });
  return (
    <Section title="예전 주문 목록 고치기" tag="주문 요청 자동완성" full desc={<>자동완성에 잘못된 글자(품목명 오타, Cat#와 용량이 바뀐 줄 등)가 보이면 여기서 찾아 고치거나 지웁니다. 같은 품목이 두 줄로 나오면 옛 줄을 지우면 됩니다. 앱에서 직접 주문한 품목은 그 주문 기록에서 나오므로 여기에 없습니다.</>}>
      <form className="row" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim().toLowerCase()); setDraft({}); }}>
        <input className="input" style={{ maxWidth: 360 }} placeholder="품목명 · Cat# · Brand 두 글자 이상" aria-label="예전 주문 목록 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn outline sm" disabled={q.trim().length < 2}>찾기</button>
        {list.data && <span className="small muted">{list.data.items.length >= 100 ? '앞 100개만 보입니다. 더 자세히 적어 주세요.' : `${list.data.items.length}개 찾음`} · 전체 {list.data.total.toLocaleString()}개</span>}
      </form>
      {list.data && list.data.items.length > 0 && (
        <div className="tbl-wrap" style={{ margin: '0 -24px' }}>
          <table className="tbl" style={{ minWidth: 1180 }}>
            <thead><tr>{EDIT_FIELDS.map(([, l]) => <th key={l}>{l}</th>)}<th>보관 온도</th><th>주문일</th><th></th></tr></thead>
            <tbody>
              {list.data.items.map((r) => (
                <tr key={r.id}>
                  {EDIT_FIELDS.map(([k, l, w]) => <td key={k}><input className={`input sm${k === 'cat_no' ? ' mono' : ''}`} style={{ width: w }} aria-label={l} value={val(r, k)} onChange={(e) => set(r, k, e.target.value)} /></td>)}
                  <td><select className="select sm" style={{ width: 'auto' }} aria-label="보관 온도" value={val(r, 'storage_temp')} onChange={(e) => set(r, 'storage_temp', e.target.value)}><option value="">—</option>{TEMP_OPTIONS.map((t) => <option key={t} value={t}>{TEMP[t].label}</option>)}</select></td>
                  <td className="small muted nowrap">{r.ordered_at || '—'}</td>
                  <td className="nowrap">{dirty(r) && <button className="btn primary sm" onClick={() => save(r)}>저장</button>}{' '}<button className="btn ghost sm" onClick={() => remove(r)}>지우기</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data && list.data.items.length === 0 && <div className="small muted">찾는 품목이 없습니다.</div>}
    </Section>
  );
}
