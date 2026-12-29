// 요청 하나를 처리: 세션 확인 → 권한 계산 → 처리기 (쓰기는 잠금 안에서)
import type { Db } from './db';
import { SERVER_VERSION } from './version';
import type { Ctx, Mailer, OcrFn } from './ctx';
import type { MeResponse, User } from './types';
import { AppError, kstIso, randomToken } from './util';
import { computeScope } from './domain/scope';
import { getSettings } from './handlers/common';
import { emailQuota } from './domain/notify';
import { isAdminish } from './domain/scope';
import * as orders from './handlers/orders';
import * as approvals from './handlers/approvals';
import * as finalOrder from './handlers/finalOrder';
import * as receiving from './handlers/receiving';
import * as inventory from './handlers/inventory';
import * as notify from './handlers/notify';
import * as settings from './handlers/settings';
import * as extras from './handlers/extras';
import * as storage from './handlers/storage';

export interface SessionStore {
  get(token: string): string | null;
  put(token: string, userId: string): void;
  remove(token: string): void;
}

export interface Env {
  db: Db;
  mailer: Mailer;
  sessions: SessionStore;
  /** 구글 ID 토큰 → 확인된 이메일 (실패하면 null) */
  verifyIdToken(idToken: string): string | null;
  now(): Date;
  appUrl: string;
  ocr?: OcrFn;
  /** mock 모드에서만: 사용자 id로 바로 로그인 */
  allowDevLogin?: boolean;
}

/** withMe: 저장 뒤 새 bootstrap(me)을 같은 응답에 실어 보낸다 (설정 저장 뒤 왕복 한 번 줄이기) */
export interface ApiRequest { action: string; token?: string; params?: any; withMe?: boolean }
export type ApiResponse = { ok: true; data: unknown; me?: MeResponse } | { ok: false; error: { code: string; message: string } };

type Handler = (ctx: Ctx, p: any) => unknown;
const R = (fn: Handler) => ({ fn, write: false });
const W = (fn: Handler) => ({ fn, write: true });

export const ROUTES: Record<string, { fn: Handler; write: boolean }> = {
  me: R((ctx) => bootstrap(ctx)),
  myItems: R(orders.myItems),
  pastLookup: R(orders.pastLookup),
  pastCatalog: R(orders.pastCatalog),
  pastList: R(orders.pastList),
  frequentList: R(orders.frequentList),
  'past.update': W(orders.pastUpdate),
  'past.remove': W(orders.pastRemove),
  pastCount: R(orders.pastCount),
  'past.import': W(orders.pastImport),
  'cart.add': W(orders.cartAdd),
  'cart.update': W(orders.cartUpdate),
  'cart.remove': W(orders.cartRemove),
  'cart.clear': W(orders.cartClear),
  'order.submit': W(orders.submit),
  'order.cancel': W(orders.cancel),
  'order.resubmit': W(orders.resubmit),
  approvalsList: R(approvals.list),
  'approval.approve': W(approvals.approve),
  'approval.revise': W(approvals.revise),
  'approval.reject': W(approvals.reject),
  'approval.quoteApprove': W(approvals.quoteApprove),
  'approval.quoteReject': W(approvals.quoteReject),
  'head.edit': W(approvals.headEdit),
  'head.reject': W(approvals.headReject),
  finalOrder: R(finalOrder.get),
  'final.setColumn': W(finalOrder.setColumn),
  'final.setQuote': W(finalOrder.setQuote),
  'final.select': W(finalOrder.select),
  'final.confirm': W(finalOrder.confirm),
  'final.return': W(finalOrder.returnItems),
  'final.order': W(finalOrder.order),
  'final.requestReview': W(finalOrder.requestReview),
  'final.cancelReview': W(finalOrder.cancelReview),
  'final.assignNumbers': W(finalOrder.assignNumbers),
  'final.clearColumn': W(finalOrder.clearColumn),
  'final.importQuotes': W(finalOrder.importQuotes),
  roundSummary: R(extras.roundSummary),
  receivingList: R(receiving.list),
  'receive.full': W(receiving.full),
  'receive.lines': W(receiving.lines),
  'receive.ocr': W(receiving.ocr),
  'ocr.label': W(receiving.ocrLabel),
  'receive.setExpected': W(receiving.setExpected),
  'receive.partial': W(receiving.partial),
  'receive.undo': W(receiving.undo),
  'receive.issue': W(receiving.issue),
  'receive.setPlace': W(receiving.setPlace),
  inventory: R(inventory.list),
  'inventory.use': W(inventory.use),
  'inventory.low': W(inventory.flagLow),
  'inventory.remain': W(inventory.setRemaining),
  'inventory.plus': W(inventory.plusOne),
  'inventory.import': W(inventory.importStock),
  'inventory.importList': W(inventory.importList),
  'inventory.undoUse': W(inventory.undoUse),
  'inventory.adjust': W(inventory.adjust),
  'inventory.fillInfo': W(inventory.fillInfo),
  'inventory.create': W(inventory.create),
  'inventory.setMin': W(inventory.setMin),
  'inventory.audit': W(inventory.stockAudit),
  todo: R(extras.todo),
  teamMonth: R(extras.teamMonth),
  teamMonthItems: R(extras.teamMonthItems),
  search: R(extras.search),
  delegates: R(extras.delegateList),
  'delegate.save': W(extras.delegateSave),
  'delegate.revoke': W(extras.delegateRevoke),
  'reason.save': W(extras.reasonSave),
  'reason.remove': W(extras.reasonRemove),
  'export.log': W(extras.logExport),
  vendors: R(settings.vendorList),
  storageData: R(storage.data),
  storageApprovals: R(storage.approvalsList),
  'storage.request': W(storage.request),
  'storage.cancel': W(storage.cancel),
  'storage.approve': W(storage.approve),
  'storage.reject': W(storage.reject),
  'storage.settings': W(storage.saveSettings),
  'tank.save': W(storage.tankSave),
  'storage.importCells': W(storage.importCells),
  'storage.importEcoli': W(storage.importEcoli),
  emailPreview: R(notify.preview),
  'notify.send': W(notify.send),
  notifyHistory: R(notify.history),
  inbox: R(notify.inbox),
  'inbox.markRead': W(notify.markRead),
  itemThread: R(notify.itemThread),
  'comments.add': W(notify.addComment),
  adminUsers: R(settings.adminUsers),
  'team.save': W(settings.teamSave),
  'team.merge': W(settings.teamMerge),
  'budgets.save': W(settings.budgetsSave),
  'site.save': W(settings.siteSave),
  'place.save': W(settings.placeSave),
  'place.remove': W(settings.placeRemove),
  'round.save': W(settings.roundSave),
  'vendor.save': W(settings.vendorSave),
  'vendor.remove': W(settings.vendorRemove),
  'option.save': W(settings.optionSave),
  'option.remove': W(settings.optionRemove),
  'settings.save': W(settings.settingsSave),
  'user.save': W(settings.userSave),
  'user.bulk': W(settings.userBulk),
  'user.roles': W(settings.userRoles),
  'user.remove': W(settings.userRemove),
};

export function bootstrap(ctx: Ctx): MeResponse {
  const admin = isAdminish(ctx.scope);
  const byOrder = <T extends { sort_order: number }>(xs: T[]) => xs.slice().sort((a, b) => a.sort_order - b.sort_order);
  return {
    server_version: SERVER_VERSION,
    user: ctx.user,
    scope: ctx.scope,
    settings: getSettings(ctx),
    teams: byOrder(ctx.db.all('teams')),
    sites: byOrder(ctx.db.all('sites')),
    places: byOrder(ctx.db.all('storage_places')),
    rounds: ctx.db.all('order_rounds').slice().sort((a, b) => a.deadline_at.localeCompare(b.deadline_at)),
    options: byOrder(ctx.db.all('options')),
    directory: ctx.db.all('users').map((u) => ({
      id: u.id, name: u.name, team_id: u.team_id, work_site_id: u.work_site_id, ...(admin ? { email: u.email } : {}), ...(u.active ? {} : { off: true }),
    })),
    emailQuota: emailQuota(ctx),
    quickReasons: ctx.db.all('quick_reasons').filter((r) => r.active).sort((a, b) => a.sort_order - b.sort_order),
    delegations: ctx.db.all('approval_delegates').filter((d) => !d.revoked_at && (admin || d.approver_id === ctx.user.id || d.delegate_id === ctx.user.id)),
  };
}

function makeCtx(env: Env, user: User): Ctx {
  return { db: env.db, mailer: env.mailer, ocr: env.ocr, now: env.now(), user, scope: computeScope(env.db, user, env.now()), appUrl: env.appUrl };
}

function findActiveUser(env: Env, by: { id?: string; email?: string }): User | undefined {
  return env.db.all('users').find((u) => u.active && (by.id ? u.id === by.id : u.email.toLowerCase() === by.email));
}

function login(env: Env, p: any) {
  let user: User | undefined;
  if (p?.devUserId && env.allowDevLogin) user = findActiveUser(env, { id: String(p.devUserId) });
  else {
    const email = p?.idToken ? env.verifyIdToken(String(p.idToken)) : null;
    if (!email) throw new AppError('auth_failed', '구글 로그인을 확인하지 못했습니다. 다시 시도하세요.');
    user = findActiveUser(env, { email: email.toLowerCase() });
    if (!user) throw new AppError('unregistered', '등록되지 않은 이메일입니다. 행정담당자에게 등록을 요청하세요.');
  }
  if (!user) throw new AppError('unregistered', '등록되지 않은 사용자입니다.');
  const token = randomToken();
  env.sessions.put(token, user.id);
  const uid = user.id;
  env.db.transact(() => env.db.update('users', uid, { last_login_at: kstIso(env.now()) }));
  return { token, me: bootstrap(makeCtx(env, env.db.get('users', uid)!)) };
}

export function handle(env: Env, req: ApiRequest): ApiResponse {
  try {
    if (!req || typeof req.action !== 'string') throw new AppError('bad_request', '잘못된 요청입니다.');
    if (req.action === 'login') return { ok: true, data: login(env, req.params) };
    if (req.action === 'logout') {
      if (req.token) env.sessions.remove(req.token);
      return { ok: true, data: {} };
    }
    const route = ROUTES[req.action];
    if (!route) throw new AppError('bad_request', `알 수 없는 요청: ${req.action}`);
    const uid = req.token ? env.sessions.get(req.token) : null;
    if (!uid) throw new AppError('unauthorized', '로그인이 만료되었습니다. 다시 로그인하세요.');
    const user = findActiveUser(env, { id: uid });
    if (!user) {
      env.sessions.remove(req.token!);
      throw new AppError('unauthorized', '로그인할 수 없는 계정입니다. 행정담당자에게 문의하세요.');
    }
    const params = req.params || {};
    if (!route.write) return { ok: true, data: route.fn(makeCtx(env, user), params) };
    const data = env.db.transact(() => {
      // 잠금 안에서 사용자·권한을 최신 데이터로 다시 계산
      const fresh = findActiveUser(env, { id: uid });
      if (!fresh) throw new AppError('unauthorized', '로그인할 수 없는 계정입니다.');
      return route.fn(makeCtx(env, fresh), params);
    });
    if (req.withMe) {
      const after = findActiveUser(env, { id: uid });
      if (after) return { ok: true, data, me: bootstrap(makeCtx(env, after)) };
    }
    return { ok: true, data };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: { code: e.code, message: e.message } };
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: { code: 'server_error', message: `서버 오류: ${msg}` } };
  }
}
