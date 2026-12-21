"""Check core mobile journeys on the standalone, file tree or local server."""
import os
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
    page.route("**/*",lambda r: r.abort() if r.request.url.startswith("https://") else r.continue_())
    page.goto(TARGET,wait_until="domcontentloaded")
    assert page.is_visible("#authDialog")
    assert "DB 연결 상태" not in page.inner_text("#authDialog")
    page.click(".auth-guest-btn")

    def state():
        return page.evaluate("JSON.parse(localStorage.getItem('ku_spec_rpg_state_v2'))")
    def act(name, key=None, prefix=""):
        selector = prefix+" [data-act='"+name+"']"
        if key is not None:
            selector += "[data-id='"+key+"']"
        page.locator(selector).first.click()
    def tab(name):
        page.click('[data-tab="view'+name+'"]')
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

    assert [t.strip() for t in page.locator(".nav-tab").all_text_contents()] == ["졸업","공지사항","상태창","스펙","취업"]
    page.fill("#majorSearch","사회환경")
    page.select_option("#profileYear","2023")
    page.fill("#ageInput","22")
    page.select_option("#profileGrade","2학년 2학기")
    page.click("#saveProfile")
    assert state()["profile"]["department"]=="사회환경공학부"
    assert state()["profile"]["grade"]=="2학년 2학기"
    assert "132" in page.inner_text("#studyMain")
    act("base")
    for key,value in dict(totalCred=60,majorCred=30,liberalCred=18,gpa=3.5,graded=60).items():
        field(key).fill(str(value))
    submit()
    act("course","")
    field("title").fill("상하수도 설계")
    field("mark").select_option("A+")
    field("kind").select_option("design")
    field("english").check()
    submit()
    assert page.inner_text("#predictedTerm")=="4.50" and page.inner_text("#predictedGpa")=="3.55"
    assert state()["profile"]["totalCred"]==60 and state()["profile"]["gpa"]==3.5
    assert "12학점" in page.inner_text("#studyContent")
    assert page.locator('#studyContent a[href*="bulletins23"]').count()
    page.select_option("#studyYear","2025")
    assert page.inner_text("#predictedGpa")=="3.50"
    assert "기존 평점 반영 60학점" in page.inner_text("#studyContent")
    assert "심화전공" in page.inner_text("#studyContent") and "/ 72" in page.inner_text("#studyContent")
    page.select_option("#studyYear","2023")
    assert page.inner_text("#predictedGpa")=="3.55"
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
    assert "실습용" in page.inner_text(".jobHero")
    initial = int(page.inner_text("#readinessScore"))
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
    assert int(page.inner_text("#readinessScore"))==initial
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
    raised = int(page.inner_text("#readinessScore"))
    assert raised>initial
    act("playJob")
    assert "한국상하수도협회" in page.input_value("#jobPostingInput")
    tab("Spec")
    act("specTab","cert")
    act("mine","1")
    record(key,"취소")
    assert len(state()["experiences"])==1 and len(state()["tracked"][key]["history"])==3
    tab("Career")
    assert int(page.inner_text("#readinessScore"))==initial
    act("directJob")
    field("title").fill("토목 설계직")
    field("tags").fill("GIS, 배수")
    submit()
    assert "토목 설계직" in page.inner_text(".jobHero")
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
        for name in ("Grad","Notices","Status","Spec","Career"):
            tab(name)
    assert not errors,errors
    print(f"4 tabs: PASS | GPA 3.50 -> 3.55 | completed credential {initial} -> {raised} -> {initial} | 320/390/820 px")
    browser.close()
