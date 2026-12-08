// 처음 설정할 때 넣는 값 (setup 함수 · mock 모드)
import type { Db } from './db';
import { DEFAULT_SETTINGS, DEFAULT_STORAGE_SETTINGS, OptionType, ReasonScope, StorageTank } from './types';
import { kstIso, newId } from './util';

export const SEED_TEAMS = ['LBx', 'Discovery + Multispecific', 'CGT', 'Immunomodulation', "Alzheimer's Disease", 'Immunocytokine + Others'];
export const SEED_SITES: { id: string; name: string; ship_label: string; hint: string }[] = [
  { id: 'site_81', name: '81동', ship_label: '강영임 - (서울대, 81동) 이혁주', hint: '중앙실험실 · 정제실 · 패닝룸 · 생공연' },
  { id: 'site_20', name: '20동', ship_label: '강영임 - (서울대, 20동) 박서연', hint: 'RT · 시약장 · 4도 챔버 · 컬쳐룸' },
  { id: 'site_cichlid', name: '시클리드', ship_label: '강영임 - (구로) 남궁이서', hint: '실험실 · 셀방 · 창고' },
  { id: 'site_abion', name: '에이비온', ship_label: '강영임 - (에이비온) 이윤주', hint: '셀룸 · 915호 · 903호 · Cold Room' },
  { id: 'site_siheung', name: '시흥', ship_label: '강영임 - (시흥) 신수민', hint: '' },
];
export const SEED_OPTIONS: Record<OptionType, string[]> = {
  product_group: ['Culture', 'Etc', 'Pipet', 'Pipet tip', 'Plasticwares', 'Reagent', 'Antibody', 'DNA', 'RNA', 'kit', 'buffer', 'Medium', 'Purification'],
  exp_type: ['ABC assay', 'Cell culture', 'ELISA', 'FACS', 'IF', 'Western blot', 'qPCR', 'cloning', 'Transfection', '임상', 'etc'],
  project_tag: ['New Modality', 'IFN', 'asiRNA', 'TCE', 'Omomyc', 'Extracellular vesicle', 'In vivo'],
};

/** 스펙 3 / 3의 12장 ‘탱크 구성’ */
export const SEED_TANKS: Omit<StorageTank, 'id' | 'active' | 'sort_order'>[] = [
  { building: '20', name: 'L Tank', layout: 'box', racks: [1, 2, 3], units_per_rack: 10, positions: 100, box_overrides: [{ rack: 1, box: 10, positions: 81 }] },
  { building: '20', name: 'CAR Tank', layout: 'box', racks: [1, 2, 3, 4], units_per_rack: 5, positions: 100, box_overrides: [] },
  { building: '20', name: 'Tank1', layout: 'cane', racks: [1, 2, 3, 4, 5, 6], units_per_rack: 40, positions: 5, box_overrides: [] },
  { building: '20', name: 'Tank2', layout: 'cane', racks: [1, 2, 3, 4, 5, 6], units_per_rack: 40, positions: 5, box_overrides: [] },
  { building: '20', name: 'Tank3', layout: 'box', racks: [1, 2, 3, 5, 6], units_per_rack: 5, positions: 30, box_overrides: [] },
  { building: '20', name: 'Tank4', layout: 'cane', racks: [1, 2, 3, 4, 5, 6], units_per_rack: 40, positions: 5, box_overrides: [] },
  { building: '81', name: 'L Tank', layout: 'box', racks: [1, 2, 3, 4, 5, 6], units_per_rack: 10, positions: 100, box_overrides: [{ rack: 5, box: 9, positions: 81 }] },
  {
    building: '81', name: 'S Tank', layout: 'box', racks: [1, 2, 3, 4], units_per_rack: 5, positions: 100,
    box_overrides: [{ rack: 1, box: 1, positions: 81 }, { rack: 1, box: 4, positions: 81 }, { rack: 1, box: 5, positions: 81 }, { rack: 4, box: 5, positions: 81 }],
  },
];

/** 사유 빠른 문구 처음 목록 (설정에서 고친다) */
export const SEED_REASONS: Record<ReasonScope, string[]> = {
  order_approval: ['Cat# 확인 필요', '규격 · 용량 확인 필요', '재고가 있습니다. 먼저 재고를 써 주세요.', '수량을 줄여 주세요.', '금액이 큽니다. 견적을 확인해 주세요.', '다음 차수에 다시 요청해 주세요.'],
  final_order: ['Cat# 확인 필요', '규격 · 용량 확인 필요', 'Brand나 제품 링크를 적어 주세요.', '견적을 받을 수 없는 품목입니다.', '단종 · 품절입니다. 대체품을 알려 주세요.', '수량 확인 필요'],
  storage: ['보관위치를 다시 확인해 주세요.', '세부 위치를 box 번호까지 적어 주세요.', '이미 다른 stock이 있는 자리입니다.', '다른 사이트 보관 대상입니다.', '이름을 표준 표기로 고쳐 주세요.', '수량 확인 필요'],
};

/** 비어 있는 탭만 채운다. 여러 번 실행해도 안전하다. */
export function seedBase(db: Db, firstAdminEmail: string, now: Date) {
  if (!db.all('teams').length) SEED_TEAMS.forEach((name, i) => db.insert('teams', { id: `team_${i + 1}`, name, lead_user_id: '', active: true, sort_order: i + 1 }));
  if (!db.all('sites').length) SEED_SITES.forEach((s, i) => db.insert('sites', { ...s, manager_user_id: '', head_user_id: '', active: true, sort_order: i + 1 }));
  if (!db.all('options').length)
    (Object.keys(SEED_OPTIONS) as OptionType[]).forEach((type) =>
      SEED_OPTIONS[type].forEach((label, i) => db.insert('options', { id: newId('opt'), type, label, sort_order: i + 1, active: true })));
  if (!db.get('settings', 'app')) db.insert('settings', { id: 'app', value: DEFAULT_SETTINGS });
  if (!db.get('settings', 'storage')) db.insert('settings', { id: 'storage', value: DEFAULT_STORAGE_SETTINGS });
  if (!db.all('storage_tanks').length) SEED_TANKS.forEach((t, i) => db.insert('storage_tanks', { ...t, id: `tank_${t.building}_${i + 1}`, active: true, sort_order: i + 1 }));
  if (!db.all('quick_reasons').length)
    (Object.keys(SEED_REASONS) as ReasonScope[]).forEach((scope) =>
      SEED_REASONS[scope].forEach((label, i) => db.insert('quick_reasons', { id: newId('qr'), scope, label, sort_order: i + 1, active: true })));
  const email = firstAdminEmail.trim().toLowerCase();
  if (email && !db.all('users').some((u) => u.email.toLowerCase() === email)) {
    db.insert('users', {
      id: newId('usr'), name: '사이트 관리자', email, roles: ['site_admin', 'admin_officer'], team_id: '', work_site_id: '',
      enrollment: 'enrolled', active: true, registered_by: 'setup', registered_at: kstIso(now), last_login_at: '',
    });
  }
}
