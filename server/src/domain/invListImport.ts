// 사이트별 '재고 list' 엑셀(20동 재고 list · 81동 재고 list · 에이비온 재고 list · 구로 재고 list) → 사이트 재고
import type { Site, Temp } from '../types';
import { catNorm } from './catNorm';
import type { ImportProblem, SheetRows } from './cellImport';

const s = (v: unknown) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();

export interface InvListRow {
  site_id: string; product_name: string; brand: string; cat_no: string; quantity: number; place_name: string; location2: string; location3: string;
  exp_category: string; storage_temp: Temp;
}
export interface InvListImport { items: InvListRow[]; problems: ImportProblem[]; sheets: { sheet: string; site_id: string; rows: number; items: number }[] }

/** 보관 장소 이름으로 온도 짐작 */
export function tempFromPlace(name: string): Temp {
  const t = name.toLowerCase();
  if (/딥\s*프리|deep\s*freez|-80|−80/.test(t)) return '-80C';
  if (/-20|−20|냉동/.test(t)) return '-20C';
  if (/4도|\+4|냉장|cold\s*room|콜드룸|챔버/.test(t)) return '4C';
  if (/\brt\b|시약장|수납장|창고|실험대|상온|실온/.test(t)) return 'RT';
  return '';
}

/** 시트 이름 → 사이트 ('LBx 재고 list'는 구로) */
export function siteFromSheet(name: string, sites: Pick<Site, 'id' | 'name'>[]): string {
  const m = name.match(/^(.*?)\s*재고\s*list/i);
  if (!m) return '';
  let n = m[1].trim().replace(/\s/g, '');
  if (/^lbx$/i.test(n) || n === '시클리드') n = '구로';
  return sites.find((x) => x.name.replace(/\s/g, '') === n)?.id || (n === '구로' ? sites.find((x) => x.name === '시클리드')?.id || '' : '');
}

export function convertInvList(sheets: SheetRows[], sites: Pick<Site, 'id' | 'name'>[]): InvListImport {
  const out: InvListImport = { items: [], problems: [], sheets: [] };
  for (const sh of sheets) {
    const site = siteFromSheet(sh.name, sites);
    if (!site) continue;
    const hdr = (sh.rows[0] || []).map((c) => s(c).toLowerCase().replace(/\s/g, ''));
    const f = (...ns: string[]) => hdr.findIndex((c) => ns.includes(c));
    const col = {
      name: f('productname', '품목명'), brand: f('brand', '브랜드'), cat: f('cat#', 'catno', 'cat'), qty: f('number', 'quantity', '수량', 'qty'),
      l1: f('location1', '위치1', '보관장소'), l2: f('location2', '위치2'), l3: f('location3', '위치3'),
      exp: f('experimentalcategories', 'experimentalcategory', '실험분류'),
    };
    if (col.name < 0) { out.problems.push({ sheet: sh.name, row: 1, name: '', where: '', msg: 'product name 머리글을 찾지 못해 이 시트를 건너뜁니다', level: 'skip' }); continue; }
    // 20동 시트처럼 실험 분류 머리글이 비어 있으면 Location 3 다음 열을 쓴다
    if (col.exp < 0 && col.l3 >= 0) col.exp = col.l3 + 1;
    const st = { sheet: sh.name, site_id: site, rows: 0, items: 0 };
    out.sheets.push(st);
    const merged = new Map<string, InvListRow>();
    for (let i = 1; i < sh.rows.length; i++) {
      const r = sh.rows[i] || [];
      const get = (k: keyof typeof col) => (col[k] >= 0 ? s(r[col[k]]) : '');
      const name = get('name');
      if (!name) continue;
      st.rows++;
      const qRaw = get('qty');
      const qm = qRaw.match(/^(\d+)/);
      const quantity = qm ? Number(qm[1]) : 1;
      if (!qm) out.problems.push({ sheet: sh.name, row: i + 1, name, where: get('l1'), msg: `수량 '${qRaw || '(비어 있음)'}'을(를) 숫자로 읽지 못해 1로 넣습니다`, level: 'warn' });
      const cat = get('cat') === '-' ? '' : get('cat');
      const place = get('l1');
      const row: InvListRow = {
        site_id: site, product_name: name, brand: get('brand') === '-' ? '' : get('brand'), cat_no: cat, quantity, place_name: place,
        location2: get('l2'), location3: get('l3'), exp_category: get('exp'), storage_temp: tempFromPlace(place),
      };
      const key = catNorm(cat) || `n:${name.toLowerCase()}`;
      const prev = merged.get(key);
      if (prev) {
        // 같은 품목이 여러 위치에 있으면 수량을 더하고, 다른 위치는 세부 위치 3에 적어 둔다
        prev.quantity += quantity;
        const other = [place, row.location2].filter(Boolean).join(' ');
        if (other && other !== [prev.place_name, prev.location2].filter(Boolean).join(' ')) prev.location3 = [prev.location3, `또 있음: ${other} ${quantity}`].filter(Boolean).join(' / ');
        continue;
      }
      merged.set(key, row);
    }
    st.items = merged.size;
    out.items.push(...merged.values());
  }
  return out;
}
