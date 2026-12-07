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
            <span style={{ fontSize: 22, fontWeight: 700 }}>물품 관리</span>
          </div>
        </div>
        {unregistered ? (
          <div className="col" style={{ gap: 12 }}>
            <div className="err" role="alert">등록되지 않은 이메일입니다. 행정담당자에게 등록을 요청하세요.</div>
            <button className="btn outline" onClick={() => { setUnregistered(false); window.google?.accounts.id.disableAutoSelect?.(); }}>다른 계정으로 로그인</button>
          </div>
        ) : (
          <>
            <p className="muted" style={{ margin: 0 }}>연구실에 등록된 구글 계정으로 로그인하세요.</p>
            {MOCK ? <MockPicker onPick={(id) => doLogin({ devUserId: id })} /> : <div ref={btnRef} style={{ minHeight: 44 }} />}
            {busy && <div className="muted small">확인하는 중…</div>}
            {err && <div className="err" role="alert">{err}</div>}
          </>
        )}
      </div>
    </div>
  );
}

function MockPicker({ onPick }: { onPick: (id: string) => void }) {
  const [users, setUsers] = useState<{ id: string; name: string; roles: string[] }[]>([]);
  useEffect(() => {
    import('../api/mock').then((m) => setUsers(m.mockUsers()));
  }, []);
  const ROLE_HINT: Record<string, string> = {
    u_hong: '일반사용자 · CGT', u_kim: 'CGT 팀장 · 에이비온 동장', u_lee: '에이비온 공용물품 관리자', u_park: 'LBx 팀장 · 20동 공용물품 관리자',
    u_jung: '일반사용자 · LBx', u_yoon: '일반사용자 · CGT', u_officer: '행정담당자',
  };
  return (
    <div className="col">
      <div className="warn">시험 모드입니다. 구글 로그인 대신 사용자를 골라 들어갑니다. 데이터는 이 브라우저에만 저장됩니다.</div>
      {users.map((u) => (
        <button key={u.id} className="btn outline" style={{ justifyContent: 'space-between' }} onClick={() => onPick(u.id)}>
          <span>{u.name}</span>
          <span className="small muted">{ROLE_HINT[u.id] || (u.roles.includes('site_admin') ? '사이트 관리자 · 행정담당자' : '')}</span>
        </button>
      ))}
      <button className="link-btn small" style={{ alignSelf: 'flex-start' }} onClick={() => import('../api/mock').then((m) => { m.resetMock(); location.reload(); })}>시험 데이터 처음으로 되돌리기</button>
    </div>
  );
}
