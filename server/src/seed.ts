// 처음 설정할 때 넣는 값 (setup 함수 · mock 모드)
import type { Db } from './db';
import { DEFAULT_SETTINGS, OptionType } from './types';
import { kstIso, newId } from './util';

export const SEED_TEAMS = ['LBx', 'Discovery + Multispecific', 'CGT', 'Immunomodulation', "Alzheimer's Disease", 'Immunocytokine + Others'];
export const SEED_SITES: { id: string; name: string; ship_label: string; hint: string }[] = [
  { id: 'site_81', name: '81동', ship_label: '강영임 - (서울대, 81동) 이혁주', hint: '중앙실험실 · 정제실 · 패닝룸 · 생공연' },
  { id: 'site_20', name: '20동', ship_label: '강영임 - (서울대, 20동) 박서연', hint: 'RT · 시약장 · 4도 챔버 · 컬쳐룸' },
  { id: 'site_cichlid', name: '시클리드', ship_label: '강영임 - (구로) 남궁이서', hint: '실험실 · 셀방 · 창고' },
  { id: 'site_abion', name: '에이비온', ship_label: '강영임 - (에이비온) 이윤주', hint: '셀룸 · 915호 · 903호 · Cold Room' },
  { id: 'site_siheung', name: '시흥', ship_label: '강영임 - (시흥) 허남헌', hint: '' },
];
export const SEED_OPTIONS: Record<OptionType, string[]> = {
  product_group: ['Culture', 'Etc', 'Pipet', 'Pipet tip', 'Plasticwares', 'Reagent', 'Antibody', 'DNA', 'RNA', 'kit', 'buffer', 'Medium', 'Purification'],
  exp_type: ['ABC assay', 'Cell culture', 'ELISA', 'FACS', 'IF', 'Western blot', 'qPCR', 'cloning', 'Transfection', '임상', 'etc'],
  project_tag: ['New Modality', 'IFN', 'asiRNA', 'TCE', 'Omomyc', 'Extracellular vesicle', 'In vivo'],
};

/** 비어 있는 탭만 채운다. 여러 번 실행해도 안전하다. */
export function seedBase(db: Db, firstAdminEmail: string, now: Date) {
  if (!db.all('teams').length) SEED_TEAMS.forEach((name, i) => db.insert('teams', { id: `team_${i + 1}`, name, lead_user_id: '', active: true, sort_order: i + 1 }));
  if (!db.all('sites').length) SEED_SITES.forEach((s, i) => db.insert('sites', { ...s, manager_user_id: '', head_user_id: '', active: true, sort_order: i + 1 }));
  if (!db.all('options').length)
    (Object.keys(SEED_OPTIONS) as OptionType[]).forEach((type) =>
      SEED_OPTIONS[type].forEach((label, i) => db.insert('options', { id: newId('opt'), type, label, sort_order: i + 1, active: true })));
  if (!db.get('settings', 'app')) db.insert('settings', { id: 'app', value: DEFAULT_SETTINGS });
  const email = firstAdminEmail.trim().toLowerCase();
  if (email && !db.all('users').some((u) => u.email.toLowerCase() === email)) {
    db.insert('users', {
      id: newId('usr'), name: '사이트 관리자', email, roles: ['site_admin', 'admin_officer'], team_id: '', work_site_id: '',
      enrollment: 'enrolled', active: true, registered_by: 'setup', registered_at: kstIso(now), last_login_at: '',
    });
  }
}
