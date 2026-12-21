"""디엘존 사이트 만들기: python dz/build.py  ->  dz/dist/

dz/pages/<이름>.html 은 본문 조각이고, 첫 줄 주석에 제목·설명·메뉴를 적습니다.
  <!-- title: 로그인 | desc: 설명 | noindex | tab: creation -->
index.html -> dist/index.html, 그 밖의 이름 -> dist/<이름>/index.html
공통 머리(로고·검색·메뉴)와 꼬리, dz/static/* 파일을 붙입니다. 들락날락(build.py, src/)과는 따로 돌아갑니다.
"""
import hashlib, html, json, os, re, shutil, stat
from pathlib import Path
from tool_pages import build_tool_pages, build_post_pages

ROOT = Path(__file__).parent
PAGES, STATIC, DIST = ROOT / "pages", ROOT / "static", ROOT / "dist"
CONFIG_JS = ROOT.parent / "src" / "config.js"          # Supabase 주소·공개 키는 한 곳에서만 관리
SITE = "https://dlnet.kr"
# ▼ 디엘존 전용 운영 메일. 비어 있으면 법 문서에 "준비 중"으로 나오니, 공개 전에 꼭 넣으세요.
CONTACT_EMAIL = "dlzone.kr@gmail.com"
EFFECTIVE = "2026년 11월 30일"   # 약관·방침 시행일
HOME_TITLE = "구글 비공개 테스트 테스터 12명 품앗이 - 디엘존 DLZONE"
HOME_DESC = "AI로 앱·게임을 만드는 1인 개발자가 구글 플레이 비공개 테스트 12명·14일 테스터를 서로 채워 주고, 출시한 앱을 써 봐 주는 품앗이 커뮤니티입니다. 게임 무료 소스, AI 도구 노하우, 공모전 소식도 나눕니다."
HOME_LD = [
    {"@context": "https://schema.org", "@type": "WebSite", "name": "디엘존 DLZONE", "alternateName": ["디엘존", "DLZONE"], "url": f"{SITE}/",
     "description": HOME_DESC, "inLanguage": "ko",
     "potentialAction": {"@type": "SearchAction", "target": f"{SITE}/search/?q={{search_term_string}}", "query-input": "required name=search_term_string"}},
    {"@context": "https://schema.org", "@type": "Organization", "name": "디엘존 DLZONE", "url": f"{SITE}/", "logo": f"{SITE}/icon-512.png",
     "email": CONTACT_EMAIL},
]
LLMS_TXT = f"""# 디엘존 DLZONE

> {HOME_DESC}

디엘존은 AI로 앱·게임을 만드는 한국어 개발자 커뮤니티다. 구글 플레이 비공개 테스트 테스터를 서로 채워 주는 품앗이 게시판이 중심이다. 같은 결과물을 요청 문장만 바꿔 두 번 만들어 비교한 노하우, 하는 일별로 정리한 AI 도구 사전, 마감 순으로 정리한 AI 공모전·무료 혜택 소식을 볼 수 있다.

## 주요 페이지
- [앱 체험 품앗이]({SITE}/pumasi/): 구글 비공개 테스트 테스터 모집(12명·14일), 출시한 앱 써 보기
- [내 앱 홍보]({SITE}/promo/): 개인 개발자가 출시한 앱·게임 모음
- [프롬프트/노하우]({SITE}/knowhow/): 요청 문장과 결과를 함께 보여 주는 AI 사용법 글
- [AI 도구 사전]({SITE}/tool/): 챗GPT, 클로드, 제미나이, 미드저니 등 도구별 정보·사용법·프롬프트
- [AI 공모전]({SITE}/contest/): 진행 중인 AI 공모전과 마감일
- [AI 도구 소식]({SITE}/tools/): AI 도구 혜택·할인·업데이트 소식
- [AI 창작물]({SITE}/creation/): 회원이 AI로 만든 이미지·영상·음악·게임
- [질문]({SITE}/question/): AI 도구 사용 질문과 답변
- [베스트]({SITE}/best/): 반응이 좋은 글 모음

## 안내
- 전체 글 목록: {SITE}/sitemap.xml
- 문의: {CONTACT_EMAIL}
"""
MENU = [("creation", "AI 창작물", "/creation/"), ("tool", "AI 도구", "/tools/"), ("knowhow", "프롬프트/노하우", "/knowhow/"),
        ("question", "질문", "/question/"), ("notice", "공지", "/notice/")]

# 아직 만들지 않은 화면 -> (제목, 메뉴, 만드는 단계)
PENDING = {
    "creation": ("AI 창작물", "creation", "5단계"), "tools": ("AI 도구", "tool", "5단계"),
    "knowhow": ("프롬프트/노하우", "knowhow", "5단계"), "question": ("질문", "question", "5단계"),
    "notice": ("공지사항", "notice", "5단계"), "suggest": ("건의", "", "5단계"), "p": ("글", "", "5단계"),
    "search": ("검색", "", "6단계"),
    "scraps": ("스크랩", "", "8단계"), "admin": ("운영", "", "7단계"), "best": ("베스트", "", "8단계"),
}

SEARCH_ICON = ('<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
               'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>')


def head_meta(src):
    """첫 줄 주석 -> {'title':…, 'desc':…, 'noindex':bool, 'tab':…}"""
    m = re.match(r"\s*<!--(.*?)-->", src, re.S)
    assert m, "첫 줄에 <!-- title: … --> 주석이 필요합니다"
    meta = {"noindex": False, "tab": ""}
    for part in (p.strip() for p in m.group(1).split("|")):
        if part == "noindex":
            meta["noindex"] = True
        elif ":" in part:
            k, v = part.split(":", 1)
            meta[k.strip()] = v.strip()
    return meta, src[m.end():].lstrip()


SIDE = [("pumasi", "앱 체험 품앗이", "/pumasi/"), ("promo", "내 앱 홍보", "/promo/"), ("free", "자유게시판", "/free/")]  # 공모전은 자유게시판 말머리로 (2026-12-08 운영자: 메뉴 넷)
SIDE2 = []
HOME_TAB = ("home", "홈", "/")
COLOR = "6"  # 색 세트 (style.css). 6 = 흑백 + 라임 (2026-11-30 확정)
# 쿠팡 파트너스 다이나믹 배너: 파트너스 > 링크 생성 > 다이나믹 배너 코드의 id·trackingCode. 비어 있으면 광고 안 나옴
ADSENSE = "pub-1537305411109606"  # 애드센스 계정 번호 (공개되는 값)
COUPANG_ID, COUPANG_TRACKING = "", ""  # 2026-12-08 운영자 요청으로 쿠팡 광고 뺌
NO_AD = {"/write/", "/login/", "/join/", "/admin/", "/settings/", "/notifications/", "/scraps/"}


NOTE = '<p class="cp-note">이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.</p>'


def cp_banner(w, h, media=""):
    """쿠팡 다이나믹 배너 스크립트. media 를 주면 그 화면 폭일 때만 배너를 만듦"""
    g = f'new PartnersCoupang.G({{"id":{COUPANG_ID},"template":"carousel","trackingCode":"{COUPANG_TRACKING}","width":"{w}","height":"{h}","tsource":""}});'
    if media:
        g = f"if(matchMedia('{media}').matches){g}"
    return f'<script src="https://ads-partners.coupang.com/g.js"></script><script>{g}</script>'


def coupang_slot(path, kind="wide"):
    """광고 칸 (쿠팡이 요구하는 수수료 안내 문구 포함).
    wide: 본문의 {{AD}} 자리(글 본문 바로 아래·목록 위)  side: PC 화면(1180px 이상)의 왼쪽 세로 광고"""
    if not (COUPANG_ID and COUPANG_TRACKING) or path in NO_AD:
        return ""
    if kind == "side":
        return f'<aside class="cp-side" aria-label="광고"><div class="cp-stick"><span class="cp-tag">AD</span>{cp_banner(160, 600, "(min-width: 1180px)")}{NOTE}</div></aside>\n'
    return f'<aside class="cp-ad cp-{kind}" aria-label="광고"><span class="cp-tag">AD</span><div class="cp-box">{cp_banner("100%", 120)}</div>{NOTE}</aside>\n'


def page(meta, body, path, ver):
    body = hide_tpl(body)
    title = HOME_TITLE if path == "/" else f'{meta["title"]} - 디엘존'
    desc = meta.get("desc") or HOME_DESC
    tab = meta["tab"] or ("home" if path == "/" else "")
    link = lambda k, label, u: f'<a href="{u}"{" aria-current=\"page\"" if tab == k else ""}>{label}</a>'
    nav = "".join(link(*x) for x in [HOME_TAB] + SIDE + SIDE2)
    # 첫 줄 주석의 'js: board post' -> 그 화면에만 필요한 스크립트
    extra = "".join(f'<script defer src="/{n}.js?v={ver[n + ".js"]}"></script>\n' for n in meta.get("js", "").split())
    og_img = (f'<meta property="og:image" content="{html.escape(meta["image"])}">\n<meta name="twitter:card" content="summary_large_image">\n' if meta.get("image")
              else f'<meta property="og:image" content="{SITE}/icon-512.png">\n')
    robots = '<meta name="robots" content="noindex">' if meta["noindex"] else f'<link rel="canonical" href="{SITE}{path}">'
    robots += '<link rel="alternate" type="application/rss+xml" title="디엘존 새 글" href="/rss.xml">'
    # 구조화 데이터: 구글·AI 검색이 '무슨 사이트·무슨 글'인지 정확히 읽게 함
    ld = meta.get("ld") or (HOME_LD if path == "/" else None)
    if ld and not meta["noindex"]:
        og_img += '<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False).replace("</", "<\\/") + "</script>\n"
    return f"""<!doctype html>
<html lang="ko" data-c="{COLOR}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(title)}</title>
<meta name="description" content="{html.escape(desc)}">
{robots}
<meta property="og:site_name" content="디엘존 DLZONE">
<meta property="og:title" content="{html.escape(title)}">
<meta property="og:description" content="{html.escape(desc)}">
<meta property="og:url" content="{SITE}{path}">
<meta property="og:type" content="{"article" if path.startswith("/p/") else "website"}">
{og_img}<meta name="theme-color" content="#111111">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/moonspam/NanumSquare@2.0/nanumsquare.css">
<link rel="preload" as="font" type="font/woff2" crossorigin href="https://cdn.jsdelivr.net/gh/projectnoonnu/2408-3@1.0/Paperlogy-6SemiBold.woff2">
<link rel="stylesheet" href="/style.css?v={ver['style.css']}">
<script defer src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"></script>
<script defer src="/config.js?v={ver['config.js']}"></script>
<script defer src="/dz.js?v={ver['dz.js']}"></script>
{extra}</head>
<body data-tab="{meta['tab']}">
<a class="skip" href="#main">본문 바로가기</a>
<header class="top">
  <div class="top-in">
    <a class="logo" href="/" aria-label="디엘존 첫 화면"><img class="logo-img" src="/logo.png" width="32" height="32" alt=""><span class="logo-lw"><b class="logo-word">DLZONE</b><small>개발자 품앗이</small></span></a>
    <form class="hd-search" action="/search/" role="search">
      <input name="q" type="search" placeholder="글 검색" aria-label="검색어">
      <button type="submit" aria-label="검색">{SEARCH_ICON}</button>
    </form>
    <div class="hd-user" id="hdUser"></div>
    <a class="hd-write" href="/write/">글쓰기</a>
  </div>
  <div class="gnav"><nav class="gnav-in" aria-label="게시판">{nav}</nav></div>
</header>
<div class="shell">
  <div id="main">
{body.replace("{{AD}}", coupang_slot(path))}
  </div>
{coupang_slot(path, "side")}</div>
<footer class="ft">
  <div class="ft-in">
    <nav class="ft-links" aria-label="사이트 정보">
      <a href="/terms/">이용약관</a><a href="/privacy/"><b>개인정보처리방침</b></a><a href="/policy/">운영정책</a>
      <a href="/report/">권리 침해 신고</a><a href="/youth/">청소년보호정책</a><a href="/suggest/">건의</a>
    </nav>
    <p>디엘존 DLZONE · 앱·게임 개발자 품앗이 커뮤니티 · 운영: 어라운드(AROUND) · 사업자등록번호 767-18-01655 · 문의 dlzone.kr@gmail.com</p>
  </div>
</footer>
<nav class="tabbar" aria-label="빠른 메뉴">
  <a href="/">홈</a><a href="/pumasi/">앱 체험</a><a href="/promo/">홍보</a><a class="tb-write" href="/write/">글쓰기</a>
  <a href="/notifications/">알림<i id="tbUnread"></i></a><a href="/settings/">내 정보</a>
</nav>
</body>
</html>
"""


def hide_tpl(s):
    """구글이 스크립트 속 "/p/${x.id}/" 를 진짜 주소로 읽고 404로 잡아서, 실행 결과는 같고 주소로는 안 보이게 나눔"""
    return re.sub(r'"(/(?:p|tool)/)\$\{', r'"${'+"'"+r'\1'+"'"+r'}${', s)


def build():
    if DIST.exists():  # 올릴 때 생긴 .git 의 읽기 전용 파일도 지움
        shutil.rmtree(DIST, onerror=lambda f, p, e: (os.chmod(p, stat.S_IWRITE), f(p)))
    DIST.mkdir(parents=True)
    for f in STATIC.iterdir():
        shutil.copy(f, DIST / f.name)
        if f.suffix == ".js":
            (DIST / f.name).write_text(hide_tpl(f.read_text(encoding="utf-8")), encoding="utf-8")
    # 주석(옛 사이트·조직 이름 등 운영 메모)은 빼고 올림
    cfg = [l for l in CONFIG_JS.read_text(encoding="utf-8").splitlines() if not l.lstrip().startswith("//")]
    (DIST / "config.js").write_text("\n".join(cfg) + "\n", encoding="utf-8")
    ver = {f.name: hashlib.md5(f.read_bytes()).hexdigest()[:8] for f in DIST.iterdir() if f.suffix in (".css", ".js")}
    built = []
    for src in sorted(PAGES.glob("*.html")):
        meta, body = head_meta(src.read_text(encoding="utf-8"))
        mail = f'<a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>' if CONTACT_EMAIL else "운영 메일 준비 중(공개 전에 안내합니다)"
        body = body.replace("{{CONTACT}}", mail).replace("{{EFFECTIVE}}", EFFECTIVE)
        path = "/" if src.stem == "index" else f"/{src.stem}/"
        out = DIST / "index.html" if src.stem == "index" else DIST / src.stem / "index.html"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(page(meta, body, path, ver), encoding="utf-8")
        built.append(path)

    built += build_tool_pages(DIST, page, ver, CONFIG_JS)   # AI 도구 사전 (도구마다 검색용 페이지)
    try:  # 글마다 /p/<번호>/ : 제목·설명·본문이 서버 응답에 들어 있게 (검색엔진·카톡 미리보기용)
        post_urls = build_post_pages(DIST, page, ver, CONFIG_JS, head_meta((PAGES / "p.html").read_text(encoding="utf-8"))[1])
    except Exception as err:
        post_urls = []
        print("※ 글 목록을 받지 못해 글 페이지를 미리 만들지 못했습니다:", err)

    # 아직 만들지 않은 화면: 빈 오류 대신 '준비 중' 안내 (해당 단계에서 dz/pages/ 에 파일을 만들면 자동으로 바뀜)
    for slug, (title, tab, when) in PENDING.items():
        out = DIST / slug / "index.html"
        if out.exists():
            continue
        out.parent.mkdir(parents=True, exist_ok=True)
        body = (f'<main class="wrap narrow"><div class="pg-head"><h1 class="pg-title">{title}</h1></div>'
                f'<p class="notice-box">이 화면은 {when}에 만듭니다. 조금만 기다려 주세요.</p>'
                '<p style="margin-top:16px"><a class="btn" href="/">첫 화면으로</a></p></main>')
        out.write_text(page({"title": title, "tab": tab, "noindex": True}, body, f"/{slug}/", ver), encoding="utf-8")
        built.append(f"/{slug}/")
    # 없는 주소: GitHub Pages 가 404.html 을 보여 줌
    body = ('<main class="wrap narrow"><div class="pg-head"><h1 class="pg-title">페이지를 찾을 수 없습니다</h1>'
            '<p class="lead">주소가 바뀌었거나 지워진 페이지입니다.</p></div>'
            '<p><a class="btn" href="/">첫 화면으로</a></p></main>'
            # 마지막 배포 뒤에 쓴 글은 /p/<번호>/ 파일이 아직 없음 -> 같은 글의 ?id= 주소로
            '<script>var m=location.pathname.match(/^\\/p\\/(\\d+)\\/?$/);if(m)location.replace("/p/?id="+m[1]+location.hash)</script>')
    (DIST / "404.html").write_text(page({"title": "페이지를 찾을 수 없음", "tab": "", "noindex": True}, body, "/404.html", ver), encoding="utf-8")

    # 검색엔진: robots.txt 는 누구나 읽으므로 숨길 화면 주소를 적지 않음.
    # 운영·로그인·글쓰기 화면은 각 화면의 noindex 로 검색에서 빠짐 (Disallow 하면 오히려 noindex 를 못 읽어 주소만 노출될 수 있음)
    (DIST / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n", encoding="utf-8")
    # AI 검색(챗GPT·퍼플렉시티 등)용 사이트 안내문
    (DIST / "llms.txt").write_text(LLMS_TXT, encoding="utf-8")
    hidden = {"/join/", "/login/", "/notifications/", "/settings/", "/u/", "/write/", "/admin/", "/scraps/", "/search/", "/p/"}
    # noindex 화면은 사이트맵에서 뺌 (넣으면 서치 콘솔이 '색인 안 됨' 경고를 보냄)
    urls = [p_ for p_ in built if p_ not in hidden
            and 'name="robots" content="noindex' not in (DIST / p_.strip("/") / "index.html").read_text(encoding="utf-8")]
    urls += post_urls
    lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    lines += [f"<url><loc>{html.escape(SITE + u)}</loc></url>" for u in urls] + ["</urlset>", ""]
    (DIST / "sitemap.xml").write_text(chr(10).join(lines), encoding="utf-8")

    # 모든 화면의 사이트 안 링크가 실제로 열리는지 확인 (이번 같은 빈 오류 화면을 막음)
    broken = set()
    for f in DIST.rglob("*.html"):
        for href in re.findall(r'href="(/[^"#?$]*)["#?]', f.read_text(encoding="utf-8")):  # 스크립트 안의 ${…} 주소는 빼고
            target = DIST / href.lstrip("/")
            if not (target.is_file() or (target / "index.html").is_file()):
                broken.add(href)
    assert not broken, f"열리지 않는 링크: {sorted(broken)}"
    assert "/" in built and "/join/" in built, built
    if not CONTACT_EMAIL:
        print("※ CONTACT_EMAIL 이 비어 있습니다. 공개 전에 dz/build.py 에 운영 메일을 넣으세요.")
    print("디엘존 페이지", len(built), "개:", " ".join(built))


# 비공개 시험 사이트: beta.dlnet.kr (검색엔진에는 나오지 않게)
BETA_DOMAIN, BETA_REPO = "beta.dlnet.kr", "https://github.com/tjehdgyxps-spec/dlzone-beta.git"


def make_beta():
    """만든 dist 를 시험용으로 바꿈: 모든 화면 noindex, robots 전체 막기, 사이트맵 없음, 주소 표시."""
    for f in DIST.rglob("*.html"):
        s = f.read_text(encoding="utf-8")
        s = re.sub(r'<link rel="canonical"[^>]*>|<meta name="robots"[^>]*>', "", s)
        s = s.replace("<head>", '<head>\n<meta name="robots" content="noindex, nofollow">', 1)
        f.write_text(s, encoding="utf-8")
    (DIST / "robots.txt").write_text("User-agent: *\nDisallow: /\n", encoding="utf-8")
    (DIST / "sitemap.xml").unlink(missing_ok=True)
    (DIST / "CNAME").write_text(BETA_DOMAIN, encoding="utf-8")


def deploy_beta():
    import subprocess, datetime
    run = lambda *a: subprocess.run(a, cwd=DIST, check=True)
    run("git", "init", "-q", "-b", "main")
    run("git", "add", "-A")
    run("git", "-c", "user.name=tjehdgyxps-spec", "-c", "user.email=tjehdgyxps-spec@users.noreply.github.com",
        "commit", "-q", "-m", f"디엘존 시험 사이트 {datetime.date.today()}")
    run("git", "push", "-q", "-f", BETA_REPO, "main")
    print(f"올렸어요: https://{BETA_DOMAIN}/  (반영까지 1~2분)")


# 실제 사이트: dlnet.kr (들락날락 저장소를 디엘존으로 덮어씀)
LIVE_DOMAIN, LIVE_REPO = "dlnet.kr", "https://github.com/tjehdgyxps-spec/tjehdgyxps-spec.github.io.git"
NAVER_VERIFY = "e4cf7a40cf9592dad99cefadfb11b8b71e7b92c5"
GOOGLE_VERIFY = ["n7zgsTEcLJQFrreBor_xcFvvMUsZz3rs6dvDCfDy3mg", "Jer_ro32-Zw5HUXUdWq5CLgLsNF5xbbPMFnnJd1ng08"]
# 들락날락 시절 주소: 검색엔진·즐겨찾기로 들어와도 디엘존 첫 화면으로 보냄
OLD_PATHS = ["quit", "death", "baby", "move", "biz", "marry", "car", "scam", "broke", "yearend", "army", "care", "pet",
             "popular", "money", "life", "fun", "account", "community"]


def make_live():
    verify = f'<meta name="naver-site-verification" content="{NAVER_VERIFY}">\n' + "".join(
        f'<meta name="google-site-verification" content="{c}">\n' for c in GOOGLE_VERIFY)
    home = DIST / "index.html"
    home.write_text(home.read_text(encoding="utf-8").replace("<head>", "<head>\n" + verify, 1), encoding="utf-8")
    (DIST / "CNAME").write_text(LIVE_DOMAIN, encoding="utf-8")
    (DIST / ".nojekyll").write_text("", encoding="utf-8")
    # 애드센스: 2026-12-08 뺐다가 2026-12-21 대표 요청으로 다시 심사받으려고 넣음. 코드만 넣고 광고 칸은 없음(자동 광고는 애드센스 화면에서 꺼 둠)
    ads = f'<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-{ADSENSE}" crossorigin="anonymous"></script>\n'
    for f in DIST.rglob("index.html"):
        s = f.read_text(encoding="utf-8")
        if 'name="robots" content="noindex' not in s:
            f.write_text(s.replace("</head>", ads + "</head>", 1), encoding="utf-8")
    (DIST / "ads.txt").write_text(f"google.com, {ADSENSE}, DIRECT, f08c47fec0942fa0\n", encoding="utf-8")
    # 들락날락이 깔아 둔 서비스 워커를 스스로 지우게 함
    (DIST / "sw.js").write_text("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil("
                                "caches.keys().then(k=>Promise.all(k.map(x=>caches.delete(x)))).then(()=>self.registration.unregister())"
                                ".then(()=>self.clients.matchAll()).then(cs=>cs.forEach(c=>c.navigate(c.url)))));\n", encoding="utf-8")
    stub = ('<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>디엘존</title>'
            '<meta http-equiv="refresh" content="0;url=/"><link rel="canonical" href="https://dlnet.kr/">'
            '<p>옮겨진 페이지입니다. <a href="/">디엘존 첫 화면으로 가기</a></p>')
    for slug in OLD_PATHS:
        out = DIST / slug / "index.html"
        if not out.exists():
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(stub, encoding="utf-8")


def deploy_live():
    import subprocess, datetime
    # 글 목록을 못 받은 채 올리면 모든 글이 404 가 되므로 멈춤
    if not any((DIST / "p").glob("[0-9]*/index.html")) or not any((DIST / "tool").glob("*/index.html")):
        raise SystemExit("글이나 도구 페이지가 하나도 없어 올리지 않았습니다.")
    on_github = bool(os.environ.get("GITHUB_ACTIONS"))
    remote = os.environ.get("LIVE_REMOTE", LIVE_REPO)
    if not on_github:
        push_source()  # 먼저 올려야 자동 배포가 옛 화면으로 되돌리지 않음
    run = lambda *a: subprocess.run(a, cwd=DIST, check=True)
    tree = lambda ref: subprocess.run(["git", "rev-parse", ref + "^{tree}"], cwd=DIST, check=True, capture_output=True, text=True).stdout
    run("git", "init", "-q", "-b", "main")
    run("git", "add", "-A")
    run("git", "-c", "user.name=tjehdgyxps-spec", "-c", "user.email=tjehdgyxps-spec@users.noreply.github.com",
        "commit", "-q", "-m", f"디엘존 {datetime.date.today()}")
    run("git", "fetch", "-q", "--depth", "1", remote, "main")
    if tree("HEAD") == tree("FETCH_HEAD"):
        print("달라진 것이 없어 올리지 않았습니다.")
        return
    run("git", "push", "-q", "-f", remote, "main")
    if on_github:  # 깃허브 안에서 올리면 사이트 반영이 저절로 시작되지 않음
        run("gh", "api", "-X", "POST", f"repos/{os.environ['GITHUB_REPOSITORY']}/pages/builds")
    print(f"올렸어요: https://{LIVE_DOMAIN}/  (반영까지 1~2분)")


def push_source():
    """사이트 만드는 파일을 같은 저장소의 source 가지에 올림. 깃허브가 한 시간마다 이걸로 새 글을 배포함 (공개 저장소라 운영 메모는 뺌)."""
    import subprocess, tempfile
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        t = Path(tmp)
        for d in ("pages", "static"):
            shutil.copytree(ROOT / d, t / "dz" / d)
        for f in ("build.py", "tool_pages.py"):
            (t / "dz" / f).write_text(re.sub(r" *\\n]*\)", "", (ROOT / f).read_text(encoding="utf-8")), encoding="utf-8")
        (t / "src").mkdir()
        shutil.copy(DIST / "config.js", t / "src" / "config.js")  # 메모를 뺀 것
        (t / ".github" / "workflows").mkdir(parents=True)
        shutil.copy(ROOT / "auto-deploy.yml", t / ".github" / "workflows" / "deploy.yml")
        run = lambda *a: subprocess.run(a, cwd=t, check=True)
        run("git", "init", "-q", "-b", "source")
        run("git", "add", "-A")
        run("git", "-c", "user.name=tjehdgyxps-spec", "-c", "user.email=tjehdgyxps-spec@users.noreply.github.com",
            "commit", "-q", "-m", "디엘존 사이트 만드는 파일")
        run("git", "push", "-q", "-f", LIVE_REPO, "source")


if __name__ == "__main__":
    import sys
    build()
    if "live" in sys.argv:
        make_live()
        if "deploy" in sys.argv:
            deploy_live()
    if "beta" in sys.argv:
        make_beta()
        if "deploy" in sys.argv:
            deploy_beta()
