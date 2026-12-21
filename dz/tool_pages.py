"""AI 도구 사전: 빌드할 때 Supabase 의 도구 목록을 받아 도구마다 검색에 잡히는 페이지를 만듦.
/tool/            분류별 전체 목록
/tool/<slug>/     도구 하나: 정보 + 그 도구로 만든 창작물·소식·리뷰·프롬프트·질문
받아오지 못하면(인터넷 없음 등) 이전처럼 '준비 중' 화면이 나옴.
"""
import html, json, re, urllib.request

CAT = {"chat": "대화형 AI", "image": "이미지 생성/편집", "video": "영상 생성/편집", "audio": "음악/음성", "code": "코딩/개발",
       "design": "디자인/3D", "research": "검색/리서치", "work": "업무/생산성", "agent": "자동화/에이전트", "local": "오픈소스/로컬"}
e = html.escape


def fetch_tools(config_js):
    src = config_js.read_text(encoding="utf-8")
    url = re.search(r"supabaseUrl:\s*'([^']+)'", src).group(1)
    key = re.search(r"supabaseKey:\s*'([^']+)'", src).group(1)
    req = urllib.request.Request(f"{url}/rest/v1/dz_tools?select=id,slug,name,name_ko,aliases,category,url,pricing,ko_support,summary&active=eq.true&order=sort",
                                 headers={"apikey": key, "Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read())


def build_tool_pages(dist, page, ver, config_js):
    try:
        tools = fetch_tools(config_js)
    except Exception as err:  # 인터넷이 없어도 나머지 빌드는 계속
        print("※ 도구 목록을 받지 못해 도구 사전을 건너뜁니다:", err)
        return []
    built = []
    # 전체 목록
    groups = "".join(
        f'<section class="tsec" id="{k}"><h2 class="hsec-title">{e(v)}</h2><ul class="tool-list">'
        + "".join(f'<li><a href="/tool/{t["slug"]}/">{e(t["name"])}</a>{f"<span>{e(t["name_ko"])}</span>" if t.get("name_ko") and t["name_ko"] != t["name"] else ""}</li>'
                  for t in tools if t["category"] == k)
        + "</ul></section>" for k, v in CAT.items() if any(t["category"] == k for t in tools))
    body = ('<main class="wrap"><div class="b-head"><div><h1 class="pg-title">AI 도구 사전</h1>'
            f'<p class="lead">도구 {len(tools)}개를 하는 일에 따라 나눴습니다. 도구를 누르면 그 도구의 소식, 리뷰, 창작물, 프롬프트, 질문이 모여 있습니다.</p></div></div>'
            f'<div class="tool-dir">{groups}</div></main>')
    meta = {"title": "AI 도구 사전", "desc": "챗GPT, 클로드, 미드저니, Suno, Cursor 등 AI 도구를 분류별로 모았습니다. 도구마다 사용법, 프롬프트, 창작물, 리뷰를 볼 수 있습니다.", "tab": "dict", "noindex": False, "js": "board"}
    out = dist / "tool" / "index.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page(meta, body, "/tool/", ver), encoding="utf-8")
    built.append("/tool/")
    # 도구 하나씩
    for t in tools:
        cat = CAT[t["category"]]
        ko = t.get("name_ko") if t.get("name_ko") and t["name_ko"] != t["name"] else ""
        names = " · ".join(x for x in [ko, *(t.get("aliases") or [])] if x)
        rows = [("분류", f'<a href="/tool/#{t["category"]}">{e(cat)}</a>'), ("요금", e(t.get("pricing") or "")),
                ("한국어", "" if t.get("ko_support") is None else ("지원" if t["ko_support"] else "지원하지 않음")), ("다른 이름", e(names))]
        kv = "".join(f"<dt>{k}</dt><dd>{v}</dd>" for k, v in rows if v)
        lead = e(t.get("summary") or f"{t['name']}에 관한 소식과 리뷰, {t['name']}로 만든 AI 창작물, 프롬프트와 노하우, 질문을 모았습니다.")
        official = f'<a class="btn" href="{e(t["url"])}" target="_blank" rel="noopener">공식 사이트 ↗</a>' if t.get("url") else ""
        body = f"""<main class="wrap tool-page">
  <div class="b-head"><div><p class="crumb"><a href="/tool/">AI 도구 사전</a> › {e(cat)}</p>
    <h1 class="pg-title">{e(t['name'])}{f' <small class="ko">{e(ko)}</small>' if ko else ''}</h1><p class="lead">{lead}</p></div>{official}</div>
  {f'<dl class="kv tool-kv">{kv}</dl>' if kv else ''}
  <div class="tabs" role="tablist" style="margin-top:22px">
    <button type="button" role="tab" data-tb="" aria-selected="true">전체</button><button type="button" role="tab" data-tb="creation">AI 창작물</button>
    <button type="button" role="tab" data-tb="tool">소식·리뷰</button><button type="button" role="tab" data-tb="knowhow">프롬프트·노하우</button><button type="button" role="tab" data-tb="question">질문</button>
  </div>
  <ul class="list rows2" id="tlist"></ul>
  <p class="tool-write">{e(t['name'])}로 만든 것이 있나요? <a href="/write/?board=creation">작품 올리기</a> · <a href="/write/?board=tool">리뷰 쓰기</a> · <a href="/write/?board=question">질문하기</a></p>
</main>
<script type="module">toolPage({t['id']});</script>"""
        meta = {"title": f"{t['name']}{f' ({ko})' if ko else ''} - {cat} 도구 사용법·프롬프트·창작물",
                "desc": f"{t['name']}{f'({ko})' if ko else ''} 소식, 리뷰, {t['name']}로 만든 AI 창작물, 프롬프트와 노하우, 질문을 디엘존에서 모아 봅니다.",
                "tab": "dict", "js": "board",
                # 2026-12-21 애드센스 '가치가 별로 없는 콘텐츠' 거절: 50개가 짧고 똑같은 틀이라 검색엔진에서 뺌. 내용이 쌓이면 False 로
                "noindex": True}
        out = dist / "tool" / t["slug"] / "index.html"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(page(meta, body, f"/tool/{t['slug']}/", ver), encoding="utf-8")
        built.append(f"/tool/{t['slug']}/")
    return built


def fetch_post_ids(config_js):
    """사이트맵용: 보이는 글 번호와 고친 날짜 (최대 5000개)"""
    src = config_js.read_text(encoding="utf-8")
    url = re.search(r"supabaseUrl:\s*'([^']+)'", src).group(1)
    key = re.search(r"supabaseKey:\s*'([^']+)'", src).group(1)
    req = urllib.request.Request(f"{url}/rest/v1/dz_posts?select=id,created_at,edited_at&author_deleted=eq.false&board=in.(creation,tool,knowhow,question,notice,pumasi,free)&order=id.desc&limit=5000",
                                 headers={"apikey": key, "Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read())


BOARD = {"creation": "AI 창작물", "tool": "AI 도구", "knowhow": "프롬프트/노하우", "question": "질문", "free": "자유게시판", "notice": "공지사항", "suggest": "건의", "pumasi": "앱 체험 품앗이"}


def plain(md):
    """본문(마크다운 비슷한 글) -> 검색엔진이 읽을 맨 글자 문단들"""
    s = re.sub(r"!\[.*?\]\([^)]*\)", "", md or "")          # 그림
    s = re.sub(r"(?m)^\[듣기\] ([^|\n]+) \|.*$", r"\1", s)      # 소리 줄은 이름만
    s = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", s)              # 링크는 글자만
    s = re.sub(r"(?m)^[ \t]*(#{1,6}|[-*]|\d+\.)[ \t]+", "", s)  # 소제목·목록 기호
    s = re.sub(r"[*_`>]+", "", s)
    return [re.sub(r"\s+", " ", x).strip() for x in s.split("\n") if x.strip()]


def build_post_pages(dist, page, ver, config_js, p_body):
    """글마다 /p/<번호>/ 정적 HTML: 제목·설명·대표 사진·본문 글자를 서버 응답에 넣어 검색엔진·링크 미리보기가 읽게 함.
    화면은 p.html 과 같고, 스크립트가 뜨면 미리 넣은 글자(#loading 안)를 숨기고 평소처럼 그림."""
    src = config_js.read_text(encoding="utf-8")
    url = re.search(r"supabaseUrl:\s*'([^']+)'", src).group(1)
    key = re.search(r"supabaseKey:\s*'([^']+)'", src).group(1)
    q = ("dz_posts?select=id,board,ptype,title,summary,body,images,created_at,author:profiles!dz_posts_user_id_fkey(nickname)"
         "&author_deleted=eq.false&board=in.(creation,tool,knowhow,question,notice,pumasi,free)&order=id.desc&limit=5000")
    with urllib.request.urlopen(urllib.request.Request(f"{url}/rest/v1/{q}", headers={"apikey": key, "Authorization": f"Bearer {key}"}), timeout=30) as r:
        posts = json.loads(r.read())
    built = []
    for p in posts:
        paras = plain(p.get("body"))
        desc = re.sub(r"\s+", " ", p.get("summary") or " ".join(paras)).strip()
        desc = (desc[:150] + "…") if len(desc) > 150 else (desc or p["title"])
        board = "공모전" if p["board"] == "tool" and p.get("ptype") == "contest" else BOARD.get(p["board"], "")
        img = (p.get("images") or [None])[0]
        who = (p.get("author") or {}).get("nickname") or ""
        pre = (f'<article class="post-pre"><p class="crumb">{e(board)}</p><h1 class="p-title">{e(p["title"])}</h1>'
               f'<p class="p-meta">{e(who)} · {e(p["created_at"][:10])}</p>'
               + (f'<p><img src="{e(img)}" alt="{e(p["title"])}" style="max-width:100%;height:auto"></p>' if img else "")
               + "".join(f"<p>{e(x)}</p>" for x in paras) + "</article>")
        body = re.sub(r'<div id="loading">.*?</div>\n', lambda m: f'<div id="loading">{pre}</div>\n', p_body, count=1, flags=re.S)
        assert pre in body, "p.html 의 #loading 을 찾지 못했습니다"
        u = f'https://dlnet.kr/p/{p["id"]}/'
        ld = {"@context": "https://schema.org", "@type": "DiscussionForumPosting", "headline": p["title"], "text": desc, "url": u,
              "mainEntityOfPage": u, "datePublished": p["created_at"], "inLanguage": "ko", "articleSection": board,
              "author": {"@type": "Person", "name": who or "디엘존 회원"},
              "publisher": {"@type": "Organization", "name": "디엘존 DLZONE", "url": "https://dlnet.kr/"}}
        if img:
            ld["image"] = img
        # 검색 결과에 '디엘존 › 게시판' 위치 줄이 보이게
        bpath = "contest" if board == "공모전" else p["board"]
        ld = [ld, {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "디엘존", "item": "https://dlnet.kr/"},
            {"@type": "ListItem", "position": 2, "name": board, "item": f"https://dlnet.kr/{bpath}/"},
            {"@type": "ListItem", "position": 3, "name": p["title"], "item": u}]}]
        meta = {"title": f'{p["title"]} : {board}', "desc": desc, "tab": "", "noindex": False, "js": "board pumasi", "image": img, "ld": ld}
        out = dist / "p" / str(p["id"]) / "index.html"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(page(meta, body, f'/p/{p["id"]}/', ver), encoding="utf-8")
        built.append(f'/p/{p["id"]}/')
    # 네이버·구글이 새 글을 빨리 알도록 최근 글 50개 RSS
    from email.utils import format_datetime
    from datetime import datetime
    items = []
    for p in posts[:50]:
        paras = plain(p.get("body"))
        d = re.sub(r"\s+", " ", p.get("summary") or " ".join(paras)).strip()[:300]
        when = format_datetime(datetime.fromisoformat(p["created_at"].replace("Z", "+00:00")))
        u = f'https://dlnet.kr/p/{p["id"]}/'
        items.append(f"<item><title>{e(p['title'])}</title><link>{u}</link><guid>{u}</guid><pubDate>{when}</pubDate><description>{e(d)}</description></item>")
    (dist / "rss.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>디엘존 DLZONE</title><link>https://dlnet.kr/</link>'
        '<description>앱·게임 개발자 품앗이 커뮤니티 - 구글 플레이 비공개 테스트 테스터 모집</description><language>ko</language>'
        + "".join(items) + "</channel></rss>\n", encoding="utf-8")
    return built


if __name__ == "__main__":  # 본문 정리 자체 점검
    assert plain("첫 줄\n\n![그림](https://a/b.webp)\n\n### 소제목\n1. [링크](https://x) **굵게**") == ["첫 줄", "소제목", "링크 굵게"], plain("x")
    print("ok")
