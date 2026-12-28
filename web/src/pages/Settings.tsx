import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { Tag } from '../components/Chips';
import { mmdd, TEMP, TEMP_OPTIONS } from '../lib/format';
import { fileToTsv } from '../lib/xlsx';
import { CellImport } from '../components/CellImport';
import { PastEdit, PastImport } from '../components/PastImport';
import { StockImport } from '../components/StockImport';
import { InvListImport } from '../components/InvListImport';
import { EcoliImport } from '../components/EcoliImport';
import { BudgetsAdmin, DelegatesAdmin, QuickReasonsAdmin, StorageSettingsSection, VendorsManage } from './SettingsExtras';
import type { AppSettings, EmailEvent, OptionType, Site, Team, User, VendorName, Round, Temp } from '../../../server/src/types';
import { teamLeads } from '../../../server/src/types';

function UserSelect({ value, onChange, label, teamId, siteId, emptyLabel, exclude }: { value: string; onChange: (v: string) => void; label: string; teamId?: string; siteId?: string; emptyLabel?: string; exclude?: string }) {
  const { me, teamName, siteName } = useSession();
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const all = me.directory.slice().sort(byName).filter((u) => (!exclude || u.id !== exclude) && (!u.off || u.id === value));
  // 팀장은 팀으로, 공용물품 관리자 · 동장은 근무 사이트로 나눠 같은 곳 사람을 위에 보여 준다
  const group = teamId !== undefined ? { of: (u: (typeof all)[number]) => u.team_id === teamId, here: '이 팀', there: '다른 팀', tag: (u: (typeof all)[number]) => teamName(u.team_id) || '팀 없음' }
    : siteId !== undefined ? { of: (u: (typeof all)[number]) => u.work_site_id === siteId, here: '이 사이트 근무', there: '다른 사이트 (지금 지정된 사람)', tag: (u: (typeof all)[number]) => siteName(u.work_site_id) || '사이트 없음' }
    : null;
  const opt = (u: (typeof all)[number], tag?: string) => <option key={u.id} value={u.id}>{u.name}{tag ? ` · ${tag}` : ''}</option>;
  if (!group) return (
    <select className="select sm" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} style={{ minWidth: 140 }}>
      <option value="">{emptyLabel || '지정 필요'}</option>
      {all.map((u) => opt(u))}
    </select>
  );
  const mine = all.filter(group.of);
  // 공용물품 관리자 · 동장은 그 사이트 근무자만 보여 준다 (이미 지정된 다른 사이트 사람만 예외로 남겨 둠)
  const others = all.filter((u) => !group.of(u) && (teamId !== undefined || u.id === value));
  return (
    <select className="select sm" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} style={{ minWidth: 160 }}>
      <option value="">{emptyLabel || '지정 필요'}</option>
      <optgroup label={mine.length ? group.here : `${group.here} (등록된 사람 없음${siteId !== undefined ? ' · 사용자 등록에서 근무 사이트 지정' : ''})`}>{mine.map((u) => opt(u))}</optgroup>
      {others.length > 0 && <optgroup label={group.there}>{others.map((u) => opt(u, group.tag(u)))}</optgroup>}
    </select>
  );
}

function Section({ title, tag, desc, action, children }: { title: string; tag?: string; desc?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="card clip">
      <div className="card-head">
        <div className="col" style={{ gap: 2 }}>
          <div className="row"><h2>{title}</h2>{tag && <Tag>{tag}</Tag>}</div>
          {desc && <span className="small muted" style={{ maxWidth: 820 }}>{desc}</span>}
        </div>
        {action}
      </div>
      <div className="card-body col" style={{ gap: 12 }}>{children}</div>
    </section>
  );
}

export function Settings() {
  const { me } = useSession();
  return (
    <>
      <div className="page-head"><div><h1>설정</h1><p>팀, 사이트, 주문 차수, 업체, 승인 대리, 사유 빠른 문구, 선택 항목, 보관 관리 설정, 사용자 등록과 권한을 관리합니다. 바꾼 내용은 확인 창에서 확인을 눌러야 적용되고, 다음 요청부터 반영됩니다.</p></div></div>
      {/* 항목마다 한 창씩, 위에서 아래로 */}
      <div className="col" style={{ gap: 20 }}>
      <Teams />
      <BudgetsAdmin />
      <Sites />
      <Rounds />
      <Vendors />
      <Options />
      <DelegatesAdmin />
      <QuickReasonsAdmin />
      <StorageSettingsSection />
      <PastImport />
      <PastEdit />
      <InvListImport />
      <StockImport />
      <CellImport />
      <EcoliImport />
      </div>
      <UsersSection />
      {me.scope.siteAdmin && <Roles />}
    </>
  );
}

function Teams() {
  const { me, name } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const [draft, setDraft] = useState<Record<string, Partial<Team>>>({});
  const save = (t: Team | null, v: Partial<Team>) => {
    const next = { ...(t || { name: '', lead_user_id: '', lead2_user_id: '', active: true }), ...v };
    confirm({
      title: t ? (v.active === false ? '이 팀을 비활성화할까요?' : '팀을 바꿀까요?') : '팀을 추가할까요?',
      lines: [next.name || '', `팀장 ${teamLeads(next).length ? teamLeads(next).map(name).join(' · ') : '지정 필요'}`, v.active === false ? '새 요청은 받지 않고, 지난 주문 기록은 그대로 남습니다.' : '주문 요청 화면과 승인함에 바로 반영됩니다.'],
      run: () => act('team.save', { ...next, monthly_budget: undefined, id: t?.id }, t ? '저장했습니다' : `${next.name} 팀을 추가했습니다`).then(() => { setDraft({}); if (!t) setAdding(''); }),
    });
  };
  const [adding, setAdding] = useState('');
  const [merge, setMerge] = useState<{ from: string; into: string; name: string } | null>(null);
  return (
    <Section title="팀 관리" tag="개인물품" desc="팀을 추가하면 주문 요청 화면과 승인함에 바로 생깁니다. 팀장은 두 명까지 둘 수 있습니다(둘 중 한 사람이 승인하면 됩니다). 목록 위쪽에 이 팀으로 등록된 사람이, 아래쪽에 다른 팀 사람이 나옵니다. 팀을 없애면 비활성화됩니다." action={
      <div className="row"><input className="input sm" placeholder="새 팀 이름" aria-label="새 팀 이름" value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && adding.trim()) { e.preventDefault(); save(null, { name: adding.trim() }); } }} /><button className={`btn sm ${adding.trim() ? 'primary' : 'outline'}`} disabled={!adding.trim()} title={adding.trim() ? '' : '왼쪽 칸에 팀 이름을 먼저 적으세요'} onClick={() => save(null, { name: adding.trim() })}>+ 팀 추가</button></div>}>
      {me.teams.map((t) => {
        const d = { ...t, ...draft[t.id] };
        const dirty = d.name !== t.name || d.lead_user_id !== t.lead_user_id || (d.lead2_user_id || '') !== (t.lead2_user_id || '');
        return (
          <div key={t.id} className="row" style={{ gap: 8, flexWrap: 'wrap', borderBottom: '1px solid #ECE8DE', paddingBottom: 12, opacity: t.active ? 1 : 0.6 }}>
            <input className="input sm" style={{ width: 260, flex: 'none' }} aria-label="팀 이름" value={d.name} onChange={(e) => setDraft({ ...draft, [t.id]: { ...draft[t.id], name: e.target.value } })} />
            <span className="small muted" style={{ marginLeft: 8 }}>팀장</span>
            <div style={{ width: 220 }}><UserSelect label={`${t.name} 팀장`} teamId={t.id} exclude={d.lead2_user_id} value={d.lead_user_id} onChange={(v) => setDraft({ ...draft, [t.id]: { ...draft[t.id], lead_user_id: v } })} /></div>
            <div style={{ width: 220 }}><UserSelect label={`${t.name} 팀장 2`} teamId={t.id} emptyLabel="+ 두 번째 팀장 (선택)" exclude={d.lead_user_id} value={d.lead2_user_id || ''} onChange={(v) => setDraft({ ...draft, [t.id]: { ...draft[t.id], lead2_user_id: v } })} /></div>
            {!teamLeads(t).length && <Tag bg="#FFF1D6" fg="#7A4D00">팀장 지정 필요</Tag>}
            <div className="grow" />
            {dirty && <button className="btn primary sm" onClick={() => save(t, { name: d.name, lead_user_id: d.lead_user_id, lead2_user_id: d.lead2_user_id || '' })}>저장</button>}
            {t.active && <button className="btn ghost sm" onClick={() => setMerge(merge?.from === t.id ? null : { from: t.id, into: '', name: '' })}>다른 팀과 합치기</button>}
            <button className="btn ghost sm" onClick={() => save(t, { active: !t.active })}>{t.active ? '비활성화' : '다시 사용'}</button>
            {merge?.from === t.id && (() => {
              const others = me.teams.filter((x) => x.active && x.id !== t.id);
              const into = me.teams.find((x) => x.id === merge.into);
              const people = (me.directory || []).filter((u) => u.team_id === t.id).length;
              return (
                <div className="col" style={{ flexBasis: '100%', gap: 8, background: '#FAF8F3', borderRadius: 10, padding: 12 }}>
                  <div className="small">{t.name} 팀의 사람과 주문 기록(진행 중인 주문 포함)을 아래 팀으로 옮기고, {t.name} 팀은 비활성화합니다. 한 달 금액도 합쳐서 계산됩니다.</div>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <span className="small muted">합칠 팀</span>
                    <select className="select sm" style={{ width: 'auto' }} aria-label="합칠 팀" value={merge.into} onChange={(e) => { const x = me.teams.find((y) => y.id === e.target.value); setMerge({ ...merge, into: e.target.value, name: x ? `${x.name} + ${t.name}` : '' }); }}>
                      <option value="">팀 선택</option>
                      {others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                    <span className="small muted">합친 팀 이름</span>
                    <input className="input sm" style={{ width: 320, flex: 'none' }} aria-label="합친 팀 이름" value={merge.name} disabled={!into} onChange={(e) => setMerge({ ...merge, name: e.target.value })} />
                    <button className="btn primary sm" disabled={!into || !merge.name.trim()} onClick={() => into && confirm({
                      title: `${t.name} 팀을 ${into.name} 팀에 합칠까요?`,
                      lines: [`합친 팀 이름: ${merge.name.trim()}`, `옮길 사람: ${people}명 · 주문 기록도 모두 옮깁니다`, `팀장은 ${into.name} 팀장(${teamLeads(into).length ? teamLeads(into).map(name).join(' · ') : '지정 필요'})이 그대로 맡습니다. ${t.name} 팀의 승인 대기 건도 이 팀장에게 갑니다.`, `${t.name} 팀은 비활성화되어 목록 아래에 흐리게 남습니다.`],
                      irreversible: true,
                      run: () => act('team.merge', { from: t.id, into: into.id, name: merge.name.trim() }, `${merge.name.trim()} 팀으로 합쳤습니다`).then(() => setMerge(null)),
                    })}>합치기</button>
                    <button className="btn ghost sm" onClick={() => setMerge(null)}>취소</button>
                  </div>
                </div>
              );
            })()}
          </div>
        );
      })}
    </Section>
  );
}

function Sites() {
  const { me, name } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const [draft, setDraft] = useState<Record<string, Partial<Site>>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [newPlace, setNewPlace] = useState<{ name: string; temp: Temp }>({ name: '', temp: 'RT' });
  const saveSite = (s: Site) => {
    const d = { ...s, ...draft[s.id] };
    confirm({
      title: `${s.name} 설정을 바꿀까요?`,
      lines: [...(d.name !== s.name ? [`사이트 이름: ${s.name} → ${d.name}`] : []), `공용물품 관리자 ${d.manager_user_id ? name(d.manager_user_id) : '지정 필요'} · 동장 ${d.head_user_id ? name(d.head_user_id) : '지정 필요'}`, `배송지 표기: ${d.ship_label}`, '승인 범위가 바로 바뀝니다. 진행 중인 승인 대기 건도 새 담당자에게 보입니다.'],
      run: () => act('site.save', { ...d, monthly_budget: undefined }, '저장했습니다').then(() => setDraft({ ...draft, [s.id]: {} })),
    });
  };
  return (
    <Section title="사이트" tag="공용물품 · 재고" desc="사이트마다 공용물품 관리자 1명과 동장 1명을 둡니다. 공용물품 관리자는 공용물품 승인과 입고를, 동장은 그 사이트로 오는 주문 전체를 관리합니다. 배송지 표기는 업체 발주서에 그대로 들어갑니다. 담당자 목록에는 사용자 등록에서 그 사이트를 근무 사이트로 둔 사람만 나옵니다. 사이트 이름은 칸을 눌러 고칠 수 있습니다.">
      <div className="tbl-wrap" style={{ margin: '0 -24px' }}>
        <table className="tbl" style={{ minWidth: 980 }}>
          <thead><tr><th>사이트</th><th>공용물품 관리자</th><th>동장</th><th>배송지 표기</th><th>보관 장소</th><th></th></tr></thead>
          <tbody>
            {me.sites.map((s) => {
              const d = { ...s, ...draft[s.id] };
              const dirty = JSON.stringify(d) !== JSON.stringify(s);
              const places = me.places.filter((p) => p.site_id === s.id);
              return [
                <tr key={s.id}>
                  <td><input className="input sm bold" style={{ width: 110 }} aria-label="사이트 이름" value={d.name} onChange={(e) => setDraft({ ...draft, [s.id]: { ...draft[s.id], name: e.target.value } })} /></td>
                  <td><UserSelect label={`${s.name} 공용물품 관리자`} siteId={s.id} value={d.manager_user_id} onChange={(v) => setDraft({ ...draft, [s.id]: { ...draft[s.id], manager_user_id: v } })} /></td>
                  <td><UserSelect label={`${s.name} 동장`} siteId={s.id} value={d.head_user_id} onChange={(v) => setDraft({ ...draft, [s.id]: { ...draft[s.id], head_user_id: v } })} /></td>
                  <td><input className="input sm" style={{ minWidth: 260 }} aria-label="배송지 표기" value={d.ship_label} onChange={(e) => setDraft({ ...draft, [s.id]: { ...draft[s.id], ship_label: e.target.value } })} /></td>
                  <td><button className="link-btn" onClick={() => setOpen(open === s.id ? null : s.id)}>{places.length}곳 · 편집</button></td>
                  <td>{dirty && <button className="btn primary sm" onClick={() => saveSite(s)}>저장</button>}</td>
                </tr>,
                open === s.id && (
                  <tr key={`${s.id}-p`}><td colSpan={6} style={{ background: '#FAF8F3' }}>
                    <div className="col" style={{ gap: 8 }}>
                      {places.map((p) => (
                        <div key={p.id} className="row">
                          <span style={{ minWidth: 200 }}>{p.name}</span>
                          <select className="select sm" style={{ width: 'auto' }} value={p.temp} aria-label="보관 온도" onChange={(e) => act('place.save', { ...p, temp: e.target.value }, '저장했습니다')}>{!p.temp && <option value="" disabled>온도 선택</option>}{TEMP_OPTIONS.map((t) => <option key={t} value={t}>{TEMP[t].long}</option>)}</select>
                          <button className="btn ghost sm" onClick={() => confirm({ title: '보관 장소를 지울까요?', lines: [p.name], irreversible: true, run: () => act('place.remove', { id: p.id }, '지웠습니다') })}>지우기</button>
                        </div>
                      ))}
                      <div className="row">
                        <input className="input sm" style={{ maxWidth: 240 }} placeholder="예: 셀룸 R8-1" value={newPlace.name} onChange={(e) => setNewPlace({ ...newPlace, name: e.target.value })} />
                        <select className="select sm" style={{ width: 'auto' }} value={newPlace.temp} onChange={(e) => setNewPlace({ ...newPlace, temp: e.target.value as Temp })}>{!newPlace.temp && <option value="" disabled>온도 선택</option>}{TEMP_OPTIONS.map((t) => <option key={t} value={t}>{TEMP[t].long}</option>)}</select>
                        <button className="btn outline sm" disabled={!newPlace.name.trim()} onClick={() => act('place.save', { site_id: s.id, ...newPlace }, '추가했습니다').then(() => setNewPlace({ name: '', temp: 'RT' }))}>+ 보관 장소 추가</button>
                      </div>
                    </div>
                  </td></tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
      <p className="small muted" style={{ margin: 0 }}>보관 장소마다 보관 온도를 지정해 두면, 입고할 때 품목의 보관 온도에 맞는 장소가 먼저 보입니다.</p>
    </Section>
  );
}

function SettingsToggles({ keys }: { keys: [keyof AppSettings, string][] }) {
  const { me } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  return (
    <div className="col" style={{ gap: 4 }}>
      {keys.map(([k, label]) => (
        <label key={k} className="check">
          <input type="checkbox" checked={!!me.settings[k]} onChange={(e) => confirm({
            title: '설정을 바꿀까요?', lines: [`${label}: ${e.target.checked ? '켬' : '끔'}`],
            run: () => act('settings.save', { value: { [k]: e.target.checked } }, '저장했습니다'),
          })} />
          {label}
        </label>
      ))}
    </div>
  );
}

function Rounds() {
  const { me } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const [draft, setDraft] = useState<Record<string, Partial<Round>>>({});
  const [nr, setNr] = useState({ name: '', deadline_at: '' });
  const STATUS = { open: '진행 중', closed: '마감 · 주문 처리 중', done: '완료' } as const;
  const save = (r: Round | null, v: Partial<Round>) => {
    const next = { ...(r || { status: 'open' }), ...v } as Round;
    confirm({
      title: r ? '차수를 바꿀까요?' : '차수를 추가할까요?',
      lines: [next.name, `요청 마감 ${next.deadline_at} (그날 자정까지)`, STATUS[next.status]],
      run: () => act('round.save', { ...next, id: r?.id }, '저장했습니다').then(() => { setDraft({}); setNr({ name: '', deadline_at: '' }); }),
    });
  };
  return (
    <Section title="주문 차수" desc="요청은 승인 요청을 누른 시각 기준으로, 마감이 지나지 않은 가장 이른 진행 중 차수에 묶입니다." action={
      <div className="row"><input className="input sm" style={{ width: 120 }} placeholder="예: 12월 1차" value={nr.name} onChange={(e) => setNr({ ...nr, name: e.target.value })} /><input className="input sm" style={{ width: 160 }} type="date" aria-label="요청 마감" value={nr.deadline_at} onChange={(e) => setNr({ ...nr, deadline_at: e.target.value })} /><button className="btn outline sm" disabled={!nr.name || !nr.deadline_at} onClick={() => save(null, nr)}>+ 차수 추가</button></div>}>
      {me.rounds.slice().reverse().slice(0, 8).map((r) => {
        const d = { ...r, ...draft[r.id] };
        const dirty = JSON.stringify(d) !== JSON.stringify(r);
        return (
          <div key={r.id} className="row" style={{ borderBottom: '1px solid #ECE8DE', paddingBottom: 10 }}>
            <input className="input sm" style={{ width: 140 }} aria-label="차수 이름" value={d.name} onChange={(e) => setDraft({ ...draft, [r.id]: { ...draft[r.id], name: e.target.value } })} />
            <span className="small muted">요청 마감</span>
            <input className="input sm" style={{ width: 160 }} type="date" aria-label="요청 마감" value={d.deadline_at} onChange={(e) => setDraft({ ...draft, [r.id]: { ...draft[r.id], deadline_at: e.target.value } })} />
            <select className="select sm" style={{ width: 'auto' }} aria-label="상태" value={d.status} onChange={(e) => setDraft({ ...draft, [r.id]: { ...draft[r.id], status: e.target.value as Round['status'] } })}>
              {Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            {dirty && <button className="btn primary sm" onClick={() => save(r, d)}>저장</button>}
          </div>
        );
      })}
      <SettingsToggles keys={[['auto_next_round', '마감 이후 요청은 다음 차수로 자동 배정 (지난 차수를 닫고 2주 뒤 마감인 차수를 자동으로 만듦)'], ['deadline_reminder_email', '마감 하루 전 모든 구성원에게 이메일 보내기'], ['deadline_pending_reminder', '마감 시 승인 대기 건을 승인자에게 이메일로 다시 알리기']]} />
      <div className="note" style={{ background: '#F7F9FD', color: '#2A3A6E' }}><b>이메일은 기본으로 보내지 않습니다.</b> 위 두 가지 자동 이메일은 꺼진 상태로 시작하고, 켜야 발송됩니다. 승인 · 반려 · 주문 · 수령처럼 상태가 바뀔 때의 이메일은 결정하는 사람이 확인 창에서 ‘이메일도 보내기’를 골라야 나갑니다. 사이트 안 알림(홈)은 항상 표시됩니다.</div>
    </Section>
  );
}

function Vendors() {
  return <VendorsManage />;
}

function Options() {
  const { me } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const [adding, setAdding] = useState<Record<string, string>>({});
  const GROUPS: [OptionType, string, string][] = [['product_group', 'Product group', '재고의 물품 분류로도 사용'], ['exp_type', '실험 분류', ''], ['project_tag', '과제 태그', '선택 입력']];
  const edit = (o: { id: string; label: string }) =>
    confirm({
      title: '선택 항목을 고칠까요?',
      lines: [o.label, '이미 주문한 품목의 값은 바뀌지 않습니다.'],
      modes: [{ value: 'rename', label: '이름 바꾸기', desc: '아래에 새 이름을 적습니다.' }, { value: 'remove', label: '지우기', desc: '목록에서 뺍니다.', danger: true }],
      reason: { label: '새 이름 (이름 바꾸기일 때)', initial: o.label },
      run: (r) => (r.mode === 'remove' ? act('option.remove', { id: o.id }, '지웠습니다') : act('option.save', { id: o.id, label: r.reason }, '고쳤습니다')),
    });
  const st = me.settings;
  const [freq, setFreq] = useState({ m: String(st.freq_window_months), n: String(st.freq_min_orders) });
  useEffect(() => setFreq({ m: String(st.freq_window_months), n: String(st.freq_min_orders) }), [st.freq_window_months, st.freq_min_orders]);
  return (
    <Section title="선택 항목" desc="주문 요청 화면의 드롭다운 목록입니다. 눌러서 고치거나 지웁니다.">
      {GROUPS.map(([type, label, hint]) => (
        <div key={type} className="col" style={{ gap: 6 }}>
          <span className="bold small">{label} {hint && <span className="muted" style={{ fontWeight: 400 }}>{hint}</span>}</span>
          <div className="pills">
            {me.options.filter((o) => o.type === type).map((o) => <button key={o.id} className="pill" onClick={() => edit(o)}>{o.label}</button>)}
            <input className="input sm" style={{ width: 140 }} placeholder="새 항목" value={adding[type] || ''} onChange={(e) => setAdding({ ...adding, [type]: e.target.value })} />
            <button className="btn outline sm" disabled={!adding[type]?.trim()} onClick={() => act('option.save', { type, label: adding[type] }, '추가했습니다').then(() => setAdding({ ...adding, [type]: '' }))}>+ 추가</button>
          </div>
        </div>
      ))}
      <div className="col" style={{ gap: 6 }}>
        <span className="bold small">보관 온도 <span className="muted" style={{ fontWeight: 400 }}>주문 요청 · 입고 · 재고에 표시 (고정)</span></span>
        <div className="pills">{TEMP_OPTIONS.map((t) => <span key={t} className="chip" style={{ background: TEMP[t].bg, color: TEMP[t].fg }}>{TEMP[t].long}</span>)}</div>
      </div>
      <div className="col" style={{ gap: 6 }}>
        <span className="bold small">자주 주문 분류 <span className="muted" style={{ fontWeight: 400 }}>재고에 자동으로 붙는 분류 · 다른 분류와 겹쳐도 됨</span></span>
        <div className="row">
          최근 <input className="input sm num" style={{ width: 64 }} type="number" min={1} aria-label="개월" value={freq.m} onChange={(e) => setFreq({ ...freq, m: e.target.value })} />개월 동안
          <input className="input sm num" style={{ width: 64 }} type="number" min={1} aria-label="회" value={freq.n} onChange={(e) => setFreq({ ...freq, n: e.target.value })} />번 이상 주문한 품목
          {(freq.m !== String(st.freq_window_months) || freq.n !== String(st.freq_min_orders)) && (
            <button className="btn primary sm" onClick={() => confirm({ title: '자주 주문 기준을 바꿀까요?', lines: [`최근 ${freq.m}개월 · ${freq.n}번 이상`], run: () => act('settings.save', { value: { freq_window_months: Number(freq.m), freq_min_orders: Number(freq.n) } }, '저장했습니다') })}>저장</button>
          )}
        </div>
        <span className="small muted">같은 Cat#의 주문 완료 건수를 사이트별로 셉니다 (그 사이트로 배송된 주문만).</span>
      </div>
    </Section>
  );
}

function EmailDefaults() {
  const { me } = useSession();
  const act = useAct();
  const EVENTS: [EmailEvent, string][] = [
    ['submit', '승인 요청 → 승인자'], ['approve', '승인 → 주문자'], ['revise', '수정 요청 → 주문자'], ['reject', '반려 → 주문자'],
    ['admin_return', '행정 반송 · 반려 → 승인자 · 주문자'], ['head_change', '동장 수정 · 반려 → 주문자 · 팀장'], ['ordered', '주문 완료 → 주문자'], ['received', '입고 완료 → 주문자'], ['quote_review', '견적 확인 요청 · 결과 → 승인자 · 행정'],
  ];
  return (
    <Section title="이메일 기본값" tag="개인 Gmail · 하루 약 100명" desc="상태가 바뀔 때마다 앱 알림은 항상 남습니다. 이메일은 처리하는 사람이 확인 창에서 고르며, 여기서 정한 값이 그 체크박스의 처음 값이 됩니다. 하루 발송 한도를 아끼려면 꼭 필요한 것만 켜 두세요.">
      <div className="form-grid">
        {EVENTS.map(([k, l]) => (
          <label key={k} className="check"><input type="checkbox" checked={!!me.settings.email_defaults[k]} onChange={(e) => act('settings.save', { value: { email_defaults: { [k]: e.target.checked } } }, '저장했습니다')} />{l}</label>
        ))}
      </div>
      <span className="small muted">오늘 남은 이메일 한도: {me.emailQuota}명</span>
    </Section>
  );
}

function UsersSection() {
  const { me, name, teamName, siteName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ['adminUsers'], queryFn: () => api<{ users: User[] }>('adminUsers') });
  const [f, setF] = useState({ email: '', name: '', team_id: '', work_site_id: '', enrollment: 'enrolled' });
  const [bulk, setBulk] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [fileMsg, setFileMsg] = useState('');
  const loadFile = async (f: File) => {
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) { setFileMsg('읽지 못했습니다: 엑셀(.xlsx · .xls) 또는 CSV 파일만 올릴 수 있습니다.'); return; }
    try {
      const t = await fileToTsv(f, ['등록용']);
      setBulk(t);
      setFileMsg(`${f.name}을(를) 읽었습니다. 아래 미리보기를 확인하고 등록을 누르세요.`);
    } catch { setFileMsg('읽지 못했습니다: 파일이 열려 있거나 손상되었을 수 있습니다.'); }
  };
  const users = (q.data?.users || []).filter((u) => !u.deleted_at).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  const blocker = (u: User) => [
    u.id === me.user.id ? '본인' : '',
    (u.roles || []).length ? '역할(사용자 · 역할 지정)' : '',
    ...me.teams.filter((t) => t.active && teamLeads(t).includes(u.id)).map((t) => `${t.name} 팀장`),
    ...me.sites.filter((x) => x.active && x.manager_user_id === u.id).map((x) => `${x.name} 공용물품 관리자`),
    ...me.sites.filter((x) => x.active && x.head_user_id === u.id).map((x) => `${x.name} 동장`),
  ].filter(Boolean);
  const remove = (list: User[]) => {
    const bad = list.filter((u) => blocker(u).length);
    if (bad.length) {
      confirm({ title: '먼저 맡은 일을 바꿔 주세요', lines: [...bad.map((u) => `${u.name}: ${blocker(u).join(', ')}`), '팀장 · 공용물품 관리자 · 동장은 위의 팀 관리 · 사이트에서, 역할은 사용자 · 역할 지정에서 다른 사람으로 바꾸거나 뺀 뒤 지울 수 있습니다.'], confirmLabel: '알겠습니다', run: () => Promise.resolve() });
      return;
    }
    confirm({
      title: list.length > 1 ? `${list.length}명을 사용자 목록에서 지울까요?` : `${list[0].name}을(를) 사용자 목록에서 지울까요?`,
      lines: [...list.map((u) => `${u.name} · ${u.email}${u.enrollment === 'graduated' ? ' · 졸업' : ''}`), '지우면 목록에서 사라지고 로그인할 수 없습니다. 지난 주문 · 보관 기록에 남은 이름은 그대로 보입니다.', '실수로 지웠으면 같은 이메일로 다시 등록하면 됩니다.'],
      irreversible: true,
      run: () => act('user.remove', { ids: list.map((u) => u.id) }, `${list.length}명을 지웠습니다`),
    });
  };
  const graduates = users.filter((u) => u.enrollment === 'graduated');
  const notYet = users.filter((u) => u.active && !u.last_login_at).length;
  // 이름은 띄어쓰기 · 대소문자 · &/+ 차이를 무시하고 맞춘다. 옛 이름(시클리드)도 받아 준다
  const norm = (v: string) => v.toLowerCase().replace(/['’]s\b/g, '').replace(/&/g, '+').replace(/[\s'’`.·-]/g, '').replace(/s$/, '');
  const SITE_ALIAS: Record<string, string> = { [norm('시클리드')]: 'site_cichlid', [norm('구로')]: 'site_cichlid' };
  const findTeam = (v: string) => (v ? me.teams.find((t) => norm(t.name) === norm(v))?.id || '' : '');
  const findSite = (v: string) => (v ? me.sites.find((x) => norm(x.name) === norm(v))?.id || (me.sites.some((x) => x.id === SITE_ALIAS[norm(v)]) ? SITE_ALIAS[norm(v)] : '') : '');
  const parseBulk = (t: string) => t.split(/\r?\n/).map((l) => l.split('\t').map((c) => c.trim())).filter((c) => c[0] && c[1] && c[1].includes('@')).map((c) => {
    const team_id = findTeam(c[2] || ''), work_site_id = findSite(c[3] || '');
    return {
      name: c[0], email: c[1], team_id, work_site_id, enrollment: c[4] === '졸업' ? 'graduated' : 'enrolled',
      badTeam: c[2] && !team_id ? c[2] : '', badSite: c[3] && !work_site_id ? c[3] : '',
    };
  });
  const rows = parseBulk(bulk || '');
  const register = () =>
    confirm({
      title: '이 사람을 등록할까요?',
      lines: [`${f.name} · ${f.email}`, `${teamName(f.team_id) || '팀 없음'} · ${siteName(f.work_site_id) || '사이트 없음'} · ${f.enrollment === 'graduated' ? '졸업' : '재학'}`, '이 이메일로 구글 로그인할 수 있게 됩니다. 처음에는 일반사용자입니다.'],
      run: () => act('user.save', f, '등록했습니다').then(() => setF({ email: '', name: '', team_id: '', work_site_id: '', enrollment: 'enrolled' })),
    });
  const update = (u: User, v: Partial<User>, title: string, line: string) =>
    confirm({ title, lines: [`${u.name} · ${u.email}`, line], run: () => act('user.save', { ...u, ...v }, '저장했습니다') });

  return (
    <Section title="사용자 등록" tag="로그인 허용 목록" desc={`여기에 등록한 이메일로만 로그인할 수 있습니다. 등록 · 로그인 막기 · 지우기는 행정담당자와 사이트 관리자가 합니다. 졸업한 사람은 ‘지우기’로 목록에서 뺄 수 있고, 지난 기록의 이름은 남습니다. 역할 지정은 사이트 관리자가 합니다.${notYet ? ` 아직 로그인 안 한 사람 ${notYet}명` : ''}`}>
      <div className="form-grid" style={{ alignItems: 'end' }}>
        <label className="field"><span className="lbl">이메일</span><input className="input" type="email" placeholder="등록할 이메일 주소" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label className="field"><span className="lbl">이름</span><input className="input" placeholder="이름" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="field"><span className="lbl">팀</span><select className="select" value={f.team_id} onChange={(e) => setF({ ...f, team_id: e.target.value })}><option value="">팀 선택</option>{me.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label className="field"><span className="lbl">근무 사이트</span><select className="select" value={f.work_site_id} onChange={(e) => setF({ ...f, work_site_id: e.target.value })}><option value="">사이트 선택</option>{me.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className="field"><span className="lbl">구분</span><select className="select" value={f.enrollment} onChange={(e) => setF({ ...f, enrollment: e.target.value })}><option value="enrolled">재학</option><option value="graduated">졸업</option></select></label>
        <div className="row"><button className="btn primary" disabled={!f.email.includes('@') || !f.name.trim()} onClick={register}>등록</button><button className="btn outline" onClick={() => { setBulk(''); setFileMsg(''); }}>엑셀로 한꺼번에 등록</button></div>
      </div>
      <div className="tbl-wrap" style={{ margin: '0 -24px' }}>
        <table className="tbl" style={{ minWidth: 1000 }}>
          <thead><tr><th>이름</th><th>이메일</th><th>팀</th><th>근무 사이트</th><th>구분</th><th>등록</th><th>상태</th><th>관리 {graduates.length > 0 && <button className="link-btn" style={{ marginLeft: 8, color: '#B42318' }} onClick={() => remove(graduates)}>졸업 {graduates.length}명 모두 지우기</button>}</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} style={!u.active ? { color: '#5E6273' } : undefined}>
                <td className="bold">{u.name}</td>
                <td className="mono small">{u.email}</td>
                <td><select className="select sm" aria-label="팀" value={u.team_id} onChange={(e) => update(u, { team_id: e.target.value }, '팀을 바꿀까요?', `팀 ${teamName(u.team_id) || '없음'} → ${teamName(e.target.value) || '없음'}`)}><option value="">없음</option>{me.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></td>
                <td><select className="select sm" aria-label="근무 사이트" value={u.work_site_id} onChange={(e) => update(u, { work_site_id: e.target.value }, '근무 사이트를 바꿀까요?', `${siteName(u.work_site_id) || '없음'} → ${siteName(e.target.value) || '없음'}`)}><option value="">없음</option>{me.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></td>
                <td><button className="link-btn" onClick={() => update(u, { enrollment: u.enrollment === 'graduated' ? 'enrolled' : 'graduated' }, '구분을 바꿀까요?', u.enrollment === 'graduated' ? '졸업 → 재학' : '재학 → 졸업')}>{u.enrollment === 'graduated' ? '졸업' : '재학'}</button></td>
                <td className="small muted">{mmdd(u.registered_at)}{u.registered_by && u.registered_by !== 'setup' ? ` · ${name(u.registered_by)}` : ''}</td>
                <td>{!u.active ? <Tag bg="#FBE3E0" fg="#9E1F17">로그인 막힘</Tag> : u.last_login_at ? <Tag bg="#DDF1E5" fg="#145C36">로그인 가능</Tag> : <Tag>아직 로그인 안 함</Tag>}</td>
                <td>{u.id !== me.user.id && <button className="btn ghost sm" onClick={() => update(u, { active: !u.active }, u.active ? '로그인을 막을까요?' : '로그인을 다시 허용할까요?', u.active ? '바로 로그아웃되고 다시 들어올 수 없습니다. 주문 기록은 그대로 남습니다.' : '다시 로그인할 수 있게 됩니다.')}>{u.active ? '로그인 막기' : '다시 허용'}</button>}
                  {u.id !== me.user.id && <button className="btn ghost sm" style={{ color: '#B42318' }} onClick={() => remove([u])}>지우기</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {bulk !== null && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setBulk(null)}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={(e) => { if (e.target === e.currentTarget) setDragOver(false); }}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) loadFile(f); }}>
          <div className="dialog wide" role="dialog" aria-modal="true" aria-labelledby="bulk-t">
            <h2 id="bulk-t">엑셀로 한꺼번에 등록</h2>
            <p className="small muted" style={{ margin: 0 }}>엑셀 파일을 이 창에 끌어다 놓거나 <b>‘엑셀 파일 고르기’</b>로 올리세요. 엑셀에서 줄을 복사해 아래 칸에 붙여넣어도 됩니다. 열 순서: <b>이름 · 이메일 · 팀 이름 · 근무 사이트 이름 · 구분(재학/졸업)</b>. 머리글 줄은 자동으로 빠지고, 이미 있는 이메일은 정보만 바뀝니다.</p>
            <div className="row" style={{ gap: 8 }}>
              <label className="btn outline sm" style={{ cursor: 'pointer' }}>
                엑셀 파일 고르기
                <input type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) loadFile(f); }} />
              </label>
              {fileMsg && <span className="small" style={{ color: fileMsg.startsWith('읽지') ? '#B42318' : '#2A3A6E' }}>{fileMsg}</span>}
            </div>
            <textarea className="textarea" style={{ minHeight: 160, borderStyle: dragOver ? 'dashed' : undefined, borderColor: dragOver ? '#001871' : undefined, background: dragOver ? '#F2F5FB' : undefined }} autoFocus value={bulk} onChange={(e) => setBulk(e.target.value)}
              placeholder={'여기에 엑셀 파일을 끌어다 놓거나, 엑셀에서 복사한 줄을 붙여넣으세요.\n예) 홍길동\tgildong@gmail.com\tCGT\t에이비온\t재학'} />
            {rows.some((r) => r.badTeam || r.badSite) && (
              <div className="note" style={{ background: '#FDECEA', color: '#8A1C12' }}>
                <b>이름이 맞지 않는 칸이 {rows.filter((r) => r.badTeam || r.badSite).length}명 있습니다.</b> 아래 빨간 글씨는 설정의 팀 · 사이트 이름에 없는 값이라 비어 있는 채로 등록됩니다.
                {' '}지금 있는 이름: 팀 {me.teams.filter((t) => t.active).map((t) => t.name).join(', ')} / 사이트 {me.sites.map((x) => x.name).join(', ')}
              </div>
            )}
            {rows.length > 0 && <div className="lines" style={{ maxHeight: 200, overflow: 'auto' }}>{rows.map((r, i) => (
              <div key={i}>{r.name} · {r.email} · {r.badTeam ? <b style={{ color: '#B42318' }}>팀 ‘{r.badTeam}’ 없음</b> : teamName(r.team_id) || '팀 없음'} · {r.badSite ? <b style={{ color: '#B42318' }}>사이트 ‘{r.badSite}’ 없음</b> : siteName(r.work_site_id) || '사이트 없음'}</div>
            ))}</div>}
            <div className="acts">
              <button className="btn ghost" onClick={() => { setBulk(null); setFileMsg(''); }}>취소</button>
              <button className="btn primary" disabled={!rows.length} onClick={() => act('user.bulk', { rows: rows.map(({ badTeam, badSite, ...r }) => r) }, `${rows.length}명 등록했습니다`).then(() => setBulk(null))}>{rows.length}명 등록</button>
            </div>
          </div>
        </div>
      )}
      <p className="small muted" style={{ margin: 0 }}>등록되지 않은 이메일로 들어오면 “등록되지 않은 이메일입니다. 행정담당자에게 등록을 요청하세요.”만 보이고 들어올 수 없습니다. 연구실을 떠난 사람은 로그인 막기로 바로 차단하며, 그 사람의 주문 기록은 그대로 남습니다.</p>
    </Section>
  );
}

function Roles() {
  const { me, teamName, siteName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ['adminUsers'], queryFn: () => api<{ users: User[] }>('adminUsers') });
  const active = (q.data?.users || []).filter((u) => u.active && !u.deleted_at);
  const [adding, setAdding] = useState('');
  const derived = (u: User) => [
    ...me.teams.filter((t) => teamLeads(t).includes(u.id)).map((t) => `${t.name} 팀장`),
    ...me.sites.filter((s) => s.manager_user_id === u.id).map((s) => `${s.name} 공용물품 관리자`),
    ...me.sites.filter((s) => s.head_user_id === u.id).map((s) => `${s.name} 동장`),
  ];
  // 역할이 있는 사람만 보여 준다: 사이트 관리자 · 행정담당자, 팀 관리 · 사이트에서 지정된 사람
  const users = active.filter((u) => (u.roles || []).length || derived(u).length).sort((a, b) => a.name.localeCompare(b.name));
  const rest = active.filter((u) => !users.includes(u)).sort((a, b) => a.name.localeCompare(b.name));
  const toggle = (u: User, role: 'site_admin' | 'admin_officer', on: boolean) => {
    const roles = on ? [...u.roles, role] : u.roles.filter((r) => r !== role);
    confirm({
      title: '역할을 바꿀까요?',
      lines: [`${u.name} · ${teamName(u.team_id)}`, `${role === 'site_admin' ? '사이트 관리자' : '행정담당자'} ${on ? '지정' : '해제'}`],
      run: () => act('user.roles', { id: u.id, roles }, '역할을 바꿨습니다'),
    });
  };
  return (
    <Section title="사용자 · 역할 지정" tag="사이트 관리자만" desc="역할이 있는 사람만 보입니다. 사이트 관리자와 행정담당자는 여기서 지정하고, 팀장 · 공용물품 관리자 · 동장은 위의 팀 관리 · 사이트에서 지정합니다. 새로 역할을 줄 사람은 오른쪽에서 고르세요. 한 사람이 여러 역할을 가질 수 있습니다." action={
      <div className="row" style={{ gap: 8 }}>
        <select className="select sm" style={{ width: 200 }} aria-label="역할 줄 사람" value={adding} onChange={(e) => setAdding(e.target.value)}>
          <option value="">사람 고르기</option>
          {rest.map((u) => <option key={u.id} value={u.id}>{u.name} · {teamName(u.team_id) || '팀 없음'}</option>)}
        </select>
        <button className="btn outline sm" disabled={!adding} onClick={() => { const u = rest.find((x) => x.id === adding); if (u) toggle(u, 'admin_officer', true); setAdding(''); }}>+ 행정담당자</button>
        <button className="btn outline sm" disabled={!adding} onClick={() => { const u = rest.find((x) => x.id === adding); if (u) toggle(u, 'site_admin', true); setAdding(''); }}>+ 사이트 관리자</button>
      </div>}>
      <div className="tbl-wrap" style={{ margin: '0 -24px' }}>
        <table className="tbl" style={{ minWidth: 820 }}>
          <thead><tr><th>이름</th><th>팀 · 사이트</th><th>사이트 관리자</th><th>행정담당자</th><th>팀/사이트에서 지정된 역할</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td className="bold">{u.name}</td>
                <td className="small">{teamName(u.team_id) || '—'} · {siteName(u.work_site_id) || '—'}</td>
                <td><input type="checkbox" style={{ width: 18, height: 18 }} aria-label={`${u.name} 사이트 관리자`} checked={u.roles.includes('site_admin')} onChange={(e) => toggle(u, 'site_admin', e.target.checked)} /></td>
                <td><input type="checkbox" style={{ width: 18, height: 18 }} aria-label={`${u.name} 행정담당자`} checked={u.roles.includes('admin_officer')} onChange={(e) => toggle(u, 'admin_officer', e.target.checked)} /></td>
                <td className="small">{derived(u).join(' · ') || <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {users.length === 0 && <div className="empty">역할이 지정된 사람이 없습니다.</div>}
      </div>
    </Section>
  );
}
