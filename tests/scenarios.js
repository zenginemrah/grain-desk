#!/usr/bin/env node
// Corn scenario tests (agent B): every corn scenario starts on its real date and level, survives 45+ days of a
// simple trading bot (buy, hedge on CBOT, sell to a legal buyer, lift the hedge, roll), never produces NaN,
// ends with a status, and its news resolves in TR and EN. Screenshots: scenario picker + one brief (1440px).
//   cd tests && node scenarios.js        (then run node smoke.js for the wheat identity check)
const http=require('http'), fs=require('fs'), path=require('path');
let puppeteer; try{ puppeteer=require('puppeteer-core'); }catch(e){ puppeteer=require(require.resolve('puppeteer-core',{paths:[process.cwd(),'/tmp/pp']})); }
const ROOT=path.resolve(__dirname,'..'), SHOTS=path.join(__dirname,'shots');
const CHROME=process.env.CHROME||'/usr/bin/google-chrome';
const results=[]; const ok=(name,cond,info)=>{ results.push([!!cond,name,info||'']); console.log((cond?'PASS':'FAIL')+'  '+name+(info?'  · '+info:'')); };
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const MIME={'.html':'text/html','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.css':'text/css'};
function serve(dir){ return new Promise(res=>{ const s=http.createServer((q,r)=>{ let f=path.join(dir,decodeURIComponent(q.url.split('?')[0])); if(f.endsWith('/')) f+='index.html';
  fs.readFile(f,(e,d)=>{ if(e){ r.writeHead(404); r.end(); return; } r.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'}); r.end(d); }); });
  s.listen(0,'127.0.0.1',()=>res(s)); }); }

const EXPECT=['etanol2008','kuraklik2012','mir162','cin2020','safrinha2021','isgal2022','koridor','arjantin2023','panama','meksika','karadeniz2026','abdcin2026'];

// page-side bot: runs one scenario, returns a report
const BOT = function(id, minDays){
  const bad=[]; const chk=(tag,v)=>{ if(typeof v!=='number' || !isFinite(v)) bad.push(tag+'='+v); };
  newGame('corn', id); S.tut.on=false;
  const sc=PRODUCTS.corn.SCN.find(x=>x.id===id);
  const rep={id, start:curDate(), want:sc.start, X0:S.X, lv:sc.lv, goals:S.scn.goals.length, days:S.scn.deadline+1, bought:0, sold:0, lifted:0, rolled:0, errs:[]};
  const lotsOf=c=>anchorLots(c.qty);
  let d=0;
  try{
    while(d<Math.max(70,S.scn.deadline+3) && !S.over){
      // roll futures that expire within 6 days
      for(const id2 of Object.keys(S.fut)){ if(diffD(curDate(), expOf(id2))<=6){ const l=S.fut[id2].lots, nx=contracts(instOf(id2)).find(c=>c.exp>addD(curDate(),20)); trade(id2,-l); if(nx) trade(nx.id,l); rep.rolled++; } }
      // buy when flat and liquid enough
      if(physLong()===0 && S.cargos.filter(c=>c.state!=='tamam'&&c.state!=='iptal').length<2 && S.offers.length && freeCash()>30e6){
        const of=S.offers.slice().sort((a,b)=>a.price-b.price)[0]; const c=buyOffer(of.id);
        if(c){ rep.bought++; trade(hedgeMonth(ANCHOR), -lotsOf(c)); }
      }
      // sell unsold cargoes to the best legal bid, then lift the hedge
      for(const c of S.cargos.filter(c=>!c.sale && c.state!=='iptal')){
        const bb=bestBidFor(c); if(!bb) continue;
        sellCargo(c.id, bb.b.id); if(!c.sale) continue; rep.sold++;
        if(!bb.b.efp){ const hm=Object.keys(S.fut).find(k=>S.fut[k].lots<0); if(hm){ trade(hm, Math.min(lotsOf(c), -S.fut[hm].lots)); rep.lifted++; } }
      }
      endDay(); d++;
      chk('X',S.X); chk('target',S.target); chk('carry',S.carry); chk('fIdx',S.fIdx); chk('cash',S.cash); chk('margin',S.margin); chk('equity',equity()); chk('nop',nop());
      for(const o in S.B) chk('B.'+o,S.B[o]); for(const k in S.P) chk('P.'+k,S.P[k]);
      for(const o of S.offers) chk('offer',o.price); for(const b of S.bids) chk('bid',bidPrice(b));
      for(const c of S.cargos){ chk('buy',c.buyPrice); if(c.sale){ chk('freight',c.sale.freight); if(c.sale.price!=null) chk('sale',c.sale.price); } if(c.result!=null) chk('result',c.result); }
      for(const g of S.scn.goals){ const [st,pr]=goalState(g); if(!['tamam','bekliyor','basarisiz'].includes(st)) bad.push('goal '+g.k+' status '+st); if(/NaN|undefined/.test(String(pr))) bad.push('goal '+g.k+' text '+pr); }
      if(bad.length) break;
      if(d>=minDays && S.scn.status!=='aktif') break;
    }
  }catch(e){ rep.errs.push(e.stack||String(e)); }
  rep.ran=d; rep.status=S.scn.status; rep.over=S.over; rep.bad=[...new Set(bad)].slice(0,8); rep.Xend=S.X; rep.dateEnd=curDate();
  rep.goalSt=S.scn.goals.map(g=>g.k+':'+goalState(g)[0]);
  // news lines (corn product, scenario period) resolve in both languages
  const lines=S.log.filter(e=>e.p==='corn');
  rep.newsN=lines.filter(e=>e.t==='haber').length;
  rep.badNews=lines.filter(e=>!(e.m && typeof e.m.tr==='string' && typeof e.m.en==='string' && e.m.tr.trim() && e.m.en.trim()) || /undefined|NaN|\[object/.test((e.m&&e.m.tr)+(e.m&&e.m.en))).map(e=>JSON.stringify(e.m).slice(0,120)).slice(0,5);
  rep.trEqEn=lines.filter(e=>e.m && e.m.tr===e.m.en && e.m.tr.length>40).length;
  // brief + goal texts in both languages
  rep.texts=['tr','en'].map(l=>[tx(S.scn.ad,l), tx(S.scn.brief,l), ...S.scn.goals.map(g=>tx(g.x,l))].join(' | '));
  rep.access=JSON.stringify(PRODUCTS.corn.access); rep.war=PRODUCTS.corn.warRisk&&PRODUCTS.corn.warRisk.ODS; rep.pan=PRODUCTS.corn.panamaDelay;
  return rep;
};


// page-side goal-seeking bot: back-to-back trades (buy FOB + sell CFR the same day, so no flat-price risk) that
// prefer the routes the objectives ask for and avoid the traps the brief warns about. Shows objectives are achievable.
const SMART = function(id){
  newGame('corn', id); S.tut.on=false; const P=PRODUCTS.corn, goals=S.scn.goals;
  const gOf=k=>goals.filter(g=>g.k===k);
  const pend=g=>goalState(g)[0]!=='tamam';
  const US=['GLF','PNW'];
  let n=0;
  while(n<=S.scn.deadline+1 && S.scn.status==='aktif' && !S.over){
    if(gOf('put').length && !S.st.putBought){ const hm=hedgeMonth(ANCHOR); tradeOpt(hm,'P',strikes(hm)[3],5); }
    for(const id2 of Object.keys(S.fut)){ if(diffD(curDate(), expOf(id2))<=6){ const l=S.fut[id2].lots, nx=contracts(instOf(id2)).find(c=>c.exp>addD(curDate(),20)); trade(id2,-l); if(nx) trade(nx.id,l); } }
    let tries=0;
    while(tries++<2 && S.cargos.filter(c=>c.state!=='tamam'&&c.state!=='iptal').length<5 && freeCash()>28e6){
      let best=null;
      for(const of of S.offers){
        const loadD=addD(curDate(),of.loadIn);
        if(of.o==='ODS' && gOf('odsHit').some(g=>g.until && loadD>=addD(g.until,-1))) continue;
        if(of.o==='ODS' && gOf('war').some(g=>((S.scn.k&&S.scn.k.war)||0)+(P.warODS?P.warODS():0)*of.qty>g.v*0.9)) continue;
        const c={o:of.o,qty:of.qty,cls:clsOf(of.qty),loadDay:S.day+of.loadIn,state:'bekliyor',sale:null};
        for(const b of S.bids){ if(b.efp || canSell(c,b)) continue;
          if(US.includes(of.o) && b.d==='CHN' && gOf('reject').length && curDate()<'2013-12-01') continue;
          const m=b.price-freight(c.o,b.d,c.cls)-of.price;
          const want=goals.some(g=>pend(g) && ((g.k==='sold' && (!g.after||curDate()>=g.after) && (!g.o||g.o.includes(of.o)) && (!g.d||g.d.includes(b.d)) && (!g.nd||!g.nd.includes(b.d))) || (g.k==='odsProfit' && of.o==='ODS' && m>=(g.m||0)+0.5) || (g.k==='dest' && g.d===b.d)));
          const sc=m+(want?25:0);
          if(m>(want?0.3:1.5) && (!best||sc>best.sc)) best={of,b,m,sc}; } }
      if(!best) break;
      const c=buyOffer(best.of.id); if(!c) break; sellCargo(c.id,best.b.id);
    }
    endDay(); n++;
  }
  return {id, status:S.scn.status, goals:goals.map(g=>g.k+':'+goalState(g)[0]+(goalState(g)[1]?'('+goalState(g)[1]+')':'')).join(' '), day:S.day, eq:equity()};
};

(async()=>{
  const sNew=await serve(ROOT), URL=`http://127.0.0.1:${sNew.address().port}/index.html`;
  const browser=await puppeteer.launch({executablePath:CHROME, args:['--no-sandbox','--disable-gpu']});
  async function open({width=1440,height=900,pre=null}={}){
    const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); p.errs=[];
    p.on('pageerror',e=>p.errs.push('pageerror: '+e.message));
    p.on('console',m=>{ if(m.type()==='error'){ const t=m.text(); if(!/fonts\.(googleapis|gstatic)|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|ERR_TUNNEL|ERR_PROXY/.test(t+(m.location().url||''))) p.errs.push('console: '+t); } });
    await p.setViewport({width,height});
    await p.evaluateOnNewDocument(`(()=>{ const si=window.setInterval; window.setInterval=function(fn,ms){ if(ms===1000) return 0; return si.apply(this,arguments); }; })();`);
    if(pre) await p.evaluateOnNewDocument(pre);
    await p.goto(URL,{waitUntil:'load'}); await sleep(300); p.ctx=ctx; return p;
  }
  try{
    const p=await open();
    ok('page loads without errors', p.errs.length===0, p.errs.join(' | '));
    const ids=await p.evaluate(()=>PRODUCTS.corn.SCN.map(s=>s.id));
    ok('corn has the 12 scenarios (+ free play)', EXPECT.every(x=>ids.includes(x)) && ids.length>=12, ids.join(','));
    for(const id of ids){
      const r=await p.evaluate(`(${BOT})(${JSON.stringify(id)},45)`);
      const lvOk = r.lv==null || Math.abs(r.X0-r.lv)<0.5;
      ok(`${id}: starts ${r.want} at ${r.lv??'default'}¢`, r.start===r.want && lvOk && r.goals>=3 && r.goals<=5 && r.days>=30 && r.days<=90, `date ${r.start}, X ${r.X0.toFixed(1)}, goals ${r.goals}, days ${r.days}`);
      ok(`${id}: ${r.ran} days of bot trading, no exceptions, no NaN`, !r.errs.length && !r.bad.length && r.ran>=Math.min(45,r.days), (r.errs[0]||'')+(r.bad.join(','))+` · bought ${r.bought} sold ${r.sold} lifted ${r.lifted} rolled ${r.rolled} · X end ${r.Xend.toFixed(1)} (${r.dateEnd})`);
      ok(`${id}: scenario ended with a status`, r.status==='basari'||r.status==='basarisiz', `${r.status} · ${r.goalSt.join(' ')}`);
      ok(`${id}: news TR+EN resolve`, r.newsN>=3 && !r.badNews.length && r.trEqEn===0 && r.texts.every(t=>!/undefined|NaN|\[object/.test(t)) && r.texts[0]!==r.texts[1], `${r.newsN} headlines ${r.badNews.join(' / ')}`);
      if(process.env.VERBOSE) console.log('      ', r.access, 'war', r.war, 'pan', r.pan);
    }
    // objectives are achievable: a goal-seeking bot wins every scenario in at least one of 3 tries
    // (tender scenarios need a tender bot: covered in tenders.js)
    for(const id of ids.filter(x=>x!=='koreihale')){
      let won=null, last=null;
      for(let t=0;t<3 && !won;t++){ const r=await p.evaluate(`(${SMART})(${JSON.stringify(id)})`); last=r; if(r.status==='basari') won=r; }
      ok(`${id}: objectives achievable (goal-seeking bot)`, !!won, `${(won||last).status} day ${(won||last).day} · ${(won||last).goals}`);
    }
    // scripted world checks
    const w=await p.evaluate(()=>{ const o={}; const run=(id,n)=>{ newGame('corn',id); for(let i=0;i<n;i++) endDay(); };
      run('isgal2022',4); o.ods=PRODUCTS.corn.access.ODS_open; o.odsOffers=S.offers.filter(x=>x.o==='ODS').length; o.x=S.X;
      run('mir162',12); o.rej=PRODUCTS.corn.access.CHN_rejects_US;
      run('kuraklik2012',56); o.x12=S.X; o.date12=curDate();
      run('karadeniz2026',25); o.war=PRODUCTS.corn.warRisk.ODS;
      return o; });
    ok('scripted history: Odesa shuts on 24-Feb-22, China rejects US corn, 2012 drought ~849¢, Black Sea war risk rises', w.ods===false && w.odsOffers===0 && w.rej===true && w.x12>800 && w.war>=20, JSON.stringify(w));
    // save mid-scenario → reload → the script carries on (Odesa shuts on day 3 after the reload)
    await p.evaluate(()=>{ newGame('corn','isgal2022'); onProductChange(); endDay(); endDay(); save(); });
    await p.reload({waitUntil:'load'}); await sleep(300);
    const rl=await p.evaluate(()=>{ closeModal(); const before=S.scn.id+'@'+curDate(); endDay(); endDay(); return {before, ods:PRODUCTS.corn.access.ODS_open, date:curDate(), news:S.log.filter(e=>e.p==='corn'&&e.t==='haber').length}; });
    ok('save → reload mid-scenario: script continues', rl.before==='isgal2022@2022-02-23' && rl.ods===false && p.errs.length===0, JSON.stringify(rl)+' '+p.errs.join('|'));
    ok('no page errors during scenario runs', p.errs.length===0, p.errs.join(' | '));
    await p.ctx.close();

    // screenshots (1440px): new-game picker and the 2012 brief
    fs.mkdirSync(SHOTS,{recursive:true});
    for(const lang of ['en','tr']){
      const ps=await open({pre:`localStorage.setItem('tahil-masasi-lang','${lang}');`});
      await ps.evaluate(()=>{ closeModal(); document.getElementById('btnNew').click(); }); await sleep(250);
      await ps.screenshot({path:path.join(SHOTS,`scn-picker-${lang}.png`)});
      await ps.evaluate(()=>{ closeModal(); newGame('corn','kuraklik2012'); onProductChange(); S.tut.on=false; render(); scnModal(); }); await sleep(300);
      await ps.screenshot({path:path.join(SHOTS,`scn-brief-kuraklik2012-${lang}.png`)});
      await ps.evaluate(()=>{ closeModal(); newGame('corn','karadeniz2026'); onProductChange(); S.tut.on=false; for(let i=0;i<22;i++) endDay(); render(); document.getElementById('vDesk').click(); }); await sleep(300);
      await ps.screenshot({path:path.join(SHOTS,`scn-desk-karadeniz2026-${lang}.png`)});
      ok(`screenshots ${lang} (picker, brief, desk)`, ps.errs.length===0, ps.errs.join('|'));
      await ps.ctx.close();
    }
  }catch(e){ ok('test run crashed', false, e.stack); }
  await browser.close(); sNew.close();
  const fail=results.filter(r=>!r[0]).length;
  console.log(`\n${results.length-fail}/${results.length} passed`);
  process.exit(fail?1:0);
})();
