// 보관 관리 공통: 데이터, 기간별 보기, 내 신청, 박스 지도
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from './Confirm';
import type { CellLog, CellLot, CellPayload, CellVial, EcoliLog, EcoliPayload, EcoliStock, StorageRequest, StorageSettings, StorageTank } from '../../../server/src/types';
import { capacity, gridCols, placeLines, rangeText, slotKey, SlotState } from '../../../server/src/domain/storage';
import { unpack } from '../../../server/src/domain/pack';

export type StorageData = {
  settings: StorageSettings; tanks: StorageTank[]; lots: CellLot[]; vials: CellVial[]; pending: StorageRequest[]; mine: StorageRequest[];
  stocks: EcoliStock[]; cellLogs: CellLog[]; ecoliLogs: EcoliLog[]; enrollment: Record<string, string>; canApprove: boolean;
};
export const useStorage = () => useQuery({
  queryKey: ['storage'],
  queryFn: async () => {
    // 서버는 큰 목록을 { c, r } 형태로 보낸다 → 원래 모양으로 풀기
    const raw = await api<any>('storageData');
    return { ...raw, lots: unpack(raw.lots), vials: unpack(raw.vials), stocks: unpack(raw.stocks),
      // 이관 줄은 기록에 보이지 않게 (서버가 옛 버전이어도)
      cellLogs: unpack<CellLog>(raw.cellLogs).filter((l) => l.request_id !== 'migrated'),
      ecoliLogs: unpack<EcoliLog>(raw.ecoliLogs).filter((l) => l.action !== 'migrated'),
    } as StorageData;
  },
});

export const KIND_PILL = {
  put_in: { label: 'Put in', bg: '#DDF1E5', fg: '#145C36' },
  take_out: { label: 'Take out', bg: '#F6E4F1', fg: '#82206B' },
  migrated: { label: '이관', bg: '#F1EEE6', fg: '#5E5646' },
};
export const REQ_STATUS = {
  pending: { label: '승인 대기', bg: '#FFF1D6', fg: '#7A4D00' },
  approved: { label: '승인', bg: '#DDF1E5', fg: '#145C36' },
  rejected: { label: '반려', bg: '#FBE3E0', fg: '#9E1F17' },
  canceled: { label: '신청 취소', bg: '#F1EEE6', fg: '#5E5646' },
};
export function Pill({ bg, fg, children, sm }: { bg: string; fg: string; children: React.ReactNode; sm?: boolean }) {
  return <span className={`chip${sm ? ' sm' : ''}`} style={{ background: bg, color: fg }}>{children}</span>;
}
export const ts = (iso: string) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : '');

/** 기간별 보기: 전체보기 · 연별 · 월별 + ‹ › */
export type Period = { mode: 'all' | 'year' | 'month'; y: number; m: number };
export function usePeriod() {
  const now = new Date(Date.now() + 9 * 3600_000);
  return useState<Period>({ mode: 'all', y: now.getUTCFullYear(), m: now.getUTCMonth() + 1 });
}
export const inPeriod = (p: Period, iso: string) =>
  p.mode === 'all' || (iso.slice(0, 4) === String(p.y) && (p.mode === 'year' || iso.slice(5, 7) === String(p.m).padStart(2, '0')));
export const periodLabel = (p: Period) => (p.mode === 'all' ? '전체 기간' : p.mode === 'year' ? `${p.y}년` : `${p.y}년 ${p.m}월`);
export function PeriodControl({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const now = new Date(Date.now() + 9 * 3600_000);
  const cy = now.getUTCFullYear(), cm = now.getUTCMonth() + 1;
  const atEnd = value.mode === 'year' ? value.y >= cy : value.y > cy || (value.y === cy && value.m >= cm);
  const step = (d: number) => {
    if (value.mode === 'year') onChange({ ...value, y: value.y + d });
    else { let m = value.m + d, y = value.y; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } onChange({ ...value, y, m }); }
  };
  return (
    <span className="row" style={{ gap: 8 }}>
      <span className="seg" style={{ background: '#EAE6DC' }}>
        {([['all', '전체보기'], ['year', '연별'], ['month', '월별']] as const).map(([k, l]) => <button key={k} aria-selected={value.mode === k} onClick={() => onChange({ ...value, mode: k })}>{l}</button>)}
      </span>
      {value.mode !== 'all' && (
        <span className="row" style={{ gap: 4 }}>
          <button className="btn outline sm" style={{ width: 36, padding: 0 }} aria-label={value.mode === 'year' ? '이전 해' : '이전 달'} onClick={() => step(-1)}>‹</button>
          <span className="bold" style={{ minWidth: 104, textAlign: 'center' }}>{periodLabel(value)}</span>
          <button className="btn outline sm" style={{ width: 36, padding: 0 }} aria-label={value.mode === 'year' ? '다음 해' : '다음 달'} disabled={atEnd} onClick={() => step(1)}>›</button>
        </span>
      )}
    </span>
  );
}

/** 신청 한 줄 설명 */
export function requestTitle(r: StorageRequest, d: StorageData) {
  if (r.target === 'cell') {
    const lot = r.action === 'put_in' ? (r.payload as CellPayload) : d.lots.find((l) => l.id === r.lot_id);
    return `${lot?.name || ''} ${lot?.passage || ''} · ${r.quantity} vial`;
  }
  const s = r.action === 'put_in' ? (r.payload as EcoliPayload) : d.stocks.find((x) => x.id === r.stock_id);
  return `${s?.name || '(꺼낸 stock)'} · ${r.quantity} vial`;
}
export function requestWhere(r: StorageRequest, d: StorageData, siteName: (id: string) => string) {
  if (r.target === 'cell') return placeLines(r.places, d.tanks).map((l) => l.label).join(' / ');
  const s = r.action === 'put_in' ? (r.payload as EcoliPayload) : d.stocks.find((x) => x.id === r.stock_id);
  return s ? `${siteName(s.site_id)} · ${s.place_detail || '세부 위치 없음'}` : '';
}

/** 내 신청 (기간별 보기 · 신청 취소) */
export function MyRequests({ target, d }: { target: 'cell' | 'ecoli'; d: StorageData }) {
  const { name, siteName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const [period, setPeriod] = usePeriod();
  const rows = d.mine.filter((r) => r.target === target && inPeriod(period, r.requested_at));
  const cancel = (r: StorageRequest) =>
    confirm({
      title: '신청을 취소할까요?',
      lines: [`${KIND_PILL[r.action].label} · ${requestTitle(r, d)}`, requestWhere(r, d, siteName), r.target === 'cell' ? (r.action === 'put_in' ? '예약해 둔 자리가 풀립니다.' : '이 vial을 다시 고를 수 있게 됩니다.') : '승인 대기 목록에서 빠집니다.'],
      run: () => act('storage.cancel', { id: r.id }, '신청을 취소했습니다'),
    });
  return (
    <section className="card clip">
      <div className="card-head" style={{ background: '#FAF8F3' }}>
        <div className="col" style={{ gap: 2 }}>
          <h2>내 신청 <span className="small" style={{ color: '#001871' }}>{periodLabel(period)} · {rows.length}건</span></h2>
          <span className="small muted">승인 대기 중인 신청은 취소할 수 있습니다. 반려된 신청은 사유를 확인하고 다시 신청하세요.</span>
        </div>
        <PeriodControl value={period} onChange={setPeriod} />
      </div>
      {rows.map((r) => (
        <div key={r.id} className="row" style={{ padding: '12px 24px', borderTop: '1px solid #ECE8DE', flexWrap: 'nowrap', alignItems: 'flex-start', background: r.status === 'pending' ? undefined : '#FAF8F3' }}>
          <span className="mono small" style={{ width: 124, flex: 'none' }}>{ts(r.requested_at)}</span>
          <Pill {...KIND_PILL[r.action]} sm>{KIND_PILL[r.action].label}</Pill>
          <div className="grow col" style={{ gap: 2, minWidth: 0 }}>
            <b>{requestTitle(r, d)}</b>
            <span className="mono small muted">{requestWhere(r, d, siteName)}</span>
            <span className="small" style={{ color: r.status === 'rejected' ? '#9E1F17' : '#4A5063' }}>
              {r.status === 'pending' ? (r.action === 'put_in' ? (target === 'cell' ? '고른 자리는 승인될 때까지 예약되어 있습니다' : '승인되면 보관 현황에 들어갑니다') : '승인될 때까지 이 vial은 다른 신청에서 고를 수 없습니다')
                : r.status === 'approved' ? `${name(r.decided_by)} 승인 · ${ts(r.decided_at).slice(5)} · ${target === 'cell' ? '기록에 반영됨' : '보관 현황에 반영됨'}`
                : r.status === 'rejected' ? `반려 사유: ${r.reject_reason} (${name(r.decided_by)} · ${ts(r.decided_at).slice(5)})` : '신청을 취소했습니다'}
            </span>
          </div>
          <Pill {...REQ_STATUS[r.status]} sm>{REQ_STATUS[r.status].label}</Pill>
          {r.status === 'pending' && <button className="btn ghost sm" onClick={() => cancel(r)}>신청 취소</button>}
        </div>
      ))}
      {!rows.length && <div className="empty">{d.mine.some((r) => r.target === target) ? '이 기간에 낸 신청이 없습니다. 기간을 바꾸거나 전체보기로 보세요.' : '아직 낸 신청이 없습니다.'}</div>}
    </section>
  );
}

/** 박스 · Cane 그림 */
export function BoxGrid({ tank, rack, box, occ, cellStyle, onClick, title }: {
  tank: StorageTank; rack: number; box: number; occ: Map<string, SlotState>;
  cellStyle: (pos: number, s: SlotState | undefined) => { bg: string; fg: string; border: string; disabled?: boolean; title?: string };
  onClick?: (pos: number) => void; title?: React.ReactNode;
}) {
  const cap = capacity(tank, rack, box);
  const cols = gridCols(tank, rack, box);
  const cells = useMemo(() => Array.from({ length: cap }, (_, i) => i + 1), [cap]);
  return (
    <div className="col" style={{ gap: 8 }}>
      {title}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 36px)`, gap: 4 }}>
        {cells.map((p) => {
          const s = occ.get(slotKey(tank.id, rack, box, p));
          const st = cellStyle(p, s);
          return (
            <button key={p} type="button" disabled={st.disabled || !onClick} title={st.title || `${p}`} onClick={() => onClick?.(p)}
              style={{ width: 36, height: 36, borderRadius: 6, background: st.bg, color: st.fg, border: st.border, fontFamily: 'var(--mono)', fontSize: 11, padding: 0, cursor: st.disabled || !onClick ? 'default' : 'pointer' }}>
              {p}
            </button>
          );
        })}
      </div>
    </div>
  );
}
export const Swatch = ({ bg, border, label }: { bg: string; border: string; label: string }) => (
  <span className="row small" style={{ gap: 6 }}><span style={{ width: 16, height: 16, borderRadius: 4, background: bg, border }} />{label}</span>
);
export { rangeText };
