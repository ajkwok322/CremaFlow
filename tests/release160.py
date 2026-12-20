"""CremaFlow 1.6.0 Playwright release test driver."""
import argparse
import io
import sys
import zipfile
from pathlib import Path
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import release1518 as old

PROBE = """const orig=CanvasRenderingContext2D.prototype.fillText;
CanvasRenderingContext2D.prototype.fillText=function(t,x,y,...rest){
 if(this.canvas.id==='scene-canvas'&&x===363){
  const c=this.canvas,r=c.getBoundingClientRect(),m=this.getTransform();
  window.axis=r.x+(201*m.a+m.e)*r.width/c.width;
 }
 return orig.call(this,t,x,y,...rest);
};"""

LAYOUT_CASES = [
    (1280, 800, "crema", "zh"),
    (1024, 600, "naked", "en"),
    (854, 480, "naked", "en"),
    (854, 480, "crema", "zh-TW"),
]


def inspect_layout(browser, w, h, style, lang):
    base = old.prev.base
    p = base.open_skin(browser, True, init=PROBE)
    try:
        p.set_viewport_size({"width": w, "height": h})
        p.evaluate(
            """([style, lang]) => {
              if (window.cfQA && cfQA.ui) {
                cfQA.ui.theme = style;
                cfQA.ui.lang = lang;
                cfQA.render();
                if (document.documentElement.dataset.theme !== style) {
                  throw new Error(`Theme mismatch: expected ${style}, got ${document.documentElement.dataset.theme}`);
                }
              }
            }""",
            [style, lang],
        )
        p.wait_for_timeout(150)

        def hit(sel):
            p.locator(sel + ":visible").first.click()

        hit("[data-action=start-espresso]")
        p.wait_for_timeout(420)
        hit("[data-action=toggle-extract-fullscreen]")
        p.wait_for_selector(".extract-fullscreen")
        p.wait_for_timeout(450)

        delta, bottom, exit_h, stop_h = p.evaluate(
            """() => {
              const axis = typeof window.axis === 'number' ? window.axis : NaN;
              const delta = Math.round(axis - innerWidth / 2);
              const mt = document.querySelector('#m-time');
              const bottom = !!mt && mt.getBoundingClientRect().top > innerHeight * 0.67;
              const vis = sel => [...document.querySelectorAll(sel)].find(e => {
                const r = e.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
              });
              const ex = (() => {
                const exit = vis('.extract-fullscreen .bottom-dock .pill-btn');
                const close = vis('.extract-fs-close');
                if (!exit || !close) return null;
                return exit.getBoundingClientRect().height <= close.getBoundingClientRect().height ? exit : close;
              })();
              const st = vis('.extract-fullscreen [data-action=stop]');
              return [
                delta,
                bottom,
                ex ? ex.getBoundingClientRect().height : 0,
                st ? st.getBoundingClientRect().height : 0,
              ];
            }"""
        )

        hit(".extract-fs-close")
        hit("[data-action=stop]")
        p.wait_for_timeout(300)
        p.evaluate("()=>{cfQA.ui.page='ready';cfQA.ui.recapShot=null;cfQA.render()}")
        hit("[data-action=toggle-quick-panel]")
        panel = p.locator(".quick-panel")
        panel.wait_for()
        p.wait_for_timeout(450)

        def shot(color):
            p.evaluate(
                """color => {
                  const e = document.querySelector('.cf-quick-backdrop');
                  if (e) e.style.setProperty('background', color, 'important');
                }""",
                color,
            )
            p.wait_for_timeout(160)
            im = Image.open(io.BytesIO(panel.screenshot())).convert("RGB")
            return im.crop((32, 32, im.width - 32, im.height - 32))

        diff = ImageChops.difference(shot("black"), shot("white"))
        mean = max(ImageStat.Stat(diff).mean)
        print(
            f"layout {w}x{h} {style} {lang}: axis offset px {delta}, "
            f"bottom metrics {bottom}, exit_h {round(exit_h, 1)}, "
            f"stop_h {round(stop_h, 1)}, panel RGB change {round(mean, 3)}",
            flush=True,
        )
        ok = (
            abs(delta) <= 12
            and bottom
            and exit_h >= 44
            and stop_h >= 44
            and mean < 1
            and not base.errors
        )
        assert ok, (
            f"layout failed ({w}x{h} {style} {lang}): delta={delta}, "
            f"bottom={bottom}, exit_h={exit_h}, stop_h={stop_h}, mean={mean}"
        )
    finally:
        p.close()


def run_layout(pw):
    browser = old.launch_browser(pw)
    try:
        old.prev.base.errors.clear()
        for w, h, style, lang in LAYOUT_CASES:
            inspect_layout(browser, w, h, style, lang)
        old.check_errors("layout")
    finally:
        browser.close()


def gallery(browser):
    out = ROOT / "docs/images/v1.6.0"
    out.mkdir(parents=True, exist_ok=True)
    for name, scene, dark in [
        ("brew", "espresso", False),
        ("night", "espresso", True),
        ("steam", "steam", True),
        ("water", "water", False),
    ]:
        p = old.prev.base.open_skin(browser, False)
        p.wait_for_timeout(250)

        def act(key):
            p.locator('[data-action="' + key + '"]:visible').first.tap()

        if dark:
            act("toggle-theme")
        if name == "brew":
            act("toggle-quick-panel")
            p.locator(".quick-panel").wait_for()
            p.wait_for_timeout(450)
            p.mouse.move(2, 2)
            p.screenshot(path=out / "quick.png", animations="disabled")
            print("gallery", "quick")
            p.locator(".qp-close-btn:visible").first.tap()
            p.wait_for_timeout(300)
        if name == "night":
            p.locator(".subbar-v13 [data-page=profiles]:visible").first.tap()
            p.locator("[data-action=select-profile][data-id=best_practice_v3]").tap()
            p.wait_for_selector(".plan-profile-name")
            p.wait_for_timeout(450)
            p.screenshot(path=out / "ready.png", animations="disabled")
        if scene != "espresso":
            p.locator('.footer-unified-row [data-mode="' + scene + '"]').first.tap()
        p.evaluate(
            """()=>{
          const orig=window.setInterval;
          window.setInterval=(cb,ms,...rest)=>ms===100?(window.tickOnce=cb,-9):orig(cb,ms,...rest);
        }"""
        )
        act("hotwater-go" if scene == "water" else "start-" + scene)
        p.wait_for_function('typeof tickOnce==="function"')
        p.evaluate(
            "n=>{for(let i=0;i<n;i++) tickOnce()}",
            460 if dark and scene == "espresso" else dict(espresso=392, steam=117, water=34)[scene],
        )
        p.wait_for_timeout(550)

        def save(key):
            if key in ("recap", "curves", "analysis"):
                assert p.locator("#shot-analysis-details").is_visible() == (key == "analysis"), key
                assert p.locator(".review14 .tele-strip-6").is_visible() == (key == "curves"), key
                assert p.locator(".visual-hero").is_visible() == (key != "analysis"), key
            p.mouse.move(2, 2)
            p.wait_for_timeout(300)
            p.screenshot(path=out / (key + ".png"), animations="disabled")
            print("gallery", key)

        save(name)
        if name == "brew":
            act("toggle-extract-fullscreen")
            p.wait_for_selector(".extract-fullscreen")
            p.wait_for_timeout(450)
            save("fullscreen")
            p.locator(".extract-fs-close:visible").first.tap()
            p.wait_for_timeout(300)
        if scene == "espresso":
            p.evaluate(
                """()=>{for(let i=0;i<1200&&!document.querySelector('[data-action=shot-analysis]');i++)tickOnce()}"""
            )
            if not dark:
                save("recap")
                act("traces14")
                save("curves")
                act("traces14")
            if dark:
                p.locator("[data-page=history]:visible").first.tap()
            act("shot-analysis")
            p.locator("[data-jump=drop]").tap()
            assert p.locator("#shot-analysis-details").is_visible()
            save("history" if dark else "analysis")
        p.close()


def run_screens(pw, prior=False):
    if prior:
        raise SystemExit("Refusing to write screenshots with --prior")
    browser = old.launch_browser(pw)
    try:
        old.prev.base.errors.clear()
        gallery(browser)
        old.check_errors("screens")
    finally:
        browser.close()


def main():
    parser = argparse.ArgumentParser(description="CremaFlow 1.6.0 Playwright release test driver")
    parser.add_argument("--prior", action="store_true", help="Load dist/cremaflow-1.5.18.zip")
    parser.add_argument("--cold", action="store_true", help="Run cold AudioContext & click timing check")
    parser.add_argument("--all", action="store_true", help="Run all inherited suites")
    parser.add_argument("--screens", action="store_true", help="Run gallery screenshots for v1.6.0")
    parser.add_argument("--realtime", action="store_true", help="Run realtime suite")
    parser.add_argument("--glass", action="store_true", help="Run liquid-glass lens & alignment check")
    parser.add_argument("--layout", action="store_true", help="Run fullscreen layout & panel opacity check")
    args = parser.parse_args()

    if not any((args.cold, args.all, args.screens, args.realtime, args.glass, args.layout)):
        args.layout = True

    zip_name = "cremaflow-1.5.18.zip" if args.prior else "cremaflow-1.6.0.zip"
    old.prev.base.archive = zipfile.ZipFile(ROOT / "dist" / zip_name, "r")
    try:
        with sync_playwright() as pw:
            if args.cold:
                old.run_cold(pw)
            if args.all:
                old.run_all(pw)
            if args.realtime:
                old.run_realtime(pw)
            if args.screens:
                run_screens(pw, prior=args.prior)
            if args.glass:
                old.run_glass(pw)
            if args.layout:
                run_layout(pw)
    finally:
        old.prev.base.archive.close()


if __name__ == "__main__":
    main()
