// 예전 주문 목록 엑셀 → 자동완성용 품목 (품목명 · Cat# · 보관 온도). 같은 품목은 가장 최근 주문 한 줄만 남긴다.
import type { PastItem, Temp } from '../types';
import { catNorm } from './catNorm';
import { normDate, type ImportProblem, type SheetRows } from './cellImport';

const s = (v: unknown) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();

/** 온도 글 → 앱의 보관 온도 */
export function tempOf(v: unknown): Temp {
  const t = s(v).toLowerCase().replace(/\s/g, '').replace(/[℃°c도]/g, '').replace(/[−–]/g, '-');
  if (!t) return '';
  if (/^(rt|실온|상온|room)/.test(t)) return 'RT';
  if (/^(4|\+4|냉장)/.test(t)) return '4C';
  if (/^(-20|냉동)/.test(t)) return '-20C';
  if (/^(-80|-70|초저온|deep)/.test(t)) return '-80C';
  if (/^(-196|ln2|액체질소|질소)/.test(t)) return '-196C';
  return '';
}

export interface PastImport { items: PastItem[]; problems: ImportProblem[]; sheet: string; rows: number; hasTemp: boolean }

export function convertPastOrders(sheets: SheetRows[], source: string): PastImport {
  const out: PastImport = { items: [], problems: [], sheet: '', rows: 0, hasTemp: false };
  for (const sh of sheets) {
    let at = -1;
    let col: Record<string, number> = {};
    for (let i = 0; i < Math.min(sh.rows.length, 6); i++) {
      const r = (sh.rows[i] || []).map((c) => s(c).toLowerCase().replace(/\s/g, ''));
      const f = (...ns: string[]) => r.findIndex((c) => ns.some((n) => c === n));
      const name = f('productname', '품목명', '품목', '제품명');
      const cat = f('cat#', 'catno', 'cat.no', 'catalog#', '카탈로그번호');
      if (name >= 0 && cat >= 0) {
        col = { name, cat, brand: f('brand', '브랜드', '제조사'), size: f('size', '용량', '규격'), group: f('productgroup', '분류'), exp: f('실험분류', 'experimentaltype'), who: f('주문자', 'orderer', '신청자', '요청자'), date: f('orderdate', '주문일'), req: f('requesteddate', '요청일', '신청일'), temp: f('보관온도', '온도', 'storagetemp', 'temp', 'temperature') };
        at = i;
        break;
      }
    }
    if (at < 0) continue;
    out.sheet = sh.name;
    out.hasTemp = col.temp >= 0;
    const best = new Map<string, PastItem & { _row: number }>();
    const names = new Map<string, Set<string>>();
    const dates = new Map<string, Set<string>>();
    for (let i = at + 1; i < sh.rows.length; i++) {
      const r = sh.rows[i] || [];
      const get = (k: string) => (col[k] >= 0 ? r[col[k]] : '');
      const name = s(get('name'));
      let cat = s(get('cat'));
      if (!name) continue;
      out.rows++;
      // Cat#와 Brand를 바꿔 적은 줄 (예: Cat# 'Welgene' · Brand 'LS015-10')
      let brand = s(get('brand'));
      const looksCat = /\d{3,}|\d+-\d+/.test(brand) && !/\s/.test(brand) && !/(m[lg]|[uμ]l|ea|kg|\dg|\dl|x\d|\dx)/i.test(brand);
      if (cat && !/\d/.test(cat) && looksCat) {
        out.problems.push({ sheet: sh.name, row: i + 1, name, where: `Cat# ${cat} · Brand ${brand}`, msg: 'Cat#와 Brand가 바뀐 것 같아 서로 바꿔 넣었습니다', level: 'warn' });
        [cat, brand] = [brand, cat];
      }
      // Cat#와 용량을 바꿔 적은 줄 (예: Cat# 'pk' · Size 'GSP0025')
      let size = s(get('size'));
      if (isUnitLike(cat) && looksLikeCat(size)) {
        out.problems.push({ sheet: sh.name, row: i + 1, name, where: `Cat# ${cat} · 용량 ${size}`, msg: 'Cat#와 용량이 바뀐 것 같아 서로 바꿔 넣었습니다', level: 'warn' });
        [cat, size] = [size, cat];
      }
      const date = normDate(get('date')) || normDate(get('req'));
      const norm = catNorm(cat);
      const key = norm || `name:${name.toLowerCase()}`;
      const who = s(get('who'));
      if (who) { if (!names.has(key)) names.set(key, new Set()); names.get(key)!.add(who); }
      if (date) { if (!dates.has(key)) dates.set(key, new Set()); dates.get(key)!.add(`${date}#${i}`); }
      const prev = best.get(key);
      // 같은 품목이면 가장 최근 주문 (날짜가 같으면 아래쪽 줄)
      if (!prev || date > prev.ordered_at || (date === prev.ordered_at && i > prev._row)) {
        best.set(key, { id: `past_${best.size}`, product_name: name, cat_no: cat, cat_no_norm: norm, brand, size, product_group: s(get('group')), exp_type: s(get('exp')), storage_temp: tempOf(get('temp')), ordered_at: date, source, _row: i });
      }
    }
    let n = 0;
    out.items = Array.from(best.entries()).map(([k, { _row, ...x }]) => ({ ...x, orderers: Array.from(names.get(k) || []).join(', '), order_dates: Array.from(dates.get(k) || []).map((d) => d.split('#')[0]).sort().slice(-60).join(','), id: `past_${++n}` }));
    break;
  }
  return out;
}

/** 단위처럼 보이는 글자 (pk · box · ea · 500 mL …): Cat# 칸에 잘못 들어간 경우를 찾는다 */
export function isUnitLike(v: string): boolean {
  return /^\(?\d*[.,]?\d*\s*(pk|pack|packs|box|bx|ea|each|kit|vial|vials|bt|btl|bottle|cs|case|set|ml|l|g|kg|mg|ug|µg|μg|test|tests|rxn|reactions|unit|units|roll|bag)s?\.?\)?$/i.test(v.trim()) && v.trim() !== '';
}
/** Cat#처럼 보이는 글자: 숫자가 3개 이상 이어지거나 영문+숫자 섞임, 빈칸 없음 */
export function looksLikeCat(v: string): boolean {
  const t = v.trim();
  return !!t && !/\s/.test(t) && /\d{3,}|[A-Za-z]+-?\d{2,}/.test(t) && !isUnitLike(t);
}
