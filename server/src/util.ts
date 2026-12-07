// 시간(KST)·ID·오류 도우미

export class AppError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}
export const fail = (code: string, message: string): never => {
  throw new AppError(code, message);
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Date → 'YYYY-MM-DDTHH:mm:ss+09:00' (한국 시간) */
export function kstIso(d: Date): string {
  const k = new Date(d.getTime() + 9 * 3600_000);
  return `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())}T${pad(k.getUTCHours())}:${pad(
    k.getUTCMinutes(),
  )}:${pad(k.getUTCSeconds())}+09:00`;
}
/** Date → 'YYYY-MM-DD' (한국 날짜) */
export function kstDate(d: Date): string {
  return kstIso(d).slice(0, 10);
}
/** 'YYYY-MM-DD' 마감일의 끝 시각 */
export function deadlineEnd(date: string): Date {
  return new Date(`${date.slice(0, 10)}T23:59:59+09:00`);
}
export function addMonths(d: Date, months: number): Date {
  const r = new Date(d.getTime());
  r.setUTCMonth(r.getUTCMonth() + months);
  return r;
}

let seq = 0;
export function newId(prefix: string): string {
  seq = (seq + 1) % 1296;
  return `${prefix}_${Date.now().toString(36)}${seq.toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 6)}`;
}

export function randomToken(): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += Math.random().toString(36).slice(2, 12);
  return s;
}

export function uniq<T>(xs: T[]): T[] {
  return Array.from(new Set(xs));
}

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,\s원₩]/g, ''));
  return Number.isFinite(n) ? n : null;
}
