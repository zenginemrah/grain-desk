#!/usr/bin/env node
// Grain Desk corn lessons test: headless Chrome via puppeteer-core (same setup as smoke.js).
//   cd tests && node lessons.js
// Walks every corn lesson step by step through the real coach: performs the action each step asks for
// (preferring the buttons the lesson itself frames), checks that every spotlight selector exists, that
// every text resolves in TR and EN without undefined/NaN, and that the coach reaches the end.
// Screenshots of three steps go to tests/shots/lesson-*.png.
const http=require('http'), fs=require('fs'), path=require('path'), os=require('os'), {execSync}=require('child_process');
let puppeteer; try{ puppeteer=require('puppeteer-core'); }catch(e){ puppeteer=require(require.resolve('puppeteer-core',{paths:[process.cwd(),'/tmp/pp']})); }
const TR=require('./lib/trace.js');
const ROOT=path.resolve(__dirname,'..'), SHOTS=path.join(__dirname,'shots');
const CHROME=process.env.CHROME||'/usr/bin/google-chrome';
const results=[]; const ok=(name,cond,info)=>{ results.push([!!cond,name,info||'']); console.log((cond?'PASS':'FAIL')+'  '+name+(info?'  · '+info:'')); };
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const MIME={'.html':'text/html','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.css':'text/css'};
function serve(dir){ return new Promise(res=>{ const s=http.createServer((q,r)=>{ let f=path.join(dir,decodeURIComponent(q.url.split('?')[0])); if(f.endsWith('/')) f+='index.html';
  fs.readFile(f,(e,d)=>{ if(e){ r.writeHead(404); r.end(); return; } r.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'}); r.end(d); }); });
  s.listen(0,'127.0.0.1',()=>res(s)); }); }

// ---- page-side driver (serialised into the page) ----
function pageDriver(){
  window.__lessonCheckTexts=function(){
    const st=getLesson()[S.tut.i]; if(!st) return [];
    const bad=[], keep=LANG;
    for(const lg of ['tr','en']){ LANG=lg;
      for(const f of ['t','m','why','x','hint']){ if(!st[f]) continue; let v; try{ v=st[f](); }catch(e){ bad.push(`${lg}.${f}: throws ${e.message}`); continue; }
        if(typeof v!=='string'){ bad.push(`${lg}.${f}: not a string`); continue; }
        for(const w of ['undefined','NaN','[object','null ']) if(v.includes(w)) bad.push(`${lg}.${f}: contains "${w}"`);
        if((f==='t'||f==='m') && !v.trim()) bad.push(`${lg}.${f}: empty`); }
      if(st.marks){ try{ st.marks(); }catch(e){ bad.push(`${lg}.marks throws ${e.message}`); } } }
    LANG=keep; return bad;
  };
  // perform what the current step asks; returns a short label of the action taken
  window.__lessonAct=function(lesson){
    const LS=getLesson(), st=LS[S.tut.i]; if(!st) return 'end';
    const coachNext=document.querySelector('#coach [data-tut="next"]');
    if(st.next){ coachNext.click(); return 'next'; }
    if(st.done && st.done()){ render(); return 'auto'; }
    const nonEfpBid=c=>{ let best=null; for(const b of S.bids){ if(b.efp||canSell(c,b)) continue; const k=saleCalc(c,b); if(!best||k.margin>best.k.margin) best={b,k}; } return best; };
    const efpBid=c=>S.bids.find(b=>b.efp&&!canSell(c,b));
    switch(st.sel){
      case '#tOffers':{ // buy: prefer an offer that some fixed-price (or EFP for that lesson) bid can take
        const want=lesson==='efp'?efpBid:nonEfpBid;
        let of=S.offers.find(o=>want({o:o.o,qty:o.qty,cls:clsOf(o.qty),loadDay:S.day+o.loadIn,buyPrice:o.price,sale:null,state:'bekliyor'}))||S.offers[0];
        if(!of){ document.getElementById('btnEnd').click(); return 'endDay(no offers)'; }
        document.querySelector(`#tOffers button[data-buy="${of.id}"]`) ? document.querySelector(`#tOffers button[data-buy="${of.id}"]`).click() : buyOffer(of.id);
        render(); return 'buy '+of.o; }
      case '#tBids':{
        const c=S.cargos.find(c=>!c.sale&&c.state!=='iptal'); if(!c) return 'no cargo';
        const bb=lesson==='efp'?efpBid(c):(nonEfpBid(c)||null);
        const bid=bb&&(bb.b||bb);
        if(!bid){ document.getElementById('btnEnd').click(); return 'endDay(no bid)'; }
        sellCargo(c.id,bid.id); render(); return 'sell '+bid.d+(bid.efp?' efp':''); }
      case '#vMap':{ document.getElementById('vMap').click(); const v=VIEW; document.getElementById('vDesk').click(); return 'map:'+v; }
      case '#btnEnd':{ document.getElementById('btnEnd').click(); return 'endDay'; }
    }
    // futures / options / positions: click the button the lesson framed
    const mk=[...document.querySelectorAll('button.mk')].filter(b=>!b.disabled && b.id!=='btnEnd');
    if(mk.length){ mk[0].click(); return 'click '+(mk[0].dataset.t||mk[0].dataset.roll||mk[0].className); }
    if(st.sel==='#tPos' && lesson==='efp'){ // move the hedge into the buyer's month
      const c=efpCargo(); if(c && !c.sale.pricing.fixed){ const fid=c.sale.pricing.fid, need=Math.round(c.qty/lotT(fid));
        for(const id in S.fut) if(id!==fid && S.fut[id].lots<0) trade(id,-S.fut[id].lots);
        const have=S.fut[fid]?-S.fut[fid].lots:0; if(need>have) trade(fid,-(need-have)); render(); return 'match month '+fid; } }
    if(st.skip){ document.querySelector('#coach [data-tut="skip"]').click(); return 'skip'; }
    document.getElementById('btnEnd').click(); return 'endDay(fallback)';
  };
}

(async()=>{
  // LESSONS_REF=<git ref>: serve that commit's tree but with the working copy of corn-lessons.js (useful while
  // other files are mid-edit). Default: serve the working tree as is.
  let DIR=ROOT; if(process.env.LESSONS_REF){ DIR=fs.mkdtempSync(path.join(os.tmpdir(),'gd-les-')); execSync(`git -C "${ROOT}" archive ${process.env.LESSONS_REF} | tar -x -C "${DIR}"`);
    fs.copyFileSync(path.join(ROOT,'products/corn-lessons.js'), path.join(DIR,'products/corn-lessons.js')); console.log('serving', process.env.LESSONS_REF, '+ working corn-lessons.js'); }
  const srv=await serve(DIR), URL=`http://127.0.0.1:${srv.address().port}/index.html`;
  const browser=await puppeteer.launch({executablePath:CHROME, args:['--no-sandbox','--disable-gpu']});
  async function open({width=1440,height=900,lang='en'}={}){
    const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); p.errs=[];
    p.on('pageerror',e=>p.errs.push('pageerror: '+e.message+' @ '+String(e.stack).split('\n').slice(1,3).join(' ')));
    p.on('console',m=>{ if(m.type()==='error'){ const t=m.text(); if(!/fonts\.(googleapis|gstatic)|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|ERR_TUNNEL|ERR_PROXY/.test(t+(m.location().url||''))) p.errs.push('console: '+t); } });
    await p.setViewport({width,height});
    await p.evaluateOnNewDocument(TR.prng);
    await p.evaluateOnNewDocument(`localStorage.clear(); localStorage.setItem('tahil-masasi-lang','${lang}');`);
    await p.goto(URL,{waitUntil:'load'}); await sleep(300);
    await p.evaluate(pageDriver);
    p.ctx=ctx; return p;
  }
  // start a corn scenario and a lesson
  async function startLesson(p, lesson, seed, scn){
    return p.evaluate((lesson,seed,scn)=>{ __rngSeed(seed); closeModal(); const sc=PRODUCTS.corn.SCN.find(x=>x.id===scn)||PRODUCTS.corn.SCN[0];
      newGame('corn', sc.id); onProductChange(); closeModal(); S.tut={on:true, lesson, i:0, mark:S.day, mark0:S.day}; tutShown=-1; setViewMode('masa'); render();
      return {cur:CUR, n:getLesson().length, title:tx(lessonMeta().t), scn:sc.id}; }, lesson, seed, scn);
  }
  async function walk(p, lesson, {maxIter=160, shotAt=null}={}){
    const seen={}, log=[]; let bad=[], missing=[], spotBad=[], it=0, shot=null;
    while(it++<maxIter){
      const s=await p.evaluate(()=>{ const st=getLesson()[S.tut.i]; return {on:S.tut.on, i:S.tut.i, n:getLesson().length, lesson:S.tut.lesson, sel:st&&st.sel, view:VIEW,
        exists:!!(st&&document.querySelector(st.sel)), spot:!!(st&&document.querySelector(st.sel)&&document.querySelector(st.sel).classList.contains('spot')), coach:!document.getElementById('coach').hidden,
        coachText:document.getElementById('coach').innerText, title:st&&st.t(), day:S.day, over:S.over}; });
      if(!s.on || s.i>=s.n) break;
      if(s.over){ log.push('game over'); break; }
      if(!seen[s.i]){ seen[s.i]=true;
        if(!s.exists) missing.push(`${s.i}:${s.sel}`);
        if(s.view==='masa' && !s.spot) spotBad.push(`${s.i}:${s.sel}`);
        const b=await p.evaluate(()=>__lessonCheckTexts()); if(b.length) bad.push(`step ${s.i}: `+b.join('; '));
        for(const w of ['undefined','NaN','[object']) if(s.coachText.includes(w)) bad.push(`step ${s.i} coach DOM: ${w}`);
        for(const sh of [].concat(shotAt||[])) if(sh.i===s.i){ await sleep(450); await p.screenshot({path:sh.file}); shot=sh.file; } }
      const a=await p.evaluate(l=>__lessonAct(l), lesson);
      log.push(`${s.i}:${a}`); await sleep(20);
    }
    const end=await p.evaluate(()=>({on:S.tut.on, i:S.tut.i, done:!!(S.st.lessons||{})[S.tut.lesson], day:S.day, cargos:S.cargos.map(c=>c.state+(c.sale?'/sold':'')), nop:Math.round(nop()), fut:Object.keys(S.fut).length}));
    return {seen:Object.keys(seen).length, bad, missing, spotBad, log, end, shot};
  }
  try{
    fs.mkdirSync(SHOTS,{recursive:true});
    let p=await open();
    ok('page loads without console errors', p.errs.length===0, p.errs.join(' | '));
    const meta=await p.evaluate(()=>{ setProduct('corn'); return {keys:Object.keys(LESSON_META), lessons:Object.keys(LESSONS), temelIsTut:LESSONS.temel===TUT, n:TUT.length,
      titles:Object.keys(LESSON_META).map(k=>{ const t=LESSON_META[k].t, d=LESSON_META[k].d; return [t.tr,t.en,d.tr,d.en].every(x=>typeof x==='string'&&x.length>3); })}; });
    ok('corn LESSON_META has every lesson with TR+EN titles/descriptions, LESSONS.temel is TUT', meta.keys.join()===meta.lessons.join() && meta.temelIsTut && meta.titles.every(Boolean) && meta.n>=15, JSON.stringify(meta));
    // every sel of every lesson exists on the Desk
    const sels=await p.evaluate(()=>{ newGame('corn', PRODUCTS.corn.SCN[0].id); closeModal(); setViewMode('masa'); const miss=[]; for(const k in LESSONS) LESSONS[k].forEach((st,i)=>{ if(!document.querySelector(st.sel)) miss.push(`${k}:${i}:${st.sel}`); }); return miss; });
    ok('every corn lesson step points at an element that exists', sels.length===0, sels.join(', '));
    await p.ctx.close();

    // full walks (EN UI); screenshots of chosen steps
    const plan=[   // lesson, seed, screenshot, UI language, corn scenario (falls back to the first one)
      ['temel', 11, [{i:5, file:path.join(SHOTS,'lesson-corn-calendar-en.png')},{i:6, file:path.join(SHOTS,'lesson-corn-cbot-en.png')}], 'en', 'etanol2008'],
      ['temel', 23, {i:8, file:path.join(SHOTS,'lesson-corn-basis-tr.png')}, 'tr', 'abdcin2026'],
      ['mevsim', 5, null, 'en', 'safrinha2021'],
      ['navlun', 7, {i:1, file:path.join(SHOTS,'lesson-corn-freight-en.png')}, 'en', 'karadeniz2026'],
      ['kalite', 9, {i:2, file:path.join(SHOTS,'lesson-corn-access-tr.png')}, 'tr', 'abdcin2026'],
      ['opsiyon', 13, null, 'en', 'kuraklik2012'],
      ['efp', 17, null, 'en', 'serbest']
    ];
    for(const [lesson,seed,shotAt,lang,scn] of plan){
      p=await open({lang});
      const info=await startLesson(p, lesson, seed, scn);
      const r=await walk(p, lesson, {shotAt});
      ok(`${lesson} (${lang}, ${info.scn}): coach walks to the end (${info.n} steps, ${info.title})`, !r.end.on && r.end.done && r.seen>=info.n-1, `seen ${r.seen}/${info.n} · end ${JSON.stringify(r.end)} · ${r.log.join(' ')}`);
      ok(`${lesson} (${lang}): every step's spotlight exists and is lit`, !r.missing.length && !r.spotBad.length, `missing ${r.missing.join(',')} · unlit ${r.spotBad.join(',')}`);
      ok(`${lesson} (${lang}): all texts resolve in TR and EN, no undefined/NaN`, !r.bad.length && p.errs.length===0, r.bad.slice(0,6).join(' | ')+' '+p.errs.join('|'));
      for(const sh of [].concat(shotAt||[])) ok(`${lesson}: screenshot ${path.basename(sh.file)}`, !!r.shot && fs.existsSync(sh.file));
      await p.ctx.close();
    }
  } catch(e){ ok('test run crashed', false, e.stack); }
  await browser.close(); srv.close();
  const fail=results.filter(r=>!r[0]).length;
  console.log(`\n${results.length-fail}/${results.length} passed`);
  process.exit(fail?1:0);
})();
