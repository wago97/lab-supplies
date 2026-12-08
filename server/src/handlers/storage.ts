// 보관 관리: Cell(LN2 탱크) · E.coli stock(딥프리저) 신청 → 승인 → 기록 · 보관 현황
import type { Ctx } from '../ctx';
import type { Building, CellPayload, EcoliPayload, PlacePick, StorageRequest, StorageSettings, StorageTank } from '../types';
import { DEFAULT_STORAGE_SETTINGS } from '../types';
import { fail, kstDate, kstIso, newId, num, uniq } from '../util';
import { audit } from '../domain/audit';
import { deliver } from '../domain/notify';
import { isAdminish } from '../domain/scope';
import { BUILDINGS, buildingLabel, checkPutPlaces, occupancy, placeCount, placeLines, vialsToPlaces } from '../domain/storage';
import { reasonOf } from './common';

export function getStorageSettings(ctx: Pick<Ctx, 'db'>): StorageSettings {
  const v = (ctx.db.get('settings', 'storage')?.value || {}) as Partial<StorageSettings>;
  return { ...DEFAULT_STORAGE_SETTINGS, ...v, facility_no: { ...DEFAULT_STORAGE_SETTINGS.facility_no, ...(v.facility_no || {}) } };
}

const str = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);
const isUpcoming = (st: StorageSettings, ctx: Ctx, b: string) =>
  !!st.upcoming[b] || !ctx.db.all('storage_tanks').some((t) => t.building === b && t.active !== false);

function storageAdmins(ctx: Ctx): string[] {
  return ctx.db.all('users').filter((u) => u.active && (u.roles || []).some((r) => r === 'admin_officer' || r === 'site_admin')).map((u) => u.id);
}

/** 보관 화면에 필요한 데이터 한 번에 */
export function data(ctx: Ctx) {
  const admin = isAdminish(ctx.scope);
  const reqs = ctx.db.all('storage_requests');
  return {
    settings: getStorageSettings(ctx),
    tanks: ctx.db.all('storage_tanks').slice().sort((a, b) => a.sort_order - b.sort_order),
    lots: ctx.db.all('cell_lots'),
    vials: ctx.db.all('cell_vials').filter((v) => !v.take_log_id),
    pending: reqs.filter((r) => r.status === 'pending'),
    mine: reqs.filter((r) => r.requester_id === ctx.user.id).sort((a, b) => b.requested_at.localeCompare(a.requested_at)),
    stocks: ctx.db.all('ecoli_stocks').filter((s) => s.quantity > 0),
    cellLogs: ctx.db.all('cell_logs').slice().sort((a, b) => b.created_at.localeCompare(a.created_at)),
    ecoliLogs: ctx.db.all('ecoli_logs').slice().sort((a, b) => b.created_at.localeCompare(a.created_at)),
    enrollment: Object.fromEntries(ctx.db.all('users').map((u) => [u.id, u.enrollment])),
    canApprove: admin,
  };
}

function cellPayload(p: any, st: StorageSettings): CellPayload {
  const b = str(p.building) as Building;
  if (!BUILDINGS.includes(b)) fail('bad_input', '보관 동을 고르세요.');
  const out: CellPayload = {
    date: /^\d{4}-\d{2}-\d{2}$/.test(str(p.date)) ? str(p.date) : '', name: str(p.name, 120), passage: str(p.passage, 40),
    selection_marker: str(p.selection_marker, 80), host: str(p.host, 80), insert_gene: str(p.insert_gene, 200), donor: str(p.donor, 120),
    note: str(p.note, 500), stable: !!p.stable, maker: str(p.maker, 60), source: str(p.source, 200), building: b,
  };
  if (!out.name) fail('bad_input', '명칭을 입력하세요.');
  if (!out.date) fail('bad_input', '일자를 입력하세요.');
  if (out.host && !st.cell_host_options.includes(out.host)) fail('bad_input', '숙주생물체는 목록에서 고르세요 (없으면 ‘기타’).');
  if (out.selection_marker && !st.cell_marker_options.includes(out.selection_marker)) fail('bad_input', 'Selection marker는 목록에서 고르세요 (없으면 ‘기타’).');
  return out;
}

function ecoliPayload(ctx: Ctx, p: any, st: StorageSettings): EcoliPayload {
  const out: EcoliPayload = {
    date: /^\d{4}-\d{2}-\d{2}$/.test(str(p.date)) ? str(p.date) : '', name: str(p.name, 120), host: str(p.host, 80),
    insert_gene: str(p.insert_gene, 200), donor: str(p.donor, 120), selection_marker: str(p.selection_marker, 80),
    site_id: str(p.site_id), place_detail: str(p.place_detail, 200), maker: str(p.maker, 60), note: str(p.note, 500),
  };
  if (!out.name) fail('bad_input', '명칭을 입력하세요.');
  if (!out.date) fail('bad_input', '일자를 입력하세요.');
  if (!ctx.db.get('sites', out.site_id)) fail('bad_input', '보관장소(사이트)를 고르세요.');
  if (!out.host || !st.ecoli_host_options.includes(out.host)) fail('bad_input', '숙주생물체를 목록에서 고르세요 (없으면 ‘기타’).');
  if (out.selection_marker && !st.ecoli_marker_options.includes(out.selection_marker)) fail('bad_input', 'Selection marker는 목록에서 고르세요.');
  return out;
}

function cleanPlaces(raw: any): PlacePick[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((p: any) => ({
    tank_id: str(p.tank_id), rack: Number(p.rack), box: Number(p.box),
    positions: uniq<number>((Array.isArray(p.positions) ? p.positions : []).map(Number)).sort((a, b) => a - b),
  })).filter((p) => p.positions.length);
}

/** 승인 대기 중인 E.coli Take out 수량 */
function ecoliHeld(ctx: Ctx, stockId: string, exceptId?: string) {
  return ctx.db.all('storage_requests').filter((r) => r.status === 'pending' && r.target === 'ecoli' && r.action === 'take_out' && r.stock_id === stockId && r.id !== exceptId)
    .reduce((n, r) => n + (r.quantity || 0), 0);
}

/** 신청 검사 (신청할 때와 승인할 때 같은 규칙) — 문제가 있으면 문구 */
export function checkRequest(ctx: Ctx, r: StorageRequest): string | null {
  const st = getStorageSettings(ctx);
  const tanks = ctx.db.all('storage_tanks');
  if (r.target === 'cell') {
    const pending = ctx.db.all('storage_requests').filter((x) => x.status === 'pending' && x.id !== r.id);
    const occ = occupancy(ctx.db.all('cell_vials'), pending);
    if (r.action === 'put_in') {
      const b = (r.payload as CellPayload)?.building;
      if (isUpcoming(st, ctx, b)) return `${buildingLabel(b)} Cell 보관은 업데이트 예정이라 아직 신청을 받지 않습니다.`;
      return checkPutPlaces(tanks, b, r.places || [], occ);
    }
    const lot = ctx.db.get('cell_lots', r.lot_id);
    if (!lot) return '세포를 찾을 수 없습니다.';
    const ids = r.vial_ids || [];
    if (!ids.length) return '꺼낼 자리를 고르세요.';
    for (const id of ids) {
      const v = ctx.db.get('cell_vials', id);
      if (!v || v.lot_id !== lot.id || v.take_log_id) return '이미 꺼냈거나 이 세포가 아닌 자리가 있습니다.';
      const s = occ.get(`${v.tank_id}|${v.rack}|${v.box}|${v.position}`);
      if (s?.state === 'stored' && s.hold) return '다른 Take out 신청이 승인 대기 중인 자리가 있습니다.';
    }
    return null;
  }
  if (r.action === 'put_in') return (r.quantity || 0) >= 1 ? null : '보관량은 1 이상이어야 합니다.';
  const stock = ctx.db.get('ecoli_stocks', r.stock_id);
  if (!stock) return 'stock을 찾을 수 없습니다.';
  const avail = stock.quantity - ecoliHeld(ctx, stock.id, r.id);
  if (!((r.quantity || 0) >= 1 && (r.quantity || 0) <= avail)) return `꺼낼 수 있는 수량은 ${avail}개입니다.`;
  return null;
}

export function describe(ctx: Ctx, r: StorageRequest): string {
  const tanks = ctx.db.all('storage_tanks');
  const kind = r.target === 'cell' ? 'Cell' : 'E.coli';
  const act = r.action === 'put_in' ? 'Put in' : 'Take out';
  if (r.target === 'cell') {
    const name = r.action === 'put_in' ? (r.payload as CellPayload)?.name : ctx.db.get('cell_lots', r.lot_id)?.name;
    return `${kind} ${act} · ${name} · ${r.quantity}개 · ${placeLines(r.places, tanks).map((l) => l.label).join(', ')}`;
  }
  const name = r.action === 'put_in' ? (r.payload as EcoliPayload)?.name : ctx.db.get('ecoli_stocks', r.stock_id)?.name;
  return `${kind} ${act} · ${name} · ${r.quantity}개`;
}

export function request(ctx: Ctx, p: any) {
  const st = getStorageSettings(ctx);
  const target = p.target === 'ecoli' ? 'ecoli' : 'cell';
  const action = p.action === 'take_out' ? 'take_out' : 'put_in';
  const r: StorageRequest = {
    id: newId('srq'), target, action, status: 'pending', requester_id: ctx.user.id, requested_at: kstIso(ctx.now),
    payload: null, lot_id: '', stock_id: '', places: null, vial_ids: null, quantity: null, decided_by: '', decided_at: '', reject_reason: '', canceled_at: '',
  };
  if (target === 'cell' && action === 'put_in') {
    r.payload = cellPayload(p.payload || {}, st);
    r.places = cleanPlaces(p.places);
    r.quantity = placeCount(r.places);
  } else if (target === 'cell') {
    r.lot_id = str(p.lot_id);
    r.vial_ids = uniq((Array.isArray(p.vial_ids) ? p.vial_ids : []).map(String));
    const vials = r.vial_ids.map((id) => ctx.db.get('cell_vials', id)).filter(Boolean) as any[];
    r.places = vialsToPlaces(vials);
    r.quantity = r.vial_ids.length;
    r.payload = { note: str(p.payload?.note, 500) };
  } else if (action === 'put_in') {
    r.payload = ecoliPayload(ctx, p.payload || {}, st);
    r.quantity = num(p.quantity);
  } else {
    r.stock_id = str(p.stock_id);
    r.quantity = num(p.quantity);
    r.payload = { note: str(p.payload?.note, 500) };
  }
  const problem = checkRequest(ctx, r);
  if (problem) fail('bad_input', problem);
  const row = ctx.db.insert('storage_requests', r);
  audit(ctx, 'storage', row.id, 'request', '', 'pending', describe(ctx, row));
  deliver(ctx, [{ userIds: storageAdmins(ctx), kind: 'storage_request', title: '보관 신청이 들어왔습니다', lines: [describe(ctx, row)] }], !!p.email);
  return { request: row };
}

export function cancel(ctx: Ctx, p: any) {
  const r = ctx.db.get('storage_requests', str(p.id)) || fail('not_found', '신청을 찾을 수 없습니다.');
  if (r.requester_id !== ctx.user.id) fail('forbidden', '본인이 낸 신청만 취소할 수 있습니다.');
  if (r.status !== 'pending') fail('bad_state', '승인 대기 중인 신청만 취소할 수 있습니다.');
  audit(ctx, 'storage', r.id, 'cancel', 'pending', 'canceled');
  return { request: ctx.db.update('storage_requests', r.id, { status: 'canceled', canceled_at: kstIso(ctx.now) }) };
}

function requireStorageAdmin(ctx: Ctx) {
  if (!isAdminish(ctx.scope)) fail('forbidden', '보관 신청은 행정담당자 또는 사이트 관리자가 승인합니다.');
}

/** 승인 대기 목록 + 자동 확인, 처리한 신청 */
export function approvalsList(ctx: Ctx) {
  requireStorageAdmin(ctx);
  const all = ctx.db.all('storage_requests');
  return {
    pending: all.filter((r) => r.status === 'pending').sort((a, b) => a.requested_at.localeCompare(b.requested_at)).map((r) => ({ ...r, check: checkRequest(ctx, r) })),
    done: all.filter((r) => r.status === 'approved' || r.status === 'rejected').sort((a, b) => b.decided_at.localeCompare(a.decided_at)),
  };
}

function applyApproval(ctx: Ctx, r: StorageRequest) {
  const at = kstIso(ctx.now);
  const base = { request_id: r.id, created_at: r.requested_at, user_id: r.requester_id, approved_by: ctx.user.id, approved_at: at };
  if (r.target === 'cell' && r.action === 'put_in') {
    const pl = r.payload as CellPayload;
    const lot = ctx.db.insert('cell_lots', {
      id: newId('lot'), put_in_date: pl.date, name: pl.name, passage: pl.passage, selection_marker: pl.selection_marker, host: pl.host,
      insert_gene: pl.insert_gene, donor: pl.donor, stable: pl.stable, source: pl.source, maker: pl.maker, building: pl.building, note: pl.note,
      created_by: r.requester_id,
    });
    const log = ctx.db.insert('cell_logs', {
      id: newId('clg'), ...base, action: 'put_in', lot_id: lot.id, name: pl.name, passage: pl.passage, selection_marker: pl.selection_marker,
      host: pl.host, insert_gene: pl.insert_gene, donor: pl.donor, note: pl.note, places: r.places, count: r.quantity || 0,
    });
    for (const p of r.places || []) for (const pos of p.positions)
      ctx.db.insert('cell_vials', { id: newId('vial'), lot_id: lot.id, tank_id: p.tank_id, rack: p.rack, box: p.box, position: pos, put_log_id: log.id, take_log_id: '' });
    return ctx.db.update('storage_requests', r.id, { lot_id: lot.id });
  }
  if (r.target === 'cell') {
    const lot = ctx.db.get('cell_lots', r.lot_id)!;
    const log = ctx.db.insert('cell_logs', {
      id: newId('clg'), ...base, action: 'take_out', lot_id: lot.id, name: lot.name, passage: lot.passage, selection_marker: lot.selection_marker,
      host: lot.host, insert_gene: lot.insert_gene, donor: lot.donor, note: (r.payload as any)?.note || '', places: r.places, count: r.quantity || 0,
    });
    for (const id of r.vial_ids || []) ctx.db.update('cell_vials', id, { take_log_id: log.id });
    return r;
  }
  if (r.action === 'put_in') {
    const pl = r.payload as EcoliPayload;
    const maker = ctx.db.all('users').find((u) => u.name === pl.maker);
    const stock = ctx.db.insert('ecoli_stocks', {
      id: newId('eco'), date: pl.date, name: pl.name, host: pl.host, insert_gene: pl.insert_gene, donor: pl.donor, selection_marker: pl.selection_marker,
      site_id: pl.site_id, place_detail: pl.place_detail, quantity: r.quantity || 0, maker: pl.maker, maker_user_id: maker?.id || (pl.maker ? '' : r.requester_id),
      migrated_kind: '', note: pl.note, created_by: r.requester_id,
    });
    ctx.db.insert('ecoli_logs', {
      id: newId('elg'), ...base, stock_id: stock.id, action: 'put_in', name: pl.name, host: pl.host, insert_gene: pl.insert_gene, donor: pl.donor,
      selection_marker: pl.selection_marker, site_id: pl.site_id, place_detail: pl.place_detail, quantity: r.quantity || 0, note: pl.note,
    });
    return ctx.db.update('storage_requests', r.id, { stock_id: stock.id });
  }
  const s = ctx.db.get('ecoli_stocks', r.stock_id)!;
  ctx.db.update('ecoli_stocks', s.id, { quantity: s.quantity - (r.quantity || 0) });
  ctx.db.insert('ecoli_logs', {
    id: newId('elg'), ...base, stock_id: s.id, action: 'take_out', name: s.name, host: s.host, insert_gene: s.insert_gene, donor: s.donor,
    selection_marker: s.selection_marker, site_id: s.site_id, place_detail: s.place_detail, quantity: r.quantity || 0, note: (r.payload as any)?.note || '',
  });
  return r;
}

export function approve(ctx: Ctx, p: any) {
  requireStorageAdmin(ctx);
  const ids: string[] = Array.isArray(p.ids) ? p.ids : [];
  if (!ids.length) fail('bad_input', '승인할 신청을 고르세요.');
  const at = kstIso(ctx.now);
  const done = ids.map((id) => {
    const r = ctx.db.get('storage_requests', id) || fail('not_found', '신청을 찾을 수 없습니다.');
    if (r.status !== 'pending') fail('bad_state', '이미 처리된 신청이 있습니다. 새로고침하세요.');
    const problem = checkRequest(ctx, r);
    if (problem) fail('bad_input', `${describe(ctx, r)}: ${problem}`);
    applyApproval(ctx, r);
    audit(ctx, 'storage', r.id, 'approve', 'pending', 'approved');
    return ctx.db.update('storage_requests', r.id, { status: 'approved', decided_by: ctx.user.id, decided_at: at });
  });
  deliver(ctx, done.map((r) => ({ userIds: [r.requester_id], kind: 'storage_approved', title: '보관 신청이 승인되었습니다', lines: [describe(ctx, r)] })), !!p.email);
  return { requests: done };
}

export function reject(ctx: Ctx, p: any) {
  requireStorageAdmin(ctx);
  const reason = reasonOf(p);
  const ids: string[] = Array.isArray(p.ids) ? p.ids : [];
  if (!ids.length) fail('bad_input', '반려할 신청을 고르세요.');
  const at = kstIso(ctx.now);
  const done = ids.map((id) => {
    const r = ctx.db.get('storage_requests', id) || fail('not_found', '신청을 찾을 수 없습니다.');
    if (r.status !== 'pending') fail('bad_state', '이미 처리된 신청이 있습니다. 새로고침하세요.');
    audit(ctx, 'storage', r.id, 'reject', 'pending', 'rejected', reason);
    return ctx.db.update('storage_requests', r.id, { status: 'rejected', decided_by: ctx.user.id, decided_at: at, reject_reason: reason });
  });
  deliver(ctx, done.map((r) => ({ userIds: [r.requester_id], kind: 'storage_rejected', title: '보관 신청이 반려되었습니다', lines: [`${describe(ctx, r)} — ${reason}`] })), !!p.email);
  return { requests: done };
}

// ── 설정 (사이트 관리자) ──
export function saveSettings(ctx: Ctx, p: any) {
  if (!ctx.scope.siteAdmin) fail('forbidden', '보관 관리 설정은 사이트 관리자만 바꿉니다.');
  const cur = getStorageSettings(ctx);
  const v = p.value || {};
  const list = (x: unknown, fb: string[]) => (Array.isArray(x) ? uniq(x.map((s) => str(s, 80)).filter(Boolean)) : fb);
  const next: StorageSettings = {
    facility_no: { ...cur.facility_no, ...(v.facility_no || {}) },
    upcoming: v.upcoming && typeof v.upcoming === 'object' ? v.upcoming : cur.upcoming,
    facility_grade: v.facility_grade !== undefined ? str(v.facility_grade, 40) : cur.facility_grade,
    manager: v.manager !== undefined ? str(v.manager, 40) : cur.manager,
    cell_host_options: list(v.cell_host_options, cur.cell_host_options),
    cell_marker_options: list(v.cell_marker_options, cur.cell_marker_options),
    ecoli_host_options: list(v.ecoli_host_options, cur.ecoli_host_options),
    ecoli_marker_options: list(v.ecoli_marker_options, cur.ecoli_marker_options),
  };
  if (ctx.db.get('settings', 'storage')) ctx.db.update('settings', 'storage', { value: next });
  else ctx.db.insert('settings', { id: 'storage', value: next });
  audit(ctx, 'settings', 'storage', 'update', JSON.stringify(cur), JSON.stringify(next));
  return { settings: next };
}

export function tankSave(ctx: Ctx, p: any) {
  if (!ctx.scope.siteAdmin) fail('forbidden', '탱크 구성은 사이트 관리자만 바꿉니다.');
  const b = str(p.building) as Building;
  if (!BUILDINGS.includes(b)) fail('bad_input', '동을 고르세요.');
  const name = str(p.name, 40);
  if (!name) fail('bad_input', '탱크 이름을 입력하세요.');
  const racks = uniq<number>((Array.isArray(p.racks) ? p.racks : []).map(Number).filter((n: number) => Number.isInteger(n) && n >= 1 && n <= 30)).sort((a, b) => a - b);
  if (!racks.length) fail('bad_input', '쓰는 Rack 번호를 입력하세요.');
  const units = num(p.units_per_rack), positions = num(p.positions);
  if (!units || units < 1 || units > 100 || !positions || positions < 1 || positions > 100) fail('bad_input', 'Box · Cane 수와 칸 수를 확인하세요.');
  const overrides = (Array.isArray(p.box_overrides) ? p.box_overrides : []).map((o: any) => ({ rack: Number(o.rack), box: Number(o.box), positions: Number(o.positions) }))
    .filter((o: any) => o.rack >= 1 && o.box >= 1 && o.positions >= 1 && o.positions <= 100);
  const fields: Partial<StorageTank> = {
    building: b, name, layout: p.layout === 'cane' ? 'cane' : 'box', racks, units_per_rack: units!, positions: positions!, box_overrides: overrides,
    active: p.active !== false,
  };
  if (p.id) {
    const cur = ctx.db.get('storage_tanks', p.id) || fail('not_found', '탱크를 찾을 수 없습니다.');
    // 보관 중인 vial이 새 구성 밖으로 나가면 막는다
    const t = { ...cur, ...fields } as StorageTank;
    const outside = ctx.db.all('cell_vials').filter((v) => !v.take_log_id && v.tank_id === cur.id && (!t.racks.includes(v.rack) || v.box > t.units_per_rack ||
      v.position > ((t.box_overrides.find((o) => o.rack === v.rack && o.box === v.box)?.positions) ?? t.positions)));
    if (outside.length) fail('bad_input', `보관 중인 vial ${outside.length}개가 새 구성 밖에 있습니다. 먼저 옮기세요.`);
    audit(ctx, 'tank', cur.id, 'update', JSON.stringify(cur), JSON.stringify(fields));
    return { tank: ctx.db.update('storage_tanks', cur.id, fields) };
  }
  const order = ctx.db.all('storage_tanks').length + 1;
  return { tank: ctx.db.insert('storage_tanks', { id: newId('tank'), sort_order: order, ...fields } as StorageTank) };
}

/** 오늘 날짜 (화면 기본값용) */
export const today = (ctx: Ctx) => kstDate(ctx.now);
