import type { Db } from './db';
import type { Scope, User } from './types';

export interface MailMessage { to?: string[]; bcc?: string[]; subject: string; body: string }
export interface Mailer {
  /** 오늘 남은 발송 한도(받는 사람 수) */
  quota(): number;
  send(msg: MailMessage): void;
}

/** 사진 글자 인식 (Apps Script: 구글 드라이브 OCR). 사진은 드라이브 폴더에 남긴다 */
export type OcrFn = (base64: string, mime: string, name: string) => { text: string; fileId: string; url: string };

export interface Ctx {
  db: Db;
  mailer: Mailer;
  ocr?: OcrFn;
  now: Date;
  user: User;
  scope: Scope;
  appUrl: string;
}
