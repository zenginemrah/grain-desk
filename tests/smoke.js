#!/usr/bin/env node
// Grain Desk smoke test: headless Chrome via puppeteer-core.
//   cd tests && npm i puppeteer-core@23 && node smoke.js
// Env: CHROME=/usr/bin/google-chrome  BASELINE=<git ref of the single-product build, default baseline-v17>
const http=require('http'), fs=require('fs'), path=require('path'), os=require('os'), {execSync}=require('child_process');
let puppeteer; try{ puppeteer=require('puppeteer-core'); }catch(e){ puppeteer=require(require.resolve('puppeteer-core',{paths:[process.cwd(),'/tmp/pp']})); }
const TR=require('./lib/trace.js');
const ROOT=path.resolve(__dirname,'..'), SHOTS=path.join(__dirname,'shots');
const CHROME=process.env.CHROME||'/usr/bin/google-chrome', REF=process.env.BASELINE||'73b7d2c';
const results=[]; const ok=(name,cond,info)=>{ results.push([!!cond,name,info||'']); console.log((cond?'PASS':'FAIL')+'  '+name+(info?'  · '+info:'')); };
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

// baseline files from git (single-product wheat v17)
const BASE=fs.mkdtempSync(path.join(os.tmpdir(),'gd-base-'));
for(const f of ['index.html','map.js','dash.js']) fs.writeFileSync(path.join(BASE,f), execSync(`git -C "${ROOT}" show ${REF}:${f}`));
const MIME={'.html':'text/html','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.css':'text/css'};
function serve(dir){ return new Promise(res=>{ const s=http.createServer((q,r)=>{ let f=path.join(dir,decodeURIComponent(q.url.split('?')[0])); if(f.endsWith('/')) f+='index.html';
  if(!fs.existsSync(f)) f=path.join(ROOT,decodeURIComponent(q.url.split('?')[0]));   // baseline borrows icons/manifest
  fs.readFile(f,(e,d)=>{ if(e){ r.writeHead(404); r.end(); return; } r.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'}); r.end(d); }); });
  s.listen(0,'127.0.0.1',()=>res(s)); }); }

(async()=>{
  const sNew=await serve(ROOT), sBase=await serve(BASE);
  const NEW=`http://127.0.0.1:${sNew.address().port}/index.html`, OLD=`http://127.0.0.1:${sBase.address().port}/index.html`;
  const browser=await puppeteer.launch({executablePath:CHROME, args:['--no-sandbox','--disable-gpu']});
  async function open(url, {seeded=true, width=1440, height=900, pre=null}={}){
    const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); p.errs=[];
    p.on('pageerror',e=>p.errs.push('pageerror: '+e.message));
    p.on('console',m=>{ if(m.type()==='error'){ const t=m.text(); if(!/fonts\.(googleapis|gstatic)|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|ERR_TUNNEL|ERR_PROXY/.test(t+(m.location().url||''))) p.errs.push('console: '+t+' '+(m.location().url||'')); } });
    p.on('requestfailed',r=>{ if(!/fonts\.(googleapis|gstatic)/.test(r.url())) p.errs.push('requestfailed: '+r.url()); });
    await p.setViewport({width,height});
    if(seeded) await p.evaluateOnNewDocument(TR.prng);
    if(pre) await p.evaluateOnNewDocument(pre);
    await p.goto(url,{waitUntil:'load'}); await sleep(300);
    p.ctx=ctx; return p;
  }
  try{
    // 1. load
    let p=await open(NEW);
    ok('page loads without console errors', p.errs.length===0, p.errs.join(' | '));
    const info=await p.evaluate(()=>({prods:PRODUCT_ORDER, active:CUR, v:R.v}));
    ok('products registered (wheat, corn) and v2 state', info.prods.join()==='wheat,corn' && info.v===2, JSON.stringify(info));

    // 2. every scenario starts
    const scn=await p.evaluate(()=>{ const out=[]; for(const id of PRODUCT_ORDER) for(const sc of PRODUCTS[id].SCN){ try{ newGame(id, sc.id); out.push([id,sc.id, CUR===id && S.scn.id===sc.id && S.scn.prod===id && S.offers.length>0 && S.bids.length>0 && R.prods.corn.offers.length>0 && R.prods.wheat.offers.length>0 && curDate()===sc.start]); }catch(e){ out.push([id,sc.id,false,e.message]); } }
      for(const id of PRODUCT_ORDER){ newGame(id,'random'); out.push([id,'random',CUR===id && !!S.scn]); } return out; });
    for(const [id,sc,good,err] of scn) ok(`new game ${id}/${sc} starts`, good, err);

    // 3. wheat numerically identical to the single-product baseline
    const pb=await open(OLD);
    for(const [seed,idx] of [[42,0],[42,1],[7,2],[7,3],[99,4],[99,5],[5,6],[1234,1]]){
      const a=await pb.evaluate(`(${TR.cycle})(${seed},${idx},7,false)`), b=await p.evaluate(`window.TND_OFF=true; (${TR.cycle})(${seed},${idx},PRODUCTS.wheat.SCN.length,true)`); await p.evaluate('window.TND_OFF=false');
      const ja=JSON.stringify(a), jb=JSON.stringify(b); let diff='';
      if(ja!==jb){ for(let i=0;i<Math.max(a.length,b.length);i++){ const x=JSON.stringify(a[i]), y=JSON.stringify(b[i]); if(x!==y){ let k=0; while(x[k]===y[k]) k++; diff=`step ${i} (${(a[i]||b[i]).tag}): …${x.slice(Math.max(0,k-60),k+60)} vs …${(y||'').slice(Math.max(0,k-60),k+60)}`; break; } } }
      const last=b[b.length-1];
      ok(`wheat trade cycle identical to baseline (seed ${seed}, scenario #${idx} ${b[0].tag.slice(6)})`, ja===jb, diff || `${b.length} snapshots, day ${last.day}, equity ${last.eq.toFixed(2)}, cargo ${JSON.stringify(last.cargos[0]||last.cargos)}`);
    }
    await pb.ctx.close();

    // 4. corn end-to-end: buy, hedge on CBOT, sell, lift, run to delivery
    const corn=await p.evaluate(()=>{
      newGame('corn','serbest'); const eq0=equity(), wheatX=R.prods.wheat.X;
      const of=S.offers[0], c=buyOffer(of.id), lots=anchorLots(c.qty), hm=hedgeMonth(ANCHOR);
      trade(hm,-lots); const nopHedged=nop(), fxAfterCbot=eurExposure(), marginHedged=S.margin;
      const emaId=contracts(SECOND)[0].id; trade(emaId,-10); const fxEma=eurExposure(); trade(emaId,10);
      let bb=bestBidFor(c); let waited=0; while(!bb && waited<10){ endDay(); waited++; bb=bestBidFor(c); }
      if(!bb) return {err:'no bid fits'};
      sellCargo(c.id, bb.b.id); if(!bb.b.efp) trade(hm, lots);
      let n=0; while(c.state!=='tamam' && n<90 && !S.over){ endDay(); n++; }
      return {state:c.state, result:c.result, days:n, lots, nopHedged, qty:c.qty, fxAfterCbot, fxEma, marginHedged, margin:S.margin,
        futOpen:Object.keys(S.fut).length, eq0, eq:equity(), wheatMoved:R.prods.wheat.X!==wheatX, wheatDay:withProduct('wheat',()=>curDate())===curDate(),
        deals:S.deals.filter(d=>d.p==='corn').length, fills:S.fills.filter(f=>f.p==='corn').length, unit:unitOf(hm), efp:!!bb.b.efp};
    });
    ok('corn: buy + CBOT hedge brings NOP near zero', corn.nopHedged!==undefined && Math.abs(corn.nopHedged)<0.02*corn.qty+130, JSON.stringify({lots:corn.lots,nop:corn.nopHedged,qty:corn.qty}));
    ok('corn: CBOT hedge creates no EUR exposure, Euronext corn does', Math.abs(corn.fxAfterCbot)<1 && Math.abs(corn.fxEma)>5e4, `cbot ${corn.fxAfterCbot} · ema ${Math.round(corn.fxEma)}`);
    ok('corn: cargo delivered and closed', corn.state==='tamam', JSON.stringify(corn));
    ok('corn: hedge lifted, margin released', corn.futOpen===0 && Math.abs(corn.margin)<1, `fut ${corn.futOpen}, margin ${corn.margin}`);
    ok('corn: deals/fills tagged with product, wheat market moved on the shared clock', corn.deals>0 && corn.fills>0 && corn.wheatMoved && corn.wheatDay, JSON.stringify({deals:corn.deals,fills:corn.fills}));

    // 4b. corn market access, events, random play, basis units
    const acc=await p.evaluate(()=>{ newGame('corn','serbest'); const P=PRODUCTS.corn, r={};
      const cg=o=>({o, cls:1, loadDay:S.day+5, state:'bekliyor', sale:null}), bid=d=>({d, lastLoad:S.day+40, price:260});
      r.turGLF=canSell(cg('GLF'),bid('TUR')); r.turSAN=canSell(cg('SAN'),bid('TUR')); r.turODS=canSell(cg('ODS'),bid('TUR'));
      P.access.TUR_GMO_open=true; r.turGLFopen=canSell(cg('GLF'),bid('TUR')); P.access.TUR_GMO_open=false;
      P.tempAccess('TUR_GMO_open',true,3); r.tempOpen=canSell(cg('SAN'),bid('TUR')); for(let i=0;i<5;i++) endDay(); r.tempClosed=canSell(cg('SAN'),bid('TUR'));
      P.access.CHN_US_extra_tariff=false; r.chnUS=canSell(cg('PNW'),bid('CHN'));
      P.access.CHN_rejects_US=true; r.chnRej=canSell(cg('PNW'),bid('CHN')); r.chnRejGLF=canSell(cg('GLF'),bid('CHN')); r.chnBRA=canSell(cg('SAN'),bid('CHN'));
      P.access.CHN_rejects_US=false; P.access.CHN_US_extra_tariff=true; r.chnTariff=canSell(cg('GLF'),bid('CHN'));
      r.pd=P.panDays(); r.fIdx=S.fIdx; r.frGJ=freight('GLF','JPN',3); r.frPJ=freight('PNW','JPN',3); r.war=P.warODS();
      P.panamaDelay=P.panamaDelay+10; r.frGJ2=freight('GLF','JPN',3); r.vpGJ=voyagePlan('GLF','JPN').extra; return r; });
    ok('corn: Türkiye blocks GM cargo (Gulf, Santos), accepts Odesa', !!acc.turGLF && !!acc.turSAN && acc.turODS==='' && /GMO|GDO/.test(acc.turGLF), JSON.stringify({glf:acc.turGLF.slice(0,60),ods:acc.turODS}));
    ok('corn: Ankara easing flag opens Türkiye; temporary window closes again', acc.turGLFopen==='' && acc.tempOpen==='' && !!acc.tempClosed, JSON.stringify({open:acc.turGLFopen,temp:acc.tempOpen,after:acc.tempClosed.slice(0,40)}));
    ok('corn: China rejection flag blocks US origins only; tariff flag blocks US with a duty message', acc.chnUS==='' && !!acc.chnRej && !!acc.chnRejGLF && acc.chnBRA==='' && /10%/.test(acc.chnTariff), JSON.stringify({rej:acc.chnRej.slice(0,50),tariff:acc.chnTariff.slice(0,60)}));
    ok('corn: Gulf→Japan freight well above PNW→Japan; Panama delay adds cost and days', acc.frGJ-acc.frPJ>20 && acc.frGJ-acc.frPJ<45 && acc.frGJ2>acc.frGJ+8 && acc.vpGJ>=10 && acc.war>0, JSON.stringify({pd:acc.pd,fIdx:acc.fIdx,gj:acc.frGJ,pj:acc.frPJ,gj2:acc.frGJ2,days:acc.vpGJ,war:acc.war}));
    const evs=await p.evaluate(()=>{ newGame('corn','serbest'); const errs=[]; buyOffer(S.offers[0].id);
      PRODUCTS.corn.EVENTS.forEach((e,i)=>{ if(e.w===0 && i>=23) return; try{ e.f(); }catch(x){ errs.push(i+': '+x.message); } }); endDay(); return {errs, n:PRODUCTS.corn.EVENTS.length, x:S.X}; });
    ok('corn: every random event runs without errors', evs.errs.length===0 && evs.n>=14 && isFinite(evs.x), JSON.stringify(evs));
    const rp=await p.evaluate(()=>{ newGame('corn','serbest'); setProduct('corn'); const errs=[], bad=[]; let sold=0, bought=0;
      const fin=v=>typeof v==='number' && isFinite(v);
      for(let d=0; d<60 && !S.over; d++){
        try{
          if(rnd()<0.5 && physLong()<40000 && freeCash()>25e6 && S.offers.length){ const of=pick(S.offers); buyOffer(of.id); bought++; const l=-anchorLots(nop()); if(l) trade(hedgeMonth(ANCHOR), l); }
          for(const c of S.cargos){ if(c.sale||c.state==='iptal') continue; const bb=bestBidFor(c); if(bb && rnd()<0.6){ sellCargo(c.id, bb.b.id); sold++; } }
          const l=-anchorLots(nop()); if(Math.abs(l)>=1) trade(hedgeMonth(ANCHOR), l);
          render();
          endDay();
        }catch(x){ errs.push(d+': '+x.message); break; }
        const vals=[S.X, S.carry, S.cb, S.fIdx, equity(), S.cash, ...Object.values(S.B), ...Object.values(S.P)];
        for(const o in ORIG) for(const k in DEST) vals.push(freight(o,k,2), voyagePlan(o,k).total);
        if(!vals.every(fin)) bad.push(d);
      }
      const txt=document.body.innerText; return {errs, bad, day:S.day, sold, bought, nan:/NaN|undefined/.test(txt), X:+S.X.toFixed(1), eq:Math.round(equity()), over:S.over, last:S.over?S.log.slice(0,2).map(e=>tx(e.m,'en')):null}; });
    ok('corn: 60 days of random play, no exceptions or NaN', rp.errs.length===0 && rp.bad.length===0 && !rp.nan && rp.day>=60, JSON.stringify(rp));
    // 5. switcher UI (mouse + keyboard) and every view on both products
    p=await open(NEW);
    await p.evaluate(()=>closeModal()); await sleep(100);
    await p.click('#prodSw [data-prod="corn"]'); await sleep(150);
    let sw=await p.evaluate(()=>({cur:CUR, active:R.active, h:document.querySelector('[data-i18n="hEur"]').textContent, on:document.querySelector('#prodSw .on').dataset.prod}));
    ok('switcher click → corn desk (CBOT corn anchor table)', sw.cur==='corn' && sw.active==='corn' && /CBOT/.test(sw.h) && sw.on==='corn', JSON.stringify(sw));
    await p.focus('#prodSw [data-prod="corn"]'); await p.keyboard.press('ArrowRight'); await sleep(150);
    sw=await p.evaluate(()=>({cur:CUR, focus:document.activeElement.dataset.prod}));
    ok('switcher keyboard (ArrowRight) → wheat', sw.cur==='wheat' && sw.focus==='wheat', JSON.stringify(sw));
    for(const prod of ['wheat','corn']){
      await p.evaluate(id=>setProduct(id), prod);
      for(const v of ['vDash','vDesk','vMap','vLed','vLab']){ await p.click('#'+v); await sleep(120); }
      const vis=await p.evaluate(()=>getComputedStyle(document.getElementById('prodSw')).display!=='none' && document.getElementById('prodSw').getBoundingClientRect().width>0);
      ok(`all five views render for ${prod}, switcher visible`, p.errs.length===0 && vis, p.errs.join(' | '));
    }
    await p.evaluate(()=>{ setProduct('corn'); document.getElementById('vDesk').click(); });
    const bas=await p.evaluate(()=>[...document.querySelectorAll('#tOffers td:nth-child(5)')].map(td=>td.innerText.replace(/\s+/g,' ')));
    ok('corn desk shows basis in ¢/bu (with $/t underneath)', bas.length>0 && bas.every(t=>/¢/.test(t) && /\$\/t/.test(t)), JSON.stringify(bas));
    // ledger filter
    await p.click('#vLed'); await sleep(100);
    const led=await p.evaluate(()=>{ const r={}; for(const f of ['all','wheat','corn']){ document.querySelector(`[data-ledf="${f}"]`).click(); r[f]=[...document.querySelectorAll('#tLedC .lrow .ptag')].map(e=>e.textContent); } return r; });
    ok('ledger product column + filter', led.wheat.every(x=>x===led.wheat[0]) && led.corn.every(x=>x===led.corn[0]) && led.all.length===led.wheat.length+led.corn.length, JSON.stringify(led));

    // 6. save → reload → restored
    const before=await p.evaluate(()=>{ newGame('wheat','misir'); buyOffer(S.offers[0].id); setProduct('corn'); buyOffer(S.offers[0].id); endDay(); endDay(); save(); return JSON.stringify(R); });
    await p.reload({waitUntil:'load'}); await sleep(300);
    const after=await p.evaluate(()=>JSON.stringify(R));
    const A=JSON.parse(before), B=JSON.parse(after);
    ok('save → reload restores the whole state (both books, account, active tab)', A.day===B.day && A.cash===B.cash && A.active===B.active && B.active==='corn' && JSON.stringify(A.prods)===JSON.stringify(B.prods) && A.log.length===B.log.length, `day ${B.day}, active ${B.active}`);
    await p.ctx.close();

    // 7. v1 → v2 migration (save produced by the real baseline build)
    const pv1=await open(OLD);
    const v1=await pv1.evaluate(()=>{ __rngSeed(3); newGame(); const of=S.offers[0]; buyOffer(of.id); trade(contracts('EUR')[1].id,-10); endDay(); endDay(); save(); return localStorage.getItem('tahil-masasi-v1'); });
    await pv1.ctx.close();
    const pm=await open(NEW,{pre:`localStorage.clear(); localStorage.setItem('tahil-masasi-v1', ${JSON.stringify(v1)});`});
    const mig=await pm.evaluate(()=>({v:R.v, active:R.active, day:R.day, cash:R.cash, cargos:R.prods.wheat.cargos.length, fut:Object.keys(R.prods.wheat.fut), cornOffers:R.prods.corn.offers.length, cornCargos:R.prods.corn.cargos.length, scnProd:R.scn&&R.scn.prod, logP:R.log.every(e=>e.p==='wheat'), interest:R.ast.interest, eq:equity()}));
    const o1=JSON.parse(v1);
    ok('v1 save migrates: wheat continues, corn fresh', mig.v===2 && mig.active==='wheat' && mig.day===o1.day && mig.cash===o1.cash && mig.cargos===o1.cargos.length && mig.fut.join()===Object.keys(o1.fut).join() && mig.cornOffers>0 && mig.cornCargos===0 && mig.scnProd==='wheat' && pm.errs.length===0, JSON.stringify(mig)+' '+pm.errs.join('|'));
    await pm.evaluate(()=>{ endDay(); save(); });
    const v2saved=await pm.evaluate(()=>!!localStorage.getItem('tahil-masasi-v2') && JSON.parse(localStorage.getItem('tahil-masasi-v2')).v===2);
    ok('migrated game saves as v2 (v1 key left untouched)', v2saved);
    await pm.ctx.close();

    // 8. window.claude storage path (artifact): cloud v1 doc is migrated, saves go to the cloud as v2
    const mockClaude=(doc)=>`window.__cloud={doc:${JSON.stringify(doc)}, sets:0}; window.claude={ use: async (k)=> k==='user' ? {id: async()=> 'u1'} : { collection:()=>({ doc:()=>({ get: async()=>({data:()=>window.__cloud.doc}), set: async(d)=>{ window.__cloud.doc=d; window.__cloud.sets++; } }) }) } };`;
    const pc=await open(NEW,{pre:'localStorage.clear();'+mockClaude({json:v1, at:1})}); await sleep(300);
    const cl=await pc.evaluate(async()=>{ const r={v:R.v, day:R.day, cash:R.cash, active:R.active}; endDay(); save(); await saving; r.sets=__cloud.sets; r.cloudV=JSON.parse(__cloud.doc.json).v; r.cloudDay=JSON.parse(__cloud.doc.json).day; return r; });
    ok('window.claude storage: v1 cloud save loads (migrated), v2 written back', cl.v===2 && cl.day===o1.day && cl.cash===o1.cash && cl.sets>=1 && cl.cloudV===2 && cl.cloudDay===o1.day+1 && pc.errs.length===0, JSON.stringify(cl)+' '+pc.errs.join('|'));
    await pc.ctx.close();

    // 9. TR + EN, both products: every static key resolves, no 'undefined'/'NaN' in rendered text
    const pl=await open(NEW);
    for(const lang of ['en','tr']) for(const prod of ['wheat','corn']){
      const r=await pl.evaluate(async(lang,prod)=>{ if(LANG!==lang) document.getElementById('btnLang').click(); setProduct(prod); const miss=[], bad=[];
        for(const v of ['vDash','vDesk','vMap','vLed','vLab']){ document.getElementById(v).click(); await new Promise(r=>setTimeout(r,60));
          document.querySelectorAll('[data-i18n]').forEach(el=>{ const k=el.dataset.i18n; if(!((PM.I18N&&PM.I18N[k])||I18N[k])) miss.push(k); });
          const txt=document.body.innerText; for(const w of ['undefined','NaN','[object Object]']) if(txt.includes(w)) bad.push(v+':'+w); }
        for(const m of ['btnHelp','btnGloss','btnCard','btnHint','btnTut','btnNew']){ document.getElementById(m).click(); const t=document.getElementById('mbox').innerText; if(!t.trim()) bad.push(m+':empty'); for(const w of ['undefined','NaN']) if(t.includes(w)) bad.push(m+':'+w); closeModal(); }
        return {lang:LANG, prod:CUR, miss:[...new Set(miss)], bad:[...new Set(bad)]}; }, lang, prod);
      ok(`${lang.toUpperCase()} · ${prod}: all strings resolve, no undefined/NaN`, r.lang===lang && r.prod===prod && !r.miss.length && !r.bad.length && pl.errs.length===0, JSON.stringify(r)+' '+pl.errs.join('|'));
    }
    // new-game picker groups scenarios by product
    const pick=await pl.evaluate(()=>{ document.getElementById('btnNew').click(); const g=[...document.querySelectorAll('#mbox [data-newgame]')].map(b=>b.dataset.newgame+'/'+b.dataset.scn); closeModal(); return g; });
    ok('new-game picker lists wheat + corn scenarios with a random option each', pick.includes('wheat/random') && pick.includes('corn/random') && pick.filter(x=>x.startsWith('wheat/')).length===9, pick.join(','));
    await pl.ctx.close();

    // 10. screenshots
    fs.mkdirSync(SHOTS,{recursive:true});
    for(const [w,h,tag] of [[1440,900,'desktop'],[390,844,'mobile']]){
      const ps=await open(NEW,{width:w,height:h,pre:"localStorage.setItem('tahil-masasi-lang','en');"});
      await ps.evaluate(()=>{ closeModal(); newGame('wheat','misir'); buyOffer(S.offers[0].id); trade(hedgeMonth(ANCHOR),-anchorLots(physLong())); setProduct('corn'); buyOffer(S.offers[0].id); endDay(); setProduct('wheat'); });
      for(const prod of ['wheat','corn']) for(const v of ['vDash','vDesk']){
        await ps.evaluate((prod,v)=>{ setProduct(prod); S.tut.on=false; closeModal(); document.getElementById(v).click(); }, prod, v); await sleep(250);
        const f=path.join(SHOTS,`${tag}-${prod}-${v==='vDash'?'overview':'desk'}.png`); await ps.screenshot({path:f, fullPage:tag==='mobile'?false:false}); }
      ok(`screenshots ${tag}`, ps.errs.length===0, ps.errs.join('|'));
      await ps.ctx.close();
    }
  } catch(e){ ok('test run crashed', false, e.stack); }
  await browser.close(); sNew.close(); sBase.close();
  const fail=results.filter(r=>!r[0]).length;
  console.log(`\n${results.length-fail}/${results.length} passed`);
  process.exit(fail?1:0);
})();
