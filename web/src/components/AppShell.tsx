import { NavLink, Outlet, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, MOCK } from '../api/client';
import { roleLabel, useSession } from '../lib/session';
import { Icon } from './Icons';
import { currentRound, dday } from '../../../server/src/domain/rounds';
import { dateKo, initial } from '../lib/format';
import { isAdminish, hasApproval } from '../../../server/src/domain/scope';

export function useCurrentRound() {
  const { me } = useSession();
  const now = new Date();
  const cur = currentRound(me.rounds, now);
  return cur ? { round: cur, d: dday(cur.deadline_at, now) } : null;
}

export function AppShell() {
  const { me, logout, teamName } = useSession();
  const cur = useCurrentRound();
  const inbox = useQuery({ queryKey: ['inbox'], queryFn: () => api('inbox'), refetchInterval: 120_000 });
  const s = me.scope;
  const admin = isAdminish(s);
  const approver = hasApproval(s);
  const Item = ({ to, icon, label, badge }: { to: string; icon: string; label: string; badge?: number }) => (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
      <Icon name={icon} />
      <span>{label}</span>
      {!!badge && <span className="badge" aria-label={`읽지 않음 ${badge}건`}>{badge}</span>}
    </NavLink>
  );
  return (
    <div style={{ minHeight: '100vh' }}>
      <header className="hdr">
        <Link to="/" className="brand">
          <img src="./logo.svg" alt="" />
          <span className="stack"><span className="t1">서울대학교 분자병리학실험실</span><span className="t2">물품 관리</span></span>
        </Link>
        <div className="grow" />
        {MOCK && <span className="round-chip" style={{ borderColor: '#E6B5AF', color: '#FBE3E0' }}>시험 모드 (mock)</span>}
        {cur ? (
          <span className="round-chip"><b>{cur.round.name}</b>마감 {dateKo(cur.round.deadline_at)} · {cur.d === 0 ? '오늘 마감' : `D-${cur.d}`}</span>
        ) : (
          <span className="round-chip">열린 주문 차수 없음</span>
        )}
        <span className="row" style={{ gap: 10 }}>
          <span className="avatar">{initial(me.user.name)}</span>
          <span className="stack who">
            <span className="n">{me.user.name}</span>
            <span className="r">{roleLabel(me)}{me.user.team_id ? ` · ${teamName(me.user.team_id)}` : ''}</span>
          </span>
          <button className="hdr-btn" onClick={logout}>로그아웃</button>
        </span>
      </header>
      <div className="layout">
        <nav className="nav" aria-label="주 메뉴">
          <div className="sec">주문 · 재고</div>
          <Item to="/" icon="home" label="홈" />
          <Item to="/order" icon="plus" label="주문 요청" />
          <Item to="/inventory" icon="box" label="재고" />
          <Item to="/inbox" icon="inbox" label="알림" badge={inbox.data?.unread} />
          <div className="sec">보관 관리</div>
          <span className="muted small" style={{ padding: '0 12px', minHeight: 32, display: 'flex', alignItems: 'center' }}>Cell 보관 · E.coli stock (2단계 예정)</span>
          {(approver || admin) && <div className="sec">승인 · 입고</div>}
          {approver && <Item to="/approvals" icon="check" label="승인함" />}
          {(approver || admin) && <Item to="/receiving" icon="truck" label="입고" />}
          {admin && (
            <>
              <div className="sec">주문 처리</div>
              <Item to="/final" icon="list" label="최종 주문장" />
              <Item to="/notify" icon="bell" label="알림 보내기" />
              <div className="sec">관리</div>
              <Item to="/settings" icon="gear" label="설정" />
            </>
          )}
        </nav>
        <main className="main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
