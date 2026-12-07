import type { ItemStatus, OrderItem, RefSource } from '../../../server/src/types';
import { SOURCE, STATUS, TEMP } from '../lib/format';

export function StatusChip({ status, small, label }: { status: ItemStatus; small?: boolean; label?: string }) {
  const s = STATUS[status];
  return (
    <span className={`chip${small ? ' sm' : ''}`} style={{ background: s.bg, color: s.fg }}>
      {s.dot && <span className="dot" style={{ background: s.dot }} />}
      {label || s.label}
    </span>
  );
}

/** 상태 칩: 수정 요청은 누구에게 가 있는지까지 */
export function ItemStatusChip({ it, small }: { it: OrderItem; small?: boolean }) {
  return <StatusChip status={it.status} small={small} />;
}

export function TempChip({ temp }: { temp: string }) {
  const t = TEMP[temp] || TEMP[''];
  return <span className="chip sm" style={{ background: t.bg, color: t.fg }}>{t.label}</span>;
}

export function SourceChip({ source }: { source: RefSource | '' }) {
  const s = SOURCE[(source || 'none') as RefSource];
  return <span className="chip sm" style={{ background: s.bg, color: s.fg }} title={s.note}>{s.label}</span>;
}

export function Kind({ kind, suffix }: { kind: 'common' | 'personal' | string; suffix?: string }) {
  return (
    <span className="nowrap">
      <span className={kind === 'common' ? 'kind-common' : 'kind-personal'}>{kind === 'common' ? '공용' : '개인'}</span>
      {suffix ? ` · ${suffix}` : ''}
    </span>
  );
}

export function Tag({ children, bg = '#F1EEE6', fg = '#5E5646' }: { children: React.ReactNode; bg?: string; fg?: string }) {
  return <span className="chip sm" style={{ background: bg, color: fg }}>{children}</span>;
}
