import type { Db } from './db';
import type { Scope, User } from './types';

export interface MailMessage { to?: string[]; bcc?: string[]; subject: string; body: string }
export interface Mailer {
  /** 오늘 남은 발송 한도(받는 사람 수) */
  quota(): number;
  send(msg: MailMessage): void;
}

export interface Ctx {
  db: Db;
  mailer: Mailer;
  now: Date;
  user: User;
  scope: Scope;
  appUrl: string;
}
