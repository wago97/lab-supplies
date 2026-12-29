// 거래명세서(납품서) 사진에서 읽은 글자 → 주문 완료 품목과 맞추기 (화면 · 테스트 같이 씀)
import { catNorm } from './catNorm';

export interface SlipCandidate { id: string; product_name: string; cat_no: string; size: string; vendor_name: string; quantity: number; received_qty: number }
export interface SlipMatch { itemId: string; line: string; qty: number; score: number; why: string }
export interface SlipResult { matches: SlipMatch[]; vendor: string; date: string; unmatched: string[] }

const squash = (s: string) => s.toLowerCase().replace(/[\s\-_.,()\[\]/·:;'"`™®]+/g, '');
const tokensOf = (s: string) => s.toLowerCase().split(/[^0-9a-z가-힣µ]+/i).filter((t) => (/[가-힣]/.test(t) ? t.length >= 2 : t.length >= 3));

/** 명세서의 날짜 (YYYY-MM-DD), 없으면 '' */
export function slipDate(text: string): string {
  const pad = (n: string) => n.padStart(2, '0');
  let m = /(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/.exec(text);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = /(?<!\d)(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})(?!\d)/.exec(text);
  if (m && Number(m[2]) <= 12 && Number(m[3]) <= 31) return `20${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  return '';
}

/** 한 줄에서 수량 찾기: 단위가 붙은 작은 수 → Cat# · 용량 · 가격을 뺀 작은 수 → 없으면 null */
export function qtyFromLine(line: string, c: SlipCandidate): number | null {
  let s = line;
  if (c.cat_no) s = s.split(c.cat_no).join(' ');
  if (c.size) s = s.split(c.size).join(' ');
  const unit = /(?<![\d.,])(\d{1,3})\s*(ea|개|box|bx|pk|pack|kit|vial|병|팩|박스|set|bt|btl|bottle|cs)\b/i.exec(s);
  if (unit) return Number(unit[1]);
  const nums: number[] = [];
  const re = /(?<![\d.,A-Za-z-])(\d{1,4}(?:,\d{3})*(?:\.\d+)?)(?![\d.,]*\s*(?:ml|l\b|mg|g\b|ug|µg|µl|ul|kg|mm|cm|원|%|units?|tests?|rxn))(?![A-Za-z-])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const t = m[1];
    if (t.includes(',') || t.includes('.')) continue; // 가격 · 소수
    const n = Number(t);
    if (n > 0 && n < 1000) nums.push(n);
  }
  if (!nums.length) return null;
  const remain = c.quantity - (c.received_qty || 0);
  return nums.includes(remain) ? remain : nums[0];
}

export function matchSlip(text: string, cands: SlipCandidate[]): SlipResult {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l.length >= 2);
  const sq = lines.map(squash);
  const whole = squash(text);
  const vendor = Array.from(new Set(cands.map((c) => c.vendor_name).filter(Boolean))).find((v) => whole.includes(squash(v))) || '';
  type Opt = { c: SlipCandidate; li: number; score: number; why: string };
  const opts: Opt[] = [];
  for (const c of cands) {
    const cn = catNorm(c.cat_no).toLowerCase();
    const toks = tokensOf(c.product_name);
    lines.forEach((l, li) => {
      let score = 0, why = '';
      if (cn.length >= 4 && sq[li].includes(cn)) { score = 100; why = 'Cat# 일치'; }
      else if (toks.length) {
        const low = l.toLowerCase();
        const hit = toks.filter((t) => low.includes(t)).length;
        if (hit >= 2 || (hit >= 1 && toks.length === 1) || hit / toks.length >= 0.6) { score = Math.round((hit / toks.length) * 70); why = `품목명 ${hit}/${toks.length} 단어 일치`; }
      }
      if (!score) return;
      if (c.size && squash(c.size).length >= 2 && sq[li].includes(squash(c.size))) { score += 10; why += ' · 사이즈 일치'; }
      if (vendor && c.vendor_name === vendor) score += 5;
      opts.push({ c, li, score, why });
    });
  }
  opts.sort((a, b) => b.score - a.score);
  const usedItem = new Set<string>(), usedLine = new Set<number>();
  const matches: SlipMatch[] = [];
  for (const o of opts) {
    if (o.score < 35 || usedItem.has(o.c.id) || usedLine.has(o.li)) continue;
    usedItem.add(o.c.id); usedLine.add(o.li);
    const q = qtyFromLine(lines[o.li], o.c);
    matches.push({ itemId: o.c.id, line: lines[o.li], qty: q ?? o.c.quantity - (o.c.received_qty || 0), score: o.score, why: o.why + (q === null ? ' · 수량은 남은 수량으로' : '') });
  }
  // 품목처럼 보이지만 맞춘 주문이 없는 줄 (글자와 숫자가 함께 있는 줄)
  const unmatched = lines.filter((l, i) => !usedLine.has(i) && /[A-Za-z가-힣]{2,}/.test(l) && /\d/.test(l) && l.length >= 6 && !/합계|총액|공급가|부가세|세액|전화|tel|fax|사업자|계좌|주소|대표/i.test(l)).slice(0, 15);
  return { matches, vendor, date: slipDate(text), unmatched };
}
