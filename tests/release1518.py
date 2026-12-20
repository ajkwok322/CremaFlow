import argparse
import sys
import zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import release1515 as prev

COLD_INIT = """
(() => {
  const probe = window.__coldProbe = {
    ctxs: [],
    created: [],
    pointerdowns: [],
    clicks: [],
  };
  const OrigAC = window.AudioContext;
  if (OrigAC) {
    window.AudioContext = new Proxy(OrigAC, {
      construct(target, args, newTarget) {
        const t0 = performance.now();
        const inst = Reflect.construct(target, args, newTarget);
        const t1 = performance.now();
        probe.ctxs.push(inst);
        probe.created.push({ t0, t1, dt: t1 - t0 });
        return inst;
      },
    });
  }
  window.addEventListener('pointerdown', (e) => {
    probe.pointerdowns.push({ t: performance.now(), target: e.target?.getAttribute?.('data-mode') || '' });
  }, true);
  window.addEventListener('click', (e) => {
    probe.clicks.push({ t: performance.now(), target: e.target?.getAttribute?.('data-mode') || '' });
  }, true);
})();
"""


def launch_browser(pw):
    return pw.chromium.launch(channel="chrome", headless=True)


def check_errors(label):
    if prev.base.errors:
        errs = list(prev.base.errors)
        prev.base.errors.clear()
        raise AssertionError(f"{label} page errors: {errs}")


def mouse_click_locator(page, selector):
    loc = page.locator(selector).first
    loc.wait_for(state="visible", timeout=5000)
    box = loc.bounding_box()
    assert box is not None, f"No bounding box for {selector}"
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    return loc


def run_cold(pw):
    browser = launch_browser(pw)
    try:
        prev.base.errors.clear()
        p = prev.base.open_skin(browser, False, init=COLD_INIT)
        p.wait_for_timeout(900)
        modes = ("steam", "water", "espresso")
        for i, mode in enumerate(modes):
            if i > 0:
                p.wait_for_timeout(400)
            loc = mouse_click_locator(p, f".footer-unified-row [data-mode={mode}]")
            assert loc.get_attribute("aria-pressed") == "true", f"{mode} aria-pressed != true"
        p.wait_for_timeout(100)
        data = p.evaluate(
            """() => {
              const pr = window.__coldProbe;
              return {
                created: pr.created,
                pointerdowns: pr.pointerdowns,
                clicks: pr.clicks,
                states: pr.ctxs.map(c => c.state),
              };
            }"""
        )
        assert data["pointerdowns"] and data["clicks"], f"Missing input events: {data}"
        pd0 = data["pointerdowns"][0]["t"]
        cl0 = data["clicks"][0]["t"]
        delta = cl0 - pd0
        between = [c for c in data["created"] if pd0 <= c["t0"] <= cl0 or pd0 <= c["t1"] <= cl0]
        print(
            f"[cold] created={data['created']} pd0={pd0:.2f} cl0={cl0:.2f} "
            f"delta={delta:.2f}ms states={data['states']}"
        )
        assert not between, f"AudioContext created between pointerdown and first click: {between}"
        assert delta < 80, f"First click delta {delta:.2f}ms >= 80ms"
        assert len(data["states"]) == 1, f"Expected 1 warm AudioContext, got {len(data['states'])}"
        assert data["states"][0] == "running", f"Expected AudioContext running, got {data['states'][0]}"
        check_errors("cold")
    finally:
        browser.close()


def run_all(pw):
    browser = launch_browser(pw)
    try:
        prev.base.errors.clear()
        for fn in (
            prev.names,
            prev.regression,
            prev.drag,
            prev.stationary,
            prev.journey,
            prev.plans,
            prev.pages,
            prev.full,
        ):
            fn(browser)
        check_errors("all")
    finally:
        browser.close()


def run_realtime(pw):
    browser = launch_browser(pw)
    try:
        prev.base.errors.clear()
        prev.realtime(browser)
        check_errors("realtime")
    finally:
        browser.close()


def gallery(browser):
    out=ROOT/'docs/images/v1.5.18'
    out.mkdir(parents=True,exist_ok=True)
    for name,scene,dark in [('brew','espresso',False),('night','espresso',True),
                            ('steam','steam',True),('water','water',False)]:
        p=prev.base.open_skin(browser,False)
        p.wait_for_timeout(250)
        def act(key):
            p.locator('[data-action="'+key+'"]:visible').first.tap()
        if dark:
            act('toggle-theme')
        if name=='night':
            p.locator('.subbar-v13 [data-page=profiles]:visible').first.tap()
            p.locator('[data-action=select-profile][data-id=best_practice_v3]').tap()
            p.wait_for_selector('.plan-profile-name')
            p.wait_for_timeout(450)
            p.screenshot(path=out/'ready.png',animations='disabled')
        if scene!='espresso':
            p.locator('.footer-unified-row [data-mode="'+scene+'"]').first.tap()
        # Advance only the simulator interval. The UI and animation use their normal clocks.
        p.evaluate("""()=>{
          const orig=window.setInterval;
          window.setInterval=(cb,ms,...rest)=>ms===100?(window.tickOnce=cb,-9):orig(cb,ms,...rest);
        }""")
        act('hotwater-go' if scene=='water' else 'start-'+scene)
        p.wait_for_function('typeof tickOnce==="function"')
        p.evaluate("n=>{for(let i=0;i<n;i++) tickOnce()}",460 if dark and scene=='espresso' else dict(espresso=392,steam=117,water=34)[scene])
        p.wait_for_timeout(550)
        def save(key):
            if key in ('recap','curves','analysis'):
                assert p.locator('#shot-analysis-details').is_visible()==(key=='analysis'),key
                assert p.locator('.review14 .tele-strip-6').is_visible()==(key=='curves'),key
                assert p.locator('.visual-hero').is_visible()==(key!='analysis'),key
            p.mouse.move(2,2)
            p.wait_for_timeout(300)
            p.screenshot(path=out/(key+'.png'),animations='disabled')
            print('gallery',key)
        save(name)
        if scene=='espresso':
            p.evaluate("""()=>{for(let i=0;i<1200&&!document.querySelector('[data-action=shot-analysis]');i++)tickOnce()}""")
            if not dark:
                save('recap')
                act('traces14')
                save('curves')
                act('traces14')
            if dark:
                p.locator('[data-page=history]:visible').first.tap()
            act('shot-analysis')
            p.locator('[data-jump=drop]').tap()
            assert p.locator('#shot-analysis-details').is_visible()
            save('history' if dark else 'analysis')
        p.close()


def run_screens(pw, prior=False):
    if prior:
        raise ValueError("Refusing to overwrite a previous gallery")
    browser = launch_browser(pw)
    try:
        gallery(browser)
        check_errors("screens")
    finally:
        browser.close()


def run_glass(pw):
    browser = launch_browser(pw)
    try:
        prev.base.errors.clear()
        p = prev.base.open_skin(browser, False)
        p.wait_for_timeout(300)
        styles = p.evaluate(
            """() => {
              const lens = document.querySelector('.lg-lens');
              const track = document.querySelector('.lg-track');
              return {
                lensFilter: lens ? getComputedStyle(lens).backdropFilter : null,
                trackBg: track ? getComputedStyle(track).backgroundImage : null,
              };
            }"""
        )
        assert styles["lensFilter"] and "lg-opt-lens" in styles["lensFilter"], f"Unexpected backdropFilter: {styles}"
        assert styles["trackBg"] == "none", f"Unexpected .lg-track backgroundImage: {styles}"

        modes = ("steam", "water", "espresso")
        for theme_idx in range(2):
            if theme_idx == 1:
                toggles = p.locator("[data-action=toggle-theme]")
                clicked = False
                for idx in range(toggles.count()):
                    cand = toggles.nth(idx)
                    if cand.is_visible():
                        cand.click()
                        clicked = True
                        break
                assert clicked, "No visible [data-action=toggle-theme] button found"
                p.wait_for_timeout(300)

            for mode in modes:
                loc = mouse_click_locator(p, f".footer-unified-row [data-mode={mode}]")
                assert loc.get_attribute("aria-pressed") == "true", f"theme {theme_idx} {mode} aria-pressed != true"
                p.wait_for_timeout(500)
                lens_box = p.locator(".lg-lens").first.bounding_box()
                btn_box = loc.bounding_box()
                assert lens_box and btn_box, f"Missing box for theme {theme_idx} {mode}"
                dx = abs((lens_box["x"] + lens_box["width"] / 2) - (btn_box["x"] + btn_box["width"] / 2))
                dy = abs((lens_box["y"] + lens_box["height"] / 2) - (btn_box["y"] + btn_box["height"] / 2))
                print(f"[glass] theme={theme_idx} mode={mode} dx={dx:.2f}px dy={dy:.2f}px")
                assert dx <= 1.0 and dy <= 1.0, f"Misaligned theme={theme_idx} mode={mode}: dx={dx:.2f}, dy={dy:.2f}"

        check_errors("glass")
    finally:
        browser.close()


def main():
    parser = argparse.ArgumentParser(description="CremaFlow 1.5.18 Playwright release test driver")
    parser.add_argument("--prior", action="store_true", help="Load dist/cremaflow-1.5.15.zip")
    parser.add_argument("--cold", action="store_true", help="Run cold AudioContext & click timing check")
    parser.add_argument("--all", action="store_true", help="Run all inherited release1515 suites")
    parser.add_argument("--screens", action="store_true", help="Run gallery screenshots for v1.5.18")
    parser.add_argument("--realtime", action="store_true", help="Run realtime suite")
    parser.add_argument("--glass", action="store_true", help="Run liquid-glass lens & alignment check")
    args = parser.parse_args()

    if not any((args.cold, args.all, args.screens, args.realtime, args.glass)):
        args.cold = True

    zip_name = "cremaflow-1.5.15.zip" if args.prior else "cremaflow-1.5.18.zip"
    prev.base.archive = zipfile.ZipFile(ROOT / "dist" / zip_name, "r")
    try:
        with sync_playwright() as pw:
            if args.cold:
                run_cold(pw)
            if args.all:
                run_all(pw)
            if args.realtime:
                run_realtime(pw)
            if args.screens:
                run_screens(pw, prior=args.prior)
            if args.glass:
                run_glass(pw)
    finally:
        prev.base.archive.close()


if __name__ == "__main__":
    main()
