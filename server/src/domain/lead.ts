// 납기 글 읽기 (서버 · 화면 같이 씀)
/** 납기 글 → 일 수. '30' · '30일' · '1주' · '2-3주'(긴 쪽) · '한달' · '2개월' · '재고유'(3일) …, 모르면 null */
export function parseLeadDays(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  const t = String(v ?? '').toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  const KO: Record<string, number> = { 한: 1, 하: 1, 두: 2, 세: 3, 석: 3, 네: 4, 넉: 4, 다섯: 5, 여섯: 6 };
  const n = (x: string) => (/^\d+$/.test(x) ? Number(x) : KO[x] ?? NaN);
  // 범위는 긴 쪽 (2-3주 → 3주, 4~6주 → 6주)
  const num = '(\\d{1,3}|한|하|두|세|석|네|넉|다섯|여섯)';
  const range = `${num}(?:[-~∼]${num})?`;
  let m = new RegExp(`${range}(?:개월|달|months?)`).exec(t);
  if (m) return n(m[2] || m[1]) * 31; // 한 달은 31일로 (12월 17일 + 한달 = 1월 17일)
  m = new RegExp(`${range}(?:주일?|weeks?|wks?)`).exec(t);
  if (m) return n(m[2] || m[1]) * 7;
  if (/일주일/.test(t)) return 7;
  m = new RegExp(`${range}(?:영업일|일|days?|d)(?![a-z])`).exec(t);
  if (m) return n(m[2] || m[1]);
  if (/^\d{1,3}$/.test(t)) return Number(t);
  if (/주문불가|판매불가|단종|품절/.test(t)) return null;
  // 재고 있음 · 국내 재고 → 며칠 안에 온다고 보고 3일
  if (/재고(유|有|있|-유|o)|국내재고|instock|당일|익일/.test(t)) return /익일/.test(t) ? 1 : 3;
  return null;
}

