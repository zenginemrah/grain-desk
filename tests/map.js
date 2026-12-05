#!/usr/bin/env node
// Grain Desk map test (corn map + wheat map identity). Headless Chrome via puppeteer-core.
//   cd tests && node map.js        Env: CHROME=/usr/bin/google-chrome  BASE_MAP=<git ref of the reference map.js, default 580cb44>
const http=require('http'), fs=require('fs'), path=require('path'), os=require('os'), {execSync}=require('child_process');
let puppeteer; try{ puppeteer=require('puppeteer-core'); }catch(e){ puppeteer=require(require.resolve('puppeteer-core',{paths:[process.cwd(),'/tmp/pp']})); }
const TR=require('./lib/trace.js');
const ROOT=path.resolve(__dirname,'..'), SHOTS=path.join(__dirname,'shots');
const CHROME=process.env.CHROME||'/usr/bin/google-chrome', REF=process.env.BASE_MAP||'75b99d3';
const results=[]; const ok=(name,cond,info)=>{ results.push([!!cond,name,info||'']); console.log((cond?'PASS':'FAIL')+'  '+name+(info?'  · '+info:'')); };
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ORIGS=['GLF','PNW','SAN','PAR','ROS','ODS'], DESTS=['CHN','JPN','KOR','MEX','ESP','EGY','TUR'];

// current repo copied next to a build whose map.js is the reference commit's
const BASE=fs.mkdtempSync(path.join(os.tmpdir(),'gd-mapbase-'));
for(const f of fs.readdirSync(ROOT)) if(!['.git','tests','node_modules'].includes(f)) execSync(`cp -r "${path.join(ROOT,f)}" "${BASE}/"`);
fs.writeFileSync(path.join(BASE,'map.js'), execSync(`git -C "${ROOT}" show ${REF}:map.js`));
const MIME={'.html':'text/html','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.css':'text/css'};
function serve(dir){ return new Promise(res=>{ const s=http.createServer((q,r)=>{ let f=path.join(dir,decodeURIComponent(q.url.split('?')[0])); if(f.endsWith('/')) f+='index.html';
  fs.readFile(f,(e,d)=>{ if(e){ r.writeHead(404); r.end(); return; } r.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'}); r.end(d); }); });
  s.listen(0,'127.0.0.1',()=>res(s)); }); }

(async()=>{
  const sNew=await serve(ROOT), sBase=await serve(BASE);
  const NEW=`http://127.0.0.1:${sNew.address().port}/index.html`, OLD=`http://127.0.0.1:${sBase.address().port}/index.html`;
  const browser=await puppeteer.launch({executablePath:CHROME, args:['--no-sandbox','--disable-gpu']});
  async function open(url,{width=1440,height=900}={}){
    const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); p.errs=[];
    p.on('pageerror',e=>p.errs.push('pageerror: '+e.message));
    p.on('console',m=>{ if(m.type()==='error'){ const t=m.text(); if(!/fonts\.(googleapis|gstatic)|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|ERR_TUNNEL|ERR_PROXY/.test(t+(m.location().url||''))) p.errs.push('console: '+t); } });
    await p.setViewport({width,height}); await p.evaluateOnNewDocument(TR.prng);
    await p.evaluateOnNewDocument("localStorage.setItem('tahil-masasi-lang','en');");
    await p.goto(url,{waitUntil:'load'}); await sleep(300); p.ctx=ctx; return p;
  }
  try{
    // ---- 1. wheat map markup identical to the reference commit's map.js (all wheat views, selection, a ship at sea)
    const grab=`(async()=>{ closeModal(); newGame('wheat','misir'); S.tut.on=false; closeModal();
      const out={}; document.getElementById('vMap').click(); await new Promise(r=>setTimeout(r,80));
      const svg=()=>(document.getElementById('mapSvg').outerHTML+'|'+document.getElementById('mapCard').innerHTML+'|'+document.getElementById('mapViews').innerHTML).replace(/data-(f?ship)="\\d+"/g,'data-$1="#"');   // cargo ids come from a global counter that differs between the two pages
      for(const v of Object.keys(PM.MAP.views)){ document.querySelector('#mapViews [data-view="'+v+'"]').click(); out[v]=svg(); }
      document.querySelector('#mapViews [data-view="dunya"]').click(); mapSelect({o:'NOV'}); out.selO=svg(); mapSelect({o:'NOV',d:'JKT'}); out.selOD=svg(); mapSelect({o:'BBL',d:'MER'}); out.selBBL=svg();
      const of=S.offers[0], c=buyOffer(of.id); let bb=bestBidFor(c), n=0; while(!bb&&n<10){ endDay(); n++; bb=bestBidFor(c); } if(bb) sellCargo(c.id,bb.b.id);
      n=0; while(c.state!=='yolda' && n<40){ endDay(); n++; } S.tick=0; mapSelect({}); out.ship=svg(); mapSelect({ship:c.id}); out.shipSel=svg(); out.state=c.state;
      return out; })()`;
    const pn=await open(NEW), po=await open(OLD);
    const a=await po.evaluate(grab), b=await pn.evaluate(grab);
    for(const k of Object.keys(a)){ if(k==='state') continue; ok(`wheat map identical to ${REF}: ${k}`, a[k]===b[k], a[k]===b[k]?`${a[k].length} chars`:'differs'); }
    if(a.ship!==b.ship){ let k=0; while(a.ship[k]===b.ship[k]) k++; console.log('   ship diff at',k,'\n   OLD',a.ship.slice(k-150,k+200),'\n   NEW',b.ship.slice(k-150,k+200)); }
    ok('wheat ship was at sea in the comparison', a.state==='yolda' && b.state==='yolda', a.state+'/'+b.state);
    await po.ctx.close();

    // ---- 2. corn: 13 ports, every pair has a sea route, routes avoid land
    const corn=await pn.evaluate(async()=>{ newGame('corn','random'); S.tut.on=false; closeModal(); document.getElementById('vMap').click(); await new Promise(r=>setTimeout(r,80));
      mapSelect({}); const ports=[...document.querySelectorAll('#mPorts [data-port]')].map(g=>g.dataset.port);
      const views=[...document.querySelectorAll('#mapViews [data-view]')].map(b=>b.dataset.view), def=document.querySelector('#mapViews .on').dataset.view;
      return {ports, views, def, land:mapLand().length}; });
    ok('corn map renders all 13 port nodes', corn.ports.length===13 && [...ORIGS,...DESTS].every(k=>corn.ports.includes(k)), corn.ports.join());
    ok('corn views: world (default), americas, Asia-Pacific, Black Sea-Med', corn.views.join()==='dunya,amerika,asya,karadeniz-akdeniz' && corn.def==='dunya', corn.views.join()+' default '+corn.def);
    const rt=await pn.evaluate((O,D)=>{ const M=PM.MAP, W=2*Math.PI*1000/((M.proj.lon1-M.proj.lon0)*Math.PI/180), land=mapLand().map(p=>p.map(([lo,la])=>mapProject(lo,la)));
      const inside=(x,y)=>{ let c=false; for(const poly of land){ let ins=false; for(let i=0,j=poly.length-1;i<poly.length;j=i++){ const [xi,yi]=poly[i],[xj,yj]=poly[j]; if((yi>y)!==(yj>y) && x<(xj-xi)*(y-yi)/(yj-yi)+xi) ins=!ins; } if(ins) return true; } return false; };
      const narrow=new Set(['BOSN','BOS','MAR','DARS','SUEZS','GS1','GS2']);   // Bosphorus, Dardanelles, Gulf of Suez: too narrow for the shared simplified polygons (wheat draws them the same way)
      const canal=new Set(['PANA-PANP','PANP-PANA',M.canal.join('-'),M.canal.slice().reverse().join('-')]);
      const res=[]; for(const o of O) for(const d of D){ const r=mapRoute(o,d); const bad=[]; let okp=r.path[0]===o && r.path[r.path.length-1]===d && r.path.length>2 && r.L>0 && isFinite(r.L);
        const viaCanal=r.path.some((k,i)=>i&&canal.has(r.path[i-1]+'-'+k));
        for(let i=1;i<r.pts.length;i++){ if(canal.has(r.path[i-1]+'-'+r.path[i]) || (narrow.has(r.path[i-1])&&narrow.has(r.path[i]))) continue; const a=r.pts[i-1], b=r.pts[i], n=60;
          for(let s=0;s<=n;s++){ const x=a[0]+(b[0]-a[0])*s/n, y=a[1]+(b[1]-a[1])*s/n, xx=((x%W)+W)%W;
            const rad=(i===1&&o==='ROS')?14:(i===1||i===r.pts.length-1)?5:0; if(rad){ const e=i===1?r.pts[0]:r.pts[r.pts.length-1]; if(Math.hypot(x-e[0],y-e[1])<rad) continue; }
            if(inside(xx,y)){ bad.push(r.path[i-1]+'>'+r.path[i]+'@'+(s/n).toFixed(2)); break; } } }
        res.push({o,d,okp,bad:[...new Set(bad)],nodes:r.path.length,via:viaText(o,d)}); }
      function viaText(o,d){ const r=mapRoute(o,d); return PM.MAP.via.filter(v=>v.all.every(n=>r.path.includes(n))).map(v=>v.n.en); }
      return res; }, ORIGS, DESTS);
    const noRoute=rt.filter(r=>!r.okp), crossing=rt.filter(r=>r.bad.length);
    ok('every origin-destination pair (42) has a sea route', rt.length===42 && !noRoute.length, noRoute.map(r=>r.o+'-'+r.d).join());
    ok('no route crosses land (sampled in the drawn projection; canal edges excepted)', !crossing.length, crossing.map(r=>`${r.o}-${r.d}: ${r.bad.join(' ')}`).join(' | '));
    const via=Object.fromEntries(rt.map(r=>[r.o+'-'+r.d,r.via.join('+')]));
    ok('GLF->Asia via Panama, SAN/PAR/ROS->Asia via the Cape, ODS->Asia via Suez, PNW->Asia direct', ['CHN','JPN','KOR'].every(d=>via['GLF-'+d].includes('Panama') && ['SAN','PAR','ROS'].every(o=>via[o+'-'+d].includes('Cape')) && via['ODS-'+d].includes('Suez') && !via['PNW-'+d].match(/Panama|Suez|Cape/)),
       ['GLF-JPN','SAN-CHN','ROS-KOR','ODS-CHN','PNW-JPN','PNW-ESP','SAN-ESP','ODS-ESP','GLF-ESP','GLF-MEX'].map(k=>k+': '+via[k]).join(' · '));
    // route length must agree in order of magnitude with the freight model's nm
    const nm=await pn.evaluate((O,D)=>{ const out=[]; for(const o of O) for(const d of D){ const r=mapRoute(o,d); let s=0; for(let i=1;i<r.path.length;i++) s+=hav(PM.MAP.nodes[r.path[i-1]],PM.MAP.nodes[r.path[i]]); out.push([o,d,Math.round(s),DIST[o][d][0]]); }
      function hav([l1,p1],[l2,p2]){ const r=Math.PI/180, d=Math.sin((p2-p1)*r/2)**2+Math.cos(p1*r)*Math.cos(p2*r)*Math.sin((l2-l1)*r/2)**2; return 2*3440*Math.asin(Math.sqrt(d)); }
      return out; }, ORIGS, DESTS);
    const off=nm.filter(([o,d,m,e])=>Math.abs(m-e)/e>0.35);
    ok('drawn route length within 35% of DIST nautical miles for every pair', !off.length, off.map(([o,d,m,e])=>`${o}-${d} ${m} vs ${e}`).join(' · ') || `max dev ${Math.round(Math.max(...nm.map(([o,d,m,e])=>Math.abs(m-e)/e))*100)}%`);

    // ---- 3. ships on the corn routes: positions at several progress points stay on the drawn polyline
    const ships=await pn.evaluate(async()=>{ newGame('corn','random'); S.tut.on=false; closeModal(); document.getElementById('vMap').click(); mapSelect({});
      const pairs=[['GLF','JPN'],['GLF','CHN'],['GLF','MEX'],['PNW','KOR'],['PNW','ESP'],['SAN','CHN'],['PAR','JPN'],['ROS','EGY'],['ROS','KOR'],['ODS','TUR'],['ODS','CHN'],['SAN','ESP']];
      const W=2*Math.PI*1000/((PM.MAP.proj.lon1-PM.MAP.proj.lon0)*Math.PI/180), out=[];
      const distTo=(r,x,y)=>{ let best=1e9; for(const sh of [0,W,-W]) for(let i=1;i<r.pts.length;i++){ const a=r.pts[i-1],b=r.pts[i],ax=a[0]+sh,bx=b[0]+sh,dx=bx-ax,dy=b[1]-a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((x-ax)*dx+(y-a[1])*dy)/l)):0; best=Math.min(best,Math.hypot(x-(ax+dx*t),y-(a[1]+dy*t))); } return best; };
      for(const [o,d] of pairs){ const base=S.offers[0], of=Object.assign({},base,{id:'t'+o+d,o}); S.offers.push(of); const c=buyOffer(of.id);
        const span=Math.max(8,Math.ceil(DIST[o][d][0]/400)); c.state='yolda'; c.sale={d,depDay:S.day,arrDay:S.day+span,freight:20,price:250,pay:'LC',received:false,claim:0,soldDay:S.day,freightPaid:false};
        const r=mapRoute(o,d), seen=[]; let worst=0;
        for(const f of [0.2,0.4,0.6,0.8,0.95]){ const S0=S.day; S.day=c.sale.depDay+Math.round(span*(0.15+f*0.85)); mapRender(); const g=document.querySelector(`#mShips [data-ship="${c.id}"]`);
          if(g){ const m=/translate\(([-\d.]+) ([-\d.]+)\)/.exec(g.getAttribute('transform')); const x=+m[1], y=+m[2]; const dd=distTo(r,x,y); worst=Math.max(worst,dd); seen.push([+x.toFixed(0),+y.toFixed(0)]); } S.day=S0; }
        out.push({o,d,n:seen.length,worst:+worst.toFixed(2)}); c.state='iptal'; S.cargos=S.cargos.filter(x=>x!==c); }
      return out; });
    const badShip=ships.filter(s=>s.n<3||s.worst>0.6);
    ok('corn ships are drawn at sea and stay on the route (12 pairs, 5 positions each)', !badShip.length, JSON.stringify(badShip)||ships.map(s=>`${s.o}-${s.d}:${s.worst}`).join(' '));
    // real engine flow: buy, sell to whichever bid fits, sail
    const flow=await pn.evaluate(async()=>{ newGame('corn','random'); S.tut.on=false; closeModal(); const res=[]; document.getElementById('vMap').click();
      for(let k=0;k<4;k++){ const of=S.offers[k%S.offers.length]; if(!of) break; const c=buyOffer(of.id); let bb=bestBidFor(c), n=0; while(!bb&&n<12){ endDay(); n++; bb=bestBidFor(c); } if(!bb){ res.push({err:'no bid'}); continue; } sellCargo(c.id,bb.b.id);
        n=0; while(c.state!=='yolda' && n<40){ endDay(); n++; } let g=null; n=0; while(!g && c.state==='yolda' && n<12){ mapRender(); g=document.querySelector(`#mShips [data-ship="${c.id}"]`); if(!g){ endDay(); n++; } } res.push({o:c.o,d:c.sale&&c.sale.d,state:c.state,drawn:!!g}); }
      return res; });
    ok('corn: engine buy+sell cargoes sail and appear on the map', flow.length>0 && flow.every(f=>!f.err && f.state==='yolda' && f.drawn), JSON.stringify(flow));

    // ---- 4. screenshots (1440 and 390), corn views and wheat world
    fs.mkdirSync(SHOTS,{recursive:true});
    for(const [w,h,tag] of [[1440,900,'desktop'],[390,844,'mobile']]){
      const ps=await open(NEW,{width:w,height:h}); await ps.addStyleTag({content:'main[hidden]{display:none!important}'});   // index.html: main.v2{display:grid} currently overrides main[hidden] (reported)
      await ps.evaluate(async()=>{ newGame('corn','random'); S.tut.on=false; closeModal(); document.getElementById('vMap').click(); await new Promise(r=>setTimeout(r,80)); });
      const sel={dunya:{o:'GLF'}, amerika:{o:'SAN',d:'CHN'}, asya:{o:'PNW'}, 'karadeniz-akdeniz':{o:'ODS'}};
      for(const v of Object.keys(sel)){ await ps.evaluate((v,s)=>{ document.querySelector('#mapViews [data-view="'+v+'"]').click(); mapSelect(s); }, v, sel[v]); await sleep(150);
        await (await ps.$('#mapView')).screenshot({path:path.join(SHOTS,`map-corn-${v}-${tag}.png`)}); }
      await ps.evaluate(async()=>{ newGame('wheat','misir'); S.tut.on=false; closeModal(); document.getElementById('vMap').click(); await new Promise(r=>setTimeout(r,80)); document.querySelector('#mapViews [data-view="dunya"]').click(); mapSelect({o:'NOV'}); });
      await sleep(150); await (await ps.$('#mapView')).screenshot({path:path.join(SHOTS,`map-wheat-dunya-${tag}.png`)});
      ok(`map screenshots ${tag} without errors`, ps.errs.length===0, ps.errs.join('|')); await ps.ctx.close();
    }
    ok('no console errors on the map pages', pn.errs.length===0, pn.errs.join(' | '));
  } catch(e){ ok('test run crashed', false, e.stack); }
  await browser.close(); sNew.close(); sBase.close();
  const fail=results.filter(r=>!r[0]).length; console.log(`\n${results.length-fail}/${results.length} passed`); process.exit(fail?1:0);
})();
