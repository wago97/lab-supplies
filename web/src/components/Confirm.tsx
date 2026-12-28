// 확인 창: 결정 버튼은 이 창만 연다. 실제 적용은 '확인'에서만.
// 처음 포커스는 취소 · Esc와 바깥 클릭은 아무것도 바꾸지 않고 닫기만 한다.
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { EmailEvent, ReasonScope } from '../../../server/src/types';
import { api } from '../api/client';
import { useSession } from '../lib/session';

export interface ConfirmResult { email: boolean; reason: string; mode: string; qty: number; date: string; check: boolean }

export interface ConfirmOpts {
  title: string;
  /** 대상과 결과 (품목 이름 · 건수 · 이동할 곳 …) */
  lines?: ReactNode[];
  body?: ReactNode;
  irreversible?: boolean;
  confirmLabel?: string;
  wide?: boolean;
  /** 이메일 선택: 이벤트(기본값) + 받는 사람 미리보기 */
  /** 이메일도 보내기 (기본 꺼짐): 받는 사람 미리보기 · 받는 사람 설명 */
  email?: { event: EmailEvent; preview: Record<string, unknown>; to?: string };
  /** 두 번째 선택 체크박스 (예: 행정담당자에게도 이메일) · 기본 꺼짐 */
  check?: { label: string; desc?: string };
  reason?: { label: string; required?: boolean; placeholder?: string; initial?: string; quick?: ReasonScope };
  modes?: { value: string; label: string; desc: string; danger?: boolean }[];
  qty?: { label: string; initial: number; min: number; max: number; after?: (n: number) => string };
  date?: { label: string; initial: string };
  footNote?: string;
  /** 붉은 안내 (예: 마지막 vial) */
  warn?: string;
  run: (r: ConfirmResult) => Promise<unknown>;
}

const Ctx = createContext<(o: ConfirmOpts) => void>(() => {});
export const useConfirm = () => useContext(Ctx);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOpts | null>(null);
  const open = useCallback((o: ConfirmOpts) => setOpts(o), []);
  return (
    <Ctx.Provider value={open}>
      {children}
      {opts && <ConfirmDialog key={opts.title + Date.now()} opts={opts} onClose={() => setOpts(null)} />}
    </Ctx.Provider>
  );
}

function ConfirmDialog({ opts, onClose }: { opts: ConfirmOpts; onClose: () => void }) {
  const { me } = useSession();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState(opts.modes?.[0]?.value || '');
  const [reason, setReason] = useState(opts.reason?.initial || '');
  const [qty, setQty] = useState(opts.qty?.initial ?? 0);
  const [date, setDate] = useState(opts.date?.initial || '');
  // 이메일은 고를 때만: 매번 꺼진 상태로 시작
  const [email, setEmail] = useState<boolean>(false);
  const [check, setCheck] = useState<boolean>(false);
  const [preview, setPreview] = useState<{ count: number; quota: number; emailCount?: number } | null>(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  useEffect(() => {
    if (!opts.email) return;
    api('emailPreview', opts.email.preview).then(setPreview).catch(() => setPreview({ count: 0, quota: 0 }));
  }, [opts.email]);

  const recipients = preview ? preview.emailCount ?? preview.count : 0;
  const quotaShort = !!preview && recipients > preview.quota;
  useEffect(() => {
    if (quotaShort) setEmail(false);
  }, [quotaShort]);

  const curMode = opts.modes?.find((m) => m.value === mode);
  const danger = opts.irreversible || curMode?.danger;
  const reasonMissing = !!opts.reason?.required && !reason.trim();
  const qtyBad = !!opts.qty && (qty < opts.qty.min || qty > opts.qty.max);

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await opts.run({ email: email && !quotaShort, reason: reason.trim(), mode, qty, date, check });
      onClose();
    } catch (e: any) {
      setError(e?.message || String(e));
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className={`dialog${opts.wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby="dlg-title">
        <h2 id="dlg-title">{opts.title}</h2>
        {opts.lines && opts.lines.length > 0 && (
          <div className="lines">
            {opts.lines.map((l, i) => <div key={i} className={i === 0 ? 't' : ''}>{l}</div>)}
          </div>
        )}
        {opts.body}
        {opts.modes && (
          <fieldset style={{ border: 0, margin: 0, padding: 0 }} className="col">
            <legend className="bold" style={{ fontSize: 14, marginBottom: 6 }}>처리 방식</legend>
            {opts.modes.map((m) => (
              <label key={m.value} className="check" style={{ alignItems: 'flex-start', border: `1px solid ${mode === m.value ? '#001871' : '#D5D0C3'}`, borderRadius: 10, padding: '10px 12px' }}>
                <input type="radio" name="mode" checked={mode === m.value} onChange={() => setMode(m.value)} />
                <span><b>{m.label}</b><br /><span className="small muted">{m.desc}</span></span>
              </label>
            ))}
          </fieldset>
        )}
        {opts.qty && (
          <div className="field">
            <span className="lbl">{opts.qty.label}</span>
            <div className="row">
              <button className="btn outline sm" type="button" onClick={() => setQty((q) => Math.max(opts.qty!.min, q - 1))} aria-label="하나 줄이기">−</button>
              <input className="input sm num" style={{ width: 90 }} type="number" value={qty} min={opts.qty.min} max={opts.qty.max} onChange={(e) => setQty(Number(e.target.value))} />
              <button className="btn outline sm" type="button" onClick={() => setQty((q) => Math.min(opts.qty!.max, q + 1))} aria-label="하나 늘리기">+</button>
              {opts.qty.after && <span className="muted small">{opts.qty.after(qty)}</span>}
            </div>
          </div>
        )}
        {opts.date && (
          <label className="field">
            <span className="lbl">{opts.date.label}</span>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        )}
        {opts.reason && (
          <div className="field">
            <label className="lbl" htmlFor="dlg-reason">{opts.reason.label}{opts.reason.required && <em> *</em>}</label>
            {opts.reason.quick && <QuickReasons scope={opts.reason.quick} value={reason} onChange={setReason} />}
            <textarea id="dlg-reason" className="textarea" value={reason} placeholder={opts.reason.placeholder} onChange={(e) => setReason(e.target.value)} style={{ minHeight: 72 }} />
          </div>
        )}
        {opts.email && (
          <label className="email-opt check" style={{ alignItems: 'flex-start' }}>
            <input type="checkbox" checked={email} disabled={quotaShort || !preview || recipients === 0} onChange={(e) => setEmail(e.target.checked)} />
            <span>
              <b>이메일도 보내기</b> <span className="muted small">받는 사람: {opts.email.to || (preview ? `${recipients}명` : '…')}</span>
              <br />
              <span className="small muted">
                {!preview ? '받는 사람을 확인하는 중…'
                  : recipients === 0 ? '이메일을 받을 사람이 없습니다. 사이트 안 알림(홈)에만 표시됩니다.'
                  : quotaShort ? `받는 사람 ${recipients}명 · 오늘 남은 한도 ${preview.quota}명이라 보낼 수 없습니다. 사이트 안 알림(홈)에는 표시됩니다.`
                  : email ? `확인을 누르면 이메일이 발송됩니다. (${recipients}명 · 오늘 남은 한도 ${preview.quota}명)`
                  : '체크하지 않으면 이메일은 보내지 않습니다. 사이트 안 알림(홈)에는 표시됩니다.'}
              </span>
            </span>
          </label>
        )}
        {opts.check && (
          <label className="email-opt check" style={{ alignItems: 'flex-start' }}>
            <input type="checkbox" checked={check} onChange={(e) => setCheck(e.target.checked)} />
            <span><b>{opts.check.label}</b>{opts.check.desc && <><br /><span className="small muted">{opts.check.desc}</span></>}</span>
          </label>
        )}
        {opts.warn && <div className="err" role="alert">{opts.warn}</div>}
        {danger && <div className="irrev">되돌릴 수 없습니다.</div>}
        {error && <div className="err" role="alert">{error}</div>}
        <div className="foot">{opts.footNote || '확인을 눌러야 적용됩니다. 취소하면 아무것도 바뀌지 않습니다.'}</div>
        <div className="acts">
          <button ref={cancelRef} className="btn ghost" onClick={onClose} disabled={busy}>취소</button>
          <button className={`btn ${danger ? 'danger' : 'primary'}`} onClick={confirm} disabled={busy || reasonMissing || qtyBad}>
            {busy ? '처리 중…' : opts.confirmLabel || '확인'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** 사유 빠른 문구: 누르면 사유 칸에 덧붙임 (같은 문구는 두 번 넣지 않음) */
export function QuickReasons({ scope, value, onChange }: { scope: ReasonScope; value: string; onChange: (v: string) => void }) {
  const { me } = useSession();
  const list = me.quickReasons.filter((r) => r.scope === scope);
  if (!list.length) return null;
  return (
    <span className="col" style={{ gap: 4 }}>
      <span className="pills" style={{ gap: 6 }}>
        {list.map((r) => (
          <button key={r.id} type="button" className="pill" style={{ minHeight: 30, fontSize: 13 }}
            onClick={(e) => { e.preventDefault(); if (!value.includes(r.label)) onChange(value.trim() ? `${value.trim()} ${r.label}` : r.label); }}>
            {r.label}
          </button>
        ))}
      </span>
      <span className="small muted">누르면 사유 칸에 들어갑니다. 이어서 고쳐 쓸 수 있습니다.</span>
    </span>
  );
}
