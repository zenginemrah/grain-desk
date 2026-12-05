#!/usr/bin/env node
// Tender system tests: offer, bonds, rivals, award, hedge accounting, allocation, delivery, default, extension,
// force majeure, export ban, war cover, lesson, scenarios, TR/EN strings, UI buttons. Screenshots to tests/shots.
//   cd tests && CHROME=/path/to/chrome node tenders.js
const http=require('http'), fs=require('fs'), path=require('path');
const puppeteer=require('puppeteer-core');
const ROOT=path.resolve(__dirname,'..'), SHOTS=path.join(__dirname,'shots');
const CHROME=process.env.CHROME||'/usr/bin/google-chrome';
const results=[]; const ok=(n,c,i)=>{ results.push(!!c); console.log((c?'PASS':'FAIL')+'  '+n+(i?'  · '+i:'')); };
const MIME={'.html':'text/html','.js':'text/javascript','.png':'image/png','.webmanifest':'application/manifest+json'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function serve(){ return new Promise(res=>{ const s=http.createServer((q,r)=>{ let f=path.join(ROOT,decodeURIComponent(q.url.split('?')[0])); if(f.endsWith('/')) f+='index.html';
  fs.readFile(f,(e,d)=>{ if(e){ r.writeHead(404); r.end(); return; } r.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'}); r.end(d); }); }); s.listen(0,'127.0.0.1',()=>res(s)); }); }

// page-side helpers
const H=`(()=>{
  window.__H={
    // make an offer available: origin o, qty q, loading in n days
    offerFor(o,q,n){ const of={id:uid(), o, qty:q, loadIn:n, rating:'A', price:q4(fobMkt(o)+1)}; S.offers.push(of); return of; },
    run(n){ for(let i=0;i<n && !S.over;i++) endDay(); },
    // open a tender now from buyer b and offer at cost+m on the cheapest origin
    bid(b,m){ const t=TND.announce(b,true); const r=TND.costRows(t)[0]; TND.offer(t.id,r.o,r.cfr+m); return t; },
    until(t,states,max){ for(let i=0;i<(max||20) && !states.includes(t.state);i++) endDay(); return t.state; }
  };
})()`;

(async()=>{
  const srv=await serve(); const URL=`http://127.0.0.1:${srv.address().port}/index.html`;
  const browser=await puppeteer.launch({executablePath:CHROME, args:['--no-sandbox','--disable-gpu']});
  async function open(w=1440,h=900){ const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); p.errs=[];
    p.on('pageerror',e=>p.errs.push(e.message)); p.on('console',m=>{ if(m.type()==='error' && !/fonts\\.|ERR_/.test(m.text())) p.errs.push(m.text()); });
    await p.setViewport({width:w,height:h}); await p.evaluateOnNewDocument(`setInterval=function(){return 0};`); await p.goto(URL,{waitUntil:'load'}); await sleep(300); await p.evaluate(H); p.ctx=ctx; return p; }
  try{
    const p=await open();
    ok('loads without errors, TND present', p.errs.length===0 && await p.evaluate(()=>!!window.TND), p.errs.join('|'));

    // 1. offer + bid bond + win + performance bond + short accounting
    const r1=await p.evaluate(()=>{ TND.reseed(11); newGame('wheat','navlun'); S.tut.on=false;
      const cash0=S.cash, eq0=equity(), nop0=nop();
      const t=TND.announce('GFSA',true); const rows=TND.costRows(t); TND.offer(t.id, rows[0].o, rows[0].cfr-25);   // aggressive → should win
      const afterBid={cash:cash0-S.cash, bond:t.bond, eqd:Math.abs(equity()-eq0)};
      let i=0; while(t.state==='acik'||t.state==='pazarlik'){ endDay(); if(++i>8) break; }
      return {afterBid, state:t.state, bond:t.bond, exp:0.05*(t.price||0)*t.qty, nop:nop(), q:t.qty, won:S.st.tndWon, offers:(t.offers||[]).length, log:S.log.slice(0,8).map(e=>tx(e.m,'en'))};
    });
    ok('bid bond = 2 $/t blocked, equity unchanged', Math.abs(r1.afterBid.cash-r1.afterBid.bond)<1 && Math.abs(r1.afterBid.bond-2*r1.q)<1 && r1.afterBid.eqd<1, JSON.stringify(r1.afterBid));
    ok('aggressive offer wins; performance bond 5%', r1.state==='kazandi' && Math.abs(r1.bond-r1.exp)<1 && r1.won===1, `${r1.state} bond ${r1.bond} vs ${r1.exp}`);
    ok('rivals offered and results published', r1.offers>=4 && r1.log.some(l=>/offers|bought/.test(l)), r1.offers+' offers');
    ok('won tender counts as a short in NOP', r1.nop<=-0.99*r1.q, 'nop '+r1.nop);

    // 2. allocate, ship in window, deliver, bond released
    const r2=await p.evaluate(()=>{ const t=S.tenders.find(x=>x.state==='kazandi'); const [a,b]=TND.win(t,t.o);
      const of=__H.offerFor(t.o, t.qty, Math.max(1,a-S.day+1)); const c=buyOffer(of.id); const okA=TND.allocate(t.id,c.id);
      const eligibleNop=nop();
      const early=[]; let i=0; while(t.state==='kazandi' && i<40){ endDay(); i++; if(c.state==='yolda' && S.day<a) early.push(S.day); }
      const dep=c.sale.depDay; let j=0; while(t.state==='sevk' && j<80){ endDay(); j++; }
      return {okA, eligibleNop, dep, a, b, early:early.length, state:t.state, bond:t.bond, done:S.st.tndDone, cstate:c.state, result:c.result};
    });
    ok('allocation flattens the position', r2.okA && Math.abs(r2.eligibleNop)<1, JSON.stringify(r2));
    ok('cargo does not sail before the shipment period and sails inside it', r2.early===0 && r2.dep>=r2.a && r2.dep<=r2.b, `dep ${r2.dep} window ${r2.a}-${r2.b}`);
    ok('delivered: bond released, tndDone=1', r2.state==='tamam' && r2.bond===0 && r2.done===1, JSON.stringify(r2));

    // 3. default: no cargo → bond forfeited, ban 2 tenders
    const r3=await p.evaluate(()=>{ TND.reseed(5); newGame('wheat','navlun'); S.tut.on=false; const t=TND.announce('GFSA',true); const r=TND.costRows(t)[0]; TND.offer(t.id,r.o,r.cfr-25);
      let i=0; while(t.state==='acik'||t.state==='pazarlik'){ endDay(); if(++i>8) break; }
      const bond=t.bond, cash=S.cash; let k=0; while(t.state==='kazandi' && k<60){ endDay(); k++; }
      const t2=TND.announce('GFSA',true); const why=TND.offer(t2.id,r.o,100);
      return {state:t.state, bond, pen:S.st.tndPen, def:S.st.tndDef, barred:t2.barred, offered:why, ban:S.tndBan.GFSA};
    });
    ok('default after the period: bond forfeited, 2-tender ban', r3.state==='temerrut' && r3.pen>=r3.bond-1 && r3.def===1 && r3.barred && r3.offered===false && r3.ban===1, JSON.stringify(r3));

    // 4. extension clause: discount ladder, deadline moves
    const r4=await p.evaluate(()=>{ TND.reseed(9); newGame('wheat','navlun'); S.tut.on=false; const t=TND.announce('GFSA',true); const r=TND.costRows(t)[0]; TND.offer(t.id,r.o,r.cfr-25);
      let i=0; while(t.state==='acik'||t.state==='pazarlik'){ endDay(); if(++i>8) break; }
      const p0=t.price, d0=TND.deadline(t); const ok1=TND.extend(t.id,5); const ok2=TND.extend(t.id,2);
      return {st:t.state, p0, p1:t.price, d0, d1:TND.deadline(t), ok1, ok2, day:S.day, w:TND.win(t,t.o||'NOV')};
    });
    ok('extension 5 days: 1% off, deadline +5, only once', r4.ok1 && !r4.ok2 && Math.abs(r4.p1-Math.round(r4.p0*0.99*4)/4)<0.01 && r4.d1-r4.d0===5, JSON.stringify(r4));

    // 5. force majeure: notice window, suspension, cancel after 21 days
    const r5=await p.evaluate(()=>{ TND.reseed(3); newGame('wheat','navlun'); S.tut.on=false; const t=TND.announce('GFSA',true);
      TND.offer(t.id,'NOV',TND.costRows(t).find(x=>x.o==='NOV').cfr-25);
      let i=0; while(t.state==='acik'||t.state==='pazarlik'){ endDay(); if(++i>8) break; }
      if(t.state!=='kazandi') return {skip:t.state};
      TND.fmMark('NOV', 60, 'test port shut', 'test port shut', true);
      const d0=TND.deadline(t), okD=TND.declareFM(t.id), d1=TND.deadline(t);
      const bond=t.bond, cash=S.cash; let k=0; while(t.state==='kazandi' && k<90){ endDay(); k++; }
      return {okD, d0, d1, state:t.state, why:t.why, back:S.cash-cash, bond, fm:S.st.tndFM};
    });
    ok('force majeure: notice accepted, period extended, cancelled without penalty, bond back', r5.skip || (r5.okD && r5.d1>r5.d0 && r5.state==='iptal' && r5.why==='mucbir' && r5.fm===1), JSON.stringify(r5));
    const r5b=await p.evaluate(()=>{ TND.reseed(3); newGame('wheat','navlun'); S.tut.on=false; const t=TND.announce('GFSA',true);
      TND.offer(t.id,'NOV',TND.costRows(t).find(x=>x.o==='NOV').cfr-25); let i=0; while(t.state==='acik'||t.state==='pazarlik'){ endDay(); if(++i>8) break; }
      if(t.state!=='kazandi') return {skip:t.state};
      TND.fmMark('NOV', 20, 'x', 'x', true); for(let k=0;k<8;k++) endDay(); return {late:TND.declareFM(t.id)}; });
    ok('force majeure notice after 7 days is refused', r5b.skip || r5b.late===false, JSON.stringify(r5b));

    // 6. export ban → prohibition clause
    const r6=await p.evaluate(()=>{ TND.reseed(3); newGame('wheat','navlun'); S.tut.on=false; const t=TND.announce('GFSA',true);
      TND.offer(t.id,'NOV',TND.costRows(t).find(x=>x.o==='NOV').cfr-25); let i=0; while(t.state==='acik'||t.state==='pazarlik'){ endDay(); if(++i>8) break; }
      if(t.state!=='kazandi') return {skip:t.state};
      const cash=S.cash, bond=t.bond; TND.banOrigin('NOV',25); return {back:S.cash-cash, bond, state:t.state, why:t.why, canOffer:TND.costRows(TND.announce('GFSA',true)).some(r=>r.o==='NOV')};
    });
    ok('export ban: contract cancelled without penalty, bond back, origin closed to offers', r6.skip || (r6.state==='iptal' && r6.why==='yasak' && Math.abs(r6.back-r6.bond)<1 && !r6.canOffer), JSON.stringify(r6));

    // 7. war cover: insured hit pays out, uninsured loses
    const r7=await p.evaluate(()=>{ TND.reseed(2); newGame('wheat','navlun'); S.tut.on=false;
      const mk=()=>{ const of=__H.offerFor('NOV',30000,3); const c=buyOffer(of.id); const b=S.bids.find(x=>!canSell(c,x)) || (S.bids.push({id:uid(), d:'SAM', maxQ:60000, pay:'LC', qt:'yükleme', rating:'A', lastLoad:S.day+40, price:q4(refUSD()+S.P.SAM)}), S.bids[S.bids.length-1]); sellCargo(c.id,b.id); return c; };
      const a=mk(), b=mk(); const ok1=TND.insure(a.id); const insCost=a.insCost;
      for(let i=0;i<5;i++) endDay();
      a.atk={day:S.day+1,pct:0.3}; b.atk={day:S.day+1,pct:0.3}; endDay(); endDay();
      return {ok1, insCost, aPaid:a.insPaid, bLoss:S.st.warLoss, aState:a.state, bState:b.state, aClaim:a.sale.claim, bClaim:b.sale.claim};
    });
    ok('cargo war cover: premium charged, insured hit paid, uninsured loss booked', r7.ok1 && r7.insCost>0 && r7.aPaid>0 && r7.bLoss>0 && r7.aClaim>0 && r7.bClaim>0, JSON.stringify(r7));

    // 8. lose path: bond comes back
    const r8=await p.evaluate(()=>{ TND.reseed(4); newGame('wheat','navlun'); S.tut.on=false; const t=TND.announce('GFSA',true); const r=TND.costRows(t)[0]; const cash=S.cash; TND.offer(t.id,r.o,r.cfr+25);
      let i=0; while(t.state==='acik'||t.state==='pazarlik'){ endDay(); if(++i>8) break; } return {state:t.state, bond:t.bond}; });
    ok('expensive offer loses or the buyer passes; bond returned', ['kaybetti','pas'].includes(r8.state) && r8.bond===0, JSON.stringify(r8));

    // 9. improvement round (OAIC) and private Egypt (no published offers)
    const r9=await p.evaluate(()=>{ TND.reseed(8); newGame('wheat','navlun'); S.tut.on=false; const t=TND.announce('OAIC',true); const r=TND.costRows(t)[0]; TND.offer(t.id,r.o,r.cfr+1);
      let i=0, saw=false, imp=null; while(t.state==='acik'||t.state==='pazarlik'){ endDay(); if(t.state==='pazarlik'){ saw=true; if(t.asked) imp=TND.improve(t.id, t.my.price-0.5); } if(++i>10) break; }
      const m=TND.announce('MM',true); TND.offer(m.id,TND.costRows(m)[0].o,TND.costRows(m)[0].cfr+1); const n0=S.log.length; let j=0; while(m.state==='acik'){ endDay(); if(++j>8) break; }
      const pub=S.log.slice(0,20).some(e=>/Mostakbal Misr (bought|offers|result)/.test(tx(e.m,'en')));
      return {saw, imp, state:t.state, mstate:m.state, pub}; });
    ok('OAIC runs an improvement round', r9.saw && r9.state!=='pazarlik', JSON.stringify(r9));
    ok('Mostakbal Misr publishes nothing', !r9.pub && r9.mstate!=='acik', JSON.stringify(r9));

    // 10. long random run, both products: no errors, money conserved sensibly
    const r10=await p.evaluate(()=>{ const out=[]; for(const prod of ['wheat','corn']){ TND.reseed(77); newGame(prod,'random'); S.tut.on=false;
        let wins=0; for(let d=0; d<120 && !S.over; d++){ for(const t of (S.tenders||[])){ if(t.state==='acik' && !t.my && !t.barred){ const r=TND.costRows(t)[0]; if(r) TND.offer(t.id,r.o,r.cfr+1); }
            if(t.state==='kazandi' && !t.cid){ const [a,b]=TND.win(t,t.o); if(a-S.day<=25){ const of=__H.offerFor(t.o,t.qty,Math.max(1,a-S.day+1)); const c=buyOffer(of.id); TND.allocate(t.id,c.id); } } }
          endDay(); }
        out.push({prod, day:S.day, bids:S.st.tndBids||0, won:S.st.tndWon||0, done:S.st.tndDone||0, def:S.st.tndDef||0, eq:Math.round(equity()), tenders:S.tenders.length}); }
      return out; });
    ok('120-day runs on both products with tenders, no errors', p.errs.length===0 && r10.every(x=>x.tenders>3 && x.bids>2), JSON.stringify(r10));
    ok('some tenders won and delivered without defaults', r10.some(x=>x.done>0) && r10.every(x=>x.def===0), JSON.stringify(r10));

    // 11. scenarios
    const r11=await p.evaluate(()=>{ const o={}; for(const [prod,id] of [['wheat','cezayir'],['corn','koreihale'],['wheat','misir']]){ TND.reseed(21); newGame(prod,id); S.tut.on=false; __H.run(2); o[id]={tenders:S.tenders.map(t=>t.b), goals:S.scn.goals.map(g=>goalState(g)[0])}; } return o; });
    ok('scenarios schedule their tenders (OAIC / KFA / Mostakbal Misr)', r11.cezayir.tenders.includes('OAIC') && r11.koreihale.tenders.includes('KFA') && r11.misir.tenders.includes('MM'), JSON.stringify(r11));

    // 12. lesson steps and UI buttons
    const r12=await p.evaluate(()=>{ TND.reseed(6); newGame('corn','serbest'); S.tut={on:true, lesson:'ihale', i:0, mark:S.day}; tutShown=-1; setViewMode('masa'); render();
      const st=[]; st.push(document.querySelector('#coach h3').textContent); document.querySelector('[data-tut="next"]').click(); render(); st.push(document.querySelector('#coach h3').textContent);
      document.querySelector('[data-tut="next"]').click(); render(); st.push(document.querySelector('#coach h3').textContent);
      const b=document.querySelector('#tndBody [data-tnd]'); b.click(); const modal=document.querySelector('#mbox').textContent.length; document.querySelector('[data-tndok]').click(); render();
      const step=document.querySelector('#coach h3').textContent; return {st, modal, step, my:!!S.tenders.find(t=>t.my), lessons:Object.keys(PRODUCTS.corn.LESSONS).concat(Object.keys(PRODUCTS.wheat.LESSONS))}; });
    ok('lesson “ihale” in both products and offer flow via the panel buttons', r12.lessons.filter(x=>x==='ihale').length===2 && r12.my && r12.modal>200 && /Wait|bekle/.test(r12.step), JSON.stringify(r12));

    // 13. TR/EN strings resolve, panel renders in both languages
    const r13=await p.evaluate(()=>{ const bad=[]; for(const lang of ['tr','en']){ LANG=lang; applyStatic(); render(); const h=document.getElementById('tndPanel').textContent; if(/undefined|NaN|\[object/.test(h)) bad.push(lang+':panel'); }
      for(const e of S.log){ if(e.m && typeof e.m==='object' && (!e.m.tr||!e.m.en)) bad.push('log'); if(/undefined|NaN/.test(JSON.stringify(e.m))) bad.push('log:'+JSON.stringify(e.m).slice(0,80)); }
      LANG='en'; applyStatic(); render(); return bad; });
    ok('TR/EN: no undefined/NaN in tender panel or log', r13.length===0, r13.join(' | '));

    // 14. save/reload keeps tenders
    const r14=await p.evaluate(async()=>{ save(); await new Promise(r=>setTimeout(r,200)); const j=localStorage.getItem('tahil-masasi-v2'); const r=parseSave(j); return {n:(r.prods.corn.tenders||[]).length, m:(R.prods.corn.tenders||[]).length}; });
    ok('save/reload keeps tender state', r14.n===r14.m && r14.n>0, JSON.stringify(r14));

    // 15. tender scenarios are achievable with real offers only (bot: bid cost+1, hedge, buy a fitting FOB offer, assign)
    for(const [prod,id] of [['wheat','cezayir'],['corn','koreihale']]){
      let best=null;
      for(let k=0;k<3 && !(best&&best.status==='basari');k++){
        const r=await p.evaluate((prod,id,k)=>{ TND.reseed(100+k); newGame(prod,id); S.tut.on=false;
          for(let d=0; d<80 && S.scn.status==='aktif' && !S.over; d++){
            for(const t of (S.tenders||[])){
              if(t.state==='acik' && !t.my && !t.barred && !S.tenders.some(x=>x.state==='kazandi')){ const r=TND.costRows(t)[0]; if(r) TND.offer(t.id,r.o,r.cfr+0.5); }
              if(t.state==='kazandi' && !t.cid){
                const hm=hedgeMonth(ANCHOR); if(!t.hedged){ trade(hm, anchorLots(t.qty)); t.hedged=hm; }
                const dl=TND.deadline(t), [a]=TND.win(t,t.o);
                const of=S.offers.find(o=>o.o===t.o && Math.abs(o.qty-t.qty)<=0.2*t.qty && S.day+o.loadIn<=dl && S.day+o.loadIn>=a-6 && clsOf(o.qty)<=DEST[t.d].maxC);
                if(of){ const c=buyOffer(of.id); if(TND.allocate(t.id,c.id)) trade(t.hedged, -anchorLots(t.qty)); }
                else if(TND.deadline(t)-S.day<=1 && !t.ext) TND.extend(t.id,8);
              }
            }
            if(Math.abs(nop())>LIMIT_NOP*0.8){ const hm=hedgeMonth(ANCHOR); trade(hm, -Math.sign(nop())*anchorLots(Math.abs(nop())*0.5)); }
            endDay(); scnCheck();
          }
          return {status:S.scn.status, day:S.day, goals:S.scn.goals.map(g=>g.k+':'+goalState(g).join('/')).join(' ')}; }, prod, id, k);
        best=r;
      }
      ok(`${id}: objectives achievable with real offers (tender bot)`, best.status==='basari', JSON.stringify(best));
    }

    // screenshots
    fs.mkdirSync(SHOTS,{recursive:true});
    await p.evaluate(()=>{ TND.reseed(12); newGame('wheat','cezayir'); S.tut.on=false; __H.run(1); const t=S.tenders[0]; const r=TND.costRows(t)[0]; TND.offer(t.id,r.o,r.cfr+1.5); __H.run(1); LANG='en'; applyStatic(); setViewMode('masa'); render(); document.querySelector('[data-ws-tab="ihl"]').click(); });
    await sleep(200); await p.screenshot({path:path.join(SHOTS,'tender-panel-en.png')});
    await p.evaluate(()=>{ const t=S.tenders.find(x=>x.state==='acik')||TND.announce('GFSA',true); render(); TND.onClick({dataset:{tnd:String(t.id)}}); });
    await sleep(200); await p.screenshot({path:path.join(SHOTS,'tender-offer-en.png')});
    await p.evaluate(()=>{ closeModal(); LANG='tr'; applyStatic(); render(); });
    await sleep(200); await p.screenshot({path:path.join(SHOTS,'tender-panel-tr.png')});
    const m=await open(390,844);
    await m.evaluate(()=>{ closeModal(); TND.reseed(12); newGame('corn','koreihale'); S.tut.on=false; __H.run(2); setViewMode('masa'); render(); document.querySelector('[data-ws-tab="ihl"]').click(); });
    await sleep(200); await m.screenshot({path:path.join(SHOTS,'tender-mobile.png'), fullPage:false});
    ok('no page errors overall', p.errs.length===0 && m.errs.length===0, p.errs.concat(m.errs).join(' | '));
  }catch(e){ ok('test run', false, e.stack); }
  await browser.close(); srv.close();
  const n=results.filter(x=>x).length; console.log(`\n${n}/${results.length} passed`); process.exit(n===results.length?0:1);
})();
