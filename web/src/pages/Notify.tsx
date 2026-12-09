import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAct, useSession } from '../lib/session';
import { useConfirm } from '../components/Confirm';
import { Icon } from '../components/Icons';
import { useCurrentRound } from '../components/AppShell';
import { dateKo, relTime } from '../lib/format';
import type { NotificationRow } from '../../../server/src/types';

type Group = { type: 'all' | 'role' | 'team' | 'site'; id: string };
const ROLE_GROUPS: { id: string; label: string; type: Group['type'] }[] = [
  { id: 'all', label: '전체 구성원', type: 'all' }, { id: 'enrolled', label: '재학생', type: 'role' }, { id: 'team_lead', label: '팀장', type: 'role' },
  { id: 'common_manager', label: '공용물품 관리자', type: 'role' }, { id: 'site_head', label: '동장', type: 'role' }, { id: 'admin_officer', label: '행정담당자', type: 'role' },
];

export function Notify() {
  const { me, name } = useSession();
  const act = useAct();
  const confirm = useConfirm();
  const cur = useCurrentRound();
  const [groups, setGroups] = useState<Group[]>([]);
  const [people, setPeople] = useState<string[]>([]);
  const [find, setFind] = useState('');
  const [tpl, setTpl] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [email, setEmail] = useState(true);
  const [preview, setPreview] = useState<{ count: number; emailCount: number; quota: number } | null>(null);
  const hist = useQuery({ queryKey: ['notifyHistory'], queryFn: () => api<{ notifications: NotificationRow[] }>('notifyHistory') });

  useEffect(() => {
    if (!groups.length && !people.length) { setPreview(null); return; }
    api('emailPreview', { groups, user_ids: people }).then(setPreview).catch(() => {});
  }, [groups, people]);

  const has = (g: Group) => groups.some((x) => x.type === g.type && x.id === g.id);
  const toggle = (g: Group) => setGroups((xs) => (has(g) ? xs.filter((x) => !(x.type === g.type && x.id === g.id)) : [...xs, g]));
  const applyTpl = (k: string) => {
    setTpl(k);
    if (k === 'deadline' && cur) { setSubject(`${cur.round.name} 주문 마감 안내`); setBody(`${cur.round.name} 주문 요청은 ${dateKo(cur.round.deadline_at)} 자정까지 승인 요청해 주세요.\n마감 이후 요청은 다음 차수로 자동 배정됩니다.`); }
    if (k === 'ordered') { setSubject('주문 완료 안내'); setBody('이번 차수 주문을 업체에 발주했습니다. 입고되면 다시 알려 드립니다.'); }
    if (k === 'free') { setSubject(''); setBody(''); }
  };
  const groupLabel = (g: Group) => g.type === 'team' ? me.teams.find((t) => t.id === g.id)?.name : g.type === 'site' ? me.sites.find((s) => s.id === g.id)?.name : ROLE_GROUPS.find((r) => r.id === g.id)?.label;
  const matches = find.trim().length >= 1 ? me.directory.filter((u) => !u.off && !people.includes(u.id) && `${u.name} ${u.email || ''}`.toLowerCase().includes(find.trim().toLowerCase())).slice(0, 6) : [];
  const quotaShort = !!preview && preview.emailCount > preview.quota;

  const send = () =>
    confirm({
      title: email ? '이메일로 보낼까요?' : '앱 알림으로 보낼까요?',
      lines: [subject, `받는 사람 ${preview?.count ?? 0}명${groups.length ? ` · 그룹 ${groups.map(groupLabel).join(', ')}` : ''}${people.length ? ` · 개인 ${people.length}명` : ''}`, email ? `이메일 ${preview?.emailCount}명 · 오늘 남은 한도 ${preview?.quota}명 · 받는 사람끼리 주소가 보이지 않습니다` : '이메일 없이 앱 알림에만 남습니다'],
      irreversible: email,
      footNote: '확인을 눌러야 보내집니다. 취소하면 아무것도 보내지 않습니다.',
      run: () => act('notify.send', { groups, user_ids: people, subject, body, email }, (r: any) => `보냈습니다 · ${r.notification.recipient_count}명`).then(() => { setGroups([]); setPeople([]); setSubject(''); setBody(''); setTpl(''); }),
    });

  return (
    <>
      <div className="page-head"><div><h1>알림 보내기</h1><p>구성원에게 알립니다. 받는 사람은 그룹으로 고르거나 개인을 지정합니다. 앱 알림에는 항상 남고, 이메일은 고를 수 있습니다.</p></div></div>
      <div className="split">
        <div className="a">
          <section className="card pad col" style={{ gap: 16 }}>
            <div className="row"><span className="step">1</span><h2>받는 사람</h2></div>
            <div className="col"><span className="bold small">역할 그룹</span><div className="pills">{ROLE_GROUPS.map((g) => <button key={g.id} className="pill" aria-pressed={has({ type: g.type, id: g.id })} onClick={() => toggle({ type: g.type, id: g.id })}>{g.label}</button>)}</div></div>
            <div className="col"><span className="bold small">팀</span><div className="pills">{me.teams.filter((t) => t.active).map((t) => <button key={t.id} className="pill" aria-pressed={has({ type: 'team', id: t.id })} onClick={() => toggle({ type: 'team', id: t.id })}>{t.name}</button>)}</div></div>
            <div className="col"><span className="bold small">사이트 (근무 사이트)</span><div className="pills">{me.sites.filter((s) => s.active).map((s) => <button key={s.id} className="pill" aria-pressed={has({ type: 'site', id: s.id })} onClick={() => toggle({ type: 'site', id: s.id })}>{s.name}</button>)}</div></div>
            <div className="col">
              <span className="bold small">개인 지정</span>
              <div className="pills">{people.map((p) => <span key={p} className="pill" aria-pressed="true">{name(p)}<button className="link-btn" style={{ color: '#fff' }} aria-label={`${name(p)} 빼기`} onClick={() => setPeople(people.filter((x) => x !== p))}><Icon name="x" size={14} /></button></span>)}</div>
              <div className="ac">
                <input className="input" placeholder="이름 또는 이메일로 찾기" value={find} onChange={(e) => setFind(e.target.value)} />
                {matches.length > 0 && <div className="ac-list">{matches.map((u) => <button key={u.id} onClick={() => { setPeople([...people, u.id]); setFind(''); }}>+ {u.name} <span className="small muted">{u.email}</span></button>)}</div>}
              </div>
            </div>
          </section>
          <section className="card pad col" style={{ gap: 14 }}>
            <div className="row"><span className="step">2</span><h2>내용</h2></div>
            <label className="field" style={{ maxWidth: 280 }}><span className="lbl">템플릿</span>
              <select className="select" value={tpl} onChange={(e) => applyTpl(e.target.value)}><option value="">고르기</option><option value="deadline">주문 마감 안내</option><option value="ordered">주문 완료 안내</option><option value="free">직접 작성</option></select></label>
            <label className="field"><span className="lbl">제목</span><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
            <label className="field"><span className="lbl">본문</span><textarea className="textarea" style={{ minHeight: 160 }} value={body} onChange={(e) => setBody(e.target.value)} /></label>
            <label className="email-opt check" style={{ alignItems: 'flex-start' }}>
              <input type="checkbox" checked={email && !quotaShort} disabled={quotaShort} onChange={(e) => setEmail(e.target.checked)} />
              <span><b>이메일로도 보내기</b><br /><span className="small muted">{preview ? (quotaShort ? `이메일 ${preview.emailCount}명 · 오늘 남은 한도 ${preview.quota}명이라 보낼 수 없습니다.` : `이메일 ${preview.emailCount}명 · 오늘 남은 한도 ${preview.quota}명`) : '받는 사람을 고르면 표시됩니다'}</span></span>
            </label>
            <p className="small muted" style={{ margin: 0 }}>보내는 사람: 서울대학교 분자병리학실험실 물품 관리 · 메일 끝에 웹사이트 바로가기 링크가 붙습니다.</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" disabled={!preview?.count || !subject.trim() || !body.trim()} onClick={send}>{email && !quotaShort ? '이메일 보내기' : '앱 알림 보내기'}</button></div>
          </section>
        </div>
        <div className="b">
          <section className="card pad col" style={{ gap: 8 }}>
            <h2>받는 사람 요약</h2>
            <div className="small"><span className="muted">그룹 </span>{groups.length ? groups.map(groupLabel).join(', ') : '없음'}</div>
            <div className="small"><span className="muted">개인 </span>{people.length ? people.map(name).join(', ') : '없음'}</div>
            <div className="bold">총 {preview?.count ?? 0}명</div>
            <span className="small muted">그룹과 개인이 겹치는 사람에게는 한 번만 보냅니다. 받는 사람끼리는 서로의 주소가 보이지 않습니다.</span>
          </section>
          <section className="card pad col" style={{ gap: 4 }}>
            <h2>보낸 알림</h2>
            {(hist.data?.notifications || []).slice(0, 8).map((h) => (
              <div key={h.id} className="list-row"><div><b>{h.subject}</b><div className="small muted">{h.recipient_count}명 · {h.emailed ? '이메일' : '앱 알림'} · {name(h.sender_id)} · {relTime(h.sent_at)}</div></div></div>
            ))}
            {hist.data && !hist.data.notifications.length && <span className="small muted">아직 없습니다.</span>}
          </section>
          <section className="card pad col" style={{ gap: 6 }}>
            <h2>상태가 바뀔 때 가는 알림</h2>
            <span className="small muted">주문 상태가 바뀌면 아래 사람의 홈 알림에 표시됩니다. 이메일은 기본으로 보내지 않고, 결정하는 사람이 확인 창에서 ‘이메일도 보내기’를 골라야 같은 사람에게 발송됩니다.</span>
            <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
              <li>승인 요청 → 팀장 · 공용물품 관리자 · 동장</li>
              <li>수정 요청 · 반려 · 승인 → 주문자</li>
              <li>행정담당자의 수정 요청 · 반려 → 승인자와 주문자</li>
              <li>동장의 수정 · 반려 → 주문자, 승인한 팀장</li>
              <li>주문 완료 · 입고 완료 → 주문자</li>
              <li>보관 신청 → 행정담당자 · 사이트 관리자, 승인 · 반려 → 신청자</li>
              <li>마감 하루 전 안내 · 마감 시 재알림 이메일은 설정에서 켜야 나갑니다 (기본 꺼짐)</li>
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
