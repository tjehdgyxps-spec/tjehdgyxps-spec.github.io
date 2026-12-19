// 디엘존 게시판 목록 (퀘이사존식 한 줄 목록 + AI 창작물은 사진 카드). 게시판 페이지가 boardPage({...}) 를 부름.
const AUTHOR = 'author:profiles!dz_posts_user_id_fkey(nickname,role,is_ai,founding,avatar_url,exp)';
const LIST_COLS = `id,board,kind,ptype,status,title,summary,images,price_type,feedback_wanted,accepted_comment_id,pinned,by_ai,
  vote_count,comment_count,view_count,created_at,updated_badge_at,user_id,tool_id,deadline:fields->>deadline,${AUTHOR},tool:dz_tools!dz_posts_tool_id_fkey(name,name_ko,category)`;
const PER_PAGE = 30;
const isNew = iso => Date.now() - new Date(iso) < 24 * 3600e3;

// 말머리: 게시판마다 무엇을 앞에 붙일지
const headOf = p => p.pinned && p.ptype === 'notice' ? '' : p.ptype === 'contest' ? dday(p.deadline) || '공모전' : p.board === 'tool' ? (p.ptype === 'contest' ? dday(p.deadline) || '공모전' : PTYPE[p.ptype]) : p.board === 'knowhow' || p.board === 'free' || p.board === 'pumasi' ? PTYPE[p.ptype]
  : p.board === 'question' ? (p.accepted_comment_id ? '해결됨' : KIND[p.kind]) : p.board === 'suggest' ? ({ received: '접수', applied: '반영', held: '보류' }[p.status] || '')
  : p.board === 'creation' ? KIND[p.kind] : '공지';
const dday = d => { if (!d) return ''; const n = Math.round((new Date(d + 'T00:00:00+09:00') - new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }) + 'T00:00:00+09:00')) / 864e5); return n > 0 ? `D-${n}` : n === 0 ? 'D-DAY' : '마감'; };
const marks = p => (p.price_type && p.price_type !== 'free' ? `<span class="mk">${PRICE[p.price_type]}</span>` : '')
  + (p.status === 'wip' && p.board === 'creation' ? '<span class="mk">개발중</span>' : '')
  + (p.feedback_wanted ? '<span class="mk acc">피드백 환영</span>' : '')
  + (p.updated_badge_at && Date.now() - new Date(p.updated_badge_at) < 7 * 864e5 ? '<span class="mk acc">업데이트</span>' : '');

const rowHtml = (p, blocked) => blocked
  ? `<li class="row folded"><span class="r-title">차단한 회원의 글입니다.</span></li>`
  : `<li class="row${p.pinned ? ' pin' : ''}">
      <span class="r-vote" title="추천">${p.pinned ? '공지' : p.vote_count}</span>
      <span class="r-head${p.accepted_comment_id ? ' ok' : ''}">${esc(headOf(p) || '')}</span>
      <a class="r-title" href="${'/p/'}${p.id}/"><span class="t">${esc(p.title)}</span>${p.comment_count ? `<span class="cc" data-cmts title="댓글 보기">[${p.comment_count}]</span>` : ''}${p.images?.length && p.board !== 'creation' ? '<svg class="ic-img" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="사진 있음"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>' : ''}${isNew(p.created_at) ? '<span class="nw">N</span>' : ''}${marks(p)}</a>
      <span class="r-who">${who(p.author)}</span>
      <span class="r-view">${p.view_count}</span>
      <span class="r-time">${ago(p.created_at)}</span>
    </li>`;

const cardHtml = (p, blocked) => blocked ? '' : `<li class="card">
    <a class="c-img" href="${'/p/'}${p.id}/">${p.images?.[0] ? `<img src="${esc(p.images[0])}" alt="" loading="lazy">` : `<span class="c-noimg">${esc(KIND[p.kind])}</span>`}${p.status === 'wip' ? '<span class="c-wip">개발중</span>' : ''}</a>
    <div class="c-body">
      <p class="c-kind">${esc(KIND[p.kind])}${marks(p)}</p>
      <a class="c-title" href="${'/p/'}${p.id}/">${esc(p.title)}</a>
      ${p.summary ? `<p class="c-sum">${esc(p.summary)}</p>` : ''}
      <p class="c-meta"><span>${who(p.author)}</span><span>조회 ${p.view_count} · 추천 ${p.vote_count} · <a href="${'/p/'}${p.id}/#cmts">댓글 ${p.comment_count}</a></span></p>
    </div>
  </li>`;

const pager = (page, total) => {
  const last = Math.max(1, Math.ceil(total / PER_PAGE));
  if (last === 1) return '';
  const from = Math.max(1, page - 4), to = Math.min(last, from + 9);
  const link = n => { const q = new URLSearchParams(location.search); q.set('page', n); return '?' + q; };
  let h = page > 1 ? `<a href="${link(page - 1)}" aria-label="이전 쪽">‹</a>` : '';
  for (let n = from; n <= to; n++) h += n === page ? `<b aria-current="page">${n}</b>` : `<a href="${link(n)}">${n}</a>`;
  if (page < last) h += `<a href="${link(page + 1)}" aria-label="다음 쪽">›</a>`;
  return h;
};

// cfg: { board, title, desc, filters: [{ key, label, options:{값:이름} }], cards: bool }
async function boardPage(cfg) {
  const root = $('board');
  const q = new URLSearchParams(location.search);
  const page = Math.max(1, +q.get('page') || 1), sort = q.get('sort') || 'new';
  const view = cfg.cards ? (q.get('view') || 'card') : 'list';
  const { me } = await DZ;

  // 위쪽: 거르개 · 정렬 · 보기 방식
  const chip = (key, val, label) => {
    const n = new URLSearchParams(location.search); val ? n.set(key, val) : n.delete(key); n.delete('page');
    const on = (q.get(key) || '') === (val || '');
    return `<a class="fchip${on ? ' on' : ''}" href="?${n}"${on ? ' aria-current="true"' : ''}>${esc(label)}</a>`;
  };
  const sortLink = (v, label) => { const n = new URLSearchParams(location.search); n.set('sort', v); n.delete('page'); return `<a href="?${n}"${sort === v ? ' class="on"' : ''}>${label}</a>`; };
  const viewLink = (v, label) => { const n = new URLSearchParams(location.search); n.set('view', v); return `<a href="?${n}"${view === v ? ' class="on"' : ''}>${label}</a>`; };
  root.querySelector('.filters').innerHTML = (cfg.filters || []).map(f =>
    `<div class="frow" role="group" aria-label="${esc(f.label)}"><span class="flabel">${esc(f.label)}</span>${chip(f.key, '', '전체')}${Object.entries(f.options).map(([v, l]) => chip(f.key, v, l)).join('')}</div>`).join('');
  root.querySelector('.sorts').innerHTML = `<span class="sort">${sortLink('new', '최신')}${sortLink('top', '추천')}${sortLink('talk', '댓글')}</span>`
    + (cfg.cards ? `<span class="views">${viewLink('card', '카드')}${viewLink('list', '목록')}</span>` : '');

  const list = root.querySelector('.list');
  list.className = view === 'card' ? 'list cards' : 'list rows2';
  list.innerHTML = view === 'card' ? Array.from({ length: 8 }, () => '<li class="card sk-card"><span class="c-img"></span><div class="c-body"><span class="sk w80"></span><span class="sk w40"></span></div></li>').join('') : skeleton(8);

  // 도구 분류로 거를 때는 도구가 붙은 글만 (!inner)
  const cat = q.get('cat') in TOOL_CAT ? q.get('cat') : null;
  let query = sb.from('dz_posts').select(cat ? LIST_COLS.replace('dz_posts_tool_id_fkey(', 'dz_posts_tool_id_fkey!inner(') : LIST_COLS, { count: 'exact' }).eq('board', cfg.board);
  if (cat) query = query.eq('tool.category', cat);
  if (cfg.ptype) query = query.eq('ptype', cfg.ptype);
  if (cfg.notPtype) query = query.or(`ptype.is.null,ptype.neq.${cfg.notPtype}`);
  if (cfg.open) query = query.gte('fields->>deadline', new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }));
  if (cfg.open && sort === 'new') query = query.order('fields->>deadline', { ascending: true });
  for (const f of cfg.filters || []) {
    const v = q.get(f.key);
    if (!v || !(v in f.options) || f.key === 'cat') continue;
    if (f.key === 'solved') query = v === 'yes' ? query.not('accepted_comment_id', 'is', null) : query.is('accepted_comment_id', null);
    else query = query.eq(f.key, v);
  }
  if (me?.hide_ai) query = query.eq('by_ai', false);
  query = sort === 'top' ? query.order('vote_count', { ascending: false }) : sort === 'talk' ? query.order('comment_count', { ascending: false }) : query;
  query = query.order('id', { ascending: false }).range((page - 1) * PER_PAGE, page * PER_PAGE - 1);

  // 맨 위 고정: 이 게시판의 고정 글 + 전체 공지 2개 (첫 쪽, 최신순일 때만)
  const pinsQ = page === 1 && sort === 'new' && cfg.board !== 'notice' && !cfg.ptype
    ? sb.from('dz_posts').select(LIST_COLS).eq('pinned', true).in('board', [cfg.board, 'notice']).order('id', { ascending: false }).limit(3)
    : Promise.resolve({ data: [] });
  const blocksQ = me ? sb.from('dz_blocks').select('blocked_id') : Promise.resolve({ data: [] });
  const [{ data, count, error }, { data: pins }, { data: blocks }] = await Promise.all([query, pinsQ, blocksQ]);
  const blocked = new Set((blocks || []).map(b => b.blocked_id));
  if (error) { list.innerHTML = '<li class="empty" style="display:block">목록을 불러오지 못했습니다. 잠시 뒤에 다시 열어 주세요.</li>'; return; }

  const posts = data || [];
  if (view === 'card') {
    list.innerHTML = posts.map(p => cardHtml(p, blocked.has(p.user_id))).join('') || `<li class="empty" style="display:block;grid-column:1/-1">${cfg.empty}</li>`;
  } else {
    const head = `<li class="row rhead" aria-hidden="true"><span class="r-vote">추천</span><span class="r-head">말머리</span><span class="r-title">제목</span><span class="r-who">글쓴이</span><span class="r-view">조회</span><span class="r-time">날짜</span></li>`;
    list.innerHTML = head + (pins || []).map(p => rowHtml({ ...p, pinned: true }, false)).join('')
      + (posts.map(p => rowHtml(p, blocked.has(p.user_id))).join('') || `<li class="empty" style="display:block">${cfg.empty}</li>`);
  }
  root.querySelector('.pager').innerHTML = pager(page, count || 0);
  root.querySelector('.total').textContent = `글 ${(count || 0).toLocaleString('ko-KR')}개`;
}

const ROW_HEAD = `<li class="row rhead" aria-hidden="true"><span class="r-vote">추천</span><span class="r-head">말머리</span><span class="r-title">제목</span><span class="r-who">글쓴이</span><span class="r-view">조회</span><span class="r-time">날짜</span></li>`;

// 도구 페이지: 그 도구가 붙은 글 (게시판별 탭)
async function toolPage(toolId) {
  const { me } = await DZ;
  const list = $('tlist'), tabs = document.querySelectorAll('[data-tb]');
  const draw = async b => {
    tabs.forEach(x => x.setAttribute('aria-selected', x.dataset.tb === b));
    list.innerHTML = skeleton(6);
    let q = sb.from('dz_posts').select(`${LIST_COLS},dz_post_tools!inner(tool_id)`).eq('dz_post_tools.tool_id', toolId).eq('author_deleted', false);
    if (b) q = q.eq('board', b);
    if (me?.hide_ai) q = q.eq('by_ai', false);
    const { data } = await q.order('id', { ascending: false }).limit(50);
    list.innerHTML = data?.length ? ROW_HEAD + data.map(p => rowHtml(p, false)).join('')
      : '<li class="empty" style="display:block">아직 이 도구가 붙은 글이 없습니다.</li>';
  };
  tabs.forEach(x => x.onclick = () => draw(x.dataset.tb));
  draw('');
}
