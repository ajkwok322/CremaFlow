"""Run python3 -B tests/release1514.py after npm run build.
--prior reproduces the failing layout on 1.5.13. --screens also updates the gallery.
Only the test browser receives an observation hook, never the shipped ZIP or screenshots.
"""
from pathlib import Path
from collections import Counter
from zipfile import ZipFile
from playwright.sync_api import sync_playwright
import sys
import release1513 as base

ROOT=Path(__file__).resolve().parents[1]
ZIP=ROOT/'dist/cremaflow-1.5.14.zip'
SIZES=[(854,480),(800,500),(960,561),(1024,600),(1024,640),(1280,800),(1366,768),(1920,1080)]

def completed(browser,w,h):
    p=base.open_skin(browser)
    p.set_viewport_size(dict(width=w,height=h))
    p.locator('[data-action=toggle-theme]:visible').first.tap()
    p.evaluate("""()=>{const orig=window.setInterval;window.setInterval=(cb,ms,...rest)=>
        ms===100?(window.stepShot=cb,-9):orig(cb,ms,...rest)}""")
    p.locator('[data-action=start-espresso]:visible').first.tap()
    p.wait_for_function("typeof stepShot==='function'")
    p.evaluate("""()=>{for(let i=0;i<1200&&!document.querySelector('.shot-report');i++)stepShot()}""")
    p.wait_for_selector('.shot-report')
    p.wait_for_timeout(200)
    return p

def review(page):
    return page.evaluate("""()=>{
      const $=s=>document.querySelector(s), col=$('.extract-col-v13'), chart=$('#extract-chart');
      const pos=e=>e.getBoundingClientRect();
      return {left:!!$('.visual-col .shot-report'),height:Math.round(pos(chart).height),
        overflow:col.scrollHeight-col.clientHeight,summaryBelow:!!$('.extract-col-v13 .shot-report'),
        stagesVisible:pos($('.stages-section-v13')).bottom<=pos(col).bottom+1};
    }""")
def expect(row):
    print(row,flush=True)
    assert row['left'] and not row['summaryBelow'] and row['stagesVisible'] and row['overflow']<=1 and row['height']>=220,row

def recipes(b):
    for r in (0,1):
        p=f=base.open_skin(b)
        p.set_viewport_size(dict(width=1024 if r else 1280,height=600 if r else 800))
        setup(f)
        counts=Counter()
        js=base.HOME.replace("expand.click();ok(detail.hidden","(page==='extract'?d.querySelector('[data-action=show-cup]'):expand).click();ok(detail.hidden").replace("const active=s.history[0];","""
          const active=s.history[0];
          const plot=d.querySelector('#extract-chart'),box=d.querySelector('.extract-col-v13');
          ok(plot.clientHeight>=210&&box.scrollHeight<=box.clientHeight+1,'largePlot',id,[plot.clientHeight,box.scrollHeight-box.clientHeight]);
          ok(!box.querySelector('.shot-report')&&d.querySelector('.visual-col .tabs14'),'leftTabs',id);
          const bounds=q.chart.bounds;
          for(const fraction of [0,.45,1]){
            const {left,width}=plot.getBoundingClientRect();
            const x=left+bounds.left+fraction*(width-bounds.left-bounds.right);
            plot.dispatchEvent(new w.PointerEvent('pointerdown',{clientX:x}));
            const t=q.chart.lastDrawArgs.maxT*fraction;
            const near=active.samples.reduce((a,b)=>Math.abs(b.t-t)<Math.abs(a.t-t)?b:a);
            ok(Math.abs(q.ui.extractScrub.t-near.t)<.11,'point',id,[near.t,q.ui.extractScrub.t]);
          }
          d.querySelector('[data-action=traces14]').click();
          ok(d.querySelector('.all-traces .tele-strip-6').offsetHeight>0,'all',id);
          d.querySelector('[data-action=traces14]').click();
        """)
        for start in range(0,94,10):
            row=f.evaluate(js,[r,start,10])
            assert not row[-2],row
            counts.update(row[2])
        print('round',r,counts,flush=True)
        for k in ('started','stop','reset','complete'):assert counts[k]==94
        for k in ('analysisStop','largePlot','leftTabs','all','extractdrop','extractpeak','historydrop','historypeak'):
            assert counts[k]==81
        assert counts['service']==13 and counts['point']==243
        p.close()
def full(b):
    for r in (0,1):
        for label,script in [('features',base.FEATURES),('utility',base.UTILITY)]:
            page=base.open_skin(b)
            setup(page)
            row=page.evaluate(script,r)
            print(r,label,row,flush=True)
            assert not row[1],row
            page.close()
    recipes(b)
    layouts(b)
    taps(b)
    edges(b)
layout_probe="""()=>{
 const q=cfQA, bad=[], $=s=>document.querySelector(s),box=e=>e.getBoundingClientRect();
 let count=0,min=9999;
 for(const theme of ['crema','naked'])for(const lang of ['zh','zh-TW','en'])for(const allTraces of [false,true]){
  Object.assign(q.ui,{theme,lang,allTraces,analysisKey:null,extractScrub:null});q.render();
  const chk=(c,k,...meta)=>{if(!c)bad.push([theme,lang,allTraces,k,...meta])};
  const chart=$('#extract-chart'), original=box(chart), summary=$('#visual-summary-box').innerText;
  if(!allTraces)min=Math.min(original.height,min);
  const col=$('.extract-col-v13'), left=$('.visual-col'), tabs=$('.tabs14');
  for(const analysis of [false,true]){
   if(analysis){
     $('[data-action=shot-analysis]').click();
     const d=$('#shot-analysis-details');
     chk(box(d).top>=box(tabs).bottom-1 && d.clientHeight>80,'report position',d.clientHeight);
     chk(d.scrollWidth<=d.clientWidth+1,'report width',d.scrollWidth,d.clientWidth);
     for(const el of d.querySelectorAll('button,p')){
       el.scrollIntoView({block:'nearest'});
       const a=box(d),r=box(el);
       chk(r.height>0&&r.left>=a.left-1&&r.right<=a.right+1&&r.bottom<=a.bottom+1,'clipped',el.innerText);
     }
     d.scrollTop=0;
     $('[data-jump=drop]').click();
     chk(Math.abs(q.ui.extractScrub.t-3.9)<.01,'jump');
     chk($('#visual-summary-box').innerText===summary,'summary moved');
     chk(!$('.visual-hero').offsetHeight,'hidden cup');
   }else chk(box($('.visual-hero')).height>=120,'missing cup');
   const c=box(chart),foot=box($('.footer-unified-row')),st=box($('.stages-section-v13'));
   chk(Math.abs(c.height-original.height)<1&&c.height>=(allTraces?92:155),'plot height',original.height,c.height);
   chk(left.scrollWidth<=left.clientWidth+1&&left.scrollHeight<=left.clientHeight+1,'left overflow',left.scrollHeight-left.clientHeight);
   chk(col.scrollWidth<=col.clientWidth+1&&col.scrollHeight<=col.clientHeight+1,'right overflow',col.scrollWidth-col.clientWidth,col.scrollHeight-col.clientHeight);
   chk(st.bottom<=foot.top+1&&st.height>=40&&st.top>=c.bottom-1,'stages',st.height);
   chk(foot.bottom<=innerHeight+1&&foot.height>30,'dock');
   for(const e of document.querySelectorAll('.legend14,#extract-milestones,.tele-cell,.tabs14,#visual-summary-box,.tele-val,.tele-label')){
      if(e.clientWidth)chk(e.scrollWidth<=e.clientWidth+2,'width '+e.className,e.scrollWidth,e.clientWidth);
   }
   const grid=$('.stage-timeline-v14');
   if(grid.scrollWidth>grid.clientWidth+2)chk(!!$('.cf-stage-pager'),'paging');
   if(analysis){
    $('[data-action=show-cup]').click();
    chk($('.visual-hero').offsetHeight>0&&$('#shot-analysis-details').hidden,'close');
   }
   count++;
  }
 }
 return [count,min,bad.length,bad.slice(0,6)];
}"""

def layouts(b):
    p=f=completed(b,1280,800)
    bad=total=0
    for w,h in SIZES:
        p.set_viewport_size(dict(width=w,height=h))
        p.wait_for_timeout(100)
        count,minimum,n,examples=f.evaluate(layout_probe)
        print(w,h,count,round(minimum,1),n,examples,flush=True)
        total+=count
        bad+=n
    p.close()
    assert total==192 and not bad,bad

def taps(b):
    p=f=completed(b,1024,640)
    def tap(act):f.locator('[data-action="'+act+'"]:visible').first.tap()
    for i in range(5):
        tap('shot-analysis')
        f.locator('[data-jump=peak]').tap()
        assert f.evaluate('cfQA.ui.extractScrub.t')==4
        tap('show-cup')
        tap('traces14')
        for k in ('toggle-ghost','toggle-resistance'):
            key='showGhost' if k=='toggle-ghost' else 'showResistance'
            start=f.evaluate('cfQA.ui.'+key)
            tap(k)
            assert f.evaluate('cfQA.ui.'+key)!=start
            tap(k)
        rect=f.locator('#extract-chart').bounding_box()
        p.mouse.move(rect['x']+rect['width']*.25,rect['y']+70)
        p.mouse.down()
        a=f.evaluate('cfQA.ui.extractScrub.t')
        p.mouse.move(rect['x']+rect['width']*.85,rect['y']+70,steps=8)
        p.mouse.up()
        assert f.evaluate('cfQA.ui.extractScrub.t')>a>0
        tap('reset-extract-scrub')
        assert not f.evaluate('cfQA.ui.extractScrub')
        tap('traces14')
    tap('shot-analysis')
    for taste in ['sour','bitter','thin','balanced']:
        f.locator('[data-taste="'+taste+'"]').tap()
        f.wait_for_function("k=>cfQA.ui.copilotTaste===k",arg=taste)
        assert f.locator('#shot-analysis-details').is_visible()
    tap('v120-pin-ghost')
    f.wait_for_function("cfQA.ui.pinnedGhost?.shotId===cfQA.ui.recapShot?.id")
    tap('show-cup')
    tap('start-espresso')
    p.wait_for_timeout(850)
    tap('stop')
    f.wait_for_selector('.shot-report[data-result=stopped]')
    tap('shot-analysis')
    assert f.locator('#shot-analysis-details').is_visible()
    tap('start-espresso')
    assert f.locator('.review14').count()==0
    p.close()
    print("touch OK",flush=True)

def edges(b):
    probe=base.layout_probe.replace("const summary=inspectText('.shot-context');","const summary=page==='extract'?$('#visual-summary-box').innerText:inspectText('.shot-context');").replace("?'#m-temp':","?'#rv-pressure':")
    p=f=completed(b,1024,640)
    f.evaluate(base.fixture)
    counts=Counter()
    for w,h in SIZES:
        p.set_viewport_size(dict(width=w,height=h))
        p.wait_for_timeout(100)
        row=f.evaluate(probe,[True,w,h])
        if row[1]:print(w,h,row,flush=True)
        counts.update(row[0])
        counts['fail']+=row[1]
    print('80s',counts,flush=True)
    p.close()
    assert not counts['fail']
    for mode in ['steam','water']:
        p=f=completed(b,1024,600)
        f.evaluate("""kind=>{
          const id=kind==='steam'?'latte':'americano';
          cfQA.ui.drinkQueue=[{id,nextKind:kind,zh:id,en:id,nextZh:id,nextEn:id,presetId:id}];
          cfQA.render()
        }""",mode)
        f.locator('[data-action=queue-next-step]').tap()
        assert f.evaluate('cfQA.ui.steamTab')==mode
        assert f.evaluate('cfQA.bridge.state.machineState')=='idle'
        p.close()
    print('queue OK')
    p=f=completed(b,800,500)
    f.evaluate("()=>{cfQA.ui.lang='en';cfQA.render()}")
    for t in [1,12,21,45,2]:
        f.evaluate("""t=>{
          const c=cfQA.chart,b=c.bounds,r=c.canvas.getBoundingClientRect();
          c.canvas.dispatchEvent(new PointerEvent('pointerdown',{clientX:r.left+b.left+(r.width-b.left-b.right)*t/c.lastDrawArgs.maxT}));
        }""",t)
        p.wait_for_timeout(320)
        assert f.evaluate("""()=>{
          const active=document.querySelector('.stage-tl-item.is-active');
          const box=active.getBoundingClientRect(),r=active.parentElement.getBoundingClientRect();
          return Number(active.dataset.stageIdx)===cfQA.ui.extractScrub.stage&&box.left>=r.left-2&&box.right<=r.right+2;
        }"""), t
    p.close()
    print('stage paging OK')

def setup(page):
    page.evaluate("""()=>{
          window.qa=()=>cfQA; window.nodes=[null,{contentWindow:window}];
          window.viewer={inspect:(page,theme)=>{
            const {ui,bridge,render}=cfQA;
            bridge.state.stopped=null;
            Object.assign(ui,{theme,page:page==='quick'?'ready':page==='water'?'steam':page,
              steamTab:page==='water'?'water':'steam',quickPanelOpen:page==='quick',
              profileGroup:'all',recapShot:null,analysisKey:null,extractScrub:null,
              scrubSample:null,historyMode:'espresso'});
            render();
          }};
        }""")

def gallery(browser):
    out=ROOT/'docs/images/v1.5.14'
    out.mkdir(parents=True,exist_ok=True)
    for name,scene,dark in [('brew','espresso',False),('night','espresso',True),
                            ('steam','steam',True),('water','water',False)]:
        p=base.open_skin(browser,False)
        p.wait_for_timeout(250)
        def act(key):
            p.locator('[data-action="'+key+'"]:visible').first.tap()
        if dark:
            act('toggle-theme')
        if scene!='espresso':
            p.locator('.footer-unified-row [data-mode="'+scene+'"]').first.tap()
        # Advance only the simulator interval. The UI and animation use their normal clocks.
        p.evaluate("""()=>{
          const orig=window.setInterval;
          window.setInterval=(cb,ms,...rest)=>ms===100?(window.tickOnce=cb,-9):orig(cb,ms,...rest);
        }""")
        act('hotwater-go' if scene=='water' else 'start-'+scene)
        p.wait_for_function('typeof tickOnce==="function"')
        p.evaluate("n=>{for(let i=0;i<n;i++) tickOnce()}",dict(espresso=392,steam=117,water=34)[scene])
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


if __name__=='__main__':
    prior='--prior' in sys.argv
    with ZipFile(base.ZIP if prior else ZIP) as archive, sync_playwright() as pw:
        base.archive=archive
        browser=pw.chromium.launch(channel='chrome')
        try:
            p=completed(browser,1024,640)
            expect(review(p))
            p.close()
            if not prior:
                if '--screens-only' not in sys.argv:
                    full(browser)
                if '--screens' in sys.argv or '--screens-only' in sys.argv:
                    gallery(browser)
            assert not base.errors,base.errors[:5]
        finally:
            browser.close()
