// 품목 상세: 진행 기록과 메모 스레드
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { Icon } from './Icons';
import { Kind, StatusChip, TempChip } from './Chips';
import { mmddhm, won } from '../lib/format';
import type { AuditLog, Comment, OrderItem } from '../../../server/src/types';

const ACTION: Record<string, string> = {
  submit: '승인 요청', resubmit: '수정 후 재요청', cancel: '요청 취소', approve: '승인', revise: '수정 요청', forward: '신청자에게 수정 요청',
  reject: '반려', head_edit: '동장 수량 조정', head_reject: '동장 반려', select_vendor: '업체 확정', admin_revise: '행정 반송(수정 요청)',
  admin_reject: '행정 반려', order: '주문 처리', receive: '입고 완료', receive_partial: '부분 수령', receive_undo: '수령 되돌리기', issue: '이슈 표시',
};

const Ctx = createContext<(id: string) => void>(() => {});
export const useItemDrawer = () => useContext(Ctx);

export function ItemDrawerProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState<string | null>(null);
  return (
    <Ctx.Provider value={setId}>
      {children}
      {id && <Drawer id={id} onClose={() => setId(null)} />}
    </Ctx.Provider>
  );
}

function Drawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { name, siteName, teamName } = useSession();
  const act = useAct();
  const [body, setBody] = useState('');
  const q = useQuery({ queryKey: ['thread', id], queryFn: () => api<{ item: OrderItem; comments: Comment[]; history: AuditLog[] }>('itemThread', { itemId: id }) });
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const it = q.data?.item;
  return (
    <>
      <div className="overlay" style={{ zIndex: 39, background: 'rgba(20,26,46,.25)' }} onMouseDown={onClose} />
      <aside className="drawer" role="dialog" aria-label="품목 상세">
        <div className="card-head">
          <h2 className="h2">품목 상세</h2>
          <button className="btn ghost sm" onClick={onClose} aria-label="닫기"><Icon name="x" /></button>
        </div>
        <div style={{ overflow: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {q.isLoading && <div className="muted">불러오는 중…</div>}
          {q.error && <div className="err">{(q.error as Error).message}</div>}
          {it && (
            <>
              <div className="col" style={{ gap: 6 }}>
                <div className="row"><StatusChip status={it.status} /><Kind kind={it.kind} suffix={it.kind === 'common' ? siteName(it.site_id) : teamName(it.team_id)} /><TempChip temp={it.storage_temp} /></div>
                <div style={{ fontSize: 18, fontWeight: 700 }}>{it.product_name}</div>
                <div className="muted small"><span className="mono">{it.cat_no || 'Cat# 없음'}</span> · {it.brand || 'Brand 없음'} · {it.size || '용량 없음'} · 수량 {it.quantity}{it.requested_quantity !== it.quantity ? ` (신청 ${it.requested_quantity})` : ''}</div>
                <div className="small">신청 {name(it.requester_id)} · 배송 {it.ship_label}</div>
                {it.vendor_name && <div className="small">업체 {it.vendor_name} · 단가 {won(it.unit_price)} · 금액 {won(it.amount)}</div>}
                {(it.exp_name || it.exp_purpose) && <div className="note">{it.exp_name && <>실험명: {it.exp_name}</>}{it.exp_name && it.exp_purpose && <br />}{it.exp_purpose && <>실험 목적: {it.exp_purpose}</>}</div>}
                {it.note && <div className="note">비고: {it.note}</div>}
              </div>
              <section className="col">
                <h3 style={{ margin: 0, fontSize: 15 }}>진행 기록</h3>
                {q.data!.history.length === 0 && <div className="muted small">아직 기록이 없습니다.</div>}
                {q.data!.history.map((h) => (
                  <div key={h.id} className="small" style={{ borderLeft: '3px solid #E2DDD0', paddingLeft: 10 }}>
                    <b>{ACTION[h.action] || h.action}</b> · {name(h.user_id) || '시스템'} · {mmddhm(h.at)}
                    {h.reason && <div className="muted">“{h.reason}”</div>}
                  </div>
                ))}
              </section>
              <section className="col">
                <h3 style={{ margin: 0, fontSize: 15 }}>메모</h3>
                {q.data!.comments.map((c) => (
                  <div key={c.id} className="note"><b>{name(c.user_id)}</b> · {mmddhm(c.created_at)}<div style={{ color: '#141A2E', whiteSpace: 'pre-wrap' }}>{c.body}</div></div>
                ))}
                <textarea className="textarea" placeholder="이 품목에 대한 메모 (신청자 · 승인자 · 행정담당자가 봅니다)" value={body} onChange={(e) => setBody(e.target.value)} />
                <div><button className="btn outline sm" disabled={!body.trim()} onClick={() => act('comments.add', { itemId: id, body }, '메모를 남겼습니다').then(() => setBody(''))}>메모 남기기</button></div>
              </section>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
