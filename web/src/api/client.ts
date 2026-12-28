// API 호출. VITE_API_MODE=mock이면 브라우저 안에서 같은 서버 코드를 돌린다(구글 설정 없이 시험용).
import type { ApiResponse } from '../../../server/src/router';

export const MOCK = import.meta.env.VITE_API_MODE === 'mock';
const API_URL = import.meta.env.VITE_API_URL as string | undefined;
// 테스트 페이지(/test/)와 실제 사이트는 같은 주소(github.io)를 써서 저장소가 겹치므로 로그인 키를 나눈다
const TOKEN_KEY = MOCK ? 'ls_test_token' : 'ls_token';

export class ApiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

export const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
export const setToken = (t: string) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

let onUnauthorized: () => void = () => {};
/** 저장 응답에 실려 온 새 me를 세션에 넣는 곳 */
let onMe: (me: any) => void = () => {};
export const setMeHandler = (fn: (me: any) => void) => (onMe = fn);
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn);

async function send(body: unknown): Promise<ApiResponse> {
  if (MOCK) {
    const { mockHandle } = await import('./mock');
    await new Promise((r) => setTimeout(r, 120));
    // 실제 서버처럼 응답을 새로 만든 값으로 넘긴다 (메모리 DB 객체를 그대로 넘기면 화면이 바뀐 것을 알아채지 못함)
    return JSON.parse(JSON.stringify(mockHandle(JSON.parse(JSON.stringify(body)))));
  }
  if (!API_URL) throw new ApiError('config', 'VITE_API_URL이 설정되지 않았습니다. SETUP.md를 확인하세요.');
  let res: Response;
  try {
    // text/plain으로 보내면 브라우저가 사전 요청(preflight)을 하지 않아 Apps Script와 바로 통신된다
    res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' });
  } catch {
    throw new ApiError('network', '서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요.');
  }
  if (!res.ok) throw new ApiError('network', `서버 응답 오류 (${res.status})`);
  return res.json();
}

export async function api<T = any>(action: string, params?: unknown, opts?: { withMe?: boolean }): Promise<T> {
  const r = await send({ action, token: getToken(), params, ...(opts?.withMe ? { withMe: true } : {}) });
  if (!r.ok) {
    if (r.error.code === 'unauthorized') {
      setToken('');
      onUnauthorized();
    }
    throw new ApiError(r.error.code, r.error.message);
  }
  if (r.me) onMe(r.me);
  return r.data as T;
}
