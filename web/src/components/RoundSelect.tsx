// 차수 고르기: 진행 중 · 최근 끝난 차수만 목록에, 그보다 오래된 차수는 '지난 차수 보관함'에서 연도 · 월별로 찾는다
import { useState } from 'react';
import type { Round } from '../../../server/src/types';
import { useSession } from '../lib/session';

const RECENT = 3;
const ARCHIVE = '__archive__';

export function RoundSelect({ value, onChange, className = 'select', style, label = '주문 차수', extra }: {
  value: string; onChange: (id: string) => void; className?: string; style?: React.CSSProperties; label?: string;
  /** 맨 위 · 맨 아래 고정 항목 (예: 전체 · 다음 차수(미정)) */
  extra?: { top?: { value: string; label: string }[]; bottom?: { value: string; label: string }[] };
}) {
  const { me } = useSession();
  const [open, setOpen] = useState(false);
  const byDate = me.rounds.slice().sort((a, b) => b.deadline_at.localeCompare(a.deadline_at));
  const live = byDate.filter((r) => r.status === 'open').reverse(); // 진행 중은 마감이 빠른 차수 먼저
  const ended = byDate.filter((r) => r.status !== 'open');
  const recent = ended.slice(0, RECENT);
  const old = ended.slice(RECENT);
  const cur = old.find((r) => r.id === value); // 보관함에서 고른 차수도 목록에 보이게
  return (
    <>
      <select className={className} style={style} aria-label={label} value={value} onChange={(e) => (e.target.value === ARCHIVE ? setOpen(true) : onChange(e.target.value))}>
        {extra?.top?.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
        {live.length > 0 && <optgroup label="진행 중">{live.map((r) => <option key={r.id} value={r.id}>{r.name} (진행 중)</option>)}</optgroup>}
        {recent.length > 0 && <optgroup label="최근 끝난 차수">{recent.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>}
        {cur && <optgroup label="지난 차수"><option value={cur.id}>{cur.name}</option></optgroup>}
        {extra?.bottom?.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
        {old.length > 0 && <option value={ARCHIVE}>📁 지난 차수 보관함… ({old.length})</option>}
      </select>
      {open && <Archive rounds={old} current={value} onPick={(id) => { setOpen(false); onChange(id); }} onClose={() => setOpen(false)} />}
    </>
  );
}

function Archive({ rounds, current, onPick, onClose }: { rounds: Round[]; current: string; onPick: (id: string) => void; onClose: () => void }) {
  const years = Array.from(new Set(rounds.map((r) => r.deadline_at.slice(0, 4))));
  const [year, setYear] = useState(years[0] || '');
  const inYear = rounds.filter((r) => r.deadline_at.startsWith(year));
  const months = Array.from(new Set(inYear.map((r) => r.deadline_at.slice(5, 7))));
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-label="지난 차수 보관함" style={{ maxWidth: 560 }}>
        <h2>지난 차수 보관함</h2>
        <p className="small muted" style={{ margin: '4px 0 12px' }}>끝난 지 오래된 차수입니다. 주문 기록은 모두 그대로 남아 있고, 고르면 그 차수를 엽니다.</p>
        {years.length > 1 && (
          <div className="seg" role="tablist" style={{ marginBottom: 12 }}>
            {years.map((y) => <button key={y} role="tab" aria-selected={y === year} onClick={() => setYear(y)}>{y}년</button>)}
          </div>
        )}
        <div className="col" style={{ gap: 10, maxHeight: '55vh', overflowY: 'auto' }}>
          {months.map((m) => (
            <div key={m}>
              <div className="small bold muted" style={{ marginBottom: 4 }}>{Number(m)}월 마감</div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {inYear.filter((r) => r.deadline_at.slice(5, 7) === m).map((r) => (
                  <button key={r.id} className={`btn sm ${r.id === current ? 'primary' : 'outline'}`} onClick={() => onPick(r.id)}>{r.name}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="acts"><button className="btn ghost" onClick={onClose}>닫기</button></div>
      </div>
    </div>
  );
}
