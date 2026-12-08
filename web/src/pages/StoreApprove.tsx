// ⑫ 보관 신청 승인 (행정담당자 · 사이트 관리자)
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { initial } from '../lib/format';
import type { CellPayload, EcoliPayload, StorageRequest } from '../../../server/src/types';
import { buildingLabel } from '../../../server/src/domain/storage';
import { inPeriod, KIND_PILL, PeriodControl, periodLabel, Pill, requestTitle, requestWhere, StorageData, ts, usePeriod, useStorage } from '../components/StorageKit';

type Pending = StorageRequest & { check: string | null };

export function StoreApprove() {
  const { name, siteName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ['storageApprovals'], queryFn: () => api<{ pending: Pending[]; done: StorageRequest[] }>('storageApprovals') });
  const sd = useStorage().data;
  const [target, setTarget] = useState<'' | 'cell' | 'ecoli'>('');
  const [action, setAction] = useState('');
  const [term, setTerm] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [period, setPeriod] = usePeriod();
  const all = q.data?.pending || [];
  const t = term.trim().toLowerCase();
  const d: StorageData | undefined = sd && q.data ? { ...sd, pending: all } : undefined;
  const title = (r: StorageRequest) => (d ? requestTitle(r, d) : '');
  const where = (r: StorageRequest) => (d ? requestWhere(r, d, siteName) : '');
  const rows = all.filter((r) => (!target || r.target === target) && (!action || r.action === action) && (!t || `${name(r.requester_id)} ${title(r)}`.toLowerCase().includes(t)));
  const selected = rows.filter((r) => sel.has(r.id));
  const done = (q.data?.done || []).filter((r) => inPeriod(period, r.decided_at));
  const summary = (r: StorageRequest) => `${r.target === 'cell' ? 'Cell' : 'E.coli'} · ${KIND_PILL[r.action].label} · ${title(r)}`;
  const info = (r: StorageRequest) => {
    if (r.action === 'put_in') {
      const p = r.payload as CellPayload & EcoliPayload;
      return [p.selection_marker, p.host, [p.insert_gene, p.donor].filter(Boolean).join(' / '), r.target === 'cell' ? ((p as CellPayload).stable ? 'Stable' : '') : '', r.target === 'cell' ? (p as CellPayload).source : ''].filter(Boolean).join(' · ');
    }
    if (r.target === 'cell') { const l = sd?.lots.find((x) => x.id === r.lot_id); return l ? `Selection marker ${l.selection_marker || '없음'} · ${l.host} · 삽입유전자 ${l.insert_gene || '없음'}` : ''; }
    const s = sd?.stocks.find((x) => x.id === r.stock_id); return s ? `${s.host} · ${s.selection_marker}` : '';
  };
  const autoLine = (r: StorageRequest) => {
    if (!sd) return '';
    if (r.action === 'put_in') {
      if (r.target === 'cell') { const b = (r.payload as CellPayload).building; return `${buildingLabel(b)} · ${sd.settings.facility_no[b]} · ${sd.settings.facility_grade} · 책임자 ${sd.settings.manager}`; }
      return `${sd.settings.facility_grade} · 책임자 ${sd.settings.manager}`;
    }
    if (r.target === 'cell') { const n = sd.vials.filter((v) => v.lot_id === r.lot_id).length; return `승인하면 ${n} vial → ${n - (r.quantity || 0)} vial`; }
    const s = sd.stocks.find((x) => x.id === r.stock_id); return s ? `승인하면 ${s.quantity} vial → ${s.quantity - (r.quantity || 0)} vial` : '';
  };
  const okText = (r: StorageRequest) => (r.target === 'cell' ? (r.action === 'put_in' ? `빈 자리 ${r.quantity}곳 확인` : '보관 중인 자리 확인') : r.action === 'put_in' ? '필수 항목 입력됨' : '보관량 안에서 신청');
  const reqs = (xs: StorageRequest[]) => Array.from(new Set(xs.map((r) => name(r.requester_id)))).join(' · ');
  const emailFor = (xs: StorageRequest[]) => ({ event: 'storage' as const, preview: { groups: [], user_ids: Array.from(new Set(xs.map((r) => r.requester_id))) }, to: `신청자 ${reqs(xs)}` });

  const approve = (xs: StorageRequest[]) =>
    confirm({
      title: xs.length > 1 ? `선택한 ${xs.length}건을 한 번에 승인할까요?` : '이 신청을 승인할까요?',
      lines: xs.length > 1
        ? [...xs.map((r) => `${summary(r)} (${name(r.requester_id)})`), '승인하면 바로 기록과 보관 현황에 반영되고, 신청자들의 ‘내 신청’에 표시됩니다.']
        : [summary(xs[0]), `${xs[0].target === 'cell' ? '보관위치' : '보관장소'} ${where(xs[0])}`, `신청자 ${name(xs[0].requester_id)} · ${ts(xs[0].requested_at).slice(5)} 신청`, '승인하면 기록과 보관 현황에 바로 반영되고, 신청자의 ‘내 신청’에 표시됩니다.'],
      email: emailFor(xs),
      run: (r) => act('storage.approve', { ids: xs.map((x) => x.id), email: r.email }, `${xs.length}건 승인했습니다`).then(() => setSel(new Set())),
    });
  const reject = (xs: StorageRequest[]) =>
    confirm({
      title: xs.length > 1 ? `선택한 ${xs.length}건을 한 번에 반려할까요?` : '이 신청을 반려할까요?',
      lines: [...xs.map((r) => `${summary(r)} (${name(r.requester_id)})`), xs.length > 1 ? '잡혀 있던 자리나 수량이 풀리고, 신청자들의 ‘내 신청’에 같은 사유가 표시됩니다.' : '잡혀 있던 자리나 수량이 풀리고, 신청자의 ‘내 신청’에 사유가 표시됩니다.'],
      irreversible: true,
      reason: { label: xs.length > 1 ? '사유 · 고른 신청자 모두에게 그대로 보입니다' : '사유 · 신청자에게 그대로 보입니다', required: true, quick: 'storage', placeholder: '예: 보관위치를 81동 탱크로 바꿔 다시 신청해 주세요' },
      email: emailFor(xs),
      run: (r) => act('storage.reject', { ids: xs.map((x) => x.id), reason: r.reason, email: r.email }, `${xs.length}건 반려했습니다`).then(() => setSel(new Set())),
    });

  return (
    <>
      <div className="page-head">
        <div><h1>보관 신청 승인</h1><p>Cell과 E.coli stock의 Put in · Take out 신청을 확인해 승인하거나 반려합니다. 승인하면 바로 보관 현황에 반영되고, 기록에 승인자와 함께 남습니다.</p></div>
        <div className="card small col" style={{ padding: '10px 14px', gap: 2 }}><b>승인할 수 있는 사람</b><span>행정담당자 · 사이트 관리자</span><span className="muted">둘 중 한 사람이 처리하면 끝납니다</span></div>
      </div>
      <div className="row">
        {([['', '전체'], ['cell', 'Cell'], ['ecoli', 'E.coli stock']] as const).map(([k, l]) => <button key={k} className="pill" aria-pressed={target === k} onClick={() => setTarget(k)}>{l} <span className="n mono">{all.filter((r) => !k || r.target === k).length}</span></button>)}
        <select className="select sm" aria-label="구분" value={action} onChange={(e) => setAction(e.target.value)}><option value="">구분 전체</option><option value="put_in">Put in</option><option value="take_out">Take out</option></select>
        <input className="input" style={{ maxWidth: 380 }} placeholder="신청자 · 명칭" value={term} onChange={(e) => setTerm(e.target.value)} />
      </div>
      <section className="card clip">
        <div className="card-head"><div className="col" style={{ gap: 2 }}><h2>승인 대기 {rows.length}건{rows.length !== all.length ? ` (전체 ${all.length}건 중)` : ''}</h2><span className="small muted">Put in으로 고른 자리와 Take out으로 신청한 수량은 처리할 때까지 다른 신청에서 쓸 수 없게 잡혀 있습니다.</span></div></div>
        <div className="row" style={{ background: '#E7ECF7', borderTop: '1px solid #CDD6EE', borderBottom: '1px solid #CDD6EE', padding: '10px 24px' }}>
          <b style={{ color: '#001871' }}>{selected.length ? `${selected.length}건 선택` : '선택한 신청 없음'}</b>
          <span className="small muted">맨 위 체크 상자로 보이는 신청을 모두 고를 수 있습니다.</span>
          <div className="grow" />
          <button className="btn primary sm" disabled={!selected.length} onClick={() => approve(selected)}>선택 항목 일괄 승인</button>
          <button className="btn danger-outline sm" disabled={!selected.length} onClick={() => reject(selected)}>선택 항목 일괄 반려</button>
        </div>
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 1004 }}>
            <thead><tr>
              <th style={{ width: 40 }}><input type="checkbox" aria-label="보이는 신청 모두 고르기" style={{ width: 18, height: 18 }} checked={rows.length > 0 && selected.length === rows.length} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th>
              <th>신청</th><th>종류</th><th>명칭 · 정보</th><th>보관위치 · 수량</th><th>자동 확인</th><th className="right">처리</th>
            </tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} style={sel.has(r.id) ? { background: '#F7F9FD' } : undefined}>
                <td><input type="checkbox" aria-label={`${title(r)} 선택`} style={{ width: 18, height: 18 }} checked={sel.has(r.id)} onChange={() => setSel((x) => { const s = new Set(x); s.has(r.id) ? s.delete(r.id) : s.add(r.id); return s; })} /></td>
                <td><span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><span className="avatar" style={{ width: 22, height: 22, fontSize: 11 }}>{initial(name(r.requester_id))}</span><b>{name(r.requester_id)}</b></span><div className="mono small muted">{ts(r.requested_at).slice(5)}</div></td>
                <td className="col" style={{ gap: 4, display: 'table-cell' }}><Pill bg={r.target === 'cell' ? '#E7ECF7' : '#F3EEE3'} fg={r.target === 'cell' ? '#001871' : '#5C4425'} sm>{r.target === 'cell' ? 'Cell' : 'E.coli'}</Pill><br /><Pill {...KIND_PILL[r.action]} sm>{KIND_PILL[r.action].label}</Pill></td>
                <td style={{ maxWidth: 320 }}><b>{title(r).replace(/ · \d+ vial$/, '')}</b><div className="small muted">{info(r)}</div>{(r.payload as any)?.note && <div className="small">비고: {(r.payload as any).note}</div>}</td>
                <td><span className={r.target === 'cell' ? 'mono small' : 'small'}>{where(r)}</span><div><b style={{ color: '#001871' }}>{r.quantity} vial</b></div><div className="small muted">{autoLine(r)}</div></td>
                <td>{r.check ? <Pill bg="#FBE3E0" fg="#9E1F17" sm>{r.check}</Pill> : <Pill bg="#DDF1E5" fg="#145C36" sm>{okText(r)}</Pill>}</td>
                <td className="right nowrap"><button className="btn primary sm" disabled={!!r.check} onClick={() => approve([r])}>승인</button> <button className="btn danger-outline sm" onClick={() => reject([r])}>반려</button></td>
              </tr>
            ))}</tbody>
          </table>
          {q.data && !rows.length && (all.length ? <div className="empty"><b>조건에 맞는 신청이 없습니다</b>종류나 검색어를 바꿔 보세요.</div> : <div className="empty"><b>승인을 기다리는 신청이 없습니다</b>새 신청이 들어오면 메뉴의 대기 건수와 홈 알림에 표시됩니다.</div>)}
        </div>
      </section>
      <section className="card clip">
        <div className="card-head">
          <div className="col" style={{ gap: 2 }}><h2>처리한 신청 <span className="small" style={{ color: '#001871' }}>{periodLabel(period)} · {done.length}건</span></h2><span className="small muted">최근 처리한 순서입니다. 승인한 신청은 되돌릴 수 없고, 잘못 승인했으면 반대 신청으로 바로잡습니다.</span></div>
          <PeriodControl value={period} onChange={setPeriod} />
        </div>
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 960 }}>
            <thead><tr><th>신청</th><th>종류</th><th>명칭</th><th>보관위치 · 수량</th><th>결과</th></tr></thead>
            <tbody>{done.map((r) => (
              <tr key={r.id}>
                <td><b>{name(r.requester_id)}</b><div className="mono small muted">{ts(r.requested_at).slice(5)}</div></td>
                <td className="small">{r.target === 'cell' ? 'Cell' : 'E.coli'} {KIND_PILL[r.action].label}</td>
                <td className="bold">{title(r).replace(/ · \d+ vial$/, '')}</td>
                <td><span className={r.target === 'cell' ? 'mono small' : 'small'}>{where(r)}</span> · {r.quantity} vial</td>
                <td><Pill bg={r.status === 'approved' ? '#DDF1E5' : '#FBE3E0'} fg={r.status === 'approved' ? '#145C36' : '#9E1F17'} sm>{r.status === 'approved' ? '승인' : '반려'}</Pill> <span className="small muted">{name(r.decided_by)} · {ts(r.decided_at).slice(5)}</span>{r.reject_reason && <div className="small" style={{ color: '#9E1F17' }}>사유: {r.reject_reason}</div>}</td>
              </tr>
            ))}</tbody>
          </table>
          {!done.length && <div className="empty">이 기간에 처리한 신청이 없습니다. 기간을 바꾸거나 전체보기로 보세요.</div>}
        </div>
      </section>
      <p className="small muted" style={{ margin: 0 }}>새 신청이 들어오면 행정담당자와 사이트 관리자의 메뉴 대기 건수와 홈 알림에 표시되고, 처리 결과는 신청자의 ‘내 신청’에 표시됩니다. 이메일은 확인 창에서 ‘이메일도 보내기’를 고를 때만 보냅니다. 여러 건을 골라 한 번에 승인하거나 같은 사유로 반려할 수 있습니다.</p>
    </>
  );
}
