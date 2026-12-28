// 승인함: 승인 대리 지정 · 선택 항목 일괄 승인 창
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from './Confirm';
import { Icon } from './Icons';
import { mmdd, sum, todayKst, won } from '../lib/format';
import type { ApprovalDelegate, OrderItem } from '../../../server/src/types';
import { teamLeads } from '../../../server/src/types';

const md = (d: string) => mmdd(d);

/** 내 승인 대리: 지정 중이면 안내와 해제, 아니면 지정 버튼과 입력 칸 */
export function DelegationBox({ approverId }: { approverId?: string }) {
  const { me, name } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const owner = approverId || me.user.id;
  const q = useQuery({ queryKey: ['delegates'], queryFn: () => api<{ delegates: ApprovalDelegate[] }>('delegates') });
  const mine = (q.data?.delegates || []).filter((d) => d.approver_id === owner);
  const asDelegate = (q.data?.delegates || []).filter((d) => d.delegate_id === me.user.id && d.starts_on <= todayKst());
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ delegate_id: '', starts_on: todayKst(), ends_on: todayKst(), note: '' });
  const bad = f.ends_on < f.starts_on;
  const roleText = (uid: string) => {
    const t = me.teams.filter((x) => teamLeads(x).includes(uid)).map((x) => `${x.name} 팀장`);
    const m = me.sites.filter((x) => x.manager_user_id === uid).map((x) => `${x.name} 공용물품 관리자`);
    const h = me.sites.filter((x) => x.head_user_id === uid).map((x) => `${x.name} 동장`);
    return [...t, ...m, ...h].join(' · ');
  };
  const myScope = roleText(owner);
  if (!myScope) return null;
  const save = () =>
    confirm({
      title: '승인 대리를 지정할까요?',
      lines: [
        `${name(f.delegate_id)}${roleText(f.delegate_id) ? `(${roleText(f.delegate_id)})` : ''} 님이 ${md(f.starts_on)} – ${md(f.ends_on)} 동안 내 승인함을 대신 처리합니다.`,
        `대상: ${myScope}${f.note ? ` · 사유: ${f.note}` : ''}`,
        '기간이 끝나면 자동으로 풀립니다. 그 전에도 언제든 해제할 수 있습니다.',
        '대리로 처리한 건은 기록에 ‘대리 승인’으로 남습니다.',
      ],
      email: { event: 'delegate', preview: { groups: [], user_ids: [f.delegate_id] }, to: `대리인 ${name(f.delegate_id)}` },
      run: (r) => act('delegate.save', { ...f, approver_id: owner, email: r.email }, '승인 대리를 지정했습니다').then(() => setOpen(false)),
    });
  const revoke = (d: ApprovalDelegate) =>
    confirm({
      title: '승인 대리를 해제할까요?',
      lines: [`${name(d.delegate_id)} 님의 대리 승인 권한이 지금 바로 사라집니다.`, '이미 대리로 처리한 건은 그대로 남습니다.'],
      irreversible: true,
      run: () => act('delegate.revoke', { id: d.id }, '승인 대리를 해제했습니다'),
    });
  return (
    <div className="col" style={{ gap: 10 }}>
      {asDelegate.map((d) => (
        <div key={d.id} className="note" style={{ background: '#F4F6FC', border: '1px solid #B4C0E0', color: '#141A2E' }}>
          <b style={{ color: '#001871' }}>대리 승인 중 · {md(d.starts_on)} – {md(d.ends_on)}</b> — {name(d.approver_id)}({roleText(d.approver_id)}) 님의 승인함을 대신 처리할 수 있습니다. 위의 ‘보는 범위’에서 ‘대리 · {name(d.approver_id)}’를 고르세요.
        </div>
      ))}
      {mine.map((d) => (
        <div key={d.id} className="row" style={{ background: '#FDF9EF', border: '1px solid #C9B48A', borderRadius: 12, padding: '12px 16px', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
          <Icon name="user" />
          <div className="grow">
            <b style={{ color: '#5C4425' }}>{d.starts_on <= todayKst() ? '승인 대리 지정 중' : '승인 대리 예정'} · {md(d.starts_on)} – {md(d.ends_on)}</b>
            <div className="small" style={{ color: '#3F3626' }}>
              {name(d.delegate_id)}{roleText(d.delegate_id) ? `(${roleText(d.delegate_id)})` : ''} 님이 이 기간에 내 승인함({myScope} 범위)을 대신 처리할 수 있습니다. 나도 그대로 승인할 수 있고, 대리로 처리한 건은 기록에 ‘대리 승인’으로 남습니다.{d.note ? ` · ${d.note}` : ''}
            </div>
          </div>
          <button className="btn outline sm" onClick={() => revoke(d)}>대리 해제</button>
        </div>
      ))}
      {!mine.length && !open && (
        <div><button className="btn beige sm" onClick={() => setOpen(true)}><Icon name="user" />승인 대리 지정</button></div>
      )}
      {open && (
        <section className="card pad col" style={{ gap: 12, borderColor: '#C9B48A', borderRadius: 14 }}>
          <h3>승인 대리 지정</h3>
          <span className="small muted">자리를 비우는 동안 내 승인함을 대신 처리할 사람을 정합니다. 대상: {myScope}. 기간이 끝나면 자동으로 풀리고, 나도 그대로 승인할 수 있습니다.</span>
          <div className="form-grid">
            <label className="field"><span className="lbl">대리인 <em>*</em></span>
              <select className="select" value={f.delegate_id} onChange={(e) => setF({ ...f, delegate_id: e.target.value })}>
                <option value="">고르기</option>
                {me.directory.filter((u) => u.id !== owner && !u.off).map((u) => <option key={u.id} value={u.id}>{u.name}{roleText(u.id) ? ` · ${roleText(u.id)}` : ''}</option>)}
              </select></label>
            <label className="field"><span className="lbl">시작하는 날 <em>*</em></span><input className="input" type="date" value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} /></label>
            <label className="field"><span className="lbl">끝나는 날 <em>*</em></span><input className="input" type="date" value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} /></label>
            <label className="field"><span className="lbl">사유 (선택)</span><input className="input" placeholder="예: 학회 출장" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
          </div>
          <div className="row between">
            <span className="small" style={{ color: bad ? '#9E1F17' : '#4A5063' }}>
              {!f.delegate_id ? '대리인을 골라 주세요. 등록된 구성원이면 누구나 지정할 수 있습니다.' : bad ? '끝나는 날이 시작하는 날보다 빠릅니다.' : '대리인은 다시 다른 사람에게 넘길 수 없습니다. 지정 사실은 대리인의 홈 알림에 표시됩니다.'}
            </span>
            <span className="row"><button className="btn ghost sm" onClick={() => setOpen(false)}>닫기</button><button className="btn primary sm" disabled={!f.delegate_id || bad} onClick={save}>대리 지정</button></span>
          </div>
        </section>
      )}
    </div>
  );
}

/** 선택 항목 일괄 승인 창: 고른 품목을 다시 확인하고 체크를 꺼서 뺀다 */
export function PickApprove({ items, amount, effQty, name, selfId, onClose, onApprove }: {
  items: OrderItem[]; amount: (it: OrderItem) => number | null; effQty: (it: OrderItem) => number; name: (id: string) => string; selfId: string;
  onClose: () => void; onApprove: (xs: OrderItem[], email: boolean, review?: boolean, officer?: boolean) => Promise<unknown>;
}) {
  const [on, setOn] = useState<Set<string>>(new Set(items.map((i) => i.id)));
  const [email, setEmail] = useState(false);
  const [review, setReview] = useState(false);
  const [officer, setOfficer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [preview, setPreview] = useState<{ count: number; quota: number } | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const chosen = items.filter((i) => on.has(i.id));
  const unknown = chosen.filter((i) => amount(i) === null).length;
  const requesters = Array.from(new Set(chosen.map((i) => name(i.requester_id))));
  useEffect(() => { cancelRef.current?.focus(); const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose, busy]);
  useEffect(() => { if (chosen.length) api('emailPreview', { event: 'approve', ids: chosen.map((i) => i.id) }).then(setPreview).catch(() => {}); }, [on]); // eslint-disable-line
  const quotaShort = !!preview && preview.count > preview.quota;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="dialog wide" role="dialog" aria-modal="true" aria-labelledby="pick-t" style={{ maxWidth: 640 }}>
        <h2 id="pick-t">선택 항목 일괄 승인</h2>
        <span className="small muted">표에서 고른 {items.length}건입니다. 체크를 끄면 그 품목은 이번 승인에서 빠지고 승인 대기로 남습니다.</span>
        <div style={{ border: '1px solid #E2DDD0', borderRadius: 12, overflow: 'hidden' }}>
          <div className="row between small" style={{ background: '#FAF8F3', padding: '8px 14px', color: '#5E6273', fontWeight: 600 }}><span>승인할 품목</span><span>예상 금액</span></div>
          <div style={{ maxHeight: 360, overflow: 'auto' }}>
            {items.map((it) => {
              const c = on.has(it.id);
              return (
                <label key={it.id} className="row" style={{ padding: '10px 14px', borderTop: '1px solid #ECE8DE', flexWrap: 'nowrap', minHeight: 44, cursor: 'pointer', background: c ? '#fff' : '#FAF8F3', color: c ? undefined : '#5E6273' }}>
                  <input type="checkbox" checked={c} style={{ width: 18, height: 18 }} onChange={() => setOn((s) => { const n = new Set(s); n.has(it.id) ? n.delete(it.id) : n.add(it.id); return n; })} />
                  <span className="grow col" style={{ gap: 0 }}><b style={{ fontWeight: 600 }}>{it.product_name}</b>
                    <span className="small muted">신청 {name(it.requester_id)}{it.requester_id === selfId ? ' (본인 신청)' : ''} · 수량 {effQty(it)}</span></span>
                  <span className="mono">{amount(it) === null ? '금액 미정' : won(amount(it))}</span>
                </label>
              );
            })}
          </div>
        </div>
        <div className="row between" style={{ background: '#F7F5EF', borderRadius: 10, padding: '10px 14px' }}>
          <span>고른 {items.length}건 중 <b>{chosen.length}건</b> 승인</span>
          <b className="mono">예상 합계 {won(sum(chosen.map(amount)))}{unknown ? ` · 금액 미정 ${unknown}건 제외` : ''}</b>
        </div>
        <label className="email-opt check" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} />
          <span><b>견적 받은 뒤 내가 다시 확인</b><br /><span className="small muted">행정이 견적을 받으면 내 승인함 ‘견적 확인’에 올라옵니다. 견적가를 보고 승인 · 수량 조정 · 반려한 뒤에 주문됩니다.</span></span>
        </label>
        <label className="email-opt check" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" checked={email && !quotaShort} disabled={!chosen.length || quotaShort} onChange={(e) => setEmail(e.target.checked)} />
          <span><b>이메일도 보내기</b> <span className="small muted">받는 사람: 신청자 {requesters.join(' · ')}</span><br />
            <span className="small muted">{quotaShort ? `오늘 남은 이메일 한도(${preview!.quota}명)가 부족합니다.` : email ? '승인을 누르면 이메일이 발송됩니다.' : '체크하지 않으면 이메일은 보내지 않습니다. 사이트 안 알림(홈)에는 표시됩니다.'}</span></span>
        </label>
        <label className="email-opt check" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" checked={officer} disabled={!chosen.length} onChange={(e) => setOfficer(e.target.checked)} />
          <span><b>행정담당자에게 이메일로도 견적 요청 보내기</b><br /><span className="small muted">승인한 품목이 행정담당자 홈 알림에는 늘 올라갑니다. 체크하면 같은 내용을 행정담당자 메일로 한 통에 모아 보냅니다.</span></span>
        </label>
        {err && <div className="err" role="alert">{err}</div>}
        <div className="foot">승인을 눌러야 적용됩니다. 승인하면 최종 주문장으로 넘어가고, 승인자로 내 이름이 기록됩니다. 취소하면 아무것도 바뀌지 않습니다.</div>
        <div className="acts">
          <button ref={cancelRef} className="btn ghost" onClick={onClose} disabled={busy}>취소</button>
          <button className="btn primary" disabled={!chosen.length || busy} onClick={async () => { setBusy(true); setErr(''); try { await onApprove(chosen, email && !quotaShort, review, officer); } catch (e: any) { setErr(e.message); setBusy(false); } }}>
            {busy ? '처리 중…' : `${chosen.length}건 승인`}
          </button>
        </div>
      </div>
    </div>
  );
}
