// 기존 E.coli stock 엑셀(‘통합목록’ 탭)을 E.coli stock 데이터로 바꾼다.
import type { EcoliLog, EcoliStock, Site, User } from '../types';
import { normDate, type ImportProblem, type SheetRows } from './cellImport';

export interface EcoliImport { stocks: EcoliStock[]; logs: EcoliLog[]; problems: ImportProblem[]; sheet: string; rows: number; vials: number }

const s = (v: unknown) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();
const key = (v: string) => v.toLowerCase().replace(/\s/g, '');

/** 보관장소 글 → 사이트 + 나머지(세부 위치) */
export function splitPlace(text: string, sites: Pick<Site, 'id' | 'name'>[]): { site_id: string; rest: string } {
  const t = s(text);
  if (!t) return { site_id: '', rest: '' };
  const k = key(t);
  const byName = (name: string) => sites.find((x) => key(x.name) === key(name));
  // 에이비온(Abion)을 먼저 본다: '구로 Abion'은 에이비온
  const alias: [RegExp, string][] = [[/abion|에이비온/i, '에이비온'], [/^시클리드|^구로/, '구로'], [/^20동|^20(?!\d)/, '20동'], [/^81동|^81(?!\d)/, '81동'], [/^시흥/, '시흥']];
  for (const [re, name] of alias) {
    if (re.test(k) || re.test(t)) {
      const site = byName(name) || (name === '구로' ? byName('시클리드') : undefined);
      if (site) return { site_id: site.id, rest: t.replace(/^(20동|81동|구로|시흥|시클리드)\s*/, '').replace(/^(abion|에이비온)\s*/i, '').replace(/^\((.*)\)$/, '$1').trim() };
    }
  }
  const site = sites.find((x) => k.startsWith(key(x.name)));
  return site ? { site_id: site.id, rest: t.slice(x0(t, site.name)).trim() } : { site_id: '', rest: t };
}
const x0 = (t: string, name: string) => (t.toLowerCase().startsWith(name.toLowerCase()) ? name.length : 0);

/** 보관량: 2 · '1개' · '1.5mL'(튜브 하나) → vial 수 */
export function qtyOf(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.round(v));
  const t = s(v);
  if (!t) return null;
  if (/m[lL]|㎖|μl|ul/i.test(t)) return 1;
  const m = t.match(/^(\d+)\s*(개|ea|vial|tube|튜브)?$/i);
  return m ? Number(m[1]) : null;
}

export function convertEcoliSheet(sheets: SheetRows[], sites: Pick<Site, 'id' | 'name'>[], users: Pick<User, 'id' | 'name'>[], migratedAt: string): EcoliImport {
  const out: EcoliImport = { stocks: [], logs: [], problems: [], sheet: '', rows: 0, vials: 0 };
  // ‘통합목록’ 탭을 먼저, 없으면 명칭 · 보관량 머리글이 있는 첫 탭
  const ordered = [...sheets.filter((x) => /통합/.test(x.name)), ...sheets.filter((x) => !/통합/.test(x.name))];
  for (const sh of ordered) {
    let at = -1;
    let col: Record<string, number> = {};
    for (let i = 0; i < Math.min(sh.rows.length, 6); i++) {
      const r = (sh.rows[i] || []).map((c) => s(c).replace(/\s/g, ''));
      if (r.includes('명칭') && r.some((c) => c.startsWith('보관량'))) {
        const f = (...ns: string[]) => r.findIndex((c) => ns.some((n) => c === n || c.startsWith(n)));
        col = {
          kind: f('구분'), name: f('명칭'), host: f('숙주생물체'), gene: f('삽입유전자'), donor: f('공여생물체(수정안)', '공여생물체'),
          marker: f('Selectionmarker', 'SelectionMarker'), place: f('보관장소'), detail: f('세부위치', '위치'), qty: f('보관량'),
          maker: f('취급자'), date: f('일자'), note: f('비고'),
        };
        at = i;
        break;
      }
    }
    if (at < 0) continue;
    out.sheet = sh.name;
    const nameCount = new Map<string, number>();
    users.forEach((u) => nameCount.set(u.name, (nameCount.get(u.name) || 0) + 1));
    for (let i = at + 1; i < sh.rows.length; i++) {
      const r = sh.rows[i] || [];
      const get = (k: string) => (col[k] >= 0 ? r[col[k]] : '');
      const name = s(get('name'));
      if (!name && !s(get('place'))) continue;
      out.rows++;
      const rowNo = i + 1;
      const where = [s(get('place')), s(get('detail'))].filter(Boolean).join(' · ');
      const prob = (msg: string, level: 'skip' | 'warn') => out.problems.push({ sheet: sh.name, row: rowNo, name, where, msg, level });
      if (!name) { prob('명칭이 비어 있어 건너뜁니다', 'skip'); continue; }
      const q = qtyOf(get('qty'));
      if (q === 0) { prob('보관량이 0이라 넣지 않습니다', 'skip'); continue; }
      const quantity = q ?? 1;
      if (q === null) prob(`보관량 '${s(get('qty')) || '(비어 있음)'}'을(를) 읽지 못해 1개로 넣습니다`, 'warn');
      const detailRaw = s(get('detail'));
      // 세부 위치에 Abion이 적혀 있으면 에이비온으로 본다
      const sp = splitPlace(/abion|에이비온/i.test(detailRaw) && !/abion|에이비온/i.test(s(get('place'))) ? detailRaw : s(get('place')), sites);
      const detail = (detailRaw ? splitPlace(detailRaw, sites).site_id ? splitPlace(detailRaw, sites).rest : detailRaw : sp.rest).replace(/^\((.*)\)$/, '$1').trim();
      if (!sp.site_id) prob(`보관장소 '${s(get('place')) || '(비어 있음)'}'에서 사이트를 찾지 못했습니다 (사이트 없이 넣음)`, 'warn');
      const kindRaw = s(get('kind'));
      const kind = /졸업/.test(kindRaw) ? '졸업' : /재학/.test(kindRaw) ? '재학' : '';
      const maker = s(get('maker'));
      // 재학생 줄은 등록된 사용자와 이름이 하나로 맞으면 연결한다 (‘내가 넣은 것’ · 재학/졸업 표시에 쓰임)
      const user = kind !== '졸업' && nameCount.get(maker) === 1 ? users.find((u) => u.name === maker) : undefined;
      const date = normDate(get('date'));
      const id = `migeco_${rowNo}`;
      const stock: EcoliStock = {
        id, date, name, host: s(get('host')), insert_gene: s(get('gene')), donor: s(get('donor')), selection_marker: s(get('marker')),
        site_id: sp.site_id, place_detail: detail, quantity, maker, maker_user_id: user?.id || '', migrated_kind: kind, note: s(get('note')), created_by: '',
      };
      out.stocks.push(stock);
      out.logs.push({
        id: `${id}_log`, stock_id: id, request_id: 'migrated', action: 'migrated', created_at: date ? `${date}T09:00:00+09:00` : migratedAt, user_id: '',
        approved_by: '', approved_at: migratedAt, name, host: stock.host, insert_gene: stock.insert_gene, donor: stock.donor, selection_marker: stock.selection_marker,
        site_id: stock.site_id, place_detail: detail, quantity, note: `기존 엑셀 이관 (${sh.name} ${rowNo}행)`,
      });
      out.vials += quantity;
    }
    break;
  }
  return out;
}
