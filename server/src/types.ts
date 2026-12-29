// 서버와 웹이 함께 쓰는 자료형 (스펙 2/3 · 5장 데이터 모델)

export type AdminRole = 'site_admin' | 'admin_officer';
export type Enrollment = 'enrolled' | 'graduated';

export interface User {
  id: string; name: string; email: string; roles: AdminRole[]; team_id: string; work_site_id: string;
  enrollment: Enrollment; active: boolean; registered_by: string; registered_at: string; last_login_at: string;
  /** 지운 사용자: 목록에서 빠지고 로그인할 수 없지만, 지난 기록의 이름을 위해 줄은 남긴다 */
  deleted_at?: string;
}
export interface Team { id: string; name: string; lead_user_id: string; lead2_user_id?: string; active: boolean; sort_order: number; /** 한 달 예산 (원, 비우면 없음) */ monthly_budget?: number | null }
/** 팀장 목록 (최대 2명) */
export const teamLeads = (t: Pick<Team, 'lead_user_id' | 'lead2_user_id'> | null | undefined): string[] =>
  t ? Array.from(new Set([t.lead_user_id || '', t.lead2_user_id || ''].filter(Boolean))) : [];
export interface Site {
  id: string; name: string; manager_user_id: string; head_user_id: string; ship_label: string; hint: string;
  active: boolean; sort_order: number;
  /** 공용물품 한 달 예산 (원, 비우면 없음) */
  monthly_budget?: number | null;
}
export type Temp = 'RT' | '4C' | '-20C' | '-80C' | '-196C' | '';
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
  item_no: string; receive_closed: boolean; expected_on: string; acted_for: string; vendor_manual: boolean;
  /** 견적 확인(재승인): '' · requested(승인자 확인 대기) · approved */
  /** 신청자가 적는 실험명 · 실험 목적 */
  exp_name?: string; exp_purpose?: string;
  /** 수령할 때 올린 거래명세서 사진 (드라이브 링크) */
  receipt_photo?: string;
  qr_state: '' | 'wanted' | 'requested' | 'approved'; qr_amount: number | null; qr_at: string; qr_by: string; qr_note: string; qr_from_qty: number | null;
}

export interface Quote {
  id: string; item_id: string; column_no: number; unit_price: number | null; note: string; lead_days: number | null;
  source: 'manual' | 'excel' | ''; import_file: string; updated_by: string; updated_at: string;
}
export interface RoundVendorColumn { id: string; round_id: string; column_no: number; vendor_name: string }
export interface VendorName {
  id: string; name: string; contact_person: string; phone: string; email: string; prefill_next_round: boolean; active: boolean;
}

export interface InventoryItem {
  id: string; site_id: string; category: string; product_name: string; brand: string; cat_no: string; cat_no_norm: string;
  size: string; storage_temp: Temp; quantity: number; storage_place_id: string; location2: string; location3: string;
  exp_category: string; last_received_at: string; source_item_id: string; zero_since: string; min_qty: number | null;
  /** '거의 떨어짐' 신고 시각 · 신고자 (입고되면 지워짐) */
  low_at?: string; low_by?: string;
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
export interface InboxRow { id: string; user_id: string; kind: string; title: string; body: string; item_id: string; created_at: string; read: boolean;
  /** 묶인 품목 id들 (쉼표) */ item_ids?: string;
  /** 알림함 응답에만: 이 알림으로 할 일이 이미 끝났는가 (승인 요청을 이미 처리함 등) */ done?: boolean }

// 이메일을 보낼 수 있는 이벤트 (설정의 '이메일 기본값')
export type EmailEvent =
  | 'submit' | 'approve' | 'revise' | 'reject' | 'admin_return' | 'head_change' | 'ordered' | 'received' | 'storage' | 'delegate' | 'quote_review';

export interface ApprovalDelegate {
  id: string; approver_id: string; delegate_id: string; starts_on: string; ends_on: string; note: string;
  created_by: string; created_at: string; revoked_at: string;
}
export type ReasonScope = 'order_approval' | 'final_order' | 'storage';
export interface QuickReason { id: string; scope: ReasonScope; label: string; sort_order: number; active: boolean }
export interface StockAudit { id: string; site_id: string; user_id: string; at: string; checked_count: number; changed_count: number }
export interface StockAuditLine { id: string; audit_id: string; inventory_item_id: string; qty_before: number; qty_after: number }

// ── 보관 관리 ──
export type Building = '20' | '81' | '시흥';
export interface StorageTank {
  id: string; building: Building; name: string; layout: 'box' | 'cane'; racks: number[]; units_per_rack: number; positions: number;
  box_overrides: { rack: number; box: number; positions: number }[]; active: boolean; sort_order: number;
}
/** 한 Box(또는 Cane)에서 고른 자리들 */
export interface PlacePick { tank_id: string; rack: number; box: number; positions: number[] }
export type StorageStatus = 'pending' | 'approved' | 'rejected' | 'canceled';
export interface CellPayload {
  date: string; name: string; passage: string; selection_marker: string; host: string; insert_gene: string; donor: string;
  note: string; stable: boolean; maker: string; source: string; building: Building;
}
export interface EcoliPayload {
  date: string; name: string; host: string; insert_gene: string; donor: string; selection_marker: string;
  site_id: string; place_detail: string; maker: string; note: string;
}
export interface StorageRequest {
  id: string; target: 'cell' | 'ecoli'; action: 'put_in' | 'take_out'; status: StorageStatus; requester_id: string; requested_at: string;
  payload: (CellPayload | EcoliPayload | { note?: string }) | null; lot_id: string; stock_id: string; places: PlacePick[] | null;
  vial_ids: string[] | null; quantity: number | null; decided_by: string; decided_at: string; reject_reason: string; canceled_at: string;
}
export interface CellLot {
  id: string; put_in_date: string; name: string; passage: string; selection_marker: string; host: string; insert_gene: string;
  donor: string; stable: boolean; source: string; maker: string; building: Building; note: string; created_by: string; migrated: boolean;
}
export interface CellVial { id: string; lot_id: string; tank_id: string; rack: number; box: number; position: number; put_log_id: string; take_log_id: string }
export interface CellLog {
  id: string; request_id: string; created_at: string; user_id: string; approved_by: string; approved_at: string; action: 'put_in' | 'take_out';
  lot_id: string; name: string; passage: string; selection_marker: string; host: string; insert_gene: string; donor: string; note: string;
  places: PlacePick[] | null; count: number;
}
/** 예전 주문 목록에서 가져온 품목 (자동완성용) */
export interface PastItem { id: string; product_name: string; cat_no: string; cat_no_norm: string; storage_temp: Temp; ordered_at: string; source: string; brand?: string; size?: string; product_group?: string; exp_type?: string; /** 그 품목을 주문한 사람 이름들 (쉼표) */ orderers?: string; /** 주문한 날들 (쉼표, 자주 주문 계산용) */ order_dates?: string }
export interface EcoliStock {
  id: string; date: string; name: string; host: string; insert_gene: string; donor: string; selection_marker: string; site_id: string;
  place_detail: string; quantity: number; maker: string; maker_user_id: string; migrated_kind: string; note: string; created_by: string;
}
export interface EcoliLog {
  id: string; stock_id: string; request_id: string; action: 'put_in' | 'take_out' | 'migrated'; created_at: string; user_id: string;
  approved_by: string; approved_at: string; name: string; host: string; insert_gene: string; donor: string; selection_marker: string;
  site_id: string; place_detail: string; quantity: number; note: string;
}
export interface StorageSettings {
  facility_no: Record<Building, string>;
  upcoming: Record<string, string>;
  facility_grade: string;
  manager: string;
  cell_host_options: string[];
  cell_marker_options: string[];
  ecoli_host_options: string[];
  ecoli_marker_options: string[];
}
export const DEFAULT_STORAGE_SETTINGS: StorageSettings = {
  facility_no: { '20': 'LML 22-75', '81': 'LML 18-40', 시흥: '' },
  upcoming: { 시흥: '2027년 2월경' },
  facility_grade: '2등급',
  manager: '신영기',
  cell_host_options: ['Homo sapiens', 'Mus musculus', 'Cricetulus griseus', '기타'],
  cell_marker_options: ['없음', 'Puromycin', 'G418', 'Blasticidin', 'Hygromycin B', 'Zeocin', '기타'],
  ecoli_host_options: ['Escherichia coli DH5α', 'Escherichia coli TG1', 'Escherichia coli BL21(DE3)', 'Escherichia coli Stbl3', '기타'],
  ecoli_marker_options: ['Ampicillin', 'Kanamycin', 'Spectinomycin', 'Chloramphenicol', '없음', '기타'],
};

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
  // 이메일은 고를 때만 (확인 창의 체크박스는 매번 꺼진 상태로 시작)
  email_defaults: {
    submit: false, approve: false, revise: false, reject: false, admin_return: false,
    head_change: false, ordered: false, received: false, storage: false, delegate: false, quote_review: false,
  },
};

// 역할 계산 결과 (팀장 · 공용물품 관리자 · 동장은 팀/사이트 지정에서 나온다)
export interface Scope {
  siteAdmin: boolean;
  adminOfficer: boolean;
  leadTeamIds: string[];
  managerSiteIds: string[];
  headSiteIds: string[];
  /** 대리로 받은 범위: 'lead:팀' · 'mgr:사이트' · 'head:사이트' → 원래 승인자 */
  via: Record<string, string>;
  /** 근무 사이트(동): 그 동으로 온 물품은 누구나 수령 처리할 수 있다 */
  workSiteId?: string;
}

export interface MeResponse {
  /** 서버(Apps Script) 버전 */
  server_version?: string;
  user: User;
  scope: Scope;
  settings: AppSettings;
  teams: Team[];
  sites: Site[];
  places: StoragePlace[];
  rounds: Round[];
  options: OptionRow[];
  directory: { id: string; name: string; team_id: string; work_site_id: string; email?: string; off?: boolean }[];
  emailQuota: number;
  quickReasons: QuickReason[];
  delegations: ApprovalDelegate[];
}
