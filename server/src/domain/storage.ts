// 보관 관리 공통 규칙 (서버 · 화면이 함께 씀): 탱크 구성, 위치 표기, 자리 점유, 빈 자리 추천
import type { Building, CellLot, CellVial, PlacePick, StorageRequest, StorageTank } from '../types';

export const BUILDINGS: Building[] = ['20', '81', '시흥'];
export const buildingLabel = (b: string) => (b === '시흥' ? '시흥' : `${b}동`);

/** 한 Box(또는 Cane)의 칸 수 */
export function capacity(t: StorageTank, rack: number, box: number): number {
  const o = (t.box_overrides || []).find((x) => x.rack === rack && x.box === box);
  return o ? o.positions : t.positions;
}
export function tankCapacity(t: StorageTank): number {
  let n = 0;
  for (const r of t.racks) for (let b = 1; b <= t.units_per_rack; b++) n += capacity(t, r, b);
  return n;
}
/** 그림의 열 수: 100칸 10 × 10, 81칸 9 × 9, 30칸 10 × 3, Cane은 site 5칸 한 줄 */
export function gridCols(t: StorageTank, rack: number, box: number): number {
  if (t.layout === 'cane') return capacity(t, rack, box);
  const c = capacity(t, rack, box);
  return c === 81 ? 9 : 10;
}
export const unitWord = (t: StorageTank) => (t.layout === 'cane' ? 'Cane' : 'Box');

/** 위치 표기: '20 CAR Tank_Rack1_Box2_10', Cane 탱크는 '20 Tank4_Rack6_Cane30_site3' */
export function placeLabel(t: StorageTank, rack: number, box: number, pos: number | string): string {
  return t.layout === 'cane'
    ? `${t.building} ${t.name}_Rack${rack}_Cane${box}_site${pos}`
    : `${t.building} ${t.name}_Rack${rack}_Box${box}_${pos}`;
}

/** [1,2,3,5] → '1–3, 5' */
export function rangeText(nums: number[]): string {
  const xs = Array.from(new Set(nums)).sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < xs.length; i++) {
    let j = i;
    while (j + 1 < xs.length && xs[j + 1] === xs[j] + 1) j++;
    out.push(i === j ? `${xs[i]}` : `${xs[i]}–${xs[j]}`);
    i = j;
  }
  return out.join(', ');
}

/** 고른 자리를 Box마다 한 줄로: '20 CAR Tank_Rack1_Box2_10–14 (5)' */
export function placeLines(places: PlacePick[] | null, tanks: StorageTank[]): { label: string; count: number }[] {
  return (places || []).filter((p) => p.positions.length).map((p) => {
    const t = tanks.find((x) => x.id === p.tank_id);
    return { label: t ? placeLabel(t, p.rack, p.box, rangeText(p.positions)) : `${p.tank_id} ${p.rack}-${p.box}-${rangeText(p.positions)}`, count: p.positions.length };
  });
}
export const placeCount = (places: PlacePick[] | null) => (places || []).reduce((n, p) => n + p.positions.length, 0);

/** 활성 vial을 Box별로 묶어 PlacePick으로 */
export function vialsToPlaces(vials: CellVial[]): PlacePick[] {
  const m = new Map<string, PlacePick>();
  for (const v of vials) {
    const k = `${v.tank_id}|${v.rack}|${v.box}`;
    const p = m.get(k) || { tank_id: v.tank_id, rack: v.rack, box: v.box, positions: [] };
    p.positions.push(v.position);
    m.set(k, p);
  }
  return Array.from(m.values()).map((p) => ({ ...p, positions: p.positions.sort((a, b) => a - b) }));
}

export type SlotState =
  | { state: 'stored'; lot_id: string; vial_id: string; hold?: string }
  | { state: 'put_pending'; request_id: string; requester_id: string };
export const slotKey = (tank: string, rack: number, box: number, pos: number) => `${tank}|${rack}|${box}|${pos}`;

/** 보관 중인 vial + 승인 대기 Put in 자리 + 승인 대기 Take out 표시 */
export function occupancy(vials: CellVial[], pending: StorageRequest[]): Map<string, SlotState> {
  const m = new Map<string, SlotState>();
  for (const v of vials) if (!v.take_log_id) m.set(slotKey(v.tank_id, v.rack, v.box, v.position), { state: 'stored', lot_id: v.lot_id, vial_id: v.id });
  for (const r of pending) {
    if (r.status !== 'pending' || r.target !== 'cell') continue;
    if (r.action === 'put_in') for (const p of r.places || []) for (const pos of p.positions) m.set(slotKey(p.tank_id, p.rack, p.box, pos), { state: 'put_pending', request_id: r.id, requester_id: r.requester_id });
    if (r.action === 'take_out') {
      const ids = new Set(r.vial_ids || []);
      m.forEach((s, k) => { if (s.state === 'stored' && ids.has(s.vial_id)) m.set(k, { ...s, hold: r.id }); });
    }
  }
  return m;
}

/** Box · Cane 하나의 빈 자리 수 */
export function freeIn(t: StorageTank, rack: number, box: number, occ: Map<string, SlotState>): number {
  let n = 0;
  for (let p = 1; p <= capacity(t, rack, box); p++) if (!occ.has(slotKey(t.id, rack, box, p))) n++;
  return n;
}

/** Put in 자리 검사: 구성 안 · 비어 있음 · 중복 없음. 문제가 있으면 문구, 없으면 null */
export function checkPutPlaces(tanks: StorageTank[], building: string, places: PlacePick[], occ: Map<string, SlotState>, ignoreRequest?: string): string | null {
  if (!places.length || !placeCount(places)) return '보관위치를 고르세요.';
  const seen = new Set<string>();
  for (const p of places) {
    const t = tanks.find((x) => x.id === p.tank_id && x.active !== false);
    if (!t) return '없는 탱크입니다.';
    if (t.building !== building) return '한 신청의 자리는 같은 동 안에서 골라야 합니다.';
    if (!t.racks.includes(p.rack)) return `${t.name}에는 Rack ${p.rack}이 없습니다.`;
    if (!(p.box >= 1 && p.box <= t.units_per_rack)) return `${t.name} Rack ${p.rack}에는 ${unitWord(t)} ${p.box}이 없습니다.`;
    const cap = capacity(t, p.rack, p.box);
    for (const pos of p.positions) {
      if (!(Number.isInteger(pos) && pos >= 1 && pos <= cap)) return `${placeLabel(t, p.rack, p.box, pos)}: 자리 번호가 칸 수(${cap})를 넘습니다.`;
      const k = slotKey(t.id, p.rack, p.box, pos);
      if (seen.has(k)) return `${placeLabel(t, p.rack, p.box, pos)}를 두 번 골랐습니다.`;
      seen.add(k);
      const s = occ.get(k);
      if (s && !(s.state === 'put_pending' && s.request_id === ignoreRequest)) return `${placeLabel(t, p.rack, p.box, pos)}는 이미 ${s.state === 'stored' ? '보관 중' : '다른 신청이 승인 대기 중'}인 자리입니다.`;
    }
  }
  return null;
}

export interface Recommendation { places: PlacePick[]; reason: string }

function tankUnits(t: StorageTank): { rack: number; box: number }[] {
  const out: { rack: number; box: number }[] = [];
  for (const r of t.racks) for (let b = 1; b <= t.units_per_rack; b++) out.push({ rack: r, box: b });
  return out;
}
function freeList(t: StorageTank, rack: number, box: number, occ: Map<string, SlotState>): number[] {
  const out: number[] = [];
  for (let p = 1; p <= capacity(t, rack, box); p++) if (!occ.has(slotKey(t.id, rack, box, p))) out.push(p);
  return out;
}
/** 한 Box 안에서 count개가 이어서 비어 있는 첫 자리 */
function firstRun(t: StorageTank, rack: number, box: number, occ: Map<string, SlotState>, count: number, from = 1): number[] | null {
  const cap = capacity(t, rack, box);
  let run: number[] = [];
  for (let p = from; p <= cap; p++) {
    if (occ.has(slotKey(t.id, rack, box, p))) run = [];
    else { run.push(p); if (run.length === count) return run; }
  }
  return null;
}

/**
 * 빈 자리 추천 후보들 (앞에서부터 차례로 '다른 자리 추천'):
 * ① 같은 동에 같은 이름의 세포가 든 Box 옆 → ② 고른 탱크 앞쪽의 이어진 빈 자리 → ③ 이어진 Box · Cane에 나눔 → ④ 같은 동의 다른 탱크
 */
export function recommendCandidates(opts: {
  tanks: StorageTank[]; building: string; tankId?: string; count: number; name?: string;
  lots: CellLot[]; vials: CellVial[]; occ: Map<string, SlotState>; limit?: number;
}): Recommendation[] {
  const { building, count, occ } = opts;
  const limit = opts.limit ?? 8;
  if (!(count >= 1 && count <= 200)) return [];
  const tanks = opts.tanks.filter((t) => t.building === building && t.active !== false).sort((a, b) => a.sort_order - b.sort_order);
  if (!tanks.length) return [];
  const out: Recommendation[] = [];
  const seen = new Set<string>();
  const push = (places: PlacePick[], reason: string) => {
    const key = JSON.stringify(places);
    if (seen.has(key) || out.length >= limit) return;
    seen.add(key);
    out.push({ places, reason });
  };
  // ① 같은 이름의 세포
  const nm = (opts.name || '').trim().toLowerCase();
  if (nm) {
    const lotIds = new Set(opts.lots.filter((l) => l.building === building && l.name.trim().toLowerCase() === nm).map((l) => l.id));
    const boxes = new Map<string, { t: StorageTank; rack: number; box: number; last: number }>();
    for (const v of opts.vials) {
      if (v.take_log_id || !lotIds.has(v.lot_id)) continue;
      const t = tanks.find((x) => x.id === v.tank_id);
      if (!t) continue;
      const k = `${t.id}|${v.rack}|${v.box}`;
      const cur = boxes.get(k);
      boxes.set(k, { t, rack: v.rack, box: v.box, last: Math.max(cur?.last ?? 0, v.position) });
    }
    boxes.forEach(({ t, rack, box, last }) => {
      const after = freeList(t, rack, box, occ).filter((p) => p > last);
      const before = freeList(t, rack, box, occ).filter((p) => p < last);
      const pick = [...after, ...before].slice(0, count);
      if (pick.length === count) push([{ tank_id: t.id, rack, box, positions: pick.sort((a, b) => a - b) }], `같은 이름의 세포(${opts.name})가 든 ${unitWord(t)} 옆 자리입니다.`);
    });
  }
  const ordered = opts.tankId ? [...tanks.filter((t) => t.id === opts.tankId), ...tanks.filter((t) => t.id !== opts.tankId)] : tanks;
  ordered.forEach((t, ti) => {
    const other = ti > 0 && !!opts.tankId;
    // ② 한 곳에 이어서
    for (const u of tankUnits(t)) {
      const run = firstRun(t, u.rack, u.box, occ, count);
      if (run) push([{ tank_id: t.id, rack: u.rack, box: u.box, positions: run }], other ? `고른 탱크에 자리가 없어 같은 동의 ${t.name}에서 찾았습니다.` : `${t.name}의 앞쪽에서 이어서 비어 있는 첫 자리입니다.`);
      if (out.length >= limit) return;
    }
    // ③ 통째로 빈 곳부터 이어진 Box · Cane에 나눔
    const units = tankUnits(t);
    for (let i = 0; i < units.length; i++) {
      if (freeIn(t, units[i].rack, units[i].box, occ) !== capacity(t, units[i].rack, units[i].box)) continue;
      const places: PlacePick[] = [];
      let left = count;
      for (let j = i; j < units.length && left > 0; j++) {
        const free = freeList(t, units[j].rack, units[j].box, occ).slice(0, left);
        if (!free.length) break;
        places.push({ tank_id: t.id, rack: units[j].rack, box: units[j].box, positions: free });
        left -= free.length;
      }
      if (left === 0 && places.length > 1) push(places, `한 ${unitWord(t)}에 다 들어가지 않아 이어진 ${unitWord(t)} ${places.length}곳에 나눴습니다${other ? ` (${t.name})` : ''}.`);
      if (out.length >= limit) return;
    }
  });
  return out;
}
