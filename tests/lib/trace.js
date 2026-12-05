// Page-side helpers for the smoke test. Injected with page.evaluateOnNewDocument / page.evaluate.
// Works against BOTH the baseline (single-product v17) and the multi-product engine, because it only
// uses engine functions that exist in both: newGame, buyOffer, trade, hedgeMonth, tradeOpt, tradeFwd,
// sellCargo, bestBidFor, endDay, equity, nop, closeFwd, closeOpt, contracts, strikes.

// Seeded Math.random (mulberry32) + a queue of forced values; installed before any page script runs.
exports.prng = `(()=>{
  let s=1;
  window.__force=[];
  const f=function(){ if(window.__force.length) return window.__force.shift();
    s|=0; s=s+0x6D2B79F5|0; let t=Math.imul(s^s>>>15,1|s); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; };
  Math.random=f;
  window.__rngSeed=x=>{ s=x|0; window.__force=[]; };
  // freeze the intraday feed so the random stream only moves when the test calls the engine
  const si=window.setInterval; window.setInterval=function(fn,ms){ if(ms===1000) return 0; return si.apply(this,arguments); };
})();`;

// Runs one deterministic wheat trade cycle and returns a trace of key numbers.
// startFn: source of a function that starts the game (differs between baseline and new engine).
exports.cycle = function(seed, scIdx, nScn, multi){
  __rngSeed(seed); __force.push((scIdx+0.5)/nScn);
  if(multi) newGame('wheat'); else newGame();
  const T=[];
  const r6=x=>x==null?x:Math.round(x*1e6)/1e6;
  const ast=()=>S.ast||S.st;
  const snap=tag=>T.push({tag, day:S.day, cash:r6(S.cash), eq:r6(equity()), X:r6(S.X), FX:r6(S.FX), margin:r6(S.margin), nop:r6(nop()),
    B:Object.values(S.B).map(r6), P:Object.values(S.P).map(r6), fIdx:r6(S.fIdx),
    offers:S.offers.map(o=>[o.o,o.qty,o.price,o.rating]), bids:S.bids.map(b=>[b.d,b.price,b.efp&&b.efp.basis,b.pay]),
    cargos:S.cargos.map(c=>[c.o,c.qty,c.state,c.buyPrice,c.sale&&c.sale.price,r6(c.result)]),
    fut:Object.keys(S.fut).map(k=>[k,S.fut[k].lots,r6(S.fut[k].ref)]),
    st:['futReal','optCash','fwdReal','fees','storage','demurrage','claims','breaches','forced','defaults','done','physMargin','unhedgedDays'].map(k=>r6(S.st[k])),
    interest:r6(ast().interest), maxDD:r6(ast().maxDD), scn:S.scn&&[S.scn.id,S.scn.status], log:S.log.filter(e=>!e.p||e.p==='wheat').length});
  snap('start:'+S.scn.id);
  const of=S.offers[0]; const c=buyOffer(of.id);
  const hm=hedgeMonth('EUR'); trade(hm, -Math.round(c.qty/50));
  const fid=contracts('EUR')[1].id; tradeOpt(fid,'P',strikes(fid)[3],10);
  tradeFwd(30,-5e6);
  snap('hedged');
  for(let i=0;i<3;i++){ endDay(); snap('d'+i); }
  const bb=bestBidFor(c);
  if(bb){ sellCargo(c.id, bb.b.id); if(!bb.b.efp) trade(hm, Math.round(c.qty/50)); }
  snap('sold');
  for(let i=0;i<70 && c.state!=='tamam' && !S.over;i++){ endDay(); snap('e'+i); }
  for(const f of S.fwd.slice()) closeFwd(f.id);
  for(const k of Object.keys(S.opt)) closeOpt(k);
  snap('end');
  return T;
};
