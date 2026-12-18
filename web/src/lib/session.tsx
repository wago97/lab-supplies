import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { MeResponse } from '../../../server/src/types';
import { api, getToken, setMeHandler, setToken, setUnauthorizedHandler } from '../api/client';
import { useToast } from '../components/Toast';

interface Session {
  me: MeResponse;
  refreshMe: () => Promise<void>;
  logout: () => void;
  /** 이름 찾기 */
  name: (id: string) => string;
  siteName: (id: string) => string;
  teamName: (id: string) => string;
}

const Ctx = createContext<Session | null>(null);
export const useSession = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('세션 없음');
  return s;
};

type State = { phase: 'loading' } | { phase: 'out'; error?: string } | { phase: 'in'; me: MeResponse };

export function SessionGate({ login, children }: { login: (onLogin: (token: string, me: MeResponse) => void, error?: string) => ReactNode; children: ReactNode }) {
  const [st, setSt] = useState<State>(getToken() ? { phase: 'loading' } : { phase: 'out' });
  const qc = useQueryClient();

  useEffect(() => {
    setUnauthorizedHandler(() => setSt({ phase: 'out', error: '로그인이 만료되었습니다. 다시 로그인하세요.' }));
    setMeHandler((me: MeResponse) => setSt((cur) => (cur.phase === 'in' ? { phase: 'in', me } : cur)));
    if (getToken())
      api<MeResponse>('me')
        .then((me) => setSt({ phase: 'in', me }))
        .catch((e) => setSt({ phase: 'out', error: e.code === 'unauthorized' ? undefined : e.message }));
  }, []);

  const refreshMe = useCallback(async () => {
    const me = await api<MeResponse>('me');
    setSt({ phase: 'in', me });
  }, []);
  const logout = useCallback(() => {
    api('logout').catch(() => {});
    setToken('');
    qc.clear();
    setSt({ phase: 'out' });
  }, [qc]);

  const value = useMemo<Session | null>(() => {
    if (st.phase !== 'in') return null;
    const me = st.me;
    const users = new Map(me.directory.map((u) => [u.id, u.name]));
    const sites = new Map(me.sites.map((s) => [s.id, s.name]));
    const teams = new Map(me.teams.map((t) => [t.id, t.name]));
    return {
      me, refreshMe, logout,
      name: (id) => (id ? users.get(id) || '(알 수 없음)' : ''),
      siteName: (id) => sites.get(id) || '',
      teamName: (id) => teams.get(id) || '',
    };
  }, [st, refreshMe, logout]);

  if (st.phase === 'loading') return <div className="login-wrap muted">불러오는 중…</div>;
  if (st.phase === 'out')
    return <>{login((token, me) => { setToken(token); setSt({ phase: 'in', me }); }, st.error)}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** 서버 작업 실행 → 안내 → 목록은 뒤에서 새로고침 */
const ME_ACTIONS = /^((team|site|place|round|option|settings|user|vendor|delegate|reason|budgets)\.|inventory\.importList$)/;
export function useAct() {
  const qc = useQueryClient();
  const toast = useToast();
  const session = useContext(Ctx);
  return useCallback(
    async <T = any,>(action: string, params: unknown, done?: string | ((r: T) => string)): Promise<T> => {
      try {
        // 설정(팀 · 사이트 등)을 바꾸면 새 me를 같은 응답으로 받는다 (따로 다시 불러오지 않음)
        const r = await api<T>(action, params, { withMe: ME_ACTIONS.test(action) });
        // 목록 새로고침은 기다리지 않는다: 확인 창은 저장이 끝나면 바로 닫히고, 화면은 뒤에서 갱신된다
        void qc.invalidateQueries();
        const extra = (r as any)?.emailed ? ` · 이메일 ${(r as any).emailed}명` : '';
        if (done) toast((typeof done === 'function' ? done(r) : done) + extra);
        return r;
      } catch (e: any) {
        toast(e.message || String(e), true);
        throw e;
      }
    },
    [qc, toast, session],
  );
}

/** 역할 이름 (머리글 표시용) */
export function roleLabel(me: MeResponse): string {
  const s = me.scope;
  const out: string[] = [];
  if (s.siteAdmin) out.push('사이트 관리자');
  if (s.adminOfficer) out.push('행정담당자');
  if (s.leadTeamIds.length) out.push('팀장');
  if (s.managerSiteIds.length) out.push('공용물품 관리자');
  if (s.headSiteIds.length) out.push('동장');
  return out.length ? out.join(' · ') : '일반사용자';
}
