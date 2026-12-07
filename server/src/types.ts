// 서버와 웹이 함께 쓰는 자료형 (스펙 2/3 · 5장 데이터 모델)

export type AdminRole = 'site_admin' | 'admin_officer';
export type Enrollment = 'enrolled' | 'graduated';

export interface User {
  id: string; name: string; email: string; roles: AdminRole[]; team_id: string; work_site_id: string;
  enrollment: Enrollment; active: boolean; registered_by: string; registered_at: string; last_login_at: string;
}
export interface Team { id: string; name: string; lead_user_id: string; active: boolean; sort_order: number }
export interface Site {
  id: string; name: string; manager_user_id: string; head_user_id: string; ship_label: string; hint: string;
  active: boolean; sort_order: number;
}
export type Temp = 'RT' | '4C' | '-20C' | '-80C' | '';
export interface StoragePlace { id: string; site_id: string; name: string; temp: Temp; sort_order: number }
export interface Round { id: string; name: string; deadline_at: string; status: 'open' | 'closed' | 'done' }

export type ItemStatus =
  | 'cart' | 'pending' | 'revision_requested' | 'rejected' | 'canceled'
  | 'quote_wait' | 'quoting' | 'ordered' | 'received';
export type RefSource = 'admin' | 'last_order' | 'requester' | 'approver' | 'none';
export type IssueFlag = 'backorder' | 'discontinued' | 'qty_mismatch' | 'order_canceled' | '';

export interface OrderItem {
  id: string; round_id: string; kind: 'common' | 'personal'; site_id: string; team_id: string;
  requester_id: string; requested_at: string; created_at: string;
  product_group: string; product_name: string; cat_no: string; cat_no_norm: string; size: string;
  quantity: number; requested_quantity: number; brand: string; ship_label: string; exp_type: string;
  project_tag: string; storage_temp: Temp; note: string;
  requester_quote_price: number | null; approver_price: number | null; ref_price: number | null; ref_source: RefSource | '';
  status: ItemStatus; revision_from: 'approver' | 'admin_officer' | ''; revision_to: 'requester' | 'approver' | '';
  approver_id: string; approver_role: 'team_lead' | 'common_manager' | 'site_head' | ''; decided_at: string; decision_reason: string;
  head_action: 'edit' | 'reject' | ''; head_user_id: string; head_reason: string; head_at: string; head_from_qty: number | null;
  admin_return_mode: 'revise' | 'reject' | ''; admin_return_reason: string; admin_returned_at: string;
  inventory_ack: boolean; vendor_name: string; vendor_col: number | null; unit_price: number | null; amount: number | null;
  lead_time: string; ordered_at: string; received_qty: number; received_at: string; receiver_id: string;
  inventory_item_id: string; issue_flag: IssueFlag; updated_at: string;
}

export interface Quote { id: string; item_id: string; column_no: number; unit_price: number | null; note: string; updated_by: string; updated_at: string }
export interface RoundVendorColumn { id: string; round_id: string; column_no: number; vendor_name: string }
export interface VendorName { id: string; name: string; contact: string; prefill_next_round: boolean }

export interface InventoryItem {
  id: string; site_id: string; category: string; product_name: string; brand: string; cat_no: string; cat_no_norm: string;
  size: string; storage_temp: Temp; quantity: number; storage_place_id: string; location2: string; location3: string;
  exp_category: string; last_received_at: string; source_item_id: string; zero_since: string;
}
export interface InventoryUsage { id: string; inventory_item_id: string; user_id: string; quantity: number; used_at: string; undone_at: string }
export interface Comment { id: string; item_id: string; user_id: string; body: string; created_at: string }
export interface AuditLog { id: string; entity: string; entity_id: string; action: string; from: string; to: string; user_id: string; at: string; reason: string }
export type OptionType = 'product_group' | 'exp_type' | 'project_tag';
export interface OptionRow { id: string; type: OptionType; label: string; sort_order: number; active: boolean }
export interface SettingRow { id: string; value: unknown }
export interface NotificationRow {
  id: string; sender_id: string; subject: string; body: string; groups: string[]; user_ids: string[];
  recipient_count: number; emailed: boolean; sent_at: string;
}
export interface InboxRow { id: string; user_id: string; kind: string; title: string; body: string; item_id: string; created_at: string; read: boolean }

// 이메일을 보낼 수 있는 이벤트 (설정의 '이메일 기본값')
export type EmailEvent =
  | 'submit' | 'approve' | 'revise' | 'reject' | 'admin_return' | 'head_change' | 'ordered' | 'received';

export interface AppSettings {
  freq_window_months: number;
  freq_min_orders: number;
  auto_next_round: boolean;
  deadline_reminder_email: boolean;
  deadline_pending_reminder: boolean;
  email_defaults: Record<EmailEvent, boolean>;
}

export const DEFAULT_SETTINGS: AppSettings = {
  freq_window_months: 6,
  freq_min_orders: 4,
  auto_next_round: true,
  deadline_reminder_email: false,
  deadline_pending_reminder: false,
  email_defaults: {
    submit: true, approve: false, revise: true, reject: true, admin_return: true,
    head_change: true, ordered: false, received: true,
  },
};

// 역할 계산 결과 (팀장 · 공용물품 관리자 · 동장은 팀/사이트 지정에서 나온다)
export interface Scope {
  siteAdmin: boolean;
  adminOfficer: boolean;
  leadTeamIds: string[];
  managerSiteIds: string[];
  headSiteIds: string[];
}

export interface MeResponse {
  user: User;
  scope: Scope;
  settings: AppSettings;
  teams: Team[];
  sites: Site[];
  places: StoragePlace[];
  rounds: Round[];
  options: OptionRow[];
  directory: { id: string; name: string; team_id: string; work_site_id: string; email?: string }[];
  emailQuota: number;
}
