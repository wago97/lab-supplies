// 시약병 라벨 사진 글자 → 재고 품목 찾기 (Cat# · 품목명 · 용량)
import { catNorm } from './catNorm';

export interface LabelCand { id: string; product_name: string; cat_no: string; size: string; brand?: string }
export interface LabelHit { id: string; score: number; why: string }

const squash = (s: string) => s.toLowerCase().replace(/[\s\-_.,()\[\]/·:;'"`™®#]+/g, '');
const tokensOf = (s: string) => s.toLowerCase().split(/[^0-9a-z가-힣µ]+/i).filter((t) => (/[가-힣]/.test(t) ? t.length >= 2 : t.length >= 3));

export function matchLabel(text: string, items: LabelCand[], limit = 8): LabelHit[] {
  const whole = squash(text);
  const low = text.toLowerCase();
  if (!whole) return [];
  const hits: LabelHit[] = [];
  for (const it of items) {
    let score = 0; const why: string[] = [];
    const cn = catNorm(it.cat_no).toLowerCase();
    if (cn.length >= 4 && whole.includes(cn)) { score += 100; why.push('Cat# 일치'); }
    const toks = tokensOf(it.product_name);
    if (toks.length) {
      const hit = toks.filter((t) => low.includes(t)).length;
      if (hit && (hit >= 2 || toks.length === 1 || hit / toks.length >= 0.5)) { score += Math.round((hit / toks.length) * 60); why.push(`품목명 ${hit}/${toks.length} 단어`); }
    }
    if (score && it.size && squash(it.size).length >= 2 && whole.includes(squash(it.size))) { score += 10; why.push('용량 일치'); }
    if (score && it.brand && squash(it.brand).length >= 3 && whole.includes(squash(it.brand))) { score += 5; why.push('Brand'); }
    if (score >= 30) hits.push({ id: it.id, score, why: why.join(' · ') });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
