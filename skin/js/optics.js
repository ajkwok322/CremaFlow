(function(){
'use strict';
if(window.__lgOptics)return;
var NS='http://www.w3.org/2000/svg',XLINK='http://www.w3.org/1999/xlink',ROOT_ID='lg-optics-svg',MAX_CACHE=16,RIM=21,PEAK=4.8,MAX_DISP=5.2,SCALE=(MAX_DISP*255/127).toFixed(4);
var TARGETS=[{sel:'.lg-lens',id:'lg-opt-lens',defW:185,defH:56,pill:1},{sel:'.quick-panel',id:'lg-opt-panel',defW:1060,defH:590,pill:0}];
var cache=new Map(),saved=new WeakMap(),applied=new Set(),curKey={},mapCount=0,svgRoot=null,filters={},active=false,rafId=0,rsTimer=0,obsDom=null,obsAttr=null,ro=null,mq=null,mutating=false;

function supported(){
  try{
    return typeof CSS!=='undefined'&&CSS.supports&&(CSS.supports('backdrop-filter','url(#a)')||CSS.supports('-webkit-backdrop-filter','url(#a)'))&&!!document.createElement('canvas').getContext;
  }catch(e){return false;}
}

function isEnabled(){
  var de=document.documentElement;
  if(!de||de.getAttribute('data-optics')!=='on')return false;
  if(de.hasAttribute('data-lg-lite')&&de.getAttribute('data-lg-lite')!=='off'&&de.getAttribute('data-lg-lite')!=='0'&&de.getAttribute('data-lg-lite')!=='false')return false;
  if(mq&&mq.matches)return false;
  return supported();
}

function elLite(el){
  return el.hasAttribute('data-lg-lite')&&el.getAttribute('data-lg-lite')!=='off'&&el.getAttribute('data-lg-lite')!=='0'&&el.getAttribute('data-lg-lite')!=='false';
}

function ensureSvg(){
  if(svgRoot&&svgRoot.isConnected)return svgRoot;
  svgRoot=document.getElementById(ROOT_ID);
  if(!svgRoot){
    svgRoot=document.createElementNS(NS,'svg');
    svgRoot.id=ROOT_ID;
    svgRoot.setAttribute('aria-hidden','true');
    svgRoot.setAttribute('width','0');
    svgRoot.setAttribute('height','0');
    svgRoot.style.cssText='position:fixed;left:-9999px;top:-9999px;width:0;height:0;pointer-events:none;overflow:hidden;visibility:hidden;';
    var defs=document.createElementNS(NS,'defs');
    for(var i=0;i<TARGETS.length;i++){
      var t=TARGETS[i],f=document.createElementNS(NS,'filter');
      f.id=t.id;
      f.setAttribute('filterUnits','objectBoundingBox');
      f.setAttribute('primitiveUnits','userSpaceOnUse');
      f.setAttribute('x','0%');
      f.setAttribute('y','0%');
      f.setAttribute('width','100%');
      f.setAttribute('height','100%');
      f.setAttribute('color-interpolation-filters','sRGB');
      var img=document.createElementNS(NS,'feImage');
      img.setAttribute('x','0%');
      img.setAttribute('y','0%');
      img.setAttribute('width','100%');
      img.setAttribute('height','100%');
      img.setAttribute('preserveAspectRatio','none');
      img.setAttribute('result','map');
      var dm=document.createElementNS(NS,'feDisplacementMap');
      dm.setAttribute('in','SourceGraphic');
      dm.setAttribute('in2','map');
      dm.setAttribute('xChannelSelector','R');
      dm.setAttribute('yChannelSelector','G');
      dm.setAttribute('scale',SCALE);
      f.appendChild(img);
      f.appendChild(dm);
      defs.appendChild(f);
      filters[t.id]={f:f,img:img,dm:dm};
    }
    svgRoot.appendChild(defs);
    if(document.body)document.body.appendChild(svgRoot);
  }
  return svgRoot;
}

function profile(d) {
  if (d <= 0 || d >= RIM) return 0;
  if (d <= 2) {
    const t = d / 2;
    return 0.65 * PEAK * t * t * (3 - 2 * t);
  }
  if (d <= 8) {
    const t = (d - 2) / 6;
    return PEAK * (0.65 + 0.35 * t * t * (3 - 2 * t));
  }
  if (d <= 12) return PEAK;
  const t = (d - 12) / (RIM - 12);
  return PEAK * (1 - t * t * (3 - 2 * t));
}

function getMap(w,h,r){
  var k=w+'x'+h+'x'+r;
  if(cache.has(k)){
    var v=cache.get(k);
    cache.delete(k);
    cache.set(k,v);
    return v;
  }
  var c=document.createElement('canvas');
  c.width=w;c.height=h;
  var ctx=c.getContext('2d'),im=ctx.createImageData(w,h),data=im.data;
  var hx=w*0.5,hy=h*0.5,R=Math.max(0,Math.min(r,hx,hy)),bx=hx-R,by=hy-R,inv=127/MAX_DISP;
  for(var y=0;y<h;y++){
    var py=y+0.5-hy,ay=py<0?-py:py,qy=ay-by,my=qy>0?qy:0,sy=py<0?-1:1,row=y*w*4;
    for(var x=0;x<w;x++){
      var px=x+0.5-hx,ax=px<0?-px:px,qx=ax-bx,mx=qx>0?qx:0;
      var len=mx||my?Math.hypot(mx,my):0;
      var sd=len+Math.min(qx>qy?qx:qy,0)-R,d=-sd;
      var idx=row+x*4;
      if(d>0&&d<RIM){
        var mag=profile(d),nx,ny;
        if(len>0){
          var sx=px<0?-1:1;
          nx=-sx*mx/len;ny=-sy*my/len;
        }else if(qx>qy){
          nx=px<0?1:-1;ny=0;
        }else{
          nx=0;ny=py<0?1:-1;
        }
        var rx=128+Math.round(nx*mag*inv),gy=128+Math.round(ny*mag*inv);
        data[idx]=rx<0?0:rx>255?255:rx;
        data[idx+1]=gy<0?0:gy>255?255:gy;
      }else{
        data[idx]=128;data[idx+1]=128;
      }
      data[idx+2]=128;data[idx+3]=255;
    }
  }
  ctx.putImageData(im,0,0);
  var url=c.toDataURL('image/png');
  mapCount++;
  if(cache.size>=MAX_CACHE)cache.delete(cache.keys().next().value);
  cache.set(k,url);
  return url;
}

function sizeFilter(flt, m) {
  const w = Math.max(1, Math.round(m.w));
  const h = Math.max(1, Math.round(m.h));
  const { f, img, dm } = flt;
  f.setAttribute('filterUnits', 'userSpaceOnUse');
  f.setAttribute('primitiveUnits', 'userSpaceOnUse');
  f.setAttribute('color-interpolation-filters', 'sRGB');
  for (const n of [f, img, dm]) {
    n.setAttribute('x', '0');
    n.setAttribute('y', '0');
    n.setAttribute('width', String(w));
    n.setAttribute('height', String(h));
  }
  img.setAttribute('preserveAspectRatio', 'none');
}

function measure(el, t) {
  const src = (t && t.pill && el.parentNode && el.parentNode.querySelector('button[data-mode].is-cur')) || el;
  const w = Math.round(src.offsetWidth || el.offsetWidth || 0);
  const h = Math.round(src.offsetHeight || el.offsetHeight || 0);
  const r = t && t.pill
    ? Math.round(h / 2)
    : Math.round(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 24);
  return { w, h, r };
}

function applyEl(el,t){
  if(!saved.has(el)){
    saved.set(el,{
      bf:el.style.getPropertyValue('backdrop-filter'),
      bfp:el.style.getPropertyPriority('backdrop-filter'),
      wbf:el.style.getPropertyValue('-webkit-backdrop-filter'),
      wbfp:el.style.getPropertyPriority('-webkit-backdrop-filter')
    });
  }
  var m=measure(el,t),k=m.w+'x'+m.h+'x'+m.r,flt=filters[t.id];
  if(flt&&curKey[t.id]!==k){
    sizeFilter(flt, m);
    var url=getMap(m.w,m.h,m.r);
    flt.img.setAttribute('href',url);
    flt.img.setAttributeNS(XLINK,'href',url);
    curKey[t.id]=k;
  }
  var val='url(#'+t.id+')';
  if(el.style.getPropertyValue('backdrop-filter')!==val||el.style.getPropertyPriority('backdrop-filter')!=='important'){
    el.style.setProperty('backdrop-filter',val,'important');
    el.style.setProperty('-webkit-backdrop-filter',val,'important');
  }
  if(el.getAttribute('data-optic-ready')!=='1')el.setAttribute('data-optic-ready','1');
  if(!applied.has(el)){
    applied.add(el);
    if(ro)ro.observe(el);
  }
}

function restoreEl(el){
  var s=saved.get(el);
  if(s){
    if(s.bf)el.style.setProperty('backdrop-filter',s.bf,s.bfp);else el.style.removeProperty('backdrop-filter');
    if(s.wbf)el.style.setProperty('-webkit-backdrop-filter',s.wbf,s.wbfp);else el.style.removeProperty('-webkit-backdrop-filter');
    saved.delete(el);
  }
  el.removeAttribute('data-optic-ready');
  if(ro)try{ro.unobserve(el);}catch(e){}
  applied.delete(el);
}

function cleanupAll(){
  applied.forEach(restoreEl);
  applied.clear();
  active=false;
}

function sync(){
  rafId=0;
  if(mutating)return;
  mutating=true;
  try{
    if(!isEnabled()){
      if(active||applied.size)cleanupAll();
      return;
    }
    if(!document.body)return;
    ensureSvg();
    active=true;
    var found=new Set();
    for(var i=0;i<TARGETS.length;i++){
      var t=TARGETS[i],nodes=document.querySelectorAll(t.sel);
      for(var j=0;j<nodes.length;j++){
        var el=nodes[j];
        if(elLite(el)){if(applied.has(el))restoreEl(el);continue;}
        found.add(el);
        applyEl(el,t);
      }
    }
    applied.forEach(function(el){if(!found.has(el)||!el.isConnected)restoreEl(el);});
  }finally{mutating=false;}
}

function schedule(){
  if(!rafId)rafId=requestAnimationFrame(sync);
}

function scheduleResize(){
  clearTimeout(rsTimer);
  rsTimer=setTimeout(schedule,80);
}

function init(){
  if(window.matchMedia){
    mq=window.matchMedia('(prefers-reduced-transparency: reduce)');
    if(mq.addEventListener)mq.addEventListener('change',schedule);
    else if(mq.addListener)mq.addListener(schedule);
  }
  if(window.ResizeObserver)ro=new ResizeObserver(scheduleResize);
  window.addEventListener('resize',scheduleResize,{passive:true});
  obsAttr=new MutationObserver(schedule);
  obsAttr.observe(document.documentElement,{attributes:true,attributeFilter:['data-optics','data-lg-lite']});
  obsDom=new MutationObserver(function(ms){
    if(mutating||!isEnabled())return;
    for(var i=0;i<ms.length;i++){
      var m=ms[i];
      if(m.target===svgRoot)continue;
      if(m.addedNodes.length||m.removedNodes.length){schedule();return;}
    }
  });
  if(document.body)obsDom.observe(document.body,{childList:true,subtree:true});
  schedule();
}

window.__lgOptics={getMapCount:function(){return mapCount;},refresh:schedule};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
else init();
})();
