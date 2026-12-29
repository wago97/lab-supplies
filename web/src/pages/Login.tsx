import { useEffect, useRef, useState } from 'react';
import { api, MOCK } from '../api/client';
import type { MeResponse } from '../../../server/src/types';

declare global {
  interface Window { google?: any }
}

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

export function Login({ onLogin, error }: { onLogin: (token: string, me: MeResponse) => void; error?: string }) {
  const [err, setErr] = useState(error || '');
  const [unregistered, setUnregistered] = useState(false);
  const [busy, setBusy] = useState(false);
  const btnRef = useRef<HTMLDivElement>(null);

  const doLogin = async (params: any) => {
    setBusy(true);
    setErr('');
    try {
      const r = await api<{ token: string; me: MeResponse }>('login', params);
      onLogin(r.token, r.me);
    } catch (e: any) {
      if (e.code === 'unregistered') setUnregistered(true);
      else setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (MOCK) return;
    if (!CLIENT_ID) {
      setErr('VITE_GOOGLE_CLIENT_ID가 설정되지 않았습니다. SETUP.md를 확인하세요.');
      return;
    }
    const init = () => {
      window.google.accounts.id.initialize({ client_id: CLIENT_ID, callback: (r: any) => doLogin({ idToken: r.credential }) });
      if (btnRef.current) window.google.accounts.id.renderButton(btnRef.current, { theme: 'outline', size: 'large', text: 'signin_with', locale: 'ko', width: 280 });
    };
    if (window.google?.accounts) return init();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = init;
    s.onerror = () => setErr('구글 로그인 스크립트를 불러오지 못했습니다.');
    document.head.appendChild(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="login-wrap">
      <div className="card pad" style={{ width: '100%', maxWidth: 440, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="row" style={{ gap: 12 }}>
          <img src="./logo.svg" alt="" width={44} height={44} style={{ borderRadius: 10, border: '1px solid #E2DDD0' }} />
          <div className="col" style={{ gap: 0 }}>
            <span className="cap">서울대학교 분자병리학실험실</span>
            <span style={{ fontSize: 22, fontWeight: 700 }}>물품 관리{MOCK ? ' · 테스트 페이지' : ''}</span>
          </div>
        </div>
        {unregistered ? (
          <div className="col" style={{ gap: 12 }}>
            <div className="err" role="alert">등록되지 않은 이메일입니다. 행정담당자에게 등록을 요청하세요.</div>
            <button className="btn outline" onClick={() => { setUnregistered(false); window.google?.accounts.id.disableAutoSelect?.(); }}>다른 계정으로 로그인</button>
          </div>
        ) : (
          <>
            {!MOCK && <p className="muted" style={{ margin: 0 }}>연구실에 등록된 구글 계정으로 로그인하세요.</p>}
            {MOCK ? <MockPicker onPick={(id) => doLogin({ devUserId: id })} /> : <div ref={btnRef} style={{ minHeight: 44 }} />}
            {busy && <div className="muted small">확인하는 중…</div>}
            {err && <div className="err" role="alert">{err}</div>}
            {MOCK
              ? <a className="small" href="../">← 실제 사이트로 가기</a>
              : <a className="small muted" href="./test/">처음이면 테스트 페이지에서 먼저 써 보기 →</a>}
          </>
        )}
      </div>
    </div>
  );
}

function MockPicker({ onPick }: { onPick: (id: string) => void }) {
  const [users, setUsers] = useState<{ id: string; name: string; roles: string[]; team_id?: string }[]>([]);
  useEffect(() => {
    import('../api/mock').then((m) => setUsers(m.mockUsers()));
  }, []);
  const ROLE_HINT: Record<string, string> = {
    u_hong: '일반사용자 · CGT', u_kim: 'CGT 팀장 · 에이비온 동장', u_lee: '에이비온 공용물품 관리자', u_park: 'LBx 팀장 · 20동 공용물품 관리자',
    u_jung: '일반사용자 · LBx', u_yoon: '일반사용자 · CGT', u_officer: '행정담당자',
    u_oh: '팀원 · New modality + Others', u_ryu: 'Immunocytokine + immunomodulation 팀장', u_lsm: 'New modality + Others 팀장', u_cho: 'Discovery + Multispecific 팀장',
    u_m6: '팀원 · Immunocytokine + immunomodulation', u_m2: '팀원 · Discovery + Multispecific',
  };
  return (
    <div className="col">
      <div className="warn">
        <b>테스트 페이지입니다.</b> 구글 로그인 대신 아래에서 사람을 골라 그 사람처럼 써 봅니다. 여기서 한 일은 실제 사이트 · 구글 시트에 반영되지 않고 이 브라우저에만 저장되며, 이메일도 나가지 않습니다.
      </div>
      <details className="small" style={{ background: '#F7F9FD', border: '1px solid #DCE3F2', borderRadius: 10, padding: '8px 12px' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>이 순서로 해 보세요 (주문 한 바퀴)</summary>
        <ol style={{ margin: '8px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>
          <li><b>홍길동</b>(일반사용자): 주문 요청 → 품목 담기 → 승인 요청</li>
          <li><b>김철수</b>(CGT 팀장): 승인함 → 수량 고쳐 승인 또는 수정 요청</li>
          <li><b>강영임</b>(행정담당자): 최종 주문장 → 견적 넣기 → 업체 확정 → ‘견적 확인 요청’ → (승인자 확인 뒤) 주문 처리</li>
          <li><b>이윤주</b>(에이비온 공용물품 관리자): 입고 → 물품 수령 → 재고에서 −, 거의 떨어짐, 주문 담기</li>
          <li><b>홍길동</b>: 홈에서 진행 상황 · 알림 확인, Cell 보관 · E.coli stock 신청</li>
          <li><b>이동수</b>(사이트 관리자): 보관 신청 승인, 설정 · 사용자 · 역할</li>
        </ol>
        <div style={{ marginTop: 8, fontWeight: 600 }}>팀장 모의 테스트 (팀원 → 팀장 → 행정)</div>
        <ol style={{ margin: '4px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>
          <li><b>팀원</b>(김하늘 · 오민지 · 박지훈): 재고 확인 → 주문 요청 → 품목명에 몇 글자 적어 예전 주문에서 고르기 → 담기 → 승인 요청. 팀 이번 달 금액 · 예산이 함께 보입니다.</li>
          <li><b>팀장</b>(류수진 · 이상무 · 조성훈): 알림 또는 승인함 → 승인 · 수량 조정 · 수정 요청 · 반려</li>
          <li><b>강영임</b>(행정): 최종 주문장 → 견적 넣기(또는 견적서 엑셀) → ‘견적 확인 요청’ → 팀장: 승인함 ‘견적 확인’에서 승인 · 수량 조정 · 반려 → 강영임: 확인 받은 품목 주문 처리 · 발주 리스트</li>
          <li><b>팀원</b>: 홈에서 진행 상황 · 알림 확인 → 공용물품 관리자가 입고하면 재고 확인</li>
        </ol>
        <div className="muted" style={{ marginTop: 6 }}>위쪽 노란 띠의 ‘다른 사용자로 바꾸기’로 사람을 바꾸고, ‘시험 데이터 처음으로’로 언제든 처음 상태로 돌아갈 수 있습니다.</div>
      </details>
      {(() => {
        // 모의 테스트 사람을 팀별로 먼저 보여 주고, 나머지 시험용 사용자는 아래에
        const MOCK_ORDER = ['u_ryu', 'u_m6', 'u_lsm', 'u_oh', 'u_cho', 'u_m2', 'u_officer'];
        const btn = (u: (typeof users)[number]) => (
          <button key={u.id} className="btn outline" style={{ justifyContent: 'space-between' }} onClick={() => onPick(u.id)}>
            <span>{u.name}</span>
            <span className="small muted">{ROLE_HINT[u.id] || (u.roles.includes('site_admin') ? '사이트 관리자' : '')}</span>
          </button>
        );
        const main = MOCK_ORDER.map((id) => users.find((u) => u.id === id)).filter((u): u is (typeof users)[number] => !!u);
        const admin = users.filter((u) => u.roles.includes('site_admin'));
        const rest = users.filter((u) => !MOCK_ORDER.includes(u.id) && !u.roles.includes('site_admin'));
        return (<>
          {main.length > 0 && <div className="small bold" style={{ color: '#001871', marginTop: 4 }}>팀장 모의 테스트</div>}
          {main.map(btn)}
          {admin.map(btn)}
          {rest.length > 0 && <div className="small bold muted" style={{ marginTop: 8 }}>그 밖의 시험용 사용자 (CGT · LBx · 공용물품 관리자 등)</div>}
          {rest.map(btn)}
        </>);
      })()}
      <button className="link-btn small" style={{ alignSelf: 'flex-start' }} onClick={() => import('../api/mock').then((m) => { m.resetMock(); location.reload(); })}>시험 데이터 처음으로 되돌리기</button>
    </div>
  );
}
