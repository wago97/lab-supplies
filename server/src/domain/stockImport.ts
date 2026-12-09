// 예전 주문장 → 사이트 재고. 수령일이 있는 줄만, 배송위치로 사이트를 정하고, 같은 사이트 · 같은 품목은 가장 최근 수령 한 줄의 수량으로.
import type { Site, Temp } from '../types';
import { catNorm } from './catNorm';
import { normDate, type ImportProblem, type SheetRows } from './cellImport';
import { tempOf } from './pastImport';

const s = (v: unknown) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();

export interface StockRow {
  site_id: string; product_name: string; cat_no: string; brand: string; size: string; category: string; exp_category: string;
  storage_temp: Temp; quantity: number; received_at: string; detail?: string;
}
export interface StockImport { items: StockRow[]; problems: ImportProblem[]; sheet: string; rows: number; received: number }

/** 배송위치 글 → 사이트 ('강영임 - (서울대, 20동) 박서연' · '에이비온 김수정' · '서울대 (81동) 이정민' …) */
export function siteFromShip(text: string, sites: Pick<Site, 'id' | 'name'>[]): string {
  const t = s(text);
  if (!t) return '';
  const by = (n: string) => sites.find((x) => x.name.replace(/\s/g, '') === n)?.id || '';
  if (/에이비온|abion/i.test(t)) return by('에이비온');
  if (/20\s*동/.test(t)) return by('20동');
  if (/81\s*동/.test(t)) return by('81동');
  if (/시흥/.test(t)) return by('시흥');
  if (/구로|시클리드/.test(t)) return by('구로') || by('시클리드');
  return sites.find((x) => t.includes(x.name))?.id || '';
}

export function convertStock(sheets: SheetRows[], sites: Pick<Site, 'id' | 'name'>[]): StockImport {
  const out: StockImport = { items: [], problems: [], sheet: '', rows: 0, received: 0 };
  for (const sh of sheets) {
    let at = -1;
    let col: Record<string, number> = {};
    for (let i = 0; i < Math.min(sh.rows.length, 6); i++) {
      const r = (sh.rows[i] || []).map((c) => s(c).toLowerCase().replace(/\s/g, ''));
      const f = (...ns: string[]) => r.findIndex((c) => ns.includes(c));
      const name = f('productname', '품목명'), got = f('수령일', '입고일', 'receiveddate', 'receivedate');
      if (name >= 0 && got >= 0) {
        col = { name, got, cat: f('cat#', 'catno'), size: f('size', '용량', '규격'), qty: f('수량', 'qty', 'number', 'quantity'), brand: f('brand', '브랜드'),
          ship: f('배송위치', '배송지', '사이트', 'deliveryplace', 'delivery'), group: f('productgroup', '분류'), exp: f('실험분류', 'experimentaltype'),
          temp: f('보관온도', '온도', 'storagetemp'), detail: f('보관상세', '보관위치', '보관장소') };
        at = i;
        break;
      }
    }
    if (at < 0) continue;
    out.sheet = sh.name;
    const best = new Map<string, StockRow & { _row: number }>();
    for (let i = at + 1; i < sh.rows.length; i++) {
      const r = sh.rows[i] || [];
      const get = (k: string) => (col[k] >= 0 ? r[col[k]] : '');
      const name = s(get('name'));
      if (!name) continue;
      out.rows++;
      const gotRaw = s(get('got'));
      if (!gotRaw) continue; // 아직 수령 안 한 주문
      out.received++;
      const prob = (msg: string) => out.problems.push({ sheet: sh.name, row: i + 1, name, where: s(get('ship')), msg, level: 'skip' });
      const site = siteFromShip(s(get('ship')), sites);
      if (!site) { prob(`배송위치 '${s(get('ship')) || '(비어 있음)'}'에서 사이트를 찾지 못했습니다`); continue; }
      const received = normDate(get('got'));
      let cat = s(get('cat'));
      const brand = s(get('brand'));
      if (cat && !/\d/.test(cat) && /\d{3,}|\d+-\d+/.test(brand) && !/\s/.test(brand) && !/(m[lg]|[uμ]l|ea|kg|\dg|\dl|x\d|\dx)/i.test(brand)) cat = brand;
      const q = Number(String(get('qty')).replace(/[^\d.]/g, ''));
      const key = `${site}|${catNorm(cat) || 'n:' + name.toLowerCase()}`;
      const prev = best.get(key);
      if (!prev || received > prev.received_at || (received === prev.received_at && i > prev._row)) {
        best.set(key, {
          site_id: site, product_name: name, cat_no: cat, brand: cat === brand ? s(get('cat')) : brand, size: s(get('size')), category: s(get('group')),
          exp_category: s(get('exp')), storage_temp: tempOf(get('temp')), detail: s(get('detail')), quantity: Number.isFinite(q) && q > 0 ? Math.round(q) : 1, received_at: received, _row: i,
        });
      }
    }
    out.items = Array.from(best.values()).map(({ _row, ...x }) => x);
    break;
  }
  return out;
}
