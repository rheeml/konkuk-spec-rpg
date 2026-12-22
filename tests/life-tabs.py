"""Check core mobile journeys on the standalone, file tree or local server."""
import os
import re
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TARGET = sys.argv[1] if len(sys.argv)>1 else (ROOT / "index.html").as_uri()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None,
        args=["--use-gl=angle", "--use-angle=swiftshader", "--disable-dev-shm-usage"])
    page = browser.new_page(viewport={"width":390,"height":844}, locale="ko-KR")
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror",lambda exc: errors.append(str(exc)))
    page.on("dialog",lambda dialog: dialog.accept())
    page.route("https://**/*",lambda r: r.abort())
    page.goto(TARGET,wait_until="domcontentloaded",timeout=30000)
    page.wait_for_selector("#startPersonal")
    assert not page.is_visible("#authDialog") and not page.is_visible("#profileDialog")
    page.click("#btnOpenAuth")
    assert page.is_visible("#authDialog")
    assert "DB 연결 상태" not in page.inner_text("#authDialog")
    page.click(".auth-guest-btn")
    assert not page.is_visible("#authDialog")

    def state():
        return page.evaluate("JSON.parse(localStorage.getItem('ku_guest_state_v3'))")
    def act(name, key=None, prefix=""):
        selector = prefix+" [data-act='"+name+"']"
        if key is not None:
            selector += "[data-id='"+key+"']"
        page.locator(selector).first.click()
    def tab(name):
        page.click('.nav-tab[data-tab="view'+name+'"]')
        assert page.is_visible("#view"+name)
        assert not page.evaluate("""()=>[...document.querySelectorAll('[id]')].map(n=>n.id).filter((v,i,a)=>v && a.indexOf(v)!==i)""")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    def field(name):
        return page.locator('#lifeForm [name="'+name+'"]')
    def submit():
        page.click('#lifeForm [type="submit"]')
        assert not page.is_visible("#lifeSheet"), page.inner_text("#lifeForm")
    def record(key, status, result=""):
        act("record",key)
        field("status").select_option(status)
        field("result").fill(result)
        submit()

    def career_score():
        m = re.search(r"(\d+)점\s*/\s*100", page.inner_text("#viewCareer .lifeCard"))
        assert m, page.inner_text("#viewCareer .lifeCard")
        return int(m.group(1))

    assert [t.strip() for t in page.locator(".nav-tab > span:first-of-type").all_text_contents()] == ["홈","퀘스트","공지","스펙","취업"]
    page.click("#startPersonal")
    assert page.is_visible("#profileDialog")
    page.fill("#majorSearch","사회환경")
    page.select_option("#profileYear","2023")
    page.fill("#ageInput","22")
    page.select_option("#profileGrade","2학년 2학기")
    page.click("#saveProfile")
    assert state()["profile"]["department"]=="사회환경공학부"
    assert state()["profile"]["grade"]=="2학년 2학기"
    tab("Status")
    page.click("#showStudy")
    assert "132" in page.inner_text("#studyMain")
    assert page.locator('#studyMain a[href*="bulletins23"]').count()
    page.click("#btnOpenCourseEditor")
    page.click(".ce-quick-details summary")
    page.fill("#ceQuickTotal","60")
    page.fill("#ceQuickMajor","30")
    page.fill("#ceQuickLiberal","18")
    page.fill("#ceQuickGpa","3.5")
    page.fill("#ceQuickPlanCred","3")
    page.click("#ceApplyQuickBtn")
    assert state()["profile"]["totalCred"]==6
    assert state()["profile"]["designCred"]==3 and state()["profile"]["liberalCred"]==30 and state()["profile"]["gpa"]==3.5
    assert page.inner_text("#statusCurrGpa")=="3.50"
    assert "63" in page.inner_text("#studyMain")
    page.click("#btnOpenCourseEditor")
    row0=page.locator('#ceTableBody tr[data-ce-row="0"]')
    row0.locator('[data-ce-field="name"]').fill("상하수도 설계")
    row0.locator('[data-ce-field="credits"]').fill("3")
    row0.locator('[data-ce-field="grade"]').select_option("A+")
    row0.locator('[data-ce-field="kind"]').select_option("design")
    row1=page.locator('#ceTableBody tr[data-ce-row="1"]')
    row1.locator('[data-ce-field="name"]').fill("기초교양")
    row1.locator('[data-ce-field="credits"]').fill("3")
    row1.locator('[data-ce-field="grade"]').select_option("B+")
    row1.locator('[data-ce-field="kind"]').select_option("liberal")
    page.click("#ceApplyAllBtn")
    assert page.inner_text("#statusCurrGpa")=="4.00" and page.inner_text("#statusMajorGpa")=="4.50"
    assert state()["profile"]["totalCred"]==6
    assert state()["profile"]["designCred"]==3 and state()["profile"]["liberalCred"]==3
    tab("Notices")
    page.wait_for_selector("#uniNoticeList .uniNoticeItem")
    tab("Spec")
    act("specTab","wein")
    assert page.locator('#viewSpec a[href*="wein.konkuk.ac.kr"]').count()
    count = int(page.inner_text("#listedCount").split("건")[0])
    page.check("#matchStudent")
    assert 0 < int(page.inner_text("#listedCount").split("건")[0]) < count
    page.uncheck("#matchStudent")
    wein = page.locator("#listingBody .listing").first.get_attribute("data-entry")
    record(wein,"수료","GIS 과제 1건")
    assert state()["experiences"][0]["sourceRecord"]==wein
    tab("Career")
    if TARGET.startswith("http://"):
        with page.expect_response("**/data/careers.json") as resp:
            act("reloadJobs")
        assert resp.value.status==200
    page.fill("#jobFilter","한국상하수도협회")
    act("pickJob","job-367971","#careerItems")
    assert "한국상하수도협회" in page.inner_text("#viewCareer") and "실습용" in page.inner_text("#viewCareer")
    initial = career_score()
    tab("Spec")
    act("specTab","cert")
    act("category","intern")
    page.check("#closedCheck")
    assert page.locator("#listingBody article").count()>0
    assert "링커리어 대외활동" not in page.inner_text("#listingBody")
    act("category","contest")
    assert page.locator("#listingBody article").count()>0
    act("category","certificate")
    page.fill("#listingSearch","토목기사")
    key="cert-1250"
    assert page.locator('[data-entry="cert-1250"] a[href*="q-net.or.kr"]').count()
    record(key,"접수 완료")
    assert len(state()["experiences"])==1
    tab("Career")
    assert career_score()==initial
    tab("Spec")
    act("specTab","cert")
    act("mine","1")
    record(key,"취득")
    exp=state()["experiences"][-1]
    assert exp["category"]=="자격증" and exp["sourceRecord"]==key
    record(key,"취득","<i>토목</i>")
    assert len(state()["experiences"])==2 and state()["experiences"][-1]["id"]==exp["id"]
    assert page.locator("#listingBody i").count()==0
    page.reload(wait_until="domcontentloaded")
    tab("Career")
    raised = career_score()
    assert raised>initial
    act("playJob")
    assert "한국상하수도협회" in page.input_value("#jobPostingInput")
    tab("Spec")
    act("specTab","cert")
    act("mine","1")
    record(key,"취소")
    assert len(state()["experiences"])==1 and len(state()["tracked"][key]["history"])==3
    tab("Career")
    assert career_score()==initial
    act("directJob")
    field("title").fill("토목 설계직")
    field("tags").fill("GIS, 배수")
    submit()
    assert "토목 설계직" in page.inner_text("#viewCareer")
    act("record",state()["jobTarget"]["id"],"#viewCareer")
    field("status").select_option("지원 완료")
    submit()
    tab("Spec")
    act("specTab","cert")
    act("mine","1")
    act("category","job")
    assert "지원 완료" in page.inner_text("#listingBody")
    act("record",state()["jobTarget"]["id"])
    field("title").fill("토목 시공직")
    submit()
    assert "시공직" in state()["jobPosting"]
    act("record",state()["jobTarget"]["id"])
    act("dropRecord")
    assert not state().get("jobTarget") and not state()["jobPosting"]
    act("manual",prefix="#viewSpec")
    field("kind").select_option("contest")
    field("title").fill("교량 설계 공모전")
    field("status").select_option("수상")
    field("result").fill("3위")
    submit()
    assert state()["experiences"][-1]["category"]=="수상"
    assert "교량 설계 공모전" in page.inner_text("#listingBody")
    for w in [320,390,820]:
        page.set_viewport_size({"width":w,"height":844})
        for name in ("Quests","Notices","Status","Spec","Career"):
            tab(name)
    assert not errors,errors
    print(f"5 tabs: PASS | GPA 3.50 -> 4.00 | completed credential {initial} -> {raised} -> {initial} | 320/390/820 px")
    browser.close()
