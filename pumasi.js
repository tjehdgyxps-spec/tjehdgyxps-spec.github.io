// 품앗이 글 화면: 테스터 참여·확인, 써 봤어요, 갚으러 가기
const PM_PLAT = { android: '안드로이드', ios: '아이폰', web: '웹' };
// 테스트 참여 링크의 앱 이름으로 플레이 스토어 주소를 만듦
const pmStore = u => { const m = /apps\/testing\/([\w.]+)/.exec(u || ''); return m ? 'https://play.google.com/store/apps/details?id=' + m[1] : u; };
const pmDay = iso => Math.floor((Date.now() - new Date(iso)) / 864e5) + 1;

// 테스터 되는 순서 카드. live=false면 미리 보기(누른 기록 없음)
function pmWiz(p, f, live) {
  const steps = [
    f.group_url && [f.group_url, '구글 그룹 가입', '그룹 열기', "열린 화면에서 <b>그룹 가입</b> 버튼을 누르세요. 플레이 스토어에 쓰는 구글 계정이어야 해요."],
    [f.join_url, '테스터 등록', '테스트 페이지 열기', "열린 화면에서 <b>테스터 되기</b> 버튼을 누르세요."],
    [pmStore(f.join_url), '앱 설치', '플레이 스토어 열기', '<b>설치</b>하고 한 번 열어 보세요. 14일 동안 지우지 말아 주세요.']].filter(Boolean);
  const key = 'pm' + p.id, done = live ? JSON.parse(localStorage[key] || '[]') : [], next = live ? steps.findIndex((_, i) => !done.includes(i)) : -2;
  const card = (n, cls, title, help, btn, url) => `<li class="${cls}"><span class="pm-n">${n}</span><div class="pm-wt"><b>${title}</b><p>${help}</p>${url ? `<a class="pm-url" href="${esc(url)}" target="_blank" rel="noopener">${esc(url.replace(/^https:\/\//, ''))}</a>` : ''}</div>${btn}</li>`;
  return `<div class="pm-acc"><b>먼저 확인! 플레이 스토어 계정 = 그룹 가입 계정</b><p>안 깔리는 이유 1위가 이거예요. 폰 <b>플레이 스토어 앱 → 오른쪽 위 내 사진</b>을 눌러 나오는 Gmail로 ①②를 해야 ③에서 설치돼요. 다르면 브라우저 오른쪽 위에서 그 계정으로 바꾼 뒤 시작하세요.</p></div><ol class="pm-wiz">${steps.map(([u, t, bt, h], i) => card(done.includes(i) ? '✓' : i + 1, done.includes(i) ? 'ok' : i === next ? 'now' : '', t, done.includes(i) ? '했어요' : h,
      `<a class="btn${i === next ? ' primary' : ''}" ${live ? `data-step="${i}"` : ''} href="${esc(u)}" target="_blank" rel="noopener">${bt} ↗</a>`, u)).join('')}
    ${card(steps.length + 1, next < 0 && live ? 'now' : '', '디엘존에 알리기', '앞의 단계를 다 했으면 누르세요. 앱 주인이 확인하면 테스터 숫자가 올라가요.',
      live ? `<button class="btn${next < 0 ? ' primary' : ''}" id="pmJoin">다 했어요, 참여하기</button>` : '<span class="btn" aria-disabled="true">다 했어요, 참여하기</span>')}</ol>
    <ul class="pm-tips"><li>③에서 <b>'App not available'</b>이 뜨면 그룹 가입이 반영되는 중이에요. 몇 분 뒤 ②③을 다시 눌러 주세요.</li><li>14일 동안 지우지 말고, 하루 한 번 열어 주면 더 좋아요.</li></ul>`;
}

async function pmPanel(p, me, mine) {
  const box = $('pm'), f = p.fields || {}, goal = +f.goal || 20, test = p.ptype === 'test';
  box.hidden = false;
  const table = test ? 'dz_pm_testers' : 'dz_pm_tries';
  const { data: rows0 } = await sb.from(table).select('*').eq('post_id', p.id).order(test ? 'joined_at' : 'created_at');
  const rows = rows0 || [];
  const ids = [...new Set(rows.map(r => r.user_id))];
  const [{ data: people }, { data: apps }] = ids.length ? await Promise.all([
    sb.from('profiles').select('id,nickname').in('id', ids),
    sb.from('dz_posts').select('id,title,user_id,ptype').eq('board', 'pumasi').eq('author_deleted', false).in('user_id', ids).order('id', { ascending: false })])
    : [{ data: [] }, { data: [] }];
  const nick = id => esc((people || []).find(x => x.id === id)?.nickname || '탈퇴한 회원');
  const appOf = id => (apps || []).find(a => a.user_id === id && a.id !== p.id);
  const payBack = id => { const a = appOf(id); return a ? `<a class="btn sm" href="${'/p/'}${a.id}/">이 사람 앱 ${a.ptype === 'test' ? '테스트해 주기' : '써 주기'}</a>` : ''; };
  const meRow = me && rows.find(r => r.user_id === me.id);
  const run = async (fn, args, okMsg) => {
    const { error } = await sb.rpc(fn, args);
    if (error) return say($('pmMsg'), errText(error));
    say($('pmMsg'), okMsg, true); setTimeout(() => location.reload(), 700);
  };

  let html = `<p class="pm-sum">${esc(f.intro || '')} <span>${(f.platforms || [f.platform]).map(x => PM_PLAT[x]).filter(Boolean).join('·')}</span></p>`;
  if (test) {
    const ok = rows.filter(r => r.status === 'confirmed').sort((a, b) => new Date(a.confirmed_at) - new Date(b.confirmed_at));
    const wait = rows.filter(r => r.status === 'joined');
    const fullAt = ok[11]?.confirmed_at;
    const d = fullAt ? Math.min(pmDay(fullAt), 14) : 0;
    const left = ok.length < 12 ? `구글 기준까지 <b>${12 - ok.length}명</b> 남았어요` : ok.length < goal ? `구글 기준 통과! 안전선까지 ${goal - ok.length}명` : '목표 달성! 빠지는 사람 대비 여유 모집 중';
    html += `<div class="pm-stats">
      <div class="pm-stat"><span class="pm-k">테스터</span><p class="pm-num"><b>${ok.length}</b> / ${goal}명</p>
        <div class="pm-gauge"><i style="width:${Math.min(100, ok.length / goal * 100)}%"></i><span class="pm-tick" style="left:${12 / goal * 100}%"><em>12명</em></span></div>
        <p class="pm-note">${left}${wait.length ? ` · 확인 기다리는 사람 ${wait.length}명` : ''}</p></div>
      <div class="pm-stat"><span class="pm-k">테스트 기간</span><p class="pm-num"><b>${d}</b> / 14일</p>
        <div class="pm-gauge"><i style="width:${d / 14 * 100}%"></i></div>
        <p class="pm-note">${fullAt ? (pmDay(fullAt) > 14 ? '14일 채웠어요! 출시 신청하세요' : `${14 - d}일 남았어요`) : '12명이 차는 날부터 세요'}</p></div></div>`;
    const myApp = !me || mine ? '' : (() => { const a = (apps || []).find(x => x.user_id === me.id && x.id !== p.id); return `<div class="pm-back"><b>이제 내 앱도 부탁할 차례예요</b><p>앱 주인에게 알림이 갔어요. 내 앱 글이 있으면 앱 주인이 거기서 바로 갚으러 올 수 있어요.</p>${a ? `<a class="btn sm" href="${'/p/'}${a.id}/">내 앱 글 보기</a>` : '<a class="btn sm primary" href="/pumasi-write/">내 앱 올리기</a>'}</div>`; })();
    if (mine) {
      html += `<h3 class="pm-h">테스터 확인하기</h3><p class="pm-help">구글 그룹 회원 목록에 이 사람이 들어왔는지 보고 눌러 주세요. 확인해야 숫자가 올라가요.</p>
        <ul class="pm-people">${rows.length ? rows.map(r => `<li><b>${nick(r.user_id)}</b><span>${r.status === 'confirmed' ? `확인됨 · ${pmDay(r.confirmed_at)}일째` : r.status === 'joined' ? `참여함 · ${ago(r.joined_at)}` : '빠짐'}</span>
          ${r.status === 'joined' ? `<button class="btn sm primary" data-ok="${r.user_id}">확인</button><button class="btn sm" data-no="${r.user_id}">목록에 없음</button>` : r.status === 'confirmed' ? `<button class="btn sm" data-no="${r.user_id}">빠짐 처리</button>` : ''}${payBack(r.user_id)}</li>`).join('') : '<li class="pm-none">아직 참여한 사람이 없어요.</li>'}</ul>
        <details class="pm-pre"><summary>테스터에게는 이렇게 보여요 (미리 보기)</summary>${pmWiz(p, f, false)}</details>
        <p class="pm-help">출시 신청서를 쓸 때 아래 댓글의 의견을 참고하세요. 출시가 끝나면 <a href="/pumasi-write/?id=${p.id}">'내 앱 홍보'로 바꿔</a> 홍보할 수 있어요.</p>`;
    } else if (!me) {
      html += `<h3 class="pm-h">이 앱 테스터 되는 법 <small>3분이면 끝나요</small></h3>${pmWiz(p, f, false)}<div class="pm-steps"><a class="btn primary" href="${esc(loginUrl())}">로그인하고 시작하기</a></div>`;
    } else if (!meRow || meRow.status === 'left') {
      const key = 'pm' + p.id;
      html += `<h3 class="pm-h">이 앱 테스터 되는 법 <small>위에서부터 차례대로 누르세요</small></h3>${pmWiz(p, f, true)}`;
      setTimeout(() => box.querySelectorAll('[data-step]').forEach(a => a.addEventListener('click', () => {
        const d = JSON.parse(localStorage[key] || '[]'); d.push(+a.dataset.step); localStorage[key] = JSON.stringify(d);
        setTimeout(() => pmPanel(p, me, mine), 300);
      })));
    } else if (meRow?.status === 'confirmed') {
      html += `<p class="pm-state">참여가 확인됐어요 · ${pmDay(meRow.confirmed_at)}일째. 14일 동안 앱을 지우지 말고 가끔 열어 주세요.</p>${myApp}
        <div class="pm-steps"><a class="btn" href="${esc(f.join_url)}" target="_blank" rel="noopener">참여 링크 다시 열기</a><button class="btn sm" id="pmLeave">테스트 그만두기</button></div>`;
    } else if (meRow?.status === 'joined') {
      html += `<p class="pm-state">참여했어요. 앱 주인이 테스터 목록을 확인하면 숫자가 올라가요.</p>${myApp}
        <div class="pm-steps"><a class="btn" href="${esc(f.join_url)}" target="_blank" rel="noopener">참여 링크 다시 열기</a><button class="btn sm" id="pmLeave">참여 취소</button></div>`;
    }
    const conf = rows.filter(r => r.status === 'confirmed');
    if (!mine && conf.length) html += `<h3 class="pm-h">함께 테스트 중인 사람</h3><ul class="pm-people">${conf.map(r => `<li><b>${nick(r.user_id)}</b>${payBack(r.user_id)}</li>`).join('')}</ul>`;
  } else {
    html += `<div class="pm-steps"><a class="btn primary" href="${esc(f.store_url)}" target="_blank" rel="noopener">받기 · 써 보기</a></div>`;
    if (me && !mine) {
      html += `<h3 class="pm-h">${meRow ? '내가 남긴 한 줄' : '써 봤다면 한 줄 남겨 주세요'}</h3>
        <div class="pm-try"><input type="text" class="input" id="pmNote" maxlength="200" placeholder="예: 첫 화면은 바로 이해됐고, 저장 버튼이 잘 안 보였어요" value="${esc(meRow?.note || '')}"><button class="btn primary" id="pmTry">${meRow ? '고치기' : '써 봤어요'}</button></div>`;
    } else if (!me) html += `<p class="pm-help"><a href="${esc(loginUrl())}">로그인</a>하면 '써 봤어요'를 남길 수 있어요.</p>`;
    html += `<h3 class="pm-h">써 본 사람 ${rows.length}명</h3><ul class="pm-people">${rows.length ? rows.map(r => `<li><b>${nick(r.user_id)}</b><span>${esc(r.note || '')}</span>${payBack(r.user_id)}</li>`).join('') : '<li class="pm-none">아직 없어요. 첫 번째로 써 봐 주세요.</li>'}</ul>`;
  }
  box.innerHTML = html + '<p class="msg" id="pmMsg" role="status"></p>';
  box.querySelectorAll('[data-ok]').forEach(b => b.onclick = () => run('dz_pm_confirm', { p_id: p.id, p_user: b.dataset.ok, p_ok: true }, '확인했어요.'));
  box.querySelectorAll('[data-no]').forEach(b => b.onclick = () => confirm('이 사람을 테스터에서 뺄까요?') && run('dz_pm_confirm', { p_id: p.id, p_user: b.dataset.no, p_ok: false }, '뺐어요.'));
  if ($('pmJoin')) $('pmJoin').onclick = () => run('dz_pm_join', { p_id: p.id }, '참여했어요. 앱 주인에게 알림을 보냈어요.');
  if ($('pmLeave')) $('pmLeave').onclick = () => confirm('그만두면 이 앱의 테스터 수가 줄어요. 그만둘까요?') && run('dz_pm_leave', { p_id: p.id }, '그만뒀어요.');
  if ($('pmTry')) $('pmTry').onclick = () => run('dz_pm_try', { p_id: p.id, p_note: $('pmNote').value }, '남겼어요. 고마워요.');
  if (location.hash === '#pm') box.scrollIntoView({ block: 'start' });
}
