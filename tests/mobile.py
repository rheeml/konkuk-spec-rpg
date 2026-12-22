"""UI integration checks. Run with Playwright Chromium; never calls a real AI account."""
import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TARGET = sys.argv[1] if len(sys.argv)>1 else (ROOT / "index.html").as_uri()
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None,
                                        args=["--use-gl=angle","--use-angle=swiftshader","--disable-dev-shm-usage"])
    page = browser.new_page(viewport={"width": 390, "height": 844}, locale="ko-KR")
    page.set_default_timeout(12000)
    errors, calls = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    story = {"fitAnalysis":{"targetRole":"백엔드 테스트"},"storylines":[{"headline":"검증","draft":"기록을 바탕으로 쓴 문장","citedIds":["EXP-01"]}],"gapStrategies":[]}

    def intercept(route):
        req=route.request
        if req.url.startswith("https://api.openai.com/"):
            assert req.headers["authorization"]=="Bearer local-placeholder"
            assert req.post_data_json["response_format"]=={"type":"json_object"}
            calls.append(req.post_data_json["messages"][0]["content"])
            route.fulfill(headers={"Access-Control-Allow-Origin":"*"},json={"choices":[{"message":{"content":json.dumps(story)}}]})
        elif req.url.startswith("https://generativelanguage.googleapis.com/"):
            assert req.headers["x-goog-api-key"]=="other-placeholder"
            assert "local-placeholder" not in str(req.headers)
            calls.append(req.post_data_json["contents"][0]["parts"][0]["text"])
            route.fulfill(headers={"Access-Control-Allow-Origin":"*"},json={"candidates":[{"content":{"parts":[{"text":json.dumps(story)}]}}]})
        else:
            route.abort()
    page.route("https://**/*",lambda r:r.abort())
    page.route("https://api.openai.com/**",intercept)
    page.route("https://generativelanguage.googleapis.com/**",intercept)
    page.goto(TARGET,wait_until="domcontentloaded",timeout=30000)
    page.wait_for_selector("#startPersonal")
    assert not page.is_visible("#authDialog") and not page.is_visible("#profileDialog")
    assert "다온" in page.inner_text("#viewStatus")
    def tab(name):
        if name in ["Quests","Notices","Status","Spec","Career"]:
            page.click('.nav-tab[data-tab="view'+name+'"]')
        else:
            page.click("#openTools")
            page.click('#appMenu [data-open="view'+name+'"]')
    def state():
        return page.evaluate("JSON.parse(localStorage.getItem('ku_guest_state_v3'))")
    def click(selector):
        page.locator(selector).first.click()
    assert page.evaluate("""() => {
      const age=(age,ageType,more={})=>Campus.ageCheck({age,ageType},{ageType:'full',ageMin:19,ageMax:34,...more});
      return age(18,'full')==='no' && age(19,'year',{ageAsOf:new Date(Date.now()+32400000).toISOString().slice(0,4)+'-06-15'})==='check' &&
        age(34,'full')==='yes' && age(35,'full')==='no' &&
        age(35,'full',{ageException:true})==='check' &&
        age(36,'full',{ageMax:null})==='yes';
    }""")
    # The public trial must not write the guest's profile, even after testing all proof cases.
    assert state() is None
    click("#btnQuickProofCta")
    result=page.locator("#playbookResultWrap")
    assert "EXP-05" in result.locator(".kOriginal").first.inner_text()
    assert "24%" in result.locator(".compareDraft").first.inner_text()
    for case, message in [("tamper","42%"), ("missing","EXP-99"), ("empty",None), ("mismatch","24%")]:
        click('[data-proof-demo="'+case+'"]')
        if case in ("missing","empty"):
            assert result.locator(".kBlockCard").is_visible()
            assert result.locator(".compareDraft").count()==0
            if message:
                assert message in result.locator(".cite-invalid").inner_text()
        else:
            assert message in result.locator(".alertBox").first.inner_text()
    click('[data-proof-demo="restore"]')
    assert "24%" in result.locator(".compareDraft").first.inner_text()
    assert state() is None
    tab("Status")
    click("#startPersonal")
    assert page.is_visible("#profileDialog")
    page.fill("#majorSearch","컴퓨터")
    assert page.input_value("#majorChoice")=="컴퓨터공학부"
    page.select_option("#ageType","year")
    page.fill("#ageInput","23")
    click("#saveProfile")
    tab("Status")
    click("#showCharacter")
    page.wait_for_selector('#kuViewport [data-renderer="three"]')
    assert "132" in page.inner_text("#kpiTotalCred")
    assert "컴퓨터공학부" in page.inner_text("#dispDeptGrade")
    click('#btnToggleGrowthBook')
    assert page.is_visible('#growthBookPanel')
    assert page.is_visible('#growthBook [data-stage="5"].is-locked')
    click('#growthBook [data-stage="5"]')
    page.wait_for_selector('#kuViewport [data-stage="5"]')
    click("#backToKu")
    tab("Status")
    click("#showStudy")
    assert "132" in page.inner_text("#studyMain")
    assert state()["profile"]["ageType"]=="year"
    page.reload(wait_until="domcontentloaded")
    assert not page.is_visible("#profileDialog") and not page.is_visible("#authDialog")
    assert "컴퓨터공학부" in page.inner_text("#affiliation")
    tab("Feed")
    click('[data-filter="department"]')
    page.wait_for_selector(".feedItem")
    assert "컴퓨터공학" in page.inner_text(".feedItem .line small")
    title=page.locator(".feedTitle").first.inner_text().removesuffix(" ↗")
    click("[data-add]")
    assert len(state()["customQuests"])==1
    tab("Quests")
    assert title in page.inner_text("#questList")
    assert page.inner_text("#hdrExp")=="0 EXP"
    click('#questList .quest-toggle-btn[data-quest-id="'+state()["customQuests"][0]["id"]+'"]')
    assert page.inner_text("#hdrExp")=="250 EXP"
    click('#questList .quest-toggle-btn[data-quest-id="'+state()["customQuests"][0]["id"]+'"]')
    tab("Playbook")
    click("#btnTogglePromptPreview")
    preview=page.inner_text("#promptPreviewCode")
    assert all(k in preview for k in [title,"컴퓨터공학부","연나이 23세","kuStage","notices"])
    personal=state()
    click("#openTools")
    page.select_option("#sampleChoice","0")
    click("#btnLoadSample")
    assert "경영학과" in page.inner_text("#affiliation")
    assert state()==personal
    tab("Playbook")
    assert "롯데" in page.input_value("#jobPostingInput")
    click("#btnLoadDemoPlaybook")
    click("#playbookResultWrap .fit-more > summary")
    assert "수자원" not in page.inner_text("#playbookResultWrap")
    assert "롯데e커머스" in page.inner_text("#playbookResultWrap")
    assert page.locator("#jobRefLinks a").count()==3
    page.fill("#jobPostingInput","내가 입력한 마케팅 공고")
    assert not page.is_visible("#jobRefLinks") and not page.is_visible("#playbookResultWrap")
    click("#btnLoadDemoPlaybook")
    click("#playbookResultWrap .fit-more > summary")
    assert "롯데e커머스" not in page.inner_text("#playbookResultWrap")
    click("#openTools")
    page.select_option("#sampleChoice","1")
    click("#btnLoadSample")
    assert page.inner_text("#dbCount")=="5개"
    assert state()==personal
    tab("Playbook")
    assert "카카오" in page.input_value("#jobPostingInput")
    click("#btnLoadDemoPlaybook")
    click("#playbookResultWrap .fit-more > summary")
    assert "카카오뱅크" in page.inner_text("#playbookResultWrap")
    assert page.locator("#jobRefLinks a").count()==3
    click("#btnToggleApiDrawer")
    page.fill("#apiKeyInput","local-placeholder")
    page.check("#rememberApi")
    click("#closeAi")
    click("#btnRunGemini")
    page.wait_for_selector("#playbookResultWrap .ku-tag:has-text('모드 A'),#playbookError:not(.hidden)")
    assert not page.is_visible("#playbookError"), (page.inner_text("#playbookError"),errors,len(calls))
    click("#playbookResultWrap .fit-more > summary")
    assert "백엔드 테스트" in page.inner_text("#playbookResultWrap"), (page.inner_text("#playbookError"),errors,len(calls))
    assert "쿠" in calls[0] and "local-placeholder" not in calls[0]
    click("#btnToggleApiDrawer")
    page.select_option("#aiProvider","gemini")
    assert not page.input_value("#apiKeyInput")
    page.fill("#apiKeyInput","other-placeholder")
    click("#closeAi")
    click("#btnRunGemini")
    page.wait_for_selector("#playbookResultWrap:has-text('Gemini')")
    assert len(calls)==2
    assert "기록을 바탕으로 쓴 문장" in page.inner_text(".draftText")
    story["storylines"][0]["citedIds"]=["EXP-99"]
    page.fill("#jsonPasteInput",json.dumps(story))
    click("#btnApplyJson")
    assert "EXP-99" in page.inner_text(".cite-invalid")
    assert "기록을 바탕으로 쓴 문장" not in page.inner_text("#playbookResultWrap")
    assert state()==personal
    tab("Status")
    click("#startPersonal")
    assert "컴퓨터공학부" in page.inner_text("#affiliation")
    assert state()["profile"]["age"]==23 and len(state()["customQuests"])==1
    for width in (320,390):
        page.set_viewport_size({"width":width,"height":820})
        for name in ("Quests","Status","Feed","Exp","Playbook","Notices","Spec","Career"):
            tab(name)
            overflow=page.evaluate("document.documentElement.scrollWidth-window.innerWidth")
            assert overflow<=1,(width,name,overflow)
    assert not errors,errors
    print("mobile navigation, onboarding/restore, 3D, feed → quest → EXP, AI mocks, EXP audit: PASS")
    browser.close()
