"""Exercise the installed 1.5.15 ZIP in an isolated Chrome context.
Run --prior to reproduce the wrapping bug on 1.5.14, --all for both regression suites,
--realtime for the 101 second shot and --screens to update the public gallery.
"""
import sys
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright
import release1514 as suite
from release1514 import base

ROOT = Path(__file__).resolve().parents[1]
ZIP = ROOT/'dist/cremaflow-1.5.15.zip'


def sample(b,w=1024,h=600):
    p=base.open_skin(b)
    p.set_viewport_size(dict(width=w,height=h))
    p.evaluate("""()=>{let {bridge:b,ui,render}=cfQA;ui.theme='naked';ui.chimeEnabled=false;b.selectProfile('best_practice_v3');render()}""")
    p.wait_for_timeout(180)
    return p
probe="""()=>{
const svg=document.querySelector('#plan-curve-svg'),r=svg.getBoundingClientRect(),bad=[];
const labels=[...svg.nextElementSibling.querySelectorAll('span')].filter(x=>x.offsetWidth);
for(const [i,a] of labels.entries())for(const b of labels.slice(i+1)){
 const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
 if(x.right+2>y.left&&x.left<y.right+2&&x.top<y.bottom&&y.top<x.bottom)bad.push([a.textContent,b.textContent])
}
const right=document.querySelector('.ready-col-v13');
return {duration:svg.dataset.totalDur,bad,height:r.height,overflow:right.scrollHeight-right.clientHeight}
}"""
def regression(b):
    p=sample(b)
    a=p.evaluate(probe)
    print(a,flush=True)
    assert a['duration']=='101' and not a['bad'] and a['height']>=165 and a['overflow']<=1,a
    p.close()

def drag(b):
    p=sample(b,1280,800)
    p.locator('[data-action=toggle-curve-edit]').tap()
    handle=p.locator('[data-drag-step]').first.bounding_box()
    x,y=handle['x']+handle['width']/2,handle['y']+handle['height']/2
    p.mouse.move(x,y);p.mouse.down();p.mouse.move(x,y+44,steps=6)
    count=p.locator('.plan-curve-host .plan-curve-labels').count()
    print('labels during drag',count,flush=True)
    p.mouse.up()
    assert count==1,count
    assert p.locator('[data-action=curve-undo]').is_enabled()
    p.locator('[data-action=curve-undo]').tap()
    assert not p.locator('[data-action=curve-undo]').is_enabled()
    p.close()

matrix="""([lang,theme])=>{
const {ui:u,bridge:b,render}=cfQA,d=document,$=sel=>d.querySelector(sel),bad=[],S=b.state;
Object.assign(u,{theme,lang,quickPanelOpen:false,page:'ready',recapShot:null,extractScrub:null});
const check=(ok,...s)=>{if(!ok)bad.push(s)};
let n=0;
const box=e=>e.getBoundingClientRect();
function layout(tag){
 n++;
 check(d.body.scrollWidth<=innerWidth+1,tag,'width');
 for(const el of d.querySelectorAll('.footer-unified-row button,.step-btn,.phase15,.legend14 button,.cf-step,.preset-cards-grid button,.settings-nav-item,.topbar-v13 button,.subbar-v13 button')){
  if(!el.offsetWidth||el.closest('.quick-panel'))continue;
  const r=box(el),x=r.left+r.width/2,y=r.top+r.height/2;
  if(el.matches('.phase15')&&(x>box(el.parentNode).right||x<box(el.parentNode).left))continue;
  if(el.closest('.subbar-v13,.topbar-v13') && el.closest('[hidden]'))continue;
  if(!u.quickPanelOpen&&!el.disabled&&r.width>1&&r.height>1)
      check(el.contains(d.elementFromPoint(x,y)),tag,'hit',el.dataset.action||el.className,Math.round(x),Math.round(y));
 }
 for(const e of d.querySelectorAll('.ready-col-v13,.live15 .extract-col-v13,.steam-col-v13,.param-strip,.live15 .legend14,.plan-curve-head,.stage-body-v13,.settings-section:not([hidden]),.quick-panel,.history-mid-v13,.history-scrub-head,.tele-val,.tele-label,.profile-list,.footer-unified-row')){
  if(!e.clientWidth)continue;
  check(e.scrollWidth<=e.clientWidth+2,tag,'wide',e.className,e.scrollWidth-e.clientWidth);
  if(e.matches('.ready-col-v13,.live15 .extract-col-v13,.stage-body-v13'))check(e.scrollHeight<=e.clientHeight+2,tag,'tall',e.className,e.scrollHeight-e.clientHeight);
 }
 if($('.footer-unified-row'))check(box($('.footer-unified-row')).bottom<=innerHeight+1,tag,'dock');
}
render();layout('ready');
const a=PROBE;check(a.height>=96&&!a.bad.length,'axis',a);
for (const [page,sub] of [['profiles','all'],['history','espresso'],['history','steam'],['history','insights'],...['appearance','devices','machine','schedule','about'].map(t=>['settings',t]),...['common','devices','more'].map(t=>['ready',t]),['steam','steam'],['steam','water']]){
 u.page=page;u.quickPanelOpen=page==='ready';if(u.quickPanelOpen)u.quickPanelTab=sub;
 if(page==='history')u.historyMode=sub;
 if(page==='settings')u.settingsTab=sub;
 if(page==='steam')u.steamTab=sub;
 render();layout(page+'-'+sub);
 if(page==='settings')check(!!$('.settings-section:not([hidden])'),'settings',sub);
 if(page==='ready')check(!!$('.quick-panel'),'quick',sub);
}
u.page='ready';u.quickPanelOpen=false;render();
const orig=window.setInterval;let tick;
window.setInterval=(f,m,...args)=>m===100?(tick=f,-42):orig(f,m,...args);
try{
 b.startEspresso();tick();layout('brew');
 const button=$('[data-detail15]');check(!!button,'missing all');button.click();tick();layout('brew-all');
 check($('.tele-strip-6').offsetHeight>0&&S.machineState==='espresso'&&S.live.elapsed===.2,'toggle data');
 check($('#extract-chart').clientHeight>=80,'all-height',$('#extract-chart').clientHeight);
 $('[data-detail15]').click();tick();check(S.live.elapsed===.3,'reset data');b.stopMachine();
 for(const k of ['steam','water']){
 u.page='steam';u.steamTab=k;render();if(k==='steam')b.startSteam();else b.startHotWater();tick();
 layout(k+'-live');check(!!$('[data-action=stop]'),k,'stop');b.stopMachine();
 }
}finally{window.setInterval=orig}
return [n,bad];
}""".replace('PROBE','('+probe+')()')
def pages(b):
    p=sample(b)
    total=0
    errors=[]
    from collections import Counter
    for w,h in suite.SIZES:
        p.set_viewport_size(dict(width=w,height=h))
        p.wait_for_timeout(150)
        for lang in ['zh','zh-TW','en']:
            for theme in ['naked','crema']:
                n,bad=p.evaluate(matrix,[lang,theme])
                total+=n
                errors.extend([(w,lang,*s) for s in bad])
        print(w,total,len(errors),flush=True)
    print('examples',errors[:9],Counter(tuple(v[2:5]) for v in errors if len(v)>=5 and isinstance(v[4],str)).most_common(35),flush=True)
    p.close()
    assert not errors
def plans(b):
    p=sample(b)
    total=0;bad=[]
    for width,height,lang,theme in [(854,480,'zh','naked'),(800,500,'en','crema'),(1024,600,'zh-TW','naked'),(1280,800,'en','crema')]:
        p.set_viewport_size(dict(width=width,height=height))
        result=p.evaluate("""([lang,theme])=>{
          const {ui,bridge:b,render}=cfQA,bad=[];let total=0;
          Object.assign(ui,{lang,theme,page:'ready'});
          for(const profile of b.profiles){
            b.selectProfile(profile.id);render();
            const a=PROBE,eq=(ok,...s)=>{if(!ok)bad.push([profile.id,...s])};
            eq(!a.bad.length&&!a.overflow,'axes',a);
            const d=document,$=s=>d.querySelector(s),grid=$('.stage-timeline-v14');
            eq(grid.children.length===profile.steps.length,'count');
            eq(document.querySelectorAll('.plan-curve-host .plan-curve-labels').length===1,'layer');
            eq(!/NaN|Infinity/.test($('#plan-curve-svg').innerHTML),'numeric');
            eq(Math.abs(a.duration-profile.steps.reduce((a,v)=>a+v.duration,0))<.001,'duration');
            if(grid.scrollWidth>grid.clientWidth+1)eq(!!$('.cf-stage-pager'),'pagination');
            for(const el of grid.children){
              const mid=el.querySelector('.scard-mid');
              eq(mid.scrollWidth<=mid.clientWidth+2,'stageWidth',mid.innerText,mid.scrollWidth-mid.clientWidth);
              total++;
            }
            const rect=e=>e.getBoundingClientRect();
            for(const e of d.querySelectorAll('.ready-col-v13 .param-cell')){
              const [l,r]=e.querySelectorAll('.step-btn'),val=rect(e.querySelector('.param-value'));
              const range=new Range();range.selectNodeContents(e.querySelector('.param-value'));
              const x=rect(range);
              eq(x.left>=rect(l).right-1 && x.right<=rect(r).left+1,'value',e.innerText);
            }
            for(const el of d.querySelectorAll('.plan-axis-y,.plan-axis-x')){
              const r=rect(el),col=rect($('.ready-col-v13'));
              eq(r.left>col.left&&r.right<col.right,'tick',el.textContent,r.right-col.right);
            }
          }
          return [total,bad]
        }""".replace('PROBE','('+probe+')()'),[lang,theme])
        print(width,lang,result[0],len(result[1]),result[1][:4],flush=True)
        bad+=result[1];total+=result[0]
    p.close()
    assert not bad and total==586*4,total


def journey(b):
    for w,h,lang in [(1024,600,'zh'),(854,480,'en')]:
        p=sample(b,w,h)
        p.evaluate("l=>{cfQA.ui.lang=l;cfQA.render()}",lang)
        def tap(sel):p.locator(sel+':visible').first.tap()
        def hit(act):tap('[data-action='+act+']')
        tap('.subbar-bean')
        tap('[data-beans=add]')
        p.locator('#batch-form [name=name]').fill('Demo roast')
        p.locator('#batch-form [name=total]').fill('350')
        tap('button[form=batch-form]')
        tap('[data-beans=pick]')
        p.wait_for_function("document.querySelector('.subbar-bean')?.textContent.includes('Demo roast')")
        print(w,'bean OK',flush=True)
        tap('[data-cf-page="1"]')
        p.wait_for_timeout(380)
        tap('.phase15[data-stage-idx="6"]')
        assert p.locator('[aria-current=true].pe-step-card [data-pe-step="6"]').count()>=1
        hit('pe-close')
        hit('profile-detail')
        assert p.locator('.cf-detail-plot svg').is_visible()
        hit('profile-detail-close')
        tap('.phase15[data-stage-idx="0"]')
        p.locator('[data-pe-meta=title]').fill('QA local curve')
        step=p.locator('[data-pe-step="0"][data-pe-field=seconds]')
        step.fill('5.5')
        step.blur()
        hit('pe-save')
        p.wait_for_selector('[data-action=select-profile]')
        el=p.locator('[data-action=select-profile]').filter(has_text='QA local curve')
        el.first.tap()
        assert p.locator('#plan-curve-svg').get_attribute('data-total-dur')=='101.5'
        print(w,'edit saved copy OK',flush=True)
        hit('start-espresso');p.wait_for_timeout(700)
        hit('toggle-extract-fullscreen');assert p.locator('.extract-fullscreen').is_visible()
        tap('.extract-fs-close')
        tap('[data-detail15]');p.wait_for_timeout(360)
        assert p.locator('.tele-strip-6').is_visible()
        for k in ['toggle-resistance','toggle-ghost']:
            hit(k);assert p.locator('.tele-strip-6').is_visible()
            hit(k)
        tap('[data-detail15]')
        assert not p.locator('.tele-strip-6').is_visible()
        hit('stop');hit('shot-analysis')
        assert p.locator('#shot-analysis-details').is_visible()
        hit('start-espresso')
        assert not p.locator('.shot-report').count()
        p.wait_for_timeout(600);hit('stop')
        print(w,'fullscreen, traces, stop, restart OK',flush=True)
        p.close()

def stationary(b):
    p=sample(b)
    p.locator('[data-action=start-espresso]').tap()
    x=p.locator('[data-detail15]').bounding_box()
    p.locator('[data-detail15]').tap()
    y=p.locator('[data-detail15]').bounding_box()
    print('switch',x,y,flush=True)
    p.close()
    assert abs(x['y']-y['y'])<=5 and abs(x['x']-y['x'])<=5
def realtime(b):
    import time
    p=sample(b,1024,600)
    start=time.monotonic()
    p.locator('[data-action=start-espresso]').tap()
    stages=set()
    last=0
    while time.monotonic()-start<120:
        value=p.evaluate("""()=>{
          const {bridge:b,ui}=cfQA,s=b.state,l=s.live,done=!!ui.recapShot;
          return [l.elapsed,s.stageIndex,done,s.samples.length,s.profileId,done?ui.recapShot.yield:l.weight,
          !!document.querySelector('[data-action=stop]'),!!document.querySelector('.review14')]
        }""")
        t,stage,done,count,name,mass,stop,final=value
        if done:
            print('wall',round(time.monotonic()-start,2),value,sorted(stages),flush=True)
            assert final and name=='best_practice_v3' and count==1011 and abs(mass-36)<.1
            break
        assert t>=last and stop,value
        if stage not in stages:
            stages.add(stage)
            print('stage',stage,t,flush=True)
        last=t
        p.wait_for_timeout(490)
    else: raise AssertionError('no completed shot')
    p.close()



def full(b):
    at=" button('stop').click();await Promise.resolve();"
    assert base.HOME.count(at)==1
    base.HOME=base.HOME.replace(at,"""
 const btn=()=>d.querySelector('[data-detail15]'),active=()=>d.querySelector('.stage-timeline-v14 .is-active');
 const inputs=[...d.querySelectorAll('.phase15')];
 ok(inputs.length===profile.steps.length && +active()?.dataset.stageIdx===expected[mid].stage,'stage',id);
 for(const k of ['flow','pressure','weight']){
   const value=d.getElementById('now-'+k)?.textContent;
   ok(value===expected[mid][k].toFixed(1),'meter',id,[k,value,expected[mid][k]]);
 }
 const countBefore=s.samples.length,elapsedBefore=s.live.elapsed;
 btn().click();
 ok(d.querySelector('.tele-strip-6').offsetHeight>0&&q.chart.lastDrawArgs.samples.length===countBefore,'liveAll',id);
 for(const key of ['toggle-resistance','toggle-ghost']){
   const prop=key==='toggle-resistance'?'showResistance':'showGhost',initial=q.ui[prop];
   for(let loop=0;loop<2;loop++){
     d.querySelector('[data-action='+key+']').click();
     ok(q.chart.lastDrawArgs[prop]===(loop?initial:!initial),prop,id);
   }
 }
 btn().click();
 ok(btn().getAttribute('aria-pressed')==='false'&&s.live.elapsed===elapsedBefore&&s.samples.length===countBefore,'liveMain',id);
 """+at)
    suite.full(b)


def gallery(browser):
    out=ROOT/'docs/images/v1.5.15'
    out.mkdir(parents=True,exist_ok=True)
    for name,scene,dark in [('brew','espresso',False),('night','espresso',True),
                            ('steam','steam',True),('water','water',False)]:
        p=base.open_skin(browser,False)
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


def names(b):
    p=sample(b,854,480)
    p.evaluate("cfQA.ui.lang='en';cfQA.render()")
    test="""()=>{
      const el=document.querySelector('.plan-profile-name,.cup-profile-name,.topbar-profile-name'),box=el.getBoundingClientRect();
      const range=new Range();range.selectNodeContents(el);
      const lines=new Set([...range.getClientRects()].map(r=>Math.round(r.y))).size;
      return [el.textContent,lines,!!el.closest('.plan-curve-head'),box.right,document.querySelector('.plan-curve-legend').getBoundingClientRect().left]
    }"""
    start=p.evaluate(test)
    print('Adaptive v3',start,flush=True)
    assert start[:3]==['Adaptive v3',1,True] and start[3]<=start[4],start
    for theme in ['naked','crema']:
        paint=p.evaluate("""theme=>{
          cfQA.ui.theme=theme;cfQA.render();
          const css=getComputedStyle(document.querySelector('.cf-info'));
          return [css.backgroundColor,css.borderTopWidth,css.color];
        }""",theme)
        print('profile paint',theme,paint,flush=True)
        assert paint[:2]==['rgba(0, 0, 0, 0)','0px'],paint
    for w,h,lang in [(854,480,'en'),(800,500,'zh-TW'),(1024,600,'zh'),(1280,800,'en')]:
        p.set_viewport_size(dict(width=w,height=h))
        row=p.evaluate("""lang=>{
          const {bridge:b,ui,render}=cfQA,errors=[];ui.lang=lang;
          const $=s=>document.querySelector(s);
          for(const pr of b.profiles){
            b.selectProfile(pr.id);render();
            const info=TEST,el=$('.cf-info'),r=el.getBoundingClientRect(),v=$('.visual-col');
            if(info[1]!==1||!info[2]||info[3]>info[4]||$('.cup-profile')||el.dataset.id!==pr.id||
               !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))||
               v.scrollHeight>v.clientHeight+1||v.scrollWidth>v.clientWidth+1||
               $('.visual-hero').clientHeight<142)errors.push([pr.id,info]);
          }
          return [b.profiles.length,errors.length,errors.slice(0,3)];
        }""".replace('TEST','('+test+')()'),lang)
        print('names',w,lang,row,flush=True)
        assert row[:2]==[94,0]
    p.set_viewport_size(dict(width=800,height=500))
    long_name='Espresso<&>'+'A'*110
    copy_id=p.evaluate("""async name=>{
      const b=cfQA.bridge;b.selectProfile('best_practice_v3');
      const copy=await b.saveProfileCopy({...b.getActiveProfile().raw,title:name});
      b.selectProfile(copy.id);cfQA.render();return copy.id
    }""",long_name)
    assert p.locator('.plan-profile-name').evaluate("e=>e.scrollWidth>e.clientWidth && getComputedStyle(e).textOverflow==='ellipsis'")
    p.locator('.cf-info').tap()
    title=p.locator('.confirm-overlay h3')
    assert title.text_content()==long_name and title.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    p.locator('[data-action=profile-detail-close]').tap()
    p.locator('.subbar-v13 [data-page=profiles]').first.tap()
    assert long_name in p.locator('.library-current').text_content()
    p.locator(f'[data-action=select-profile][data-id="{copy_id}"]').tap()
    p.locator('[data-action=start-espresso]').tap()
    p.wait_for_timeout(800)
    assert p.locator('.cup-profile').evaluate("e=>getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)'")
    p.locator('.cup-profile').tap()
    assert p.locator('.cup-profile-full').text_content()==long_name
    assert p.locator('[data-action=stop]').is_visible() and p.locator('.cup-profile-full').is_visible()
    p.locator('[data-action=stop]').tap()
    assert p.locator('.review14 .cup-profile').is_visible()
    p.locator('.review14 .cup-profile').tap()
    assert long_name in p.locator('.library-current').text_content()
    p.close()

def main():
    prior='--prior' in sys.argv
    with ZipFile(suite.ZIP if prior else ZIP) as archive,sync_playwright() as pw:
        base.archive=archive
        b=pw.chromium.launch(channel='chrome')
        try:
            if '--screens' in sys.argv:gallery(b)
            elif '--realtime' in sys.argv:realtime(b)
            elif '--pages' in sys.argv:pages(b)
            else:
                names(b)
                if '--all' in sys.argv:
                    regression(b);drag(b);stationary(b);journey(b);plans(b);pages(b);full(b)
            assert not base.errors,base.errors[:5]
        finally:b.close()
if __name__=='__main__':main()
