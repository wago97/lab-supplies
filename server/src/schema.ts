// 시트 탭 정의. 각 탭의 첫 행이 머리글이고, 열 순서가 이 배열 순서다.
// 타입: s 문자열 · n 숫자 · b 참/거짓 · j JSON(배열·객체)
export type ColType = 's' | 'n' | 'b' | 'j';
export type TableName = keyof typeof SCHEMA;

export const SCHEMA = {
  users: {
    id: 's', name: 's', email: 's', roles: 'j', team_id: 's', work_site_id: 's', enrollment: 's',
    active: 'b', registered_by: 's', registered_at: 's', last_login_at: 's', deleted_at: 's',
  },
  teams: { id: 's', name: 's', lead_user_id: 's', active: 'b', sort_order: 'n', lead2_user_id: 's', monthly_budget: 'n' },
  sites: { id: 's', name: 's', manager_user_id: 's', head_user_id: 's', ship_label: 's', hint: 's', active: 'b', sort_order: 'n', monthly_budget: 'n' },
  storage_places: { id: 's', site_id: 's', name: 's', temp: 's', sort_order: 'n' },
  order_rounds: { id: 's', name: 's', deadline_at: 's', status: 's' },
  order_items: {
    id: 's', round_id: 's', kind: 's', site_id: 's', team_id: 's', requester_id: 's', requested_at: 's', created_at: 's',
    product_group: 's', product_name: 's', cat_no: 's', cat_no_norm: 's', size: 's', quantity: 'n', requested_quantity: 'n',
    brand: 's', ship_label: 's', exp_type: 's', project_tag: 's', storage_temp: 's', note: 's',
    requester_quote_price: 'n', approver_price: 'n', ref_price: 'n', ref_source: 's',
    status: 's', revision_from: 's', revision_to: 's', approver_id: 's', approver_role: 's', decided_at: 's', decision_reason: 's',
    head_action: 's', head_user_id: 's', head_reason: 's', head_at: 's', head_from_qty: 'n',
    admin_return_mode: 's', admin_return_reason: 's', admin_returned_at: 's',
    inventory_ack: 'b', vendor_name: 's', vendor_col: 'n', unit_price: 'n', amount: 'n', lead_time: 's', ordered_at: 's',
    received_qty: 'n', received_at: 's', receiver_id: 's', inventory_item_id: 's', issue_flag: 's', updated_at: 's',
    item_no: 's', receive_closed: 'b', expected_on: 's', acted_for: 's', vendor_manual: 'b',
    qr_state: 's', qr_amount: 'n', qr_at: 's', qr_by: 's', qr_note: 's', qr_from_qty: 'n',
    exp_name: 's', exp_purpose: 's', receipt_photo: 's',
  },
  quotes: { id: 's', item_id: 's', column_no: 'n', unit_price: 'n', note: 's', lead_days: 'n', source: 's', import_file: 's', updated_by: 's', updated_at: 's' },
  round_vendor_columns: { id: 's', round_id: 's', column_no: 'n', vendor_name: 's' },
  vendor_names: { id: 's', name: 's', contact_person: 's', phone: 's', email: 's', prefill_next_round: 'b', active: 'b' },
  inventory_items: {
    id: 's', site_id: 's', category: 's', product_name: 's', brand: 's', cat_no: 's', cat_no_norm: 's', size: 's',
    storage_temp: 's', quantity: 'n', storage_place_id: 's', location2: 's', location3: 's', exp_category: 's',
    last_received_at: 's', source_item_id: 's', zero_since: 's', min_qty: 'n', low_at: 's', low_by: 's',
  },
  inventory_usages: { id: 's', inventory_item_id: 's', user_id: 's', quantity: 'n', used_at: 's', undone_at: 's' },
  comments: { id: 's', item_id: 's', user_id: 's', body: 's', created_at: 's' },
  audit_logs: { id: 's', entity: 's', entity_id: 's', action: 's', from: 's', to: 's', user_id: 's', at: 's', reason: 's' },
  options: { id: 's', type: 's', label: 's', sort_order: 'n', active: 'b' },
  settings: { id: 's', value: 'j' },
  notifications: { id: 's', sender_id: 's', subject: 's', body: 's', groups: 'j', user_ids: 'j', recipient_count: 'n', emailed: 'b', sent_at: 's' },
  inbox: { id: 's', user_id: 's', kind: 's', title: 's', body: 's', item_id: 's', created_at: 's', read: 'b', item_ids: 's' },
  email_log: { id: 's', count: 'n' },
  // 예전 주문 목록에서 가져온 품목 (주문 요청 품목명 자동완성용 · 품목마다 가장 최근 주문 한 줄)
  past_items: { id: 's', product_name: 's', cat_no: 's', cat_no_norm: 's', storage_temp: 's', ordered_at: 's', source: 's', brand: 's', size: 's', product_group: 's', exp_type: 's', orderers: 's', order_dates: 's' },
  approval_delegates: { id: 's', approver_id: 's', delegate_id: 's', starts_on: 's', ends_on: 's', note: 's', created_by: 's', created_at: 's', revoked_at: 's' },
  quick_reasons: { id: 's', scope: 's', label: 's', sort_order: 'n', active: 'b' },
  stock_audits: { id: 's', site_id: 's', user_id: 's', at: 's', checked_count: 'n', changed_count: 'n' },
  stock_audit_lines: { id: 's', audit_id: 's', inventory_item_id: 's', qty_before: 'n', qty_after: 'n' },
  // ── 보관 관리 (스펙 3 / 3) ──
  storage_tanks: { id: 's', building: 's', name: 's', layout: 's', racks: 'j', units_per_rack: 'n', positions: 'n', box_overrides: 'j', active: 'b', sort_order: 'n' },
  storage_requests: {
    id: 's', target: 's', action: 's', status: 's', requester_id: 's', requested_at: 's', payload: 'j', lot_id: 's', stock_id: 's',
    places: 'j', vial_ids: 'j', quantity: 'n', decided_by: 's', decided_at: 's', reject_reason: 's', canceled_at: 's',
  },
  cell_lots: {
    id: 's', put_in_date: 's', name: 's', passage: 's', selection_marker: 's', host: 's', insert_gene: 's', donor: 's', stable: 'b',
    source: 's', maker: 's', building: 's', note: 's', created_by: 's', migrated: 'b',
  },
  cell_vials: { id: 's', lot_id: 's', tank_id: 's', rack: 'n', box: 'n', position: 'n', put_log_id: 's', take_log_id: 's' },
  cell_logs: {
    id: 's', request_id: 's', created_at: 's', user_id: 's', approved_by: 's', approved_at: 's', action: 's', lot_id: 's', name: 's',
    passage: 's', selection_marker: 's', host: 's', insert_gene: 's', donor: 's', note: 's', places: 'j', count: 'n',
  },
  ecoli_stocks: {
    id: 's', date: 's', name: 's', host: 's', insert_gene: 's', donor: 's', selection_marker: 's', site_id: 's', place_detail: 's',
    quantity: 'n', maker: 's', maker_user_id: 's', migrated_kind: 's', note: 's', created_by: 's',
  },
  ecoli_logs: {
    id: 's', stock_id: 's', request_id: 's', action: 's', created_at: 's', user_id: 's', approved_by: 's', approved_at: 's', name: 's',
    host: 's', insert_gene: 's', donor: 's', selection_marker: 's', site_id: 's', place_detail: 's', quantity: 'n', note: 's',
  },
} as const satisfies Record<string, Record<string, ColType>>;

export const TABLES = Object.keys(SCHEMA) as TableName[];

export function columnsOf(t: TableName): string[] {
  return Object.keys(SCHEMA[t]);
}
