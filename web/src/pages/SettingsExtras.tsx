// 설정 (Page 3): 업체 관리 · 승인 대리 지정 · 사유 빠른 문구 · 보관 관리 설정
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { Tag } from '../components/Chips';
import { mmdd, todayKst } from '../lib/format';
import type { ApprovalDelegate, Building, InventoryItem, ReasonScope, StorageSettings, StorageTank, VendorName } from '../../../server/src/types';
import { teamLeads } from '../../../server/src/types';
import { BUILDINGS, buildingLabel, rangeText, unitWord } from '../../../server/src/domain/storage';
import { useStorage } from '../components/StorageKit';

export function Section({ title, tag, tagColor, desc, action, children, blue, full }: { title: string; tag?: string; tagColor?: string; desc?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; blue?: boolean; full?: boolean }) {
  return (
    <section className="card clip" style={{ borderColor: blue ? '#B4C0E0' : undefined, gridColumn: full ? '1 / -1' : undefined }}>
      <div className="card-head">
        <div className="col" style={{ gap: 2 }}>
          <div className="row"><h2>{title}</h2>{tag && <span className="small" style={{ color: tagColor || '#4A5063', fontWeight: 500 }}>{tag}</span>}</div>
          {desc && <span className="small muted" style={{ maxWidth: 900 }}>{desc}</span>}
        </div>
        {action}
      </div>
      <div className="card-body col" style={{ gap: 12 }}>{children}</div>
    </section>
  );
}

// ── 업체 관리 ──
export function VendorsManage() {
  const act = useAct();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ['vendors'], queryFn: () => api<{ vendors: VendorName[] }>('vendors') });
  const blank = { name: '', contact_person: '', phone: '', email: '' };
  const [nv, setNv] = useState(blank);
  const [edit, setEdit] = useState<VendorName | null>(null);
  const save = (v: Partial<VendorName>, isNew: boolean) =>
    confirm({
      title: isNew ? '업체를 추가할까요?' : '업체 정보를 바꿀까요?',
      lines: [v.name || '', [v.contact_person, v.phone, v.email].filter(Boolean).join(' · ') || '담당자 정보 없음'],
      run: () => act('vendor.save', v, isNew ? '업체를 추가했습니다' : '저장했습니다').then(() => { setNv(blank); setEdit(null); }),
    });
  const Fields = ({ v, set }: { v: typeof blank; set: (x: typeof blank) => void }) => (
    <div className="form-grid">
      <label className="field"><span className="lbl">업체명</span><input className="input sm" placeholder="업체명" value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} /></label>
      <label className="field"><span className="lbl">담당자</span><input className="input sm" placeholder="이름" value={v.contact_person} onChange={(e) => set({ ...v, contact_person: e.target.value })} /></label>
      <label className="field"><span className="lbl">연락처</span><input className="input sm" placeholder="전화번호" value={v.phone} onChange={(e) => set({ ...v, phone: e.target.value })} /></label>
      <label className="field"><span className="lbl">이메일</span><input className="input sm" placeholder="견적 요청 받을 주소" value={v.email} onChange={(e) => set({ ...v, email: e.target.value })} /></label>
    </div>
  );
  return (
    <Section title="업체 관리" tag="추가 · 수정 · 제거" blue desc={<>최종 주문장의 업체 열, 견적서 엑셀 반영, 발주 리스트에 쓰는 업체 목록입니다. <b>행정담당자와 사이트 관리자</b>가 추가 · 수정 · 제거합니다. 최종 주문장에서 새 이름을 적어도 여기에 추가됩니다.</>}>
      <div className="col" style={{ gap: 8, background: '#F7F9FD', borderRadius: 12, padding: 12 }}>
        <Fields v={nv} set={setNv} />
        <div><button className="btn primary sm" disabled={!nv.name.trim()} onClick={() => save(nv, true)}>+ 업체 추가</button></div>
      </div>
      {(q.data?.vendors || []).map((v) => edit?.id === v.id ? (
        <div key={v.id} className="col" style={{ gap: 8, border: '1px solid #001871', background: '#F7F9FD', borderRadius: 12, padding: 12 }}>
          <span className="small bold" style={{ color: '#001871' }}>수정 중 · {v.name}</span>
          <Fields v={{ name: edit.name, contact_person: edit.contact_person, phone: edit.phone, email: edit.email }} set={(x) => setEdit({ ...edit, ...x })} />
          <div className="row"><button className="btn primary sm" onClick={() => save(edit, false)}>저장</button><button className="btn ghost sm" onClick={() => setEdit(null)}>취소</button></div>
        </div>
      ) : (
        <div key={v.id} className="row" style={{ borderBottom: '1px solid #ECE8DE', paddingBottom: 8 }}>
          <b style={{ minWidth: 160 }}>{v.name}</b>
          <span className="small muted grow">{v.contact_person || v.phone || v.email ? [v.contact_person, v.phone, v.email].filter(Boolean).join(' · ') : '담당자 없음'}</span>
          <label className="check small"><input type="checkbox" aria-label={`${v.name} 다음 차수 견적 칸에 미리 채우기`} checked={v.prefill_next_round} onChange={(e) => act('vendor.save', { ...v, prefill_next_round: e.target.checked }, e.target.checked ? '다음 차수에 미리 채웁니다' : '미리 채우기를 껐습니다')} />미리 채우기</label>
          <button className="btn outline sm" onClick={() => setEdit(v)}>수정</button>
          <button className="btn danger-outline sm" onClick={() => confirm({ title: '업체를 제거할까요?', lines: [v.name, '목록과 자동완성에서 빠지고, 지난 주문 기록에 적힌 업체 이름은 그대로 남습니다.'], run: () => act('vendor.remove', { id: v.id }, '제거했습니다') })}>제거</button>
        </div>
      ))}
      {q.data && !q.data.vendors.length && <span className="small muted">아직 등록된 업체가 없습니다.</span>}
      <div className="note">‘미리 채우기’를 켠 업체는 다음 차수 최종 주문장의 견적 열에 이름이 미리 들어갑니다. 제거하면 목록과 자동완성에서 빠지고, 지난 주문 기록에 적힌 업체 이름은 그대로 남습니다. 담당자 · 연락처는 행정담당자와 사이트 관리자에게만 보입니다.</div>
    </Section>
  );
}

// ── 승인 대리 지정 (행정담당자 · 사이트 관리자: 누구의 것이든) ──
export function DelegatesAdmin() {
  const { me, name, teamName } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ['delegates'], queryFn: () => api<{ delegates: ApprovalDelegate[] }>('delegates') });
  const approvers = useMemo(() => {
    const m = new Map<string, string[]>();
    me.teams.forEach((t) => teamLeads(t).forEach((uid) => m.set(uid, [...(m.get(uid) || []), `${t.name} 팀장`])));
    me.sites.forEach((s) => {
      if (s.manager_user_id) m.set(s.manager_user_id, [...(m.get(s.manager_user_id) || []), `${s.name} 공용물품 관리자`]);
      if (s.head_user_id) m.set(s.head_user_id, [...(m.get(s.head_user_id) || []), `${s.name} 동장`]);
    });
    return m;
  }, [me]);
  const [f, setF] = useState({ approver_id: '', delegate_id: '', starts_on: todayKst(), ends_on: todayKst(), note: '' });
  const today = todayKst();
  const valid = f.approver_id && f.delegate_id && f.approver_id !== f.delegate_id && f.ends_on >= f.starts_on;
  const role = (id: string) => approvers.get(id)?.join(' · ') || teamName(me.directory.find((u) => u.id === id)?.team_id || '');
  return (
    <Section title="승인 대리 지정" tag="부재 중 승인" blue full desc={<>팀장 · 공용물품 관리자 · 동장이 자리를 비우는 동안 대신 승인할 사람과 기간을 정합니다. <b>본인</b>은 승인함의 ‘승인 대리 지정’에서 자기 것을 정하고, <b>행정담당자와 사이트 관리자</b>는 여기서 누구의 것이든 지정 · 해제합니다.</>}>
      <div className="form-grid" style={{ background: '#F7F9FD', borderRadius: 12, padding: 12, alignItems: 'end' }}>
        <label className="field"><span className="lbl">누구의 승인을</span><select className="select sm" value={f.approver_id} onChange={(e) => setF({ ...f, approver_id: e.target.value })}><option value="">고르기</option>{Array.from(approvers.entries()).map(([id, rs]) => <option key={id} value={id}>{rs.join(' · ')} · {name(id)}</option>)}</select></label>
        <label className="field"><span className="lbl">대리인</span><select className="select sm" value={f.delegate_id} onChange={(e) => setF({ ...f, delegate_id: e.target.value })}><option value="">고르기</option>{me.directory.filter((u) => u.id !== f.approver_id && !u.off).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        <label className="field"><span className="lbl">시작하는 날</span><input className="input sm" type="date" value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} /></label>
        <label className="field"><span className="lbl">끝나는 날</span><input className="input sm" type="date" value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} /></label>
        <label className="field"><span className="lbl">사유 (선택)</span><input className="input sm" placeholder="예: 학회 출장" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        <button className="btn primary sm" disabled={!valid} onClick={() => confirm({
          title: '승인 대리를 지정할까요?',
          lines: [`${name(f.delegate_id)} 님이 ${mmdd(f.starts_on)} – ${mmdd(f.ends_on)} 동안 ${name(f.approver_id)}(${role(f.approver_id)}) 님의 승인함을 대신 처리합니다.`, '기간이 끝나면 자동으로 풀립니다. 대리로 처리한 건은 기록에 ‘대리 승인’으로 남습니다.'],
          email: { event: 'delegate', preview: { groups: [], user_ids: [f.delegate_id, f.approver_id] }, to: `대리인 ${name(f.delegate_id)}` },
          run: (r) => act('delegate.save', { ...f, email: r.email }, '승인 대리를 지정했습니다').then(() => setF({ ...f, delegate_id: '', note: '' })),
        })}>+ 대리 지정</button>
      </div>
      <div className="tbl-wrap" style={{ margin: '0 -24px' }}>
        <table className="tbl" style={{ minWidth: 820 }}>
          <thead><tr><th>원래 승인자</th><th>대리인</th><th>기간</th><th>상태</th><th>지정한 사람</th><th className="right">관리</th></tr></thead>
          <tbody>{(q.data?.delegates || []).map((d) => {
            const on = d.starts_on <= today;
            const left = Math.round((new Date(`${d.ends_on}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400_000);
            return (
              <tr key={d.id}>
                <td><b>{name(d.approver_id)}</b><div className="sub">{role(d.approver_id)}</div></td>
                <td><b>{name(d.delegate_id)}</b><div className="sub">{role(d.delegate_id)}</div></td>
                <td className="mono small">{mmdd(d.starts_on)} – {mmdd(d.ends_on)}</td>
                <td>{on ? <Tag bg="#DDF1E5" fg="#145C36">진행 중 · {left}일 남음</Tag> : <Tag bg="#FFF1D6" fg="#7A4D00">예정</Tag>}</td>
                <td className="small">{d.created_by === d.approver_id ? `${name(d.approver_id)} 본인` : name(d.created_by)} · {mmdd(d.created_at)}{d.note ? ` · ${d.note}` : ''}</td>
                <td className="right"><button className="btn danger-outline sm" onClick={() => confirm({ title: '승인 대리를 해제할까요?', lines: [`${name(d.delegate_id)} 님의 대리 승인 권한이 지금 바로 사라집니다.`, '이미 대리로 처리한 건은 그대로 남습니다.'], irreversible: true, run: () => act('delegate.revoke', { id: d.id }, '해제했습니다') })}>해제</button></td>
              </tr>
            );
          })}</tbody>
        </table>
        {q.data && !q.data.delegates.length && <div className="empty">지금 지정된 승인 대리가 없습니다.</div>}
      </div>
      <ul className="small muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
        <li>대리인은 그 기간 동안 원래 승인자의 승인함을 함께 보고, 승인 · 수정 요청 · 반려 · 입고를 대신할 수 있습니다. 메뉴 배지와 홈 ‘할 일’에도 그 건수가 더해집니다.</li>
        <li>대리로 처리한 건은 기록에 “대리 승인 · 대리인 (원래 승인자 대신)”처럼 남습니다. 원래 승인자도 기간 중에 그대로 승인할 수 있습니다.</li>
        <li>등록된 구성원이면 누구나 대리인이 될 수 있습니다. 대리인은 다시 다른 사람에게 넘길 수 없고, 같은 승인자에게 같은 날짜에 대리인은 한 명입니다.</li>
      </ul>
    </Section>
  );
}

// ── 사유 빠른 문구 ──
export function QuickReasonsAdmin() {
  const { me } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const [adding, setAdding] = useState<Record<string, string>>({});
  const SCOPES: [ReasonScope, string, string][] = [['order_approval', '승인함', '팀장 · 공용물품 관리자 · 동장'], ['final_order', '최종 주문장', '행정담당자'], ['storage', '보관 신청 승인', '행정담당자 · 사이트 관리자']];
  return (
    <Section title="사유 빠른 문구" tag="수정 요청 · 반려" full desc={<>승인함 · 최종 주문장 · 보관 신청 승인에서 사유 칸 위에 버튼으로 나옵니다. 누르면 사유 칸에 들어가고, 이어서 고쳐 쓸 수 있습니다. <b>행정담당자와 사이트 관리자</b>가 추가 · 삭제합니다.</>}>
      {SCOPES.map(([scope, label, who]) => (
        <div key={scope} className="col" style={{ gap: 6 }}>
          <span className="small bold">{label} <span className="muted" style={{ fontWeight: 400 }}>{who}</span></span>
          <div className="pills">
            {me.quickReasons.filter((r) => r.scope === scope).map((r) => (
              <span key={r.id} className="pill" style={{ minHeight: 34 }}>{r.label}
                <button className="link-btn" aria-label={`${r.label} 지우기`} onClick={() => confirm({ title: '문구를 지울까요?', lines: [`${label} · ${r.label}`], run: () => act('reason.remove', { id: r.id }, '지웠습니다') })}>×</button>
              </span>
            ))}
            <input className="input sm" style={{ width: 220 }} placeholder="새 문구" value={adding[scope] || ''} onChange={(e) => setAdding({ ...adding, [scope]: e.target.value })} />
            <button className="btn sm" style={{ border: '1px dashed #A9B4D6', background: '#F7F9FD', color: '#001871' }} disabled={!adding[scope]?.trim()} onClick={() => act('reason.save', { scope, label: adding[scope] }, '문구를 추가했습니다').then(() => setAdding({ ...adding, [scope]: '' }))}>+ 문구 추가</button>
          </div>
        </div>
      ))}
    </Section>
  );
}

// ── 보관 관리 설정 (사이트 관리자) ──
export function StorageSettingsSection() {
  const { me } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const q = useStorage();
  const d = q.data;
  const [vals, setVals] = useState<Partial<StorageSettings> | null>(null);
  const [tank, setTank] = useState<Partial<StorageTank> | null>(null);
  const [adding, setAdding] = useState<Record<string, string>>({});
  if (!d || !me.scope.siteAdmin) return null;
  const st = { ...d.settings, ...(vals || {}) } as StorageSettings;
  const vialsOf = (tid: string) => d.vials.filter((v) => v.tank_id === tid).length;
  const saveSettings = (next: Partial<StorageSettings>, line: string) =>
    confirm({
      title: '보관 관리 설정을 바꿀까요?',
      lines: [line, `보관 중인 Cell ${d.vials.length} vial · E.coli stock ${d.stocks.length}줄의 표시가 함께 바뀝니다.`],
      run: () => act('storage.settings', { value: next }, '저장했습니다').then(() => setVals(null)),
    });
  const LISTS: [keyof StorageSettings, string][] = [['ecoli_host_options', 'E.coli 숙주생물체'], ['ecoli_marker_options', 'E.coli Selection marker'], ['cell_host_options', 'Cell 숙주생물체'], ['cell_marker_options', 'Cell Selection marker']];
  const tankLine = (t: StorageTank) => `${t.name} Rack ${rangeText(t.racks).replace(/, /g, ' · ')} × ${unitWord(t)} ${t.units_per_rack} × ${t.layout === 'cane' ? `site ${t.positions}` : `${t.positions}칸`}${t.box_overrides.length ? ` (${t.box_overrides.map((o) => `Rack${o.rack} Box${o.box}`).join(' · ')}는 ${t.box_overrides[0].positions}칸)` : ''}`;
  return (
    <Section title="보관 관리 설정" tag="Cell · E.coli stock" full desc={<>신청서에 자동으로 들어가는 값, 탱크 구성, 선택 목록입니다. 값을 줄마다 저장하지 않고 여기서 읽으므로, <b>바꾸면 보관 중인 모든 줄의 표시가 함께 바뀝니다.</b> 사이트 관리자만 고칩니다.</>}>
      <div className="grid2">
        <div className="col" style={{ gap: 8, border: '1px solid #E2DDD0', borderRadius: 12, padding: 14 }}>
          <b>자동 기입 값 <span className="small muted" style={{ fontWeight: 400 }}>신청서에서는 읽기 전용</span></b>
          {BUILDINGS.map((b) => (
            <label key={b} className="row"><span style={{ width: 112 }} className="small">시설번호 · {buildingLabel(b)}</span>
              {st.upcoming[b] ? <span className="row" style={{ gap: 6 }}><Tag>업데이트 예정 · {st.upcoming[b]}</Tag><button className="link-btn small" onClick={() => { const u = { ...st.upcoming }; delete u[b]; setVals({ ...(vals || {}), upcoming: u }); }}>지금 등록</button></span>
                : <input className="input sm mono" style={{ width: 150 }} value={st.facility_no[b] || ''} onChange={(e) => setVals({ ...(vals || {}), facility_no: { ...st.facility_no, [b]: e.target.value } })} />}
            </label>
          ))}
          <label className="row"><span style={{ width: 112 }} className="small">시설등급</span><input className="input sm mono" style={{ width: 150 }} value={st.facility_grade} onChange={(e) => setVals({ ...(vals || {}), facility_grade: e.target.value })} /></label>
          <label className="row"><span style={{ width: 112 }} className="small">책임자</span><input className="input sm mono" style={{ width: 150 }} value={st.manager} onChange={(e) => setVals({ ...(vals || {}), manager: e.target.value })} /></label>
          {vals && <div><button className="btn primary sm" onClick={() => saveSettings(vals, '자동 기입 값 변경')}>저장</button> <button className="btn ghost sm" onClick={() => setVals(null)}>취소</button></div>}
        </div>
        <div className="col" style={{ gap: 8, border: '1px solid #E2DDD0', borderRadius: 12, padding: 14 }}>
          <b>Cell 탱크 구성 <span className="small muted" style={{ fontWeight: 400 }}>신청서의 동 → 탱크 → Rack → Box · Cane 선택에 쓰임</span></b>
          {BUILDINGS.map((b) => {
            const ts = d.tanks.filter((t) => t.building === b);
            return (
              <div key={b} className="col" style={{ gap: 4, borderTop: '1px solid #ECE8DE', paddingTop: 6 }}>
                <b className="small">{buildingLabel(b)}</b>
                {ts.length ? ts.map((t) => (
                  <span key={t.id} className="row between small" style={{ flexWrap: 'nowrap' }}><span><b>{t.name}</b> {tankLine(t).replace(`${t.name} `, '')} <span className="muted">· 보관 {vialsOf(t.id)}</span>{t.active === false && <Tag> 사용 안 함</Tag>}</span><button className="btn outline sm" onClick={() => setTank(t)}>편집</button></span>
                )) : <span className="small"><Tag>업데이트 예정{st.upcoming[b] ? ` · ${st.upcoming[b]}` : ''}</Tag> 탱크를 등록하면 신청을 받기 시작합니다</span>}
              </div>
            );
          })}
          <button className="btn sm" style={{ border: '1px dashed #A9B4D6', background: '#F7F9FD', color: '#001871', alignSelf: 'flex-start' }} onClick={() => setTank({ building: '20', layout: 'box', racks: [1], units_per_rack: 5, positions: 100, box_overrides: [], active: true, name: '' })}>+ 탱크 추가</button>
        </div>
      </div>
      {LISTS.map(([k, label]) => (
        <div key={k} className="col" style={{ gap: 6 }}>
          <span className="small bold">{label} <span className="muted" style={{ fontWeight: 400 }}>신청서의 선택 목록</span></span>
          <div className="pills">
            {(st[k] as string[]).map((o) => <span key={o} className="pill">{o}<button className="link-btn" aria-label={`${o} 지우기`} onClick={() => saveSettings({ [k]: (st[k] as string[]).filter((x) => x !== o) }, `${label}에서 ‘${o}’ 지우기`)}>×</button></span>)}
            <input className="input sm" style={{ width: 200 }} placeholder="새 항목" value={adding[k] || ''} onChange={(e) => setAdding({ ...adding, [k]: e.target.value })} />
            <button className="btn sm" style={{ border: '1px dashed #A9B4D6', background: '#F7F9FD', color: '#001871' }} disabled={!adding[k]?.trim()} onClick={() => saveSettings({ [k]: [...(st[k] as string[]).filter((x) => x !== '기타'), adding[k].trim(), '기타'] }, `${label}에 ‘${adding[k].trim()}’ 추가`)}>+ 추가</button>
          </div>
        </div>
      ))}
      <div className="note">‘(균주 미기재)’와 ‘미기재’는 엑셀에서 옮긴 값에만 쓰이고 신청서에서는 고를 수 없습니다. 목록에 없는 값은 신청자가 ‘기타’를 고르고 비고에 적으며, 여기서 목록에 추가합니다. 탱크마다 쓰는 Rack 번호, Rack 하나의 Box · Cane 수, 칸 수(100 · 81 · 30 · site 5)를 ‘편집’에서 바꿉니다.</div>
      {tank && <TankEditor t={tank} onClose={() => setTank(null)} />}
    </Section>
  );
}

function TankEditor({ t, onClose }: { t: Partial<StorageTank>; onClose: () => void }) {
  const act = useAct();
  const confirm = useConfirm();
  const [v, setV] = useState({
    building: (t.building || '20') as Building, name: t.name || '', layout: t.layout || 'box', racks: (t.racks || [1]).join(', '),
    units: String(t.units_per_rack ?? 5), positions: String(t.positions ?? 100),
    overrides: (t.box_overrides || []).map((o) => `${o.rack}-${o.box}:${o.positions}`).join(', '), active: t.active !== false,
  });
  const racks = v.racks.split(/[,\s]+/).map(Number).filter((n) => n >= 1);
  const overrides = v.overrides.split(/[,\s]+/).filter(Boolean).map((x) => { const m = /^(\d+)-(\d+):(\d+)$/.exec(x); return m ? { rack: +m[1], box: +m[2], positions: +m[3] } : null; }).filter(Boolean) as { rack: number; box: number; positions: number }[];
  const save = () =>
    confirm({
      title: t.id ? '탱크 구성을 바꿀까요?' : '탱크를 추가할까요?',
      lines: [`${buildingLabel(v.building)} · ${v.name} (${v.layout === 'cane' ? 'Cane' : 'Box'})`, `Rack ${racks.join(' · ')} × ${v.layout === 'cane' ? 'Cane' : 'Box'} ${v.units} × ${v.layout === 'cane' ? `site ${v.positions}` : `${v.positions}칸`}`, overrides.length ? `예외 칸 수: ${overrides.map((o) => `Rack${o.rack} ${o.box}번 ${o.positions}칸`).join(', ')}` : '예외 칸 수 없음', '보관 중인 vial이 새 구성 밖으로 나가면 저장되지 않습니다.'],
      run: () => act('tank.save', { id: t.id, building: v.building, name: v.name, layout: v.layout, racks, units_per_rack: v.units, positions: v.positions, box_overrides: overrides, active: v.active }, '저장했습니다').then(onClose),
    });
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog wide" role="dialog" aria-modal="true" aria-labelledby="tank-t">
        <h2 id="tank-t">{t.id ? `탱크 편집 · ${t.name}` : '탱크 추가'}</h2>
        <div className="form-grid">
          <label className="field"><span className="lbl">동</span><select className="select" value={v.building} onChange={(e) => setV({ ...v, building: e.target.value as Building })}>{BUILDINGS.map((b) => <option key={b} value={b}>{buildingLabel(b)}</option>)}</select></label>
          <label className="field"><span className="lbl">탱크 이름</span><input className="input" placeholder="예: CAR Tank" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
          <label className="field"><span className="lbl">방식</span><select className="select" value={v.layout} onChange={(e) => setV({ ...v, layout: e.target.value as 'box' | 'cane' })}><option value="box">Box</option><option value="cane">Cane</option></select></label>
          <label className="field"><span className="lbl">쓰는 Rack 번호</span><input className="input" placeholder="예: 1, 2, 3, 5, 6" value={v.racks} onChange={(e) => setV({ ...v, racks: e.target.value })} /></label>
          <label className="field"><span className="lbl">Rack 하나의 {v.layout === 'cane' ? 'Cane' : 'Box'} 수</span><input className="input num" value={v.units} onChange={(e) => setV({ ...v, units: e.target.value })} /></label>
          <label className="field"><span className="lbl">{v.layout === 'cane' ? 'Cane 하나의 site 수' : 'Box 하나의 칸 수'}</span><input className="input num" value={v.positions} onChange={(e) => setV({ ...v, positions: e.target.value })} /></label>
        </div>
        <label className="field"><span className="lbl">칸 수가 다른 Box <span className="muted small" style={{ fontWeight: 400 }}>‘Rack-Box:칸 수’를 쉼표로 (예: 1-10:81)</span></span><input className="input mono" value={v.overrides} onChange={(e) => setV({ ...v, overrides: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />사용 (끄면 신청서에서 보이지 않음)</label>
        <div className="acts"><button className="btn ghost" onClick={onClose}>취소</button><button className="btn primary" disabled={!v.name.trim() || !racks.length} onClick={save}>저장</button></div>
      </div>
    </div>
  );
}

// ── 한 달 예산 (팀 · 공용물품 사이트) ──
/** 연구실에서 쓰던 한 달 예산 (만원) — 이름으로 맞춰 넣는다 */
const DEFAULT_TEAM_BUDGET: [RegExp, number][] = [[/discovery|multispec/i, 700], [/immunomod|in\s*vivo|ifn/i, 636], [/^cgt/i, 572], [/lbx/i, 381], [/immunocytokine|others/i, 254], [/alzheimer/i, 190]];
const DEFAULT_SITE_BUDGET: [RegExp, number][] = [[/에이비온|abion/i, 510], [/^20동/, 327], [/시흥/, 400], [/구로|시클리드/, 218], [/^81동/, 110]];
export function BudgetsAdmin() {
  const { me } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const teams = me.teams.filter((t) => t.active);
  const sites = me.sites.filter((x) => x.active);
  const man = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(Math.round(v / 10000)));
  const [t, setT] = useState<Record<string, string>>({});
  const [s, setS] = useState<Record<string, string>>({});
  const tv = (id: string, cur?: number | null) => t[id] ?? man(cur);
  const sv = (id: string, cur?: number | null) => s[id] ?? man(cur);
  const toWon = (v: string) => (v.trim() === '' ? null : Number(v) * 10000);
  const changed = teams.some((x) => tv(x.id, x.monthly_budget) !== man(x.monthly_budget)) || sites.some((x) => sv(x.id, x.monthly_budget) !== man(x.monthly_budget));
  const fillDefaults = () => {
    const nt: Record<string, string> = {}, ns: Record<string, string> = {};
    teams.forEach((x) => { const hit = DEFAULT_TEAM_BUDGET.find(([re]) => re.test(x.name)); if (hit) nt[x.id] = String(hit[1]); });
    sites.forEach((x) => { const hit = DEFAULT_SITE_BUDGET.find(([re]) => re.test(x.name)); if (hit) ns[x.id] = String(hit[1]); });
    setT(nt); setS(ns);
  };
  const save = () => confirm({
    title: '한 달 예산을 저장할까요?',
    lines: [...teams.map((x) => `${x.name}: ${tv(x.id, x.monthly_budget) ? `${tv(x.id, x.monthly_budget)}만원` : '없음'}`), ...sites.map((x) => `${x.name} 공용물품: ${sv(x.id, x.monthly_budget) ? `${sv(x.id, x.monthly_budget)}만원` : '없음'}`)],
    run: () => act('budgets.save', {
      teams: Object.fromEntries(teams.map((x) => [x.id, toWon(tv(x.id, x.monthly_budget))])),
      sites: Object.fromEntries(sites.map((x) => [x.id, toWon(sv(x.id, x.monthly_budget))])),
    }, '한 달 예산을 저장했습니다').then(() => { setT({}); setS({}); }),
  });
  const Row = ({ name, value, onChange }: { name: string; value: string; onChange: (v: string) => void }) => (
    <label className="row" style={{ gap: 8 }}>
      <span style={{ width: 220 }}>{name}</span>
      <input className="input sm num" style={{ width: 110 }} inputMode="numeric" placeholder="없음" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))} />
      <span className="small muted">만원</span>
    </label>
  );
  return (
    <Section title="한 달 예산" tag="팀 · 공용물품" full desc={<>팀마다(개인물품) · 사이트마다(공용물품) 한 달 예산을 <b>만원</b> 단위로 적습니다. 주문 요청 · 승인함 · 최종 주문장에 이번 달 합계와 남은 금액이 보입니다. 비워 두면 예산 없이 합계만 보입니다.</>}
      action={<button className="btn outline sm" onClick={fillDefaults}>연구실 예산표 값 넣기</button>}>
      <div className="grid2">
        <div className="col" style={{ gap: 6 }}>
          <b>팀 (개인물품)</b>
          {teams.map((x) => <Row key={x.id} name={x.name} value={tv(x.id, x.monthly_budget)} onChange={(v) => setT({ ...t, [x.id]: v })} />)}
        </div>
        <div className="col" style={{ gap: 6 }}>
          <b>사이트 (공용물품)</b>
          {sites.map((x) => <Row key={x.id} name={x.name} value={sv(x.id, x.monthly_budget)} onChange={(v) => setS({ ...s, [x.id]: v })} />)}
        </div>
      </div>
      <div className="row between">
        <span className="small muted">‘연구실 예산표 값 넣기’: Discovery 700 · Immunomodulation(In vivo/IFN) 636 · CGT 572 · LBx 381 · Others 254 · Alzheimer’s 190 / 에이비온 510 · 20동 327 · 시흥 400 · 구로 218 · 81동 110 (만원)</span>
        <button className="btn primary" disabled={!changed} onClick={save}>저장</button>
      </div>
    </Section>
  );
}
