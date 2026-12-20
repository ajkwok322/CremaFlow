"""Offline ZIP acceptance. Requires Playwright Python and Google Chrome.
Run after npm run build. --screens refreshes the gallery using unmodified modules.
Only the test browser gets the observation hook used for accelerated runs.
"""
from pathlib import Path
from zipfile import ZipFile
from mimetypes import guess_type
from collections import Counter
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ZIP = ROOT/'dist/cremaflow-1.5.13.zip'
ORIGIN = 'http://127.0.0.1:9999/'
errors = []

def open_skin(browser, observe=True, init=None):
    p=browser.new_page(viewport=dict(width=1280,height=800),has_touch=True,
                       device_scale_factor=1 if observe else 2)
    p.set_default_timeout(5000)
    def serve(route):
        url=route.request.url
        name=url.removeprefix(ORIGIN).split('?')[0] or 'index.html'
        if not url.startswith(ORIGIN) or name not in archive.namelist():
            return route.abort()
        data=archive.read(name)
        if observe and name=='js/app.js':
            data+=b'\nwindow.cfQA={bridge,ui,render,get chart(){return extractChart}};'
        route.fulfill(body=data,content_type=guess_type(name)[0])
    p.route('**/*',serve)
    p.route_web_socket('**/*',lambda socket:socket.close())
    p.on('pageerror',lambda e:(errors.append(str(e)),print('error',e)) if len(errors)<5 else None)
    if init:
        p.add_init_script(init)
    p.goto(ORIGIN)
    p.wait_for_selector('.footer-unified-row')
    if observe:
        p.wait_for_function("window.cfQA && !cfQA.bridge.probing")
    return p

def gallery(browser):
    out=ROOT/'docs/images/v1.5.13'
    out.mkdir(parents=True,exist_ok=True)
    for name,scene,dark in [('brew','espresso',False),('night','espresso',True),
                            ('steam','steam',True),('water','water',False)]:
        p=open_skin(browser,False)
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
            p.mouse.move(2,2)
            p.wait_for_timeout(300)
            p.screenshot(path=out/(key+'.png'),animations='disabled')
            print('gallery',key)
        save(name)
        if scene=='espresso':
            p.evaluate("""()=>{for(let i=0;i<1200&&!document.querySelector('[data-action=shot-analysis]');i++)tickOnce()}""")
            if dark:
                p.locator('[data-page=history]:visible').first.tap()
            act('shot-analysis')
            if dark:
                p.locator('[data-jump=drop]').tap()
            assert p.locator('#shot-analysis-details').is_visible()
            save('history' if dark else 'recap')
        p.close()

HOME = """async ([r,from,count])=>{
const th=r?'naked':'crema',q=qa(1),b=q.bridge,w=nodes[1].contentWindow,d=w.document,s=b.state,baseHist=s.history.slice(),counts={},bad=[],diags={};
const ok=(cond,k,id,meta)=>{if(cond)counts[k]=(counts[k]||0)+1;else bad.push([id,k,meta])};
const button=k=>d.querySelector('.footer-unified-row [data-action="'+k+'"]'), view=()=>d.querySelector('.recap-diag-strip')?.dataset.result||d.querySelector('.recap-diag-text strong')?.textContent||'-';
let time=0;
for(const profile of b.profiles.slice(from,from+count)){
 const id=profile.id, orig=w.setInterval, state=b.onState, svc=['calibrate','cleaning','manual'].includes(profile.raw?.beverage_type)||id==='Steam_only';
 let step=null;
 try{
 viewer.inspect('profiles',th,'new');
 const getBtn=()=>[...d.querySelectorAll('[data-action=select-profile]')].find(e=>e.dataset.id===id);
 getBtn().click();await Promise.resolve();
 const expected=s.ghostSamples.slice(), end=expected.at(-1),mid=Math.max(5,Math.floor((expected.length-1)*(r?.69:.37)));
 w.setInterval=(cb,ms,...args)=>ms===100?(step=cb,-5):orig(cb,ms,...args);
 const start=async()=>{step=null;button('start-espresso').click();await Promise.resolve();if(!step||!button('stop')||s.machineState!=='espresso'||s.profileId!==id)throw Error('start '+s.machineState+' '+s.profileId+' '+q.ui.page)};
 await start();ok(s.live.elapsed===0&&s.live.weight===0&&s.samples.length===1,'started',id);
 b.onState=null;
 for(let k=1;k<mid;k++)step();
 b.onState=state; step();
 ok(Math.abs(s.live.elapsed-expected[mid].t)<.01&&button('stop')?.disabled===false,'mid',id);
 button('stop').click();await Promise.resolve();
 ok(b.simTimer===null&&s.machineState==='idle'&&button('start-espresso')&&!s.live.flow,'stop',id,[s.machineState,s.live.flow,b.simTimer]);
 ok(svc?s.history.length===baseHist.length:s.history.length===baseHist.length+1&&s.history[0].interrupted&&s.history[0].duration===expected[mid].t,'partial',id,[s.history.length,svc]);
 if(!svc){ok(view()==='stopped','analysisStop',id,view());const k='stop_'+view().split(' · ')[0];diags[k]=(diags[k]||0)+1}
 await start();ok(s.stopped==null&&s.live.elapsed===0&&s.live.weight===0&&s.samples.length===1&&!q.ui.recapShot,'reset',id,[s.stopped?.kind,s.live.elapsed,s.live.weight,s.samples.length,!!q.ui.recapShot]);
 b.onState=null;
 let invalid=0;
 for(let k=1;k<expected.length-1;k++){step();time++;const a=s.live,g=expected[k];if(!Number.isFinite(a.weight)||a.elapsed!==g.t||Math.abs(a.weight-g.weight)>.00001||a.pressure!==g.pressure||a.flow!==g.flow||a.temp!==g.temp)invalid++}
 b.onState=state;step();time++;await Promise.resolve();
 ok(!invalid&&s.machineState==='idle'&&!b.simTimer&&s.samples.length===expected.length&&s.live.elapsed===end.t&&Math.abs(s.live.weight-end.weight)<.01,'complete',id,[invalid,s.machineState,s.samples.length,expected.length,s.live.weight,end.weight]);
 ok(svc?s.history.length===baseHist.length:s.history.length===baseHist.length+2&&!s.history[0].interrupted&&s.history[0].profileId===id&&s.history[0].duration===end.t&&Math.abs(s.history[0].yield-end.weight)<.06,svc?'service':'drink',id,[s.history.length,s.history[0]?.duration,end.t]);
 if(!svc){
   const verdict=Number(profile.raw.target_weight)>0?'target':'simulation';
   ok(view()===verdict,'analysisEnd',id,view());
   const k='end_'+view().split(' · ')[0];diags[k]=(diags[k]||0)+1;
   const report=d.querySelector('[data-action=shot-analysis]');
   if(!report)continue;
   const active=s.history[0];
   const drop=active.samples.find(v=>v.weight>=.045||v.cupFlow>=.115);
   const peak=active.samples.reduce((p,v)=>v.pressure>p.pressure?v:p);
   for(const page of ['extract','history']){
     if(page==='history'){
       d.querySelector('[data-page=history]').click();
       await Promise.resolve();
     }
     const expand=d.querySelector('[data-action=shot-analysis]');
     ok(view()===verdict,page+'Verdict',id,view());
     expand.click();
     const detail=d.querySelector('#shot-analysis-details');
     ok(!detail.hidden&&detail.offsetHeight>0&&expand.getAttribute('aria-expanded')==='true',page+'Open',id);
     for(const [key,expected] of [['drop',drop],['peak',peak]]){
       if(key==='peak'&&peak.pressure<=0)continue;
       detail.querySelector('[data-jump='+key+']').click();
       const got=page==='extract'?q.ui.extractScrub:q.ui.scrubSample;
       ok(got?.t===expected?.t&&got.weight===expected.weight&&got.pressure===expected.pressure,
         page+key,id,[got?.t,expected?.t]);
     }
     expand.click();ok(detail.hidden,page+'Close',id);
   }
 }
 }catch(e){bad.push([id,e.message])}
 finally{b.onState=state;w.setInterval=orig;b.stopSimulation();s.history.splice(0,s.history.length,...baseHist)}
}
return [r,from,counts,time,diags,bad.length,bad.slice(0,3)]}"""
UTILITY = """async r=>{
 const q=qa(1),w=nodes[1].contentWindow,d=w.document,b=q.bridge,s=b.state;
 const th=r?'naked':'crema',bad=[],counts={},onState=b.onState,orig=w.setInterval;
 const check=(k,c,detail)=>c?counts[k]=(counts[k]||0)+1:bad.push([k,detail]);
 const one=k=>d.querySelector('[data-action="'+k+'"]');
 let step;
 try{
 w.setInterval=(cb,ms,...args)=>ms===100?(step=cb,-5):orig(cb,ms,...args);
 for(const mode of ['steam','water','flush']){
   viewer.inspect(mode==='flush'?'ready':mode,th,'new');
   const kind=mode==='water'?'hotwater':mode,act=mode==='water'?'hotwater-go':mode==='steam'?'start-steam':'flush';
   const param=mode==='water'?'waterDispensed':'steamElapsed',count=s.history.length;
   const options=mode==='flush'?[3,5,7]:[...d.querySelectorAll('[data-action="apply-'+mode+'-preset"]')].map(e=>e.dataset.preset);
   check('presets',options.length>=3,[mode,options]);
   for(const pick of options){
     if(mode==='flush'){
        viewer.inspect('quick',th,'new');
        const ctrl=d.querySelector('[data-action=set-flush-time][data-seconds="'+pick+'"]');
        if(!ctrl){bad.push(['flush selector',pick]);continue}
        ctrl.click();check('duration setting',q.ui.flushSeconds===pick,pick);one('close-quick-panel').click();
     }else{
        const selected=()=>d.querySelector('[data-action=apply-'+mode+'-preset][data-preset="'+pick+'"]');
        selected().click();check('active preset',selected().classList.contains('is-active'),[mode,pick]);
     }
     const target=mode==='steam'?s.steamDuration:mode==='water'?s.hotWaterVolume:pick;
     const n=mode==='water'?Math.ceil(target*10/14):Math.round(target*10);
     for(const early of [true,false]){
       step=null;
       const run=d.querySelector('.footer-unified-row [data-action="'+act+'"]');
       if(!run||run.disabled)throw Error('unavailable '+mode+' '+pick);
       run.click();await Promise.resolve();
       check(mode+' start',!!step&&s.machineState===kind&&(mode==='flush'||s.live[param]===0),[pick,s.machineState]);
       if(!step)throw Error('missing timer '+pick);
       const ticks=early?Math.ceil(n*(r?.75:.35)):n;
       b.onState=null;
       for(let i=1;i<ticks;i++)step();
       b.onState=onState;
       check(mode+' before',s.machineState===kind,pick);step();
       if(early){const stop=one('stop');if(!stop)throw Error('no stop '+mode);stop.click()}
       await Promise.resolve();
       check(mode+(early?' interrupted':' complete'),s.machineState==='idle'&&!b.simTimer&&s.history.length===count&&(mode==='flush'||(early?s.live[param]>0&&s.live[param]<target:s.live[param]===target)),[pick,s.machineState,n,s.live[param],target]);
     }
   }
 }
 viewer.inspect('ready',th,'new');s.scaleWeight=31;b.emit();one('tare').click();await Promise.resolve();
 check('tare',s.scaleWeight===0,s.scaleWeight);
 } catch(e){bad.push(e.message)}
 finally{w.setInterval=orig;b.onState=onState;b.stopSimulation()}
 return [counts,bad.length,bad];
}"""

FEATURES = """async r=>{
  const q=qa(1),w=nodes[1].contentWindow,d=w.document,b=q.bridge,s=b.state,u=q.ui;
  const pass=[],bad=[],th=r?'naked':'crema';
  if (b.mode!=='demo') throw Error('demo required');
  const wait=(ms=10)=>new Promise(resolve=>setTimeout(resolve,ms));
  const ok=(name,value)=>value?pass.push(name):bad.push(name);
  const button=(key,tail='')=>d.querySelector('[data-action="'+key+'"]'+tail);
  async function tap(key,tail=''){
    const e=button(key,tail);
    if(!e||e.disabled)throw Error(key+tail+' unavailable');
    e.click();await wait();
  }
  const section=async(name,task)=>{try{await task()}catch(e){bad.push(name+' '+e.message)}};
  const settings=async tab=>{viewer.inspect('settings',th,'new');await tap('settings-tab','[data-tab='+tab+']');await wait(80)};
  await section('main',async()=>{
    viewer.inspect('ready',th,'new');
    for(const k of ['targetTemp','targetYield','dose']){
      const start=s[k];
      const controls=()=>[...d.querySelectorAll('[data-action=step][data-key='+k+']')];
      controls()[1].click();ok('increase '+k,s[k]>start);
      controls()[0].click();ok('decrease '+k,s[k]===start);
    }
    await tap('toggle-recipe-lock');ok('recipe locked',u.recipeLocked&&button('step').disabled);
    await tap('toggle-recipe-lock');ok('recipe unlocked',!u.recipeLocked&&!button('step').disabled);
    for (const attr of ['machine','water','scale','temp']){
      await tap('open-quick-panel','[data-focus='+attr+']');
      ok('focus '+attr,u.quickPanelOpen&&u.quickPanelFocus===attr);await tap('close-quick-panel');
    }
    await tap('toggle-queue-menu');await tap('queue-add');ok('queue add',u.drinkQueue.length===1);
    await tap('queue-clear');ok('queue clear',!u.drinkQueue.length);
    await tap('toggle-fav-menu');ok('favorites',u.favMenuOpen);await tap('toggle-fav-menu');
  });
  await section('library',async()=>{
    viewer.inspect('profiles',th,'new');
    for(const group of ['favorites','espresso','filter','tea','utility','all']){
      await tap('profile-group','[data-group='+group+']');ok(group,u.profileGroup===group);
    }
    const id=button('toggle-pin-profile').dataset.id,was=u.favoriteSlots.includes(id);
    await tap('toggle-pin-profile');ok('pin change',u.favoriteSlots.includes(id)!==was);
    await tap('toggle-pin-profile','[data-id="'+id+'"]');ok('pin restore',u.favoriteSlots.includes(id)===was);
    await tap('profile-detail');ok('details',!!u.profileDetailId);
    await tap('profile-detail-close');ok('details closed',!u.profileDetailId);
  });
  await section('history',async()=>{
    viewer.inspect('history',th,'new');await tap('select-shot');
    const a=s.history[0],id=a.id;
    for (const k of ['ok','dislike','like']) {
      await tap('rate-shot','[data-rating='+k+']');ok('rating '+k,s.history[0].rating===k);
    }
    const note=d.getElementById('shot-note-input');note.value='Test profile '+r;
    note.dispatchEvent(new w.Event('input',{bubbles:true}));await tap('save-note');
    ok('note',s.history[0].note.includes('Test profile'));
    await tap('v120-pin-ghost');ok('ghost',u.pinnedGhost?.shotId===id);
    await tap('v120-pin-ghost');ok('unpin',!u.pinnedGhost);
    await tap('v120-open-share');ok('local share card',!!u.shareCardModal?.dataUrl);
    await tap('v120-close-share');ok('close share',!u.shareCardModal);
    await tap('history-toggle-manage');await tap('history-select-all');ok('select all',u.historySelectedIds.length===s.history.length);
    await tap('history-toggle-manage');ok('manage exit',!u.historyManaging);
    for(const mode of ['steam','insights','espresso']){
      await tap('history-mode','[data-mode='+mode+']');ok('history '+mode,u.historyMode===mode);
      if(mode==='insights')for(const range of [7,30,0]){
        const el=[...d.querySelectorAll('[data-action=v120-insights-range]')].find(e=>Object.values(e.dataset).includes(String(range)));
        el.click();ok('range '+range,u.insightsRange===range);
      }
    }
  });
  await section('appearance',async()=>{
    await settings('appearance');
    for(const lang of ['en','zh-TW','zh']){await tap('set-lang','[data-lang="'+lang+'"]');ok(lang,u.lang===lang)}
    for(const theme of ['naked','crema']){await tap('set-theme','[data-theme='+theme+']');ok(theme,u.theme===theme)}
    for(const [k,prop] of [['toggle-chime','chimeEnabled'],['v120-toggle-screensaver','screensaverEnabled']]){
      const value=u[prop];await tap(k);ok(k,u[prop]!==value);await tap(k);ok(k+' reset',u[prop]===value);
    }
    await tap('v120-preview-screensaver');ok('screensaver',u.screensaverActive);
    const prior=u.screensaverIndex;await tap('v120-next-wallpaper');ok('next wallpaper',u.screensaverIndex!==prior);
    await tap('v120-exit-screensaver');ok('exit saver',!u.screensaverActive);
  });
  await section('machine',async()=>{
    await settings('machine');
    for(const [k,prop] of [['toggle-ghost','showGhost'],['toggle-bean-deduct','beanAutoDeduct'],['toggle-bean-sync','beanSyncDefaults']]){
      const value=u[prop];await tap(k);ok(k,u[prop]!==value);await tap(k);ok(k+' reset',u[prop]===value);
    }
    for(const unit of ['mm','ml','pct']){
      await tap('set-water-unit','[data-unit='+unit+']');ok('water '+unit,u.waterUnit===unit);
    }
    await tap('calibrate-water-full');ok('calibrate water',u.waterFullMm===s.waterLevel);
    await tap('reset-water-cal');ok('reset water',u.waterFullMm===0);
    await tap('decaid-settings-refresh');await wait(100);
    const key=button('decaid-toggle').dataset.key,val=u.decaidSettingsDraft[key];
    await tap('decaid-toggle');ok('draft',u.decaidSettingsDraft[key]!==val);
    await tap('decaid-settings-discard');ok('discard',u.decaidSettingsDraft[key]===val);
    for(const m of ['cleaning','descaling','steamRinse','airPurge']){
      await tap('machine-maint','[data-maint='+m+']');ok('confirm '+m,!!u.confirmModal);
      await tap('confirm-cancel');ok('cancel '+m,!u.confirmModal&&s.machineState==='idle');
    }
  });
  await section('schedule',async()=>{
    await settings('schedule');await tap('v110-load-presence');
    const schedules=()=>u.presenceData?.schedules, n=schedules().length;
    const val=schedules()[0].enabled;await tap('v110-toggle-sched');ok('toggle schedule',schedules()[0].enabled!==val);
    await tap('v110-add-sched');ok('add schedule',schedules().length===n+1);
    const added=schedules().at(-1).id;
    await tap('v110-del-sched','[data-id="'+added+'"]');ok('remove schedule',schedules().length===n);
    await tap('v110-load-cal');ok('calibration available',!!button('v110-save-cal'));
  });
  await section('devices',async()=>{
    await settings('devices');await tap('v110-load-devices');ok('demo devices',u.devicesList?.length>=2);
    await tap('v110-dev-disconnect','[data-id=demo-scale]');ok('disconnect demo scale',!s.scaleConnected);
    await tap('v110-dev-connect','[data-id=demo-scale]');ok('connect demo scale',s.scaleConnected);
  });
  await section('about',async()=>{
    await settings('about');ok('about',u.settingsTab==='about'&&button('export-workspace')?.offsetWidth>0);
    // Browser-only export. Collect the Blob in memory and suppress all downloads.
    const save=w.URL.createObjectURL,click=w.HTMLAnchorElement.prototype.click;let blob;
    try{
      w.URL.createObjectURL=v=>{blob=v;return 'blob:cf-offline-check'};
      w.HTMLAnchorElement.prototype.click=()=>{};
      await tap('export-workspace');
      ok('workspace export',JSON.parse(await blob.text()).schema==='cremaflow.workspace.v1');
    }finally{w.URL.createObjectURL=save;w.HTMLAnchorElement.prototype.click=click}
  });
  return [pass.length,bad.length,bad];
}"""

# The aggregate values and drop time are copied from the picture. The pressure, flow and
# weight series are a fixture, not a reconstruction of the owner's espresso machine.
fixture = """()=>{
    const q=cfQA, b=q.bridge, h=b.state.history[0], ms=Array.from({length:801},(_,i)=>{
      const t=i/10,wet=t>=13.7;
      return {t,weight:wet?.3+35.7*(t-13.7)/66.3:0, cupFlow:wet?.54:0,
        pressure:t<15?t*.6:9-(t-15)*.036, flow:t<13.7?2.4:.92,temp:92.25};
    });
    Object.assign(ms.at(-1),{t:79.92,pressure:10.229873657226562,
      flow:.810302734375,temp:84.67472839355469,weight:34.9});
    Object.assign(h,{duration:80,profileId:'best_practice',profileTitle:{zh:'自适应 v2',en:'Adaptive v2'},
      dose:18.5,yield:36,requestedYield:36,samples:ms,interrupted:false});
    Object.assign(q.ui,{selectedShotId:h.id,scrubSample:null,lang:'zh',historyMode:'espresso'});
    q.render();
}"""

# Scroll within the actual page on short displays. Check the text fragments, not
# just the outer box: an ellipsis and a display:none child both fit the parent.
layout_probe = r"""([preview,width,height])=>{
  const q=cfQA, [shot,other]=q.bridge.state.history, bad=[], counts={cases:0,text:0,buttons:0};
  const $=s=>document.querySelector(s);
  if(innerWidth!==width||innerHeight!==height)throw Error('Unexpected layout size '+innerWidth+'x'+innerHeight);
  for(const theme of ['crema','naked'])for(const lang of ['zh','zh-TW','en']){
    for(const page of ['extract','history'])for(const stress of [false,true]){
      counts.cases++;
      const problem=msg=>bad.push([theme,lang,page,stress,msg]);
      Object.assign(q.ui,{page,lang,theme,analysisKey:null,recapShot:shot,extractScrub:null,
        historyMode:'espresso',scrubSample:null,selectedShotId:shot.id,
        compareShotId:stress&&page==='history'?other.id:null,
        copilotTaste:stress&&page==='extract'?'sour':null});
      q.render();
      const toggle=$('[data-action=shot-analysis]');
      if(preview&& !toggle)throw Error('missing review toggle');
      if(toggle){
        const button=toggle.getBoundingClientRect();
        if(button.bottom>Math.min(innerHeight,toggle.closest('.recap-diag-strip').parentElement.getBoundingClientRect().bottom)+1)
          problem('entry below fold');
      }
      if(toggle)toggle.click();
      const root=$('.recap-diag-strip');
      const reachable=(e,r)=>{
        if(!r||r.width<.01||r.height<1)return false;
        const target=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        return !!target && e.contains(target);
      };
      function inspectText(selector) {
        const el=$(selector);
        if(!el||!el.getClientRects().length||!el.innerText.trim()){
          problem('hidden '+selector);return '';
        }
        const box=el.closest('.recap-diag-text')||el;
        if(box.clientWidth && (box.scrollWidth>box.clientWidth+1||box.scrollHeight>box.clientHeight+1))
          problem('overflow '+selector);
        el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
        const range=document.createRange();
        range.selectNodeContents(el);
        const rects=[...range.getClientRects()].filter(r=>r.width>0);
        if(!reachable(el,rects.at(-1)))problem('last line '+selector);
        const bounds=root.getBoundingClientRect();
        if(root.contains(el)&&rects.some(r=>r.left<bounds.left-1||r.right>bounds.right+1||
            r.top<bounds.top-1||r.bottom>bounds.bottom+1))problem('clipped '+selector);
        counts.text++;
        return el.innerText;
      }
      if(preview){
        // Check immediately after opening, before any test-driven scrolling.
        const column=root.parentElement.getBoundingClientRect();
        const card=root.getBoundingClientRect();
        if(card.top<Math.max(0,column.top)-1||card.bottom>Math.min(innerHeight,column.bottom)+1)
          problem('open outside column');
        const tip=$('#shot-analysis-details p'), end=document.createRange();
        end.selectNodeContents(tip);
        if(!reachable(tip,[...end.getClientRects()].at(-1)))problem('tip obscured on open');
        const summary=inspectText('.shot-context');
        if(!['80.0','36.0','1:1.9'].every(v=>summary.includes(v)))problem('incomplete '+summary);
        inspectText('.shot-verdict');
        inspectText('#shot-analysis-details p');
      }else{
        const text=inspectText('.recap-diag-text span');
        if(page==='history'&&!text.includes('0.5g'))problem('missing last instruction');
      }
      if(stress)inspectText(page==='history'?'.compare-pill span':'.copilot-strip-text');
      if(root.scrollWidth>root.clientWidth+2)problem('report width');
      const buttons=[...document.querySelectorAll('.recap-diag-strip button,.copilot-apply-btn,.compare-pill button')];
      if(page==='extract'&&$('.recap-quick-rate')?.childElementCount!==4)problem('rating count');
      for(const button of buttons){
        button.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
        if(!reachable(button,button.getBoundingClientRect())||button.scrollWidth>button.clientWidth+2||
           button.scrollHeight>button.clientHeight+2)problem('clipped button '+button.dataset.action);
        counts.buttons++;
      }
      const chart=$('#history-chart,#extract-chart');
      if(!chart||chart.getBoundingClientRect().height<130)problem('chart height');
      if(preview){
        const jump=$('[data-jump=drop]');
        jump.scrollIntoView({block:'nearest',behavior:'instant'});
        jump.click();
        if(!reachable(chart,chart.getBoundingClientRect()))problem('chart obscured after jump');
        const readout=$(page==='extract'?'#m-temp':'#scrub-bar strong');
        if(!readout||!reachable(readout,readout.getBoundingClientRect()))
          problem('readout obscured after jump');
      }
    }
  }
  return [counts,bad.length,bad.slice(0,3)];
}"""



def run(browser):
    p=open_skin(browser)
    p.wait_for_timeout(500)
    reads=p.evaluate("""async ()=>{
        const {SceneAnimator}=await import('./js/animator.js');
        const canvas=document.body.appendChild(document.createElement('canvas'));
        let reads=0;
        const track=[];
        track.toJSON=()=>{reads++;return []};
        const scene=new SceneAnimator(canvas,()=>({scene:'brew',theme:'crema',track}));
        scene.drawPorcelain=()=>{};
        scene.drawFrame();
        scene.drawFrame();
        scene.destroy();
        canvas.remove();
        if(!scene.idleKey) throw Error('idle cache not ready');
        return reads;
    }""")
    assert reads==0, ('idle track serializations',reads)
    p.close()
    for r in [0,1]:
        for script,label in [(FEATURES,'features'),(UTILITY,'utility'),(HOME,'recipes')]:
            p=open_skin(browser)
            p.evaluate("""()=>{
              window.qa=()=>cfQA;
              window.nodes=[null,{contentWindow:window}];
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
            if label=='recipes':
                counts=Counter()
                for start in range(0,94,10):
                    row=p.evaluate(script,[r,start,10])
                    assert not row[-2],row
                    counts.update(row[2])
                print(r,label,counts)
                for key in ('started','stop','reset','complete'):
                    assert counts[key]==94
                for key in ('extractdrop','extractpeak','historydrop','historypeak'):
                    assert counts[key]==81
                assert counts['service']==13
            else:
                row=p.evaluate(script,r)
                print(r,label,row)
                assert not row[1],row
            p.close()
    p=open_skin(browser)
    p.evaluate(fixture)
    for w,h in [(854,480),(800,500),(960,561),(1024,600),(1024,640),(1280,800),(1366,768),(1920,1080)]:
        p.set_viewport_size(dict(width=w,height=h))
        p.wait_for_timeout(150)
        row=p.evaluate(layout_probe,[True,w,h])
        print(w,h,row)
        assert not row[1],row
    p.close()

if __name__=='__main__':
    with ZipFile(ZIP) as archive,sync_playwright() as pw:
        browser=pw.chromium.launch(channel="chrome")
        if '--screens' in sys.argv:
            gallery(browser)
        else:
            run(browser)
        browser.close()
        assert not errors, errors
