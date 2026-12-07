/** Cat# 비교용 정규화: 대소문자 · 공백 · 하이픈 · 끝의 ".0" 무시 */
export function catNorm(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  let s = String(raw).trim().toUpperCase();
  s = s.replace(/\.0+$/, '');
  s = s.replace(/[\s\-‐‑–—_]/g, '');
  return s;
}
