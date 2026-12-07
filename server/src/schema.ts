// 시트 탭 정의. 각 탭의 첫 행이 머리글이고, 열 순서가 이 배열 순서다.
// 타입: s 문자열 · n 숫자 · b 참/거짓 · j JSON(배열·객체)
export type ColType = 's' | 'n' | 'b' | 'j';
export type TableName = keyof typeof SCHEMA;

export const SCHEMA = {
  users: {
    id: 's', name: 's', email: 's', roles: 'j', team_id: 's', work_site_id: 's', enrollment: 's',
    active: 'b', registered_by: 's', registered_at: 's', last_login_at: 's',
  },
  teams: { id: 's', name: 's', lead_user_id: 's', active: 'b', sort_order: 'n' },
  sites: { id: 's', name: 's', manager_user_id: 's', head_user_id: 's', ship_label: 's', hint: 's', active: 'b', sort_order: 'n' },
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
  },
  quotes: { id: 's', item_id: 's', column_no: 'n', unit_price: 'n', note: 's', updated_by: 's', updated_at: 's' },
  round_vendor_columns: { id: 's', round_id: 's', column_no: 'n', vendor_name: 's' },
  vendor_names: { id: 's', name: 's', contact: 's', prefill_next_round: 'b' },
  inventory_items: {
    id: 's', site_id: 's', category: 's', product_name: 's', brand: 's', cat_no: 's', cat_no_norm: 's', size: 's',
    storage_temp: 's', quantity: 'n', storage_place_id: 's', location2: 's', location3: 's', exp_category: 's',
    last_received_at: 's', source_item_id: 's', zero_since: 's',
  },
  inventory_usages: { id: 's', inventory_item_id: 's', user_id: 's', quantity: 'n', used_at: 's', undone_at: 's' },
  comments: { id: 's', item_id: 's', user_id: 's', body: 's', created_at: 's' },
  audit_logs: { id: 's', entity: 's', entity_id: 's', action: 's', from: 's', to: 's', user_id: 's', at: 's', reason: 's' },
  options: { id: 's', type: 's', label: 's', sort_order: 'n', active: 'b' },
  settings: { id: 's', value: 'j' },
  notifications: { id: 's', sender_id: 's', subject: 's', body: 's', groups: 'j', user_ids: 'j', recipient_count: 'n', emailed: 'b', sent_at: 's' },
  inbox: { id: 's', user_id: 's', kind: 's', title: 's', body: 's', item_id: 's', created_at: 's', read: 'b' },
  email_log: { id: 's', count: 'n' },
} as const satisfies Record<string, Record<string, ColType>>;

export const TABLES = Object.keys(SCHEMA) as TableName[];

export function columnsOf(t: TableName): string[] {
  return Object.keys(SCHEMA[t]);
}
