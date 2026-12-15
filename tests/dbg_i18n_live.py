from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    pg = b.new_page(locale="ko-KR", service_workers="block")
    pg.goto("https://wewinjps.github.io/captain-command/", wait_until="load")
    pg.wait_for_timeout(1500)
    print("lang:", pg.evaluate("document.documentElement.lang"))
    print("t trial:", pg.evaluate("window.CPT_I18N.t('browserRuleTrial',{c:2,n:3})"))
    print("t paid:", pg.evaluate("window.CPT_I18N.t('browserRulePaid',{c:2})"))
    print("t needUrl:", pg.evaluate("window.CPT_I18N.t('browserNeedUrl')"))
    print("rule:", pg.inner_text("#browserRule"))
    print("paid():", pg.evaluate("(() => {try{const u=JSON.parse(localStorage.getItem('cpt.unlocked.v1')||'null');const pl=JSON.parse(localStorage.getItem('cpt.plan.v1')||'null');return [u,pl];}catch(e){return 'err'}})()"))
    b.close()
