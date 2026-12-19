// 디엘존 공통 스크립트: Supabase 연결, 내 상태, 머리 부분, 작은 도우미. 모든 페이지가 이 파일 다음에 실행됨.
const C = window.SITE_CONFIG || {};
const sb = (C.supabaseUrl && window.supabase) ? window.supabase.createClient(C.supabaseUrl, C.supabaseKey) : null;

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = d => new Date(d).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
const fmtTime = d => new Date(d).toLocaleString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const ago = iso => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  if (m < 1440) return `${Math.floor(m / 60)}시간 전`;
  if (m < 1440 * 7) return `${Math.floor(m / 1440)}일 전`;
  const d = new Date(iso), md = `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`;  // 줄바꿈 안 되게 짧게: 11.30 / 25.11.30
  return d.getFullYear() === new Date().getFullYear() ? md : `${String(d.getFullYear()).slice(2)}.${md}`;
};

const BOARD = { pumasi: '앱 체험 품앗이', creation: 'AI 창작물', tool: 'AI 도구', knowhow: '프롬프트/노하우', question: '질문', free: '자유게시판', notice: '공지사항', suggest: '건의' };
const PUBLIC_PROFILE = 'id,nickname,role,avatar_url,bio,exp,is_ai,founding,created_at';  // 남에게 보이는 회원 칸
// 가입을 마치지 않아도 열 수 있는 곳
const OPEN_PATHS = ['/join/', '/login/', '/terms/', '/privacy/', '/policy/', '/youth/', '/report/'];

const here = () => location.pathname + location.search + location.hash;
const loginUrl = (next = here()) => '/login/?next=' + encodeURIComponent(next);
const safeNext = n => (n && n.startsWith('/') && !n.startsWith('//') && !/^\/(login|join)\//.test(n)) ? n : '/';

// 레벨: DB의 dz_level 과 같은 식
const level = xp => Math.floor(Math.sqrt(Math.max(0, xp || 0) / 30)) + 1;
const avatar = (p, size = 32) => p?.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px" loading="lazy" referrerpolicy="no-referrer">`
  : `<span class="av av-l" style="width:${size}px;height:${size}px;font-size:${Math.round(size * .46)}px" aria-hidden="true">${esc((p?.nickname || '?').slice(0, 1))}</span>`;
const badges = p => (p?.role === 'admin' ? '<span class="b-op">운영자</span>' : '')
  + (p?.founding ? '<span class="b-f" title="창립 회원">창립</span>' : '');
const who = p => p?.nickname
  ? `<a class="who" href="/u/?n=${encodeURIComponent(p.nickname)}">${esc(p.nickname)}</a>${badges(p)}`
  : '<span class="who gone">탈퇴한 회원</span>';

// DB가 보내는 한국어 안내는 그대로, 그 밖의 오류는 일반 문구로
const errText = (e, fallback = '처리하지 못했습니다. 잠시 뒤에 다시 시도해 주세요.') => {
  if (e?.code === '23505') return '이미 다른 회원이 쓰는 닉네임입니다.';
  const m = e?.message || '';
  return /[가-힣]/.test(m) ? m : fallback;
};
const say = (el, text, ok = false) => { if (!el) return; el.textContent = text || ''; el.classList.toggle('ok', ok); };

// 내 상태: { session, me }. me 는 dz_me() 결과(나만 보는 칸 포함), 로그인하지 않았으면 둘 다 null
const DZ = (async () => {
  if (!sb) return { session: null, me: null };
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return { session: null, me: null };
    const { data: me, error } = await sb.rpc('dz_me');
    if (error) throw error;
    if (me?.needs_join && !OPEN_PATHS.some(p => location.pathname.startsWith(p))) {
      location.replace('/join/?next=' + encodeURIComponent(here()));
    }
    // 운영자 부계정: 머리줄에서 고르면 그다음 쓰는 글·댓글이 그 이름으로 올라감
    if (!me) return { session, me };
    me.personas = [];
    if (me.role === 'admin') {
      const { data: ps } = await sb.rpc('dz_my_personas');
      me.personas = ps || [];
      let asId = null; try { asId = localStorage.getItem('dz_as'); } catch {}
      me.as = me.personas.find(p => p.id === asId) || null;
    }
    me.myIds = [me.id, ...me.personas.map(p => p.id)];
    return { session, me };
  } catch { return { session: null, me: null }; }
})();

// 방문자 세기 (운영 현황용): 브라우저에 만든 무작위 번호만 보냄. 운영자 본인 방문은 빼고 셈
DZ.then(({ me }) => {
  if (!sb || me?.role === 'admin' || /bot|crawl|spider|headless/i.test(navigator.userAgent)) return;
  let vid = null;
  try { vid = localStorage.getItem('dz_vid'); if (!vid) { vid = crypto.randomUUID(); localStorage.setItem('dz_vid', vid); } } catch { vid = crypto.randomUUID?.(); }
  if (!vid) return;
  const path = location.pathname + (location.pathname === '/p/' ? `?id=${new URLSearchParams(location.search).get('id') || ''}` : '');
  let ref = null;
  try { const h = new URL(document.referrer).hostname.replace(/^www\.|^m\./, ''); if (h && !/dlnet\.kr$|localhost|127\.0\.0\.1/.test(h)) ref = h; } catch {}
  sb.rpc('dz_hit', { p_vid: vid, p_path: path, p_ref: ref }).then(() => {}, () => {});
});

const BELL = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/></svg>';

DZ.then(async ({ session, me }) => {
  const el = $('hdUser');
  if (!el) return;
  if (!session || !me) { el.innerHTML = `<a class="hd-txt" href="${esc(loginUrl())}">로그인</a>`; return; }
  const n = me.unread > 99 ? '99+' : me.unread;
  const who = me.as || me;
  el.innerHTML = (me.role === 'admin' ? '<a class="hd-admin" href="/admin/">운영</a>' : '')
    + `<a class="hd-bell" href="/notifications/">${BELL}<span>알림</span>${me.unread ? `<b>${n}</b>` : ''}</a>`
    + (!me.nickname ? `<a class="hd-me" href="/join/">가입 마무리</a>`
      : `<div class="hd-as"><button type="button" class="hd-me" id="hdAs" aria-haspopup="true" aria-expanded="false" title="내 메뉴">${avatar(who, 26)}<span>${esc(who.nickname)}</span><i aria-hidden="true">▾</i></button>
           <div class="hd-as-menu" id="hdAsMenu" hidden>${me.personas.length ? `<p>글·댓글을 쓸 이름</p>
           ${[me, ...me.personas].map(p => `<button type="button" data-as="${p.id === me.id ? '' : esc(p.id)}"${p.id === who.id ? ' aria-current="true"' : ''}>${avatar(p, 22)}<span>${esc(p.nickname)}</span>${p.id === me.id ? '<small>운영자</small>' : ''}</button>`).join('')}` : ''}
           <a href="/settings/">내 정보</a><button type="button" class="hd-out" id="hdOut">로그아웃</button></div></div>`);
  if ($('hdAs')) {
    $('hdAs').onclick = () => { const m = $('hdAsMenu'); m.hidden = !m.hidden; $('hdAs').setAttribute('aria-expanded', !m.hidden); };
    $('hdAsMenu').onclick = e => {
      if (e.target.closest('#hdOut')) return sb.auth.signOut().finally(() => { try { localStorage.removeItem('dz_as'); } catch {} location.replace('/'); });
      const b = e.target.closest('[data-as]'); if (!b) return;
      try { b.dataset.as ? localStorage.setItem('dz_as', b.dataset.as) : localStorage.removeItem('dz_as'); } catch {}
      location.reload();
    };
    document.addEventListener('click', e => { if (!e.target.closest('.hd-as')) $('hdAsMenu').hidden = true; });
  }
  if (me.unread && $('tbUnread')) $('tbUnread').textContent = n;
  // 왼쪽 기둥: 내 레벨과 출석체크
  const side = $('sideMe');
  if (!side || me.needs_join) return;
  side.hidden = false;
  // 다른 이름으로 바꿔 둔 상태: 그 이름을 보여 주고, 레벨·출석은 본 계정 것이라 숨김
  if (me.as) {
    side.innerHTML = `<div class="me-line">${avatar(me.as, 22)}<span>${esc(me.as.nickname)}</span></div>
      <p class="me-note">지금 <b>${esc(me.as.nickname)}</b> 이름으로 글과 댓글을 써요. 바꾸려면 맨 위 이름을 누르세요.</p>`;
    return;
  }
  side.innerHTML = `<div class="me-line">${avatar(me, 22)}<span>${esc(me.nickname)}</span><span class="lv" id="meLv"></span></div>
    <div class="xp"><i id="meXp"></i></div>
    <p class="me-note" id="meNote"></p>
    <button type="button" class="btn sm" id="checkIn">출석체크</button>`;
  // 경험치 막대: 출석하면 새로고침 없이 바로 차오름 (DB의 dz_level 과 같은 식)
  const drawXp = () => {
    const lv = level(me.exp), need = Math.pow(lv, 2) * 30, prev = Math.pow(lv - 1, 2) * 30;
    $('meLv').textContent = `Lv.${lv}`;
    $('meXp').style.width = Math.min(100, Math.round((me.exp - prev) / (need - prev) * 100)) + '%';
    $('meNote').textContent = `다음 레벨까지 ${need - me.exp}점 · 글 쓰고 댓글 달고 출석하면 올라가요`;
  };
  drawXp();
  const btn = $('checkIn');
  const { data: att } = await sb.from('dz_attendance').select('day').eq('user_id', me.id).order('day', { ascending: false }).limit(1);
  if (att?.[0]?.day === new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)) { btn.disabled = true; btn.textContent = '오늘 출석 완료'; }
  btn.onclick = async () => {
    btn.disabled = true;
    const { data, error } = await sb.rpc('dz_check_in');
    if (error) { btn.textContent = '출석하지 못했어요'; btn.disabled = false; return; }
    const before = level(me.exp);
    me.exp = (me.exp || 0) + 5; drawXp();  // 출석 1번 = 5점 (dz_check_in 과 같음)
    btn.textContent = `출석 완료 · ${data}일째`;
    btn.insertAdjacentHTML('beforeend', '<span class="plus" aria-hidden="true">+5</span>');
    if (level(me.exp) > before) { $('meLv').classList.add('up'); say($('meNote'), `레벨이 올랐어요! Lv.${level(me.exp)}`, true); }
  };
});

// 목록을 불러오는 동안 보여 줄 빈 줄 (깜빡임 대신 자리를 먼저 잡아 둠)
const skeleton = (n = 5) => Array.from({ length: n }, (_, i) => `<li aria-hidden="true" style="display:block"><span class="sk ${['w80', 'w60', 'w40'][i % 3]}"></span></li>`).join('');

// 휴대폰: 아래로 내리면 머리 부분을 숨기고, 위로 올리면 다시 보여 줌
(() => {
  const hd = document.querySelector('.top');
  if (!hd || !window.matchMedia) return;
  const mobile = matchMedia('(max-width: 860px)');
  let last = scrollY, ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = scrollY;
      hd.classList.toggle('is-hidden', mobile.matches && y > 140 && y > last + 4 && !hd.contains(document.activeElement));
      if (y < last - 4 || y < 140) hd.classList.remove('is-hidden');
      last = y; ticking = false;
    });
  }, { passive: true });
})();

// 분류 이름 (DB 값 → 화면 이름)
const KIND = { game: '게임', webapp: '웹/앱 서비스', software: '소프트웨어/자동화', image: '이미지/디자인', video: '영상', audio: '음악/오디오', text: '글', etc: '기타', common: '공통' };
const PTYPE = { test: '테스터 구해요', release: '출시했어요', news: '소식', contest: '공모전', notice: '공지', show: '작품', ask: '질문', review: '리뷰', prompt: '프롬프트', tip: '노하우', making: '제작기', caution: '주의',
  chat: '잡담', info: '정보', after: '후기', collab: '협업·구인', worry: '고민' };  // 아래 다섯은 자유게시판 말머리
const FREE = { notice: '공지', tip: '노하우', info: '정보', news: 'AI 소식', contest: '공모전', show: '작품', ask: '질문', chat: '잡담', after: '후기', collab: '협업·구인', worry: '고민' };
const TOOL_CAT = { chat: '대화형 AI', image: '이미지 생성/편집', video: '영상 생성/편집', audio: '음악/음성', code: '코딩/개발', design: '디자인/3D', research: '검색/리서치', work: '업무/생산성', agent: '자동화/에이전트', local: '오픈소스/로컬' };
const PLATFORM = { web: '웹', windows: 'Windows', mac: 'Mac', android: 'Android', ios: 'iOS' };
const PRICE = { free: '무료', partial: '일부 유료', paid: '유료' };

// 본문 표시: 먼저 모든 HTML을 무력화한 뒤, 정해진 몇 가지 표기만 바꿈 (굵게, 링크, 목록, 인용, 코드)
// imgs: 이 글에 올린 사진 목록. 본문의 '![설명](사진 주소)' 한 줄은 그 자리에 사진으로 (목록에 있는 사진만). used 에 쓴 사진을 모음
// 소리 줄: '[듣기] 이름 | 미리듣기 주소 | 받는 곳 주소'. 아무 주소나 틀지 않게 두 자료 사이트의 미리듣기와 우리 사이트의 snd- 파일만
const SOUND = /^\[듣기\] ([^|\n]+) \| (https:\/\/(?:opengameart\.org\/sites\/default\/files\/[^\s|]+|cdn\.freesound\.org\/[^\s|]+|dlnet\.kr\/snd-[\w-]+\.mp3)) \| (https:\/\/[^\s|]+)$/;
document.addEventListener('play', e => document.querySelectorAll('audio').forEach(a => a !== e.target && a.pause()), true);  // 한 번에 하나만
const renderBody = (text, imgs, used) => {
  const blocks = [], codes = [];
  let s = esc(text || '').replace(/\r/g, '');
  if (imgs) s = s.replace(/\n*(!\[[^\n]*?\]\(https:\/\/[^\s)]+\)(?:\{w=\d{2,3}\})?)\n*/g, '\n\n$1\n\n').trim();
  s = s.replace(/\n(#{2,4} [^\n]+)/g, '\n\n$1');  // 소제목 앞에 빈 줄이 없어도 새 문단으로
  s = s.replace(/```[^\n]*\n([\s\S]*?)```/g, (_, c) => `\u0000${codes.push(c.replace(/\n$/, '')) - 1}\u0000`);
  const inline = t => t
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="nofollow ugc noopener">$1</a>')
    // 주소는 영문·숫자·기호만 (괄호·한글이 붙으면 거기서 끊음). 끝의 마침표·쉼표 등은 빼기
    .replace(/(^|[^\w"=/])(https:\/\/[A-Za-z0-9\-._~:/?#@!$&;%+=*,]+)/g, (_, pre, u) => {
      const tail = u.match(/[.,;:!?*]+$/)?.[0] || '';
      if (tail) u = u.slice(0, -tail.length);
      return `${pre}<a href="${u}" target="_blank" rel="nofollow ugc noopener">${u}</a>${tail}`;
    });
  // 일반 문단: 줄바꿈은 <br>, 문단 안에 낀 코드 블록은 <pre> 로
  const plain = lines => `<p>${lines.map(inline).join('<br>').replace(/(<br>)?\u0000(\d+)\u0000(<br>)?/g, (_, a, i) => `</p><pre><code>${codes[i]}</code></pre><p>`)}</p>`;
  for (const para of s.split(/\n{2,}/)) {
    const lines = para.split('\n');
    // 사진 크기: 뒤에 {w=40} 처럼 붙으면 본문 폭의 40% (없으면 기본 크기)
    const fig = imgs && para.trim().match(/^!\[([^\n]*?)\]\((https:\/\/[^\s)]+)\)(?:\{w=(\d{2,3})\})?$/);
    if (fig) {
      const u = fig[2].replace(/&amp;/g, '&'), w = Math.min(100, Math.max(20, +fig[3] || 0));
      if (imgs.includes(u)) { used?.add(u); blocks.push(`<figure class="b-fig"${fig[3] ? ` style="--w:${w}%"` : ''}><a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="${fig[1]}" loading="lazy"></a>${fig[1] ? `<figcaption>${fig[1]}</figcaption>` : ''}</figure>`); }
    }
    else if (/^\u0000\d+\u0000$/.test(para.trim())) blocks.push(`<pre><code>${codes[+para.trim().slice(1, -1)]}</code></pre>`);
    else if (/^#{2,4} /.test(lines[0])) {  // ## / ### 소제목 (바로 아래 줄이 이어지면 문단으로)
      blocks.push(`<h3>${inline(lines[0].replace(/^#+ /, ''))}</h3>`);
      if (lines.length > 1) blocks.push(plain(lines.slice(1)));
    }
    else if (lines.every(l => SOUND.test(l))) blocks.push(`<ul class="b-snd">${lines.map(l => l.match(SOUND)).map(m => `<li><b>${m[1]}</b><audio controls preload="none" src="${m[2]}" aria-label="${m[1]} 미리듣기"></audio>${m[3] === m[2] ? `<a href="${m[2]}" download>mp3 받기</a>` : `<a href="${m[3]}" target="_blank" rel="nofollow ugc noopener">받는 곳</a>`}</li>`).join('')}</ul>`);
    else if (lines.every(l => /^- /.test(l))) blocks.push(`<ul>${lines.map(l => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`);
    else if (lines.every(l => /^\d+\. /.test(l))) blocks.push(`<ol>${lines.map(l => `<li>${inline(l.replace(/^\d+\. /, ''))}</li>`).join('')}</ol>`);
    else if (lines.every(l => /^&gt; ?/.test(l))) blocks.push(`<blockquote>${lines.map(l => inline(l.replace(/^&gt; ?/, ''))).join('<br>')}</blockquote>`);
    else blocks.push(plain(lines));
  }
  return blocks.join('').replace(/<p><\/p>/g, '');
};

// 사진을 다시 그려 webp 로 (사진 속 위치 정보 같은 정보는 다시 그리면 남지 않음)
const toWebp = async (file, max = 1600, square = false) => {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const c = document.createElement('canvas');
  if (square) {
    const s = Math.min(img.width, img.height);
    c.width = c.height = max;
    c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, max, max);
  } else {
    const k = Math.min(1, max / Math.max(img.width, img.height));
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  }
  return await new Promise(res => c.toBlob(res, 'image/webp', 0.85));
};

// 어두운 화면 켜고 끄기
(() => {
  const b = document.getElementById('themeBtn'); if (!b) return;
  const draw = () => b.textContent = document.documentElement.dataset.theme === 'dark' ? '밝은 화면' : '어두운 화면';
  draw();
  b.onclick = () => {
    const dark = document.documentElement.dataset.theme !== 'dark';
    if (dark) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('dz-theme', dark ? 'dark' : 'light'); } catch {}
    draw();
  };
})();

// 최근 방문한 게시판 (이 기기에만 저장, × 로 지움)
(() => {
  const KEY = 'dz-recent', NAMES = { '/creation/': 'AI 창작물', '/tools/': 'AI 도구', '/knowhow/': '프롬프트/노하우', '/question/': '질문',
    '/notice/': '공지사항', '/suggest/': '건의', '/free/': '자유게시판', '/pumasi/': '앱 체험 품앗이', '/promo/': '내 앱 홍보', '/best/': '베스트', '/tool/': '도구 사전' };
  let list = [];
  try { list = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch {}
  const path = location.pathname;
  const title = NAMES[path] || (/^\/tool\/[^/]+\/$/.test(path) ? document.querySelector('h1.pg-title')?.firstChild?.textContent?.trim() : null);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch {} };
  if (title) { list = [{ p: path, t: title }, ...list.filter(x => x.p !== path)].slice(0, 8); save(); }
  const box = document.getElementById('recent'), out = document.getElementById('recentList');
  if (!box || !out) return;
  const draw = () => {
    box.hidden = !list.length;
    out.innerHTML = list.map(x => `<a href="${esc(x.p)}">${esc(x.t)}</a><button type="button" class="x" data-x="${esc(x.p)}" aria-label="${esc(x.t)} 지우기">×</button>`).join('');
  };
  draw();
  out.addEventListener('click', e => { const p = e.target.dataset.x; if (!p) return; list = list.filter(x => x.p !== p); save(); draw(); });
})();

// 메뉴 줄을 끝까지 넘기면 오른쪽 흐림 표시를 없앰 (휴대폰)
(() => {
  const n = document.querySelector('.gnav-in'); if (!n) return;
  const cur = n.querySelector('[aria-current]'); if (cur && cur.offsetLeft + cur.offsetWidth > n.clientWidth) n.scrollLeft = cur.offsetLeft - 16;  // 지금 게시판이 보이게
  const f = () => n.classList.toggle('end', n.scrollLeft + n.clientWidth >= n.scrollWidth - 4);
  n.addEventListener('scroll', f, { passive: true }); f();
})();

// 목록 줄 안의 댓글 수 [N]: 누르면 그 글의 댓글로 바로 감 (줄 전체 링크는 그대로)
document.addEventListener('click', e => {
  const c = e.target.closest('[data-cmts]'), a = c?.closest('a[href]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); location.href = a.href.split('#')[0] + '#cmts';
});

// 맨 위로: 긴 화면에서 한참 내려가면 오른쪽 아래에 나타남
{
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'to-top'; b.hidden = true; b.setAttribute('aria-label', '맨 위로');
  b.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>';
  b.onclick = () => scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  document.body.append(b);
  let tick = false;
  addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(() => { b.hidden = scrollY < 900; tick = false; }); } }, { passive: true });
}
