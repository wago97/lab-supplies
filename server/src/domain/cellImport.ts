// 기존 구글 시트(‘20동 cell list total’ · ‘81동 cell list total’)를 Cell 보관 데이터로 바꾼다.
// 브라우저에서 미리보기를 만들고, 같은 결과를 서버에 보내 한 번에 넣는다.
import type { Building, CellLog, CellLot, CellVial, PlacePick, StorageTank } from '../types';
import { capacity } from './storage';

export interface SheetRows { name: string; rows: unknown[][] }
export interface ImportProblem { sheet: string; row: number; name: string; where: string; msg: string; level: 'skip' | 'warn' }
export interface CellImport {
  lots: CellLot[];
  vials: CellVial[];
  logs: CellLog[];
  problems: ImportProblem[];
  stats: { sheet: string; rows: number; lots: number; vials: number; skipped: number }[];
}

const s = (v: unknown) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();

/** 날짜: 20220528 · 2022.08.20 · 2022-08-20 · 엑셀 날짜 · Date → YYYY-MM-DD (모르면 '') */
export function normDate(v: unknown): string {
  if (v instanceof Date && !isNaN(v.getTime())) {
    const k = new Date(v.getTime() + 9 * 3600_000);
    return k.toISOString().slice(0, 10);
  }
  const t = s(v);
  if (!t) return '';
  let m = t.match(/^(\d{4})(\d{2})(\d{2})(\.0+)?$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  // 6자리: 230512 같은 YYMMDD (앞 4자리가 연도로 말이 안 될 때), 아니면 YYYYMM
  m = t.match(/^(\d{2})(\d{2})(\d{2})(\.0+)?$/);
  if (m && Number(`20${m[1]}`) <= 2099 && Number(m[1] + m[2]) > 2100 && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[3]) >= 1 && Number(m[3]) <= 31) return `20${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{4})(\d{2})(xx|XX)?$/);
  if (m && Number(m[1]) <= 2100 && Number(m[2]) >= 1 && Number(m[2]) <= 12) return `${m[1]}-${m[2]}-01`;
  m = t.match(/^(\d{2,4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})/);
  if (m) {
    const y = m[1].length === 2 ? `20${m[1]}` : m[1];
    return `${y}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  // 엑셀 날짜 숫자 (1900 기준)
  if (/^\d{5}(\.\d+)?$/.test(t)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86400_000);
    return d.toISOString().slice(0, 10);
  }
  return '';
}

/** 시트의 탱크 표기 → 앱의 탱크 */
function findTank(tanks: StorageTank[], building: Building, raw: string): StorageTank | undefined {
  const k = raw.toLowerCase().replace(/[\s_\-]/g, '');
  const by = (name: string) => tanks.find((t) => t.building === building && t.name === name);
  if (building === '20') {
    if (/^l(tank|tak|tnak)$|^큰탱크$/.test(k)) return by('L Tank');
    if (/^car(tank)?$/.test(k)) return by('CAR Tank');
    const m = k.match(/^(?:s|small)?tank(\d)$/);
    if (m) return by(`Tank${m[1]}`);
  }
  if (building === '81') {
    if (/^l(tank|tak)$|^큰탱크$/.test(k)) return by('L Tank');
    if (/^s(tank)?\d?$|^작은탱크$/.test(k)) return by('S Tank');
  }
  return tanks.find((t) => t.building === building && t.name.toLowerCase().replace(/\s/g, '') === k);
}

/**
 * 위치 글 → 자리 목록.
 * 예) '20 CAR tank_Rack4_Box2_2-4, 7, 8' · '20 sTank4_Rack3_Cane7_site 5, Cane11_site4' · '81 sTank_Rack2_Box1__46, 55'
 *     '20 sTank1_Rack1_Cane21_site1, Rack5_Cane6_Site4, Cane19_Site1,2' · '20 LTank_Rack1_Box7_64~68'
 */
export function parsePlace(text: string, tanks: StorageTank[], fallbackBuilding: Building): { places: PlacePick[]; error?: string; building: Building } {
  // '…Box6_57-60, 20 sTank2_Rack1_Cane21_site1' 처럼 탱크가 둘 이상이면 나눠서 읽는다
  const parts = s(text).split(/,\s*(?=(?:2\d|8\d)[\s_\-]*[a-zA-Z가-힣])/);
  if (parts.length > 1) {
    const all: PlacePick[] = [];
    let b: Building = fallbackBuilding;
    for (const part of parts) {
      const r = parseOne(part, tanks, fallbackBuilding);
      if (r.error) return r;
      b = r.building;
      all.push(...r.places);
    }
    return { places: all, building: b };
  }
  return parseOne(text, tanks, fallbackBuilding);
}

function parseOne(text: string, tanks: StorageTank[], fallbackBuilding: Building): { places: PlacePick[]; error?: string; building: Building } {
  const raw = s(text)
    // 바꾸기 실수로 생긴 'Rackack1' · 'Boxox1' · 'Rackafk1' · 'Rack_1' 정리
    .replace(/rack[a-z]{0,4}[\s_]*(?=\d)/gi, 'Rack')
    .replace(/box(?:ox)?[\s_]*(?=\d)/gi, 'Box')
    .replace(/cane?[\s_]*(?=\d)/gi, 'Cane');
  if (!raw) return { places: [], error: '위치가 비어 있습니다', building: fallbackBuilding };
  const bm = raw.match(/^(\d{2})/);
  // 21 · 82 같은 오타는 가까운 동으로
  const building: Building = bm ? (bm[1].startsWith('8') ? '81' : bm[1].startsWith('2') ? '20' : fallbackBuilding) : fallbackBuilding;
  const lower = raw.toLowerCase();
  const ri = lower.search(/rack/);
  if (ri < 0) return { places: [], error: 'Rack을 찾지 못했습니다', building };
  const tankRaw = raw.slice(bm ? 2 : 0, ri).replace(/^[\s\-_]+|[\s\-_]+$/g, '');
  const tank = findTank(tanks, building, tankRaw);
  if (!tank) return { places: [], error: `탱크 '${tankRaw || '(없음)'}'을(를) 앱 탱크와 맞추지 못했습니다`, building };
  const re = /(rack)\s*(\d+)|(box|cane|can)\s*(\d+)|(site)|(\d+)\s*[-~]\s*(\d+)|(\d+)/gi;
  let rack = 0, unit = 0;
  const acc = new Map<string, Set<number>>();
  let m: RegExpExecArray | null;
  const body = raw.slice(ri);
  while ((m = re.exec(body))) {
    if (m[1]) { rack = Number(m[2]); unit = 0; continue; }
    if (m[3]) { unit = Number(m[4]); continue; }
    if (m[5]) continue;
    if (!rack || !unit) continue;
    const key = `${rack}|${unit}`;
    if (!acc.has(key)) acc.set(key, new Set());
    const set = acc.get(key)!;
    if (m[6]) {
      const a = Number(m[6]), b = Number(m[7]);
      if (b < a || b - a > 200) return { places: [], error: `범위 '${m[0]}'이(가) 이상합니다`, building };
      for (let i = a; i <= b; i++) set.add(i);
    } else set.add(Number(m[8]));
  }
  const places: PlacePick[] = [];
  for (const [key, set] of acc) {
    const [r, u] = key.split('|').map(Number);
    if (!set.size) continue;
    if (!tank.racks.includes(r)) return { places: [], error: `${tank.name}에 Rack${r}이(가) 없습니다`, building };
    if (u < 1 || u > tank.units_per_rack) return { places: [], error: `${tank.name} Rack${r}에 ${tank.layout === 'cane' ? 'Cane' : 'Box'}${u}이(가) 없습니다`, building };
    const cap = capacity(tank, r, u);
    const bad = [...set].filter((p) => p < 1 || p > cap);
    if (bad.length) return { places: [], error: `${tank.layout === 'cane' ? 'Cane' : 'Box'}${u}은(는) ${cap}칸인데 ${bad.join(', ')}번 자리가 있습니다`, building };
    places.push({ tank_id: tank.id, rack: r, box: u, positions: [...set].sort((a, b) => a - b) });
  }
  if (!places.length) return { places: [], error: '자리 번호를 찾지 못했습니다', building };
  return { places, building };
}

/** 머리글 줄과 열 위치 찾기 */
function headerOf(rows: unknown[][]): { at: number; col: Record<string, number> } | null {
  for (let i = 0; i < Math.min(rows.length, 8); i++) {
    const r = (rows[i] || []).map((c) => s(c).replace(/\s/g, ''));
    if (r.includes('명칭') && r.includes('위치')) {
      const find = (...names: string[]) => r.findIndex((c) => names.some((n) => c === n || c.startsWith(n)));
      return {
        at: i,
        col: {
          date: find('일자', '날짜'), name: find('명칭'), passage: find('passage'), host: find('숙주생물체'), gene: find('삽입유전자'),
          donor: find('공여생물체'), qty: find('보관량'), note: find('비고'), stable: find('Stable', 'stablecell', 'stable'),
          place: find('위치'), maker: find('취급자'),
        },
      };
    }
  }
  return null;
}

/** ‘20동 세부’ · ‘81동 세부’ 박스 지도 → 자리별 적힌 이름 (key: tank_id|rack|box|pos) */
export function parseBoxMaps(sheets: SheetRows[], tanks: StorageTank[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const sh of sheets) {
    const bm = sh.name.match(/(20|81)\s*동/);
    if (!bm || !/세부/.test(sh.name)) continue;
    const building = bm[1] as Building;
    const rows = sh.rows;
    let last: { tank: string; rack: number; box: number } | null = null;
    let i = 0;
    while (i < rows.length) {
      const a = s(rows[i]?.[0]);
      const rm = a.match(/rack\s*(\d+)/i);
      const tankRaw = rm ? a.slice(0, a.toLowerCase().indexOf('rack')).replace(/^\d{2}/, '') : '';
      const tank = rm ? findTank(tanks, building, tankRaw) : undefined;
      if (!tank || !rm) { i++; continue; }
      const rack = Number(rm[1]);
      if (tank.layout === 'cane') {
        // 묶음마다: 머리글(Cane1..Cane10) + Site1~5 다섯 줄
        let j = i;
        while (j < rows.length && (j === i || !s(rows[j]?.[0]))) {
          const hdr = rows[j] || [];
          const canes = hdr.map((c, k) => [k, s(c).match(/^cane\s*(\d+)/i)] as const).filter(([, m]) => m).map(([k, m]) => [k, Number(m![1])] as const);
          if (!canes.length) { j++; continue; }
          for (let site = 1; site <= 5; site++) {
            const r = rows[j + site] || [];
            if (!new RegExp(`^site\\s*${site}$`, 'i').test(s(r[1]))) break;
            for (const [k, cane] of canes) { const v = s(r[k]); if (v) out.set(`${tank.id}|${rack}|${cane}|${site}`, v); }
          }
          j += 6;
        }
        i = j;
        continue;
      }
      const bx = a.match(/box\s*(\d+)/i);
      const box: number = bx ? Number(bx[1]) : last && last.tank === tank.id && last.rack === rack ? last.box + 1 : 1;
      last = { tank: tank.id, rack, box };
      const width = Math.round(Math.sqrt(capacity(tank, rack, box))) === 9 ? 9 : 10;
      let j = i;
      if (!s(rows[j]?.[1]) && /^1(\.0)?$/.test(s(rows[j]?.[2]))) j++; // 열 번호 머리글 줄
      let pos = 0;
      let first = true;
      while (j < rows.length && (first || !s(rows[j]?.[0]))) {
        first = false;
        const r = rows[j] || [];
        if (!s(r[1])) break;
        for (let k = 0; k < width; k++) { pos++; const v = s(r[2 + k]); if (v) out.set(`${tank.id}|${rack}|${box}|${pos}`, v); }
        j++;
      }
      i = j;
    }
  }
  return out;
}

const loose = (v: string) => v.toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
/** 지도에 적힌 이름과 목록의 명칭이 같은 세포로 보이는가 */
export function sameCell(a: string, b: string): boolean {
  const x = loose(a), y = loose(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x) || (x.length >= 5 && y.length >= 5 && x.slice(0, 5) === y.slice(0, 5));
}

interface Row { sheet: string; rowNo: number; building: Building; name: string; where: string; places: PlacePick[]; r: unknown[]; get: (r: unknown[], k: string) => unknown }

export function convertCellSheets(sheets: SheetRows[], tanks: StorageTank[], migratedAt: string, opts: { mapOnly?: boolean; occupied?: Set<string> } = {}): CellImport & { mapOnly: number } {
  const out: CellImport & { mapOnly: number } = { lots: [], vials: [], logs: [], problems: [], stats: [], mapOnly: 0 };
  const map = parseBoxMaps(sheets, tanks);
  const rows: Row[] = [];
  const stats = new Map<string, CellImport['stats'][number]>();
  // 1단계: 줄마다 위치 읽기
  for (const sh of sheets) {
    const bm = sh.name.match(/(20|81)\s*동/);
    if (!bm || !/cell\s*list/i.test(sh.name)) continue;
    const building = bm[1] as Building;
    const h = headerOf(sh.rows);
    if (!h) { out.problems.push({ sheet: sh.name, row: 0, name: '', where: '', msg: '머리글(명칭 · 위치)을 찾지 못해 이 탭을 건너뜁니다', level: 'skip' }); continue; }
    const st = { sheet: sh.name, rows: 0, lots: 0, vials: 0, skipped: 0 };
    stats.set(sh.name, st);
    out.stats.push(st);
    const c = h.col;
    const get = (r: unknown[], k: string) => (c[k] >= 0 ? r[c[k]] : '');
    for (let i = h.at + 1; i < sh.rows.length; i++) {
      const r = sh.rows[i] || [];
      const name = s(get(r, 'name'));
      const where = s(get(r, 'place'));
      if (!name && !where) continue;
      st.rows++;
      const rowNo = i + 1;
      if (!name) { out.problems.push({ sheet: sh.name, row: rowNo, name, where, msg: '명칭이 비어 있어 건너뜁니다', level: 'skip' }); st.skipped++; continue; }
      const p = parsePlace(where, tanks, building);
      if (p.error) { out.problems.push({ sheet: sh.name, row: rowNo, name, where, msg: p.error, level: 'skip' }); st.skipped++; continue; }
      rows.push({ sheet: sh.name, rowNo, building: p.building, name, where, places: p.places, r, get });
    }
  }
  // 2단계: 같은 자리를 여러 줄이 적었으면 박스 지도의 이름과 맞는 줄에 준다 (없으면 먼저 적힌 줄)
  const claim = new Map<string, Row[]>();
  for (const row of rows) for (const pl of row.places) for (const pos of pl.positions) {
    const k = `${pl.tank_id}|${pl.rack}|${pl.box}|${pos}`;
    if (!claim.has(k)) claim.set(k, []);
    claim.get(k)!.push(row);
  }
  const owner = new Map<string, Row>();
  for (const [k, list] of claim) {
    if (opts.occupied?.has(k)) continue;
    const onMap = map.get(k);
    owner.set(k, (onMap && list.find((x) => sameCell(x.name, onMap))) || list[0]);
  }
  const label = (row: Row) => `${row.sheet.replace(' cell list total', '')} ${row.rowNo}행`;
  for (const row of rows) {
    const st = stats.get(row.sheet)!;
    const prob = (msg: string, level: 'skip' | 'warn') => out.problems.push({ sheet: row.sheet, row: row.rowNo, name: row.name, where: row.where, msg, level });
    const places: PlacePick[] = [];
    const lost: string[] = [];
    for (const pl of row.places) {
      const mine = pl.positions.filter((pos) => {
        const k = `${pl.tank_id}|${pl.rack}|${pl.box}|${pos}`;
        if (owner.get(k) === row) return true;
        const o = owner.get(k);
        lost.push(o ? `${pos}번(${label(o)}에 둠)` : `${pos}번(앱에 이미 있는 자리)`);
        return false;
      });
      if (mine.length) places.push({ ...pl, positions: mine });
    }
    if (lost.length) prob(`같은 자리를 적은 줄이 여럿이라 뺀 자리: ${lost.join(', ')}`, places.length ? 'warn' : 'skip');
    if (!places.length) { st.skipped++; continue; }
    const count = places.reduce((n, x) => n + x.positions.length, 0);
    const qty = Number(s(row.get(row.r, 'qty')));
    if (Number.isFinite(qty) && qty > 0 && qty !== count && !lost.length) prob(`보관량은 ${qty}인데 위치의 자리는 ${count}곳입니다 (자리 기준으로 넣음)`, 'warn');
    const date = normDate(row.get(row.r, 'date'));
    const lot: CellLot = {
      id: `mig${row.building}_${row.rowNo}`, put_in_date: date, name: row.name, passage: s(row.get(row.r, 'passage')), selection_marker: '',
      host: s(row.get(row.r, 'host')), insert_gene: s(row.get(row.r, 'gene')), donor: s(row.get(row.r, 'donor')),
      stable: /^s(table)?/i.test(s(row.get(row.r, 'stable'))), source: '', maker: s(row.get(row.r, 'maker')), building: row.building,
      note: s(row.get(row.r, 'note')), created_by: '', migrated: true,
    };
    addLot(out, lot, places, `기존 시트 이관 (${label(row)})`, migratedAt);
    st.lots++;
    st.vials += count;
  }
  // 3단계: 박스 지도에만 있고 목록에는 없는 자리 → 이름만 있는 세포로 (Box마다 같은 이름끼리 묶음)
  const groups = new Map<string, { tank_id: string; rack: number; box: number; name: string; positions: number[] }>();
  for (const [k, name] of map) {
    if (owner.has(k) || opts.occupied?.has(k)) continue;
    const [tank_id, rack, box, pos] = k.split('|');
    const g = `${tank_id}|${rack}|${box}|${loose(name)}`;
    if (!groups.has(g)) groups.set(g, { tank_id, rack: Number(rack), box: Number(box), name, positions: [] });
    groups.get(g)!.positions.push(Number(pos));
  }
  for (const g of groups.values()) out.mapOnly += g.positions.length;
  if (opts.mapOnly) {
    let n = 0;
    for (const g of groups.values()) {
      const tank = tanks.find((t) => t.id === g.tank_id)!;
      const lot: CellLot = {
        id: `migmap_${++n}`, put_in_date: '', name: g.name, passage: '', selection_marker: '', host: '', insert_gene: '', donor: '', stable: false,
        source: '', maker: '', building: tank.building, note: '세부 지도에만 있던 자리 (목록에 정보 없음)', created_by: '', migrated: true,
      };
      addLot(out, lot, [{ tank_id: g.tank_id, rack: g.rack, box: g.box, positions: g.positions.sort((a, b) => a - b) }], '기존 시트 이관 (세부 지도에만 있음)', migratedAt);
    }
  }
  return out;
}

function addLot(out: CellImport, lot: CellLot, places: PlacePick[], why: string, migratedAt: string) {
  const logId = `${lot.id}_log`;
  const count = places.reduce((n, x) => n + x.positions.length, 0);
  out.lots.push(lot);
  out.logs.push({
    id: logId, request_id: 'migrated', created_at: lot.put_in_date ? `${lot.put_in_date}T09:00:00+09:00` : migratedAt, user_id: '', approved_by: '', approved_at: migratedAt,
    action: 'put_in', lot_id: lot.id, name: lot.name, passage: lot.passage, selection_marker: '', host: lot.host, insert_gene: lot.insert_gene, donor: lot.donor,
    note: `${why}${lot.note ? ` · ${lot.note}` : ''}`, places, count,
  });
  let k = 0;
  for (const pl of places) for (const pos of pl.positions)
    out.vials.push({ id: `${lot.id}_v${k++}`, lot_id: lot.id, tank_id: pl.tank_id, rack: pl.rack, box: pl.box, position: pos, put_log_id: logId, take_log_id: '' });
}
