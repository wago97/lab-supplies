import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct } from '../lib/session';
import type { InboxRow } from '../../../server/src/types';
import { InboxLine } from './Home';

export function Inbox() {
  const act = useAct();
  const q = useQuery({ queryKey: ['inbox'], queryFn: () => api<{ items: InboxRow[]; unread: number }>('inbox') });
  return (
    <>
      <div className="page-head">
        <div><h1>알림</h1><p>주문 상태가 바뀌면 여기에 항상 남습니다. 이메일은 보낸 사람이 ‘이메일로도 알리기’를 고른 경우에만 갑니다.</p></div>
        <button className="btn outline" disabled={!q.data?.unread} onClick={() => act('inbox.markRead', {}, '모두 읽음으로 표시했습니다')}>모두 읽음</button>
      </div>
      <section className="card pad">
        {q.data?.items.map((r) => <InboxLine key={r.id} r={r} />)}
        {q.data && q.data.items.length === 0 && <div className="empty"><b>알림이 없습니다</b></div>}
      </section>
    </>
  );
}
