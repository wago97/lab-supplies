import { useEffect, useState } from 'react';
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { pastCatalogQuery } from '../lib/pastCatalog';
import { api, MOCK } from '../api/client';
import { roleLabel, useAct, useSession } from '../lib/session';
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

export type Todo = {
  revise: number; reviseReason: string; cart: number; roundDeadline: string; storageRejected: { cell: number; ecoli: number };
  approvals: number; approvalsPending: number; approvalsBounced: number; approvalsQuote?: number; approvalsOldest: string; approvalsVia: number;
  receiving: number; receivingDelayed: number; inventoryNeed: number; inventoryNeedOnOrder: number;
  finalQueue: number; finalNoQuote: number; storageApprovals: number; storageApprovalsCell: number; delayedAll: number;
  prevRound: { id: string; name: string } | null;
};
/** 홈 '할 일'과 메뉴 배지가 같은 숫자를 쓴다 */
export const useTodo = () => useQuery({ queryKey: ['todo'], queryFn: () => api<Todo>('todo'), refetchInterval: 120_000 });

function GlobalSearch() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const go = () => q.trim().length >= 2 && nav(`/search?q=${encodeURIComponent(q.trim())}`);
  return (
    <div className="gs-wrap" role="search">
      <form className="gs" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <Icon name="search" size={16} />
        <input type="search" aria-label="통합 검색어" placeholder="통합 검색 — 품목명 · Cat# · 세포 · plasmid" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit">검색</button>
      </form>
    </div>
  );
}

export function AppShell() {
  const { me, logout, teamName } = useSession();
  const cur = useCurrentRound();
  const inbox = useQuery({ queryKey: ['inbox'], queryFn: () => api<{ unread: number }>('inbox'), refetchInterval: 120_000 });
  const todo = useTodo().data;
  // 품목명 자동완성 목록을 미리 받아 둔다 (주문 요청에서 바로 찾도록)
  const qc = useQueryClient();
  useEffect(() => { void qc.prefetchQuery(pastCatalogQuery()); }, [qc]);
  const s = me.scope;
  const admin = isAdminish(s);
  const approver = hasApproval(s);
  const Item = ({ to, icon, label, badge, outline, title }: { to: string; icon: string; label: string; badge?: number; outline?: boolean; title?: string }) => (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
      <Icon name={icon} />
      <span>{label}</span>
      {!!badge && <span className={`badge${outline ? ' outline' : ''}`} title={title} aria-label={`${title || ''} ${badge}건`}>{badge}</span>}
    </NavLink>
  );
  return (
    <div style={{ minHeight: '100vh' }}>
      <header className="hdr">
        <Link to="/" className="brand">
          <img src="./logo.svg" alt="" />
          <span className="stack"><span className="t1">서울대학교 분자병리학실험실</span><span className="t2">물품 관리</span></span>
        </Link>
        <GlobalSearch />
        {MOCK && <span className="round-chip" style={{ borderColor: '#E6B5AF', color: '#FBE3E0' }}>시험 모드</span>}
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
      {MOCK && (
        <div className="row" style={{ background: '#FFF4DF', borderBottom: '1px solid #F0D7A6', color: '#5C3A00', padding: '8px 24px', gap: 12, fontSize: 14 }}>
          <b>테스트 페이지</b>
          <span>지금 <b>{me.user.name}</b>({roleLabel(me) || '일반사용자'})(으)로 써 보는 중입니다. 여기서 한 일은 실제 사이트 · 구글 시트에 반영되지 않고 이 브라우저에만 저장됩니다. 이메일도 나가지 않습니다.</span>
          <div className="grow" />
          <button className="btn outline sm" onClick={logout}>다른 사용자로 바꾸기</button>
          <button className="btn ghost sm" onClick={() => { if (confirm('시험 데이터를 처음 상태로 되돌릴까요? 지금까지 테스트한 내용이 지워집니다.')) import('../api/mock').then((m) => { m.resetMock(); logout(); location.reload(); }); }}>시험 데이터 처음으로</button>
        </div>
      )}
      <div className="layout">
        <nav className="nav" aria-label="주 메뉴">
          <div className="sec">주문 · 재고</div>
          <Item to="/" icon="home" label="홈" />
          <Item to="/inventory" icon="box" label="재고" title="주문하기 전에 재고부터 확인하세요" />
          <Item to="/order" icon="plus" label="주문 요청" badge={todo?.cart} outline title="담아 둔 품목 수" />
          <Item to="/inbox" icon="inbox" label="알림" badge={inbox.data?.unread} title="읽지 않음" />
          {!approver && !admin && (me.scope.workSiteId ? <Item to="/receiving" icon="truck" label="입고" badge={todo?.receiving} title="내 동으로 온 물품 수령 처리 · 내가 신청한 물품 입고 현황" /> : <Item to="/receiving" icon="truck" label="입고 현황" title="내가 신청한 물품의 주문 · 입고 현황" />)}
          <div className="sec">보관 관리</div>
          <Item to="/cell" icon="cell" label="Cell 보관" />
          <Item to="/ecoli" icon="ecoli" label="E.coli stock" />
          {admin && <Item to="/storage-approve" icon="check" label="보관 신청 승인" badge={todo?.storageApprovals} title="처리할 건수" />}
          {approver && (
            <>
              <div className="sec">승인 · 입고</div>
              <Item to="/approvals" icon="check" label="승인함" badge={todo?.approvals} title="처리할 건수" />
              {!admin && <Item to="/receiving" icon="truck" label="입고" badge={todo?.receiving} title="처리할 건수" />}
            </>
          )}
          {admin && (
            <>
              <div className="sec">주문 처리</div>
              <Item to="/final" icon="list" label="최종 주문장" badge={todo?.finalQueue} title="처리할 건수" />
              <Item to="/receiving" icon="truck" label="입고" badge={todo?.receiving} title="처리할 건수" />
              <Item to="/notify" icon="bell" label="알림 보내기" />
              <div className="sec">관리</div>
              <Item to="/settings" icon="gear" label="설정" />
            </>
          )}
          <p className="help">역할에 따라 메뉴가 달라집니다. 승인함은 팀장 · 공용물품 관리자 · 동장, 입고(수령 처리)는 그 동 사람 누구나, 최종 주문장 · 알림 보내기 · 보관 신청 승인은 행정담당자와 사이트 관리자에게 보입니다.</p>
          <p className="help mono" style={{ marginTop: 4 }}>버전 {__BUILD__}</p>
          <ServerVersion v={me.server_version} />
        </nav>
        <main className="main">
          <NameBanner />
          <Outlet />
        </main>
      </div>
    </div>
  );
}

/** 서버(Apps Script) 버전: 최신 Code.js와 같으면 ✓, 다르면 갱신 안내 (테스트 페이지에서는 숨김) */
function ServerVersion({ v }: { v?: string }) {
  if (import.meta.env.VITE_API_MODE === 'mock' || v === '__GAS_VERSION__' || !__GAS_LATEST__) return null;
  if (!v) return <p className="help mono" style={{ marginTop: 2, color: '#B42318', fontWeight: 700 }} title="예전 Code.gs에는 서버 버전이 없습니다. 새 Code.js를 붙여넣고 '새 버전'으로 배포하세요.">서버 버전 없음 — Code.gs 갱신 필요 (최신 {__GAS_LATEST__})</p>;
  const ok = v === __GAS_LATEST__;
  return (
    <p className="help mono" style={{ marginTop: 2, color: ok ? undefined : '#B42318', fontWeight: ok ? undefined : 700 }}
      title={ok ? 'Apps Script(Code.gs)가 최신입니다' : `Apps Script(Code.gs)가 최신이 아닙니다. 최신 ${__GAS_LATEST__} · 지금 ${v}. 새 Code.js를 붙여넣고 '새 버전'으로 배포하세요.`}>
      서버 {v} {ok ? '✓ 최신' : `· 최신 ${__GAS_LATEST__}과 다름 — Code.gs 갱신 필요`}
    </p>
  );
}

/** 처음 설정 때 만들어진 관리자 계정은 이름이 '사이트 관리자'로 되어 있다: 실제 이름을 적게 한다 (신고 · 승인 기록에 이 이름이 남음) */
function NameBanner() {
  const { me } = useSession();
  const act = useAct();
  const [v, setV] = useState('');
  if (me.user.name !== '사이트 관리자' || !isAdminish(me.scope)) return null;
  return (
    <form className="warn row" style={{ gap: 10, flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); if (v.trim()) void act('user.save', { ...me.user, name: v.trim() }, `이름을 ${v.trim()}(으)로 바꿨습니다`); }}>
      <span><b>내 이름이 ‘사이트 관리자’로 되어 있습니다.</b> 재고 신고 · 승인 · 처리 기록에 이 이름이 그대로 남아 누가 했는지 헷갈립니다. 실제 이름을 적어 주세요.</span>
      <input className="input sm" style={{ width: 160 }} aria-label="내 이름" placeholder="예: 홍길동" value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn primary sm" disabled={!v.trim()}>저장</button>
    </form>
  );
}
