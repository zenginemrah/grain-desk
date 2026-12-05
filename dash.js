// Grain Desk · Overview dashboard. Loaded before the main script; uses its globals at call time.
const DASH = { mk: 'fut', hov: {}, rng: 40 };
const DC = { blue:'#338ced', orange:'#e76624', aqua:'#00a888', yellow:'#d28e05', amber:'#E2A93B',
  good:'#0aac23', warn:'#fbb315', crit:'#dc3c3d', grid:'#1E2A36', axis:'#6F8091', text:'#E6EDF3' };

function dq(s){ return document.querySelector(s); }
function dEsc(s){ return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function dDate(d){ const t=dObj(dayDate(d)); return t.getUTCDate()+' '+ayk(t.getUTCMonth()); }
function niceTicks(lo, hi, n){
  const span=hi-lo||1, raw=span/n, mag=Math.pow(10,Math.floor(Math.log10(raw))), f=raw/mag;
  const step=(f<1.5?1:f<3?2:f<7?5:10)*mag, out=[];
  for(let v=Math.ceil(lo/step)*step; v<=hi+1e-9; v+=step) out.push(+v.toFixed(10));
  return out;
}
function sparkPath(arr, w, h, pad){
  pad=pad||2; const mn=Math.min(...arr), mx=Math.max(...arr), r=(mx-mn)||1;
  return arr.map((v,i)=>(i?'L':'M')+(i/(arr.length-1||1)*(w-pad*2)+pad).toFixed(1)+','+(h-pad-(v-mn)/r*(h-pad*2)).toFixed(1)).join('');
}
function spark(arr, color, w, h){
  if(!arr || arr.length<2) return '';
  w=w||120; h=h||36; const p=sparkPath(arr,w,h,3);
  const last=p.split(/[ML]/).pop().split(',');
  return `<svg class="dsp" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${p}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${last[0]}" cy="${last[1]}" r="3" fill="${color}"/></svg>`;
}
function chip(x, d, unit){ const c=sgn(x); return `<span class="dchip ${c}">${x>0.00001?'▲':x<-0.00001?'▼':'■'} ${signed(x,d)}${unit||''}</span>`; }

// ---------- hero band ----------
function dashTiles(){
  const eq=equity(), pl=eq-START_EQ, prev=S.eqHist[S.eqHist.length-1]||START_EQ, dpl=eq-prev;
  const head=freeCash(), cap=START_EQ+LINE, hu=Math.max(0,Math.min(1,head/cap));
  const eqArr=S.eqHist.concat([eq]);
  const k=(l,v,sub)=>`<div class="dhk"><div class="dtl">${l}</div><div class="dtv">${v}</div><div class="dts">${sub}</div></div>`;
  dq('#dHeroM').innerHTML=
    k(L('Özkaynak','Equity'), fmtM(eq), chip(pl/1e6,2,' M$')+` <span>${L('başlangıca göre','vs start')}</span>`)+
    k(L('Bugünkü K/Z','Today’s P&amp;L'), `<span class="${sgn(dpl)}">${(dpl>=0?'+':'')+fmtM(dpl)}</span>`, `${L('Toplam','Total')} <b class="${sgn(pl)}">${(pl>=0?'+':'')+fmtM(pl)}</b>`)+
    k(L('Kullanılabilir nakit','Free liquidity'), fmtM(head), `<div class="dmeter"><i class="${hu<.2?'d':hu<.35?'w':''}" style="width:${(hu*100).toFixed(1)}%"></i></div>${L('kasa + hat − taahhütler','cash + line − commitments')}`)+
    `<div class="dhspark"><span>${L('Özkaynak eğrisi · ','Equity curve · ')}${eqArr.length-1} ${L('gün','d')}</span>${spark(eqArr.length>2?eqArr:[START_EQ,START_EQ,eq], DC.amber, 600, 54)}</div>`;
}

// ---------- line chart (shared) ----------
function lineChart(id, series, labels, opt){
  opt=opt||{};
  const box=dq(opt.box), W=Math.max(300, Math.round(box&&box.clientWidth ? box.clientWidth-parseFloat(getComputedStyle(box).paddingLeft)-parseFloat(getComputedStyle(box).paddingRight) : 760)), H=opt.h||260, ml=58, mr=opt.mr||84, mt=14, mb=28, n=labels.length;
  const all=series.flatMap(s=>s.v).concat(opt.base!=null?[opt.base]:[]);
  let lo=Math.min(...all), hi=Math.max(...all); const padv=(hi-lo)*0.08||Math.abs(hi)*0.01||1; lo-=padv; hi+=padv;
  const ticks=niceTicks(lo,hi,4); lo=Math.min(lo,ticks[0]); hi=Math.max(hi,ticks[ticks.length-1]);
  const tst=ticks.length>1?ticks[1]-ticks[0]:1, tdec=Math.max(0,-Math.floor(Math.log10(tst)+1e-9));
  const x=i=>ml+(n<2?0:i/(n-1))*(W-ml-mr), y=v=>mt+(1-(v-lo)/(hi-lo))*(H-mt-mb);
  let g=`<svg viewBox="0 0 ${W} ${H}" class="dchart" data-chart="${id}" data-w="${W}" data-n="${n}" data-ml="${ml}" data-mr="${mr}" role="img" aria-label="${dEsc(opt.aria||'')}">`;
  g+=`<defs><linearGradient id="gr-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${series[0].c}" stop-opacity=".28"/><stop offset="1" stop-color="${series[0].c}" stop-opacity="0"/></linearGradient></defs>`;
  for(const t of ticks){ g+=`<line x1="${ml}" x2="${W-mr+6}" y1="${y(t)}" y2="${y(t)}" stroke="${DC.grid}" stroke-width="1"/><text x="${ml-8}" y="${y(t)+4}" text-anchor="end" class="dax">${fmtN(t,tdec)}${opt.ySuf||''}</text>`; }
  const step=Math.max(1,Math.ceil(n/6));
  for(let i=0;i<n;i++){ if((n-1-i)%step===0) g+=`<text x="${x(i)}" y="${H-8}" text-anchor="middle" class="dax">${labels[i]}</text>`; }
  if(opt.base!=null){ g+=`<line x1="${ml}" x2="${W-mr+6}" y1="${y(opt.base)}" y2="${y(opt.base)}" stroke="${DC.axis}" stroke-dasharray="4 4" stroke-width="1"/><text x="${W-mr+10}" y="${y(opt.base)+4}" class="dax">${opt.baseLbl||''}</text>`; }
  if(opt.area && series.length===1){ const s=series[0]; g+=`<path d="${s.v.map((v,i)=>(i?'L':'M')+x(i)+','+y(v)).join('')}L${x(n-1)},${H-mb}L${x(0)},${H-mb}Z" fill="url(#gr-${id})"/>`; }
  for(const s of series) g+=`<path d="${s.v.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+','+y(v).toFixed(1)).join('')}" fill="none" stroke="${s.c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  // end labels (de-overlapped)
  const ends=series.map(s=>({s, y:y(s.v[n-1])})).sort((a,b)=>a.y-b.y);
  for(let i=1;i<ends.length;i++) if(ends[i].y-ends[i-1].y<14) ends[i].y=ends[i-1].y+14;
  for(const e of ends){ const yy=y(e.s.v[n-1]); g+=`<circle cx="${x(n-1)}" cy="${yy}" r="4.5" fill="${e.s.c}" stroke="#0F161E" stroke-width="2"/>`;
    g+=`<text x="${W-mr+10}" y="${e.y+4}" class="dend">${dEsc(opt.endLbl?opt.endLbl(e.s):e.s.n)}</text>`; }
  const hv=DASH.hov[id];
  let tip='';
  if(hv!=null && hv>=0 && hv<n){
    g+=`<line x1="${x(hv)}" x2="${x(hv)}" y1="${mt}" y2="${H-mb}" stroke="${DC.axis}" stroke-width="1"/>`;
    for(const s of series) g+=`<circle cx="${x(hv)}" cy="${y(s.v[hv])}" r="4.5" fill="${s.c}" stroke="#0F161E" stroke-width="2"/>`;
    const left=x(hv)/W*100;
    tip=`<div class="dtip" style="left:${left}%;${left>60?'transform:translateX(calc(-100% - 12px))':'transform:translateX(12px)'}"><div class="dtip-h">${dEsc(opt.tipHead?opt.tipHead(hv):labels[hv])}</div>${series.map(s=>`<div class="dtip-r"><i style="background:${s.c}"></i><span>${dEsc(s.n)}</span><b>${opt.fmtV?opt.fmtV(s.v[hv],hv,s):fmtN(s.v[hv],2)}</b></div>`).join('')}</div>`;
  }
  g+=`<rect x="${ml}" y="${mt}" width="${W-ml-mr}" height="${H-mt-mb}" fill="transparent" class="dhit"/></svg>`;
  return g+tip;
}

function dashEquity(){
  if(!dq('#dEqChart')) return;
  const eq=equity(), arr=S.eqHist.concat([eq]), n=arr.length;
  const labels=arr.map((_,i)=>i===0?L('Başl.','Start'):L('G','D')+i);
  dq('#dEqChart').innerHTML=lineChart('eq', [{n:L('Özkaynak','Equity'), v:arr.map(v=>v/1e6), c:DC.amber}], labels, {
    box:'#dEqChart', h:300, area:true, base:START_EQ/1e6, baseLbl:L('başlangıç','start'), ySuf:'M', aria:L('Özkaynak eğrisi','Equity curve'),
    endLbl:()=>fmtN(eq/1e6,2)+' M$',
    tipHead:i=>i===0?L('Başlangıç','Start'):(i===n-1?L('Bugün (canlı) · ','Today (live) · '):L('Gün sonu · ','Close · '))+(i?dDate(i-1):''),
    fmtV:v=>fmtN(v,2)+' M$ <span class="'+sgn(v-START_EQ/1e6)+'">('+signed(v-START_EQ/1e6,2)+')</span>'
  });
  const peak=Math.max(...arr), dd=peak-eq, ret=(eq/START_EQ-1)*100;
  dq('#dEqSub').innerHTML=`<span>${L('Getiri','Return')} <b class="${sgn(ret)}">${signed(ret,2)}%</b></span><span>${L('Zirve','Peak')} <b>${fmtM(peak)}</b></span><span>${L('Zirveden düşüş','Drawdown')} <b class="${dd>1?'down':''}">${dd>1?'−'+fmtM(dd):'0'}</b></span>`;
}

function dashMarket(){
  const live=hxPoint(), hx=(S.hx||[]).slice(-(DASH.rng-1)).concat([live]), n=hx.length;
  const labels=hx.map((_,i)=>i===n-1?L('bugün','today'):dDate(S.day-(n-1-i)));
  let series;
  if(DASH.mk==='fut') series=[{n:INST[ANCHOR].ad+' · $/t', v:hx.map(p=>p.e), c:DC.blue},{n:INST[SECOND].ad+' · $/t', v:hx.map(p=>p.c), c:DC.orange}];
  else { const cols=[DC.blue,DC.orange,DC.aqua,DC.yellow]; series=Object.keys(ORIG).map((o,i)=>({n:nm(o)+' FOB', v:hx.map(p=>p.f[o]), c:cols[i]})); }
  dq('#dMkLegend').innerHTML=series.map(s=>{ const ch=s.v[n-1]-s.v[0]; return `<span class="dlg"><i style="background:${s.c}"></i>${dEsc(s.n)} <b>${fmtN(s.v[n-1],2)}</b> ${chip(ch,2)}</span>`; }).join('');
  dq('#dMkChart').innerHTML=lineChart('mk', series, labels, {box:'#dMkChart', h:300, aria:L('Piyasa fiyatları','Market prices'), mr:66, endLbl:s=>fmtN(s.v[n-1],1),
    tipHead:i=>labels[i], fmtV:v=>fmtN(v,2)+' $/t'});
  document.querySelectorAll('[data-dmk]').forEach(b=>b.classList.toggle('on', b.dataset.dmk===DASH.mk));
  document.querySelectorAll('[data-drng]').forEach(b=>b.classList.toggle('on', +b.dataset.drng===DASH.rng));
  const c=S.carry;
  dq('#dMkSub').textContent=(c>0.3?L('Contango','Contango'):c<-0.3?L('Backwardation','Backwardation'):L('Düz eğri','Flat curve'))+' · carry '+signed(c)+' '+AU()+' · '+L('oynaklık ','vol ')+(seasonVol(month())>=1.25?L('yüksek','high'):seasonVol(month())>=1?L('normal','normal'):L('sakin','quiet'));
}

function gauge(label, valTxt, frac, st, lbl){
  const lab=Object.assign({ok:L('Uygun','OK'), warn:L('Dikkat','Watch'), crit:L('Aşıldı','Breach'), na:'—'}, lbl||{})[st];
  const col={ok:DC.good, warn:DC.warn, crit:DC.crit, na:'#3A4A5B'}[st], R=30, C=2*Math.PI*R, f=Math.max(0,Math.min(1,frac||0));
  const arc=st==='na'?0:Math.max(.015,f)*C*.75;
  return `<div class="dgauge" title="${dEsc(label)}"><svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="${R}" stroke="#1E2A36" stroke-width="7" fill="none" stroke-linecap="round" stroke-dasharray="${(C*.75).toFixed(1)} ${C.toFixed(1)}" transform="rotate(135 40 40)"/><circle cx="40" cy="40" r="${R}" stroke="${col}" stroke-width="7" fill="none" stroke-linecap="round" stroke-dasharray="${arc.toFixed(1)} ${C.toFixed(1)}" transform="rotate(135 40 40)"/><text x="40" y="45" text-anchor="middle" class="dringt">${st==='na'?'—':Math.round(f*100)+'%'}</text></svg><div class="gl">${label}</div><div class="gv">${valTxt}</div><div class="gs ${st}">${lab}</div></div>`;
}
function dashRisk(){
  const n=nop(), pl=physLong(), g=grossFut(), use=lineUse(), od=optDeltaT(), fut=n-pl-od;
  const nu=Math.abs(n)/LIMIT_NOP, gu=g/LIMIT_GROSS, lu=use/LINE;
  const hr=pl>0?-(fut+od)/pl:null;
  const stOf=u=>u>1?'crit':u>.7?'warn':'ok';
  const hst=hr===null?'na':(hr>=.8&&hr<=1.1?'ok':hr>=.5&&hr<=1.3?'warn':'crit');
  dq('#dGauges').innerHTML=
    gauge(L('Net poz.','NOP'), `${signed(n/1000,0)}k t`, nu, stOf(nu))+
    gauge(L('Brüt vadeli','Gross'), `${fmtN(g/1000,0)}k t`, gu, stOf(gu))+
    gauge(L('Banka hattı','Bank line'), `${fmtN(use/1e6,1)}M`, lu, lu>.8?'crit':lu>.5?'warn':'ok')+
    gauge(L('Hedge','Hedge'), hr===null?L('fiziki yok','no physical'):fmtN(hr*100,0)+' %', hr===null?0:hr/1.1, hst, hr===null?null:(hst==='ok'?{ok:L('Hedefte','On target')}:{warn:hr<.8?L('Düşük','Low'):L('Fazla','High'), crit:hr<.8?L('Çok düşük','Too low'):L('Aşırı','Excess')}));
  const ex=eurExposure();
  dq('#dRiskMini').innerHTML=`<span>${L('Limitler','Limits')} <b>±${fmtN(LIMIT_NOP/1000)}k / ${fmtN(LIMIT_GROSS/1000)}k t</b></span><span>${L('Net avro','Net EUR')} <b>${signed(ex/1e6,1)} M€</b></span><span>${L('İhlal','Breaches')} <b class="${S.st.breaches?'down':''}">${S.st.breaches}</b></span><span>${L('Teminat','Margin')} <b>${fmtM(S.margin)}</b></span>`;
}

function dashLadder(){
  const list=contracts(ANCHOR);
  let h=`<table class="dladder"><tr><th>${L('Vade','Month')}</th><th class="n">${AU()}</th><th class="n">${L('Günlük','Chg')}</th><th class="n">Carry</th><th class="n">${L('Poz.','Pos.')}</th></tr>`;
  list.forEach((c,i)=>{ const mid=price(c.id), prev=prevPrice(c.id), ch=mid-prev, p=S.fut[c.id];
    const carry=i?mid-price(list[i-1].id):null;
    h+=`<tr class="${i?'':'front'}"><td>${c.label}</td><td class="n"><b>${fmtN(mid,2)}</b></td><td class="n ${sgn(ch)}">${signed(ch)}</td><td class="n ${carry==null?'muted':sgn(carry)}">${carry==null?'—':signed(carry)}</td><td class="n ${p?sgn(p.lots):'muted'}">${p?signed(p.lots,0):'—'}</td></tr>`; });
  h+=`</table><div class="dtl" style="margin:12px 0 2px">${INST[SECOND].ad} · ${tx(INST[SECOND].unitLong)}</div><table class="dladder">`;
  contracts(SECOND).slice(0,3).forEach((c,i)=>{ const mid=price(c.id), prev=prevPrice(c.id), ch=mid-prev, p=S.fut[c.id];
    h+=`<tr><td>${c.label}</td><td class="n"><b>${fmtN(mid,2)}</b></td><td class="n ${sgn(ch)}">${signed(ch)}</td><td class="n ${p?sgn(p.lots):'muted'}">${p?signed(p.lots,0):'—'}</td></tr>`; });
  const fxch=S.FX-S.fxOpen;
  h+=`</table><div class="dlfoot"><span>EUR/USD <b>${fmtN(S.FX,4)}</b> ${chip(fxch*1e4,0,' pip')}</span><span>${L('Ön vade $','Front in $')} <b>${fmtN(frontUSD(),2)}</b></span></div>`;
  dq('#dLadder').innerHTML=h;
}

function dashActions(){
  const lab={1:L('Acil','Urgent'),2:L('Önemli','Important'),3:L('Öneri','Suggestion'),4:L('Fırsat','Opportunity'),5:L('Not','Note')};
  const hs=hints().slice().sort((a,b)=>a.p-b.p).slice(0,4);
  dq('#dActions').innerHTML=hs.map(h=>`<div class="dact p${h.p}"><span class="dpri p${h.p}">${lab[h.p]}</span><p>${dEsc(h.t)}</p>${h.sel?`<button class="ghost dgo" data-spot="${h.sel}">${L('Göster','Show')} →</button>`:''}</div>`).join('');
}

function dashOpp(){
  const bo=bestOpportunity(), el=dq('#dOpp');
  if(!bo){ el.innerHTML=`<p class="hint" style="margin:0">${L('Bugün teklif ve talepler arasında uygun bir eşleşme yok.','No feasible offer-to-bid match today.')}</p>`; return; }
  const m=bo.k.margin, tot=m*bo.of.qty;
  el.innerHTML=`<div class="droute"><div><div class="dport o">${nm(bo.of.o)}</div><div class="hint">FOB ${fmtN(bo.of.price,2)} · ${L('satıcı','seller')} ${bo.of.rating}</div></div>
    <div class="darrow"><span>${fmtN(bo.k.vp.total)} ${L('gün','d')}</span><svg viewBox="0 0 120 12" aria-hidden="true"><path d="M2 6H112M106 1l7 5-7 5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg><span>${L('navlun','freight')} ${fmtN(bo.k.fr,2)}</span></div>
    <div style="text-align:right"><div class="dport d">${nm(bo.b.d)}</div><div class="hint">CFR ${fmtN(bidPrice(bo.b),2)} · ${bo.b.pay}</div></div></div>
    <div class="doppv"><div><div class="dtl">${L('Marj','Margin')}</div><div class="dtv sm ${sgn(m)}">${signed(m)} <small>$/t</small></div></div><div><div class="dtl">${L('Miktar','Quantity')}</div><div class="dtv sm">${fmtN(bo.of.qty)} <small>t</small></div></div><div><div class="dtl">${L('Tahmini kâr','Est. profit')}</div><div class="dtv sm ${sgn(tot)}">${(tot>=0?'+':'')+fmtM(tot)}</div></div></div>
    <button class="primary dfull" data-spot="#tOffers">${L('Masada aç','Open on the desk')} →</button>`;
}

function dashPipe(){
  const stages=[['bekliyor',L('Yükleme bekliyor','Awaiting loading')],['stokta',L('Terminalde','In terminal')],['yolda',L('Denizde','At sea')],['bosaltmada',L('Boşaltmada','Discharging')],['tamam',L('Tamamlandı','Completed')]];
  const act=S.cargos.filter(c=>c.state!=='iptal');
  const sum=act.filter(c=>c.state!=='tamam').reduce((a,c)=>a+c.qty,0);
  dq('#dPipeSub').textContent=act.filter(c=>c.state!=='tamam').length+L(' aktif kargo · ',' active cargoes · ')+fmtN(sum)+' t';
  if(!S.cargos.length){ dq('#dPipe').innerHTML=`<div class="dempty"><p>${L('Henüz kargo yok. FOB tekliflerinden bir kargo alarak başla; buradan yükleme, sefer ve tahsilatı takip edersin.','No cargoes yet. Buy a cargo from the FOB offers to begin; this board tracks loading, voyage and collection.')}</p><button class="primary" data-spot="#tOffers">${L('Tekliflere git','Go to offers')} →</button></div>`; return; }
  dq('#dPipe').innerHTML=stages.map(([k,t])=>{
    let cs=S.cargos.filter(c=>c.state===k); const cnt=cs.length; if(k==='tamam') cs=cs.slice(0,3);
    return `<div class="dcol"><div class="dcolh"><span class="state ${k}">${t}</span><b>${cnt}</b></div>${cs.map(c=>{
      const s=c.sale; let prog=null, meta='', val='';
      if(k==='bekliyor') meta=L(`yükleme ${Math.max(0,c.loadDay-S.day)} gün`,`loads in ${Math.max(0,c.loadDay-S.day)} d`);
      if(k==='yolda' && s && s.arrDay>s.depDay){ prog=(S.day-s.depDay)/(s.arrDay-s.depDay); meta=L(`varış ${s.arrDay-S.day} gün`,`ETA ${s.arrDay-S.day} d`); }
      if(k==='bosaltmada' && s && s.dischEnd!=null){ meta=L(`bitiş ${Math.max(0,s.dischEnd-S.day)} gün`,`ends in ${Math.max(0,s.dischEnd-S.day)} d`); }
      if(k==='stokta') meta=L('depo maliyeti işliyor','storage accruing');
      if(k==='tamam'){ val=`<b class="${sgn(c.result)}">${fmtM(c.result||0)}</b>`; }
      else if(s){ const m=sp(s)-s.claim-s.freight-c.buyPrice; val=`<b class="${sgn(m)}">${signed(m)} $/t</b>`; }
      else { const m=fobMkt(c.o)-c.buyPrice; val=`<span class="dtag">${L('satılmadı','unsold')}</span> <b class="${sgn(m)}">${signed(m)}</b>`; }
      return `<button class="dcard" data-dled="${c.id}" title="${L('Defterde aç','Open in ledger')}"><div class="dcr"><b>${nm(c.o)}</b>${s?`<span class="muted">→</span><b>${nm(s.d)}</b>`:''}</div><div class="dcr muted"><span>${fmtN(c.qty)} t · ${CLS[c.cls].ad}</span></div>${prog!=null?`<div class="dprog"><i style="width:${Math.min(100,Math.max(3,prog*100)).toFixed(0)}%"></i><span class="dship" style="left:${Math.min(100,Math.max(0,prog*100)).toFixed(0)}%"></span></div>`:''}<div class="dcr"><span class="muted">${meta}</span><span>${val}</span></div></button>`;
    }).join('')||`<div class="dnone">—</div>`}</div>`;
  }).join('');
}

function dashScn(){
  const sc=S.scn, el=dq('#dScn'), head=`<span class="dsl">${L('Görev','Objectives')}</span>`;
  if(!sc){ el.innerHTML=head+`<span class="dbnone">${L('Serbest oyundasın. “Yeni oyun” ile bir senaryo başlat.','Free play. Start a scenario with “New game”.')}</span>`; return; }
  const left=sc.deadline-S.day+1, total=sc.deadline+1, sts=sc.goals.map(g=>goalState(g));
  const done=sts.filter(s=>s[0]==='tamam').length, frac=sc.goals.length?done/sc.goals.length:0;
  const when=sc.status==='aktif'?(left>0?left+L(' gün kaldı',' days left'):L('son gün','last day')):sc.status==='basari'?L('başarıldı','completed'):L('başarısız','failed');
  const R=26, C=2*Math.PI*R, tf=Math.max(0,Math.min(1,(S.day)/(total||1)));
  el.innerHTML=head+`<svg viewBox="0 0 64 64" class="dring" aria-hidden="true"><circle cx="32" cy="32" r="${R}" stroke="#1E2A36" stroke-width="7" fill="none"/><circle cx="32" cy="32" r="${R}" stroke="${DC.amber}" stroke-width="7" fill="none" stroke-linecap="round" stroke-dasharray="${(C*frac).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 32 32)"/><text x="32" y="38" text-anchor="middle" class="dringt">${done}/${sc.goals.length}</text></svg>
    <div class="dsg"><div class="dsgh"><b>${dEsc(tx(sc.ad))}</b><span>${when}</span></div><div class="dprog thin"><i style="width:${(tf*100).toFixed(0)}%"></i></div></div>
    <div class="dgoals">${sc.goals.map((g,i)=>{ const [st,pr]=sts[i]; const hold=g.hold&&st==='tamam'&&sc.status==='aktif'; const cls=hold?'hold':st; const l=hold?L('Korunuyor','Holding'):{tamam:L('Tamam','Done'),bekliyor:L('Sürüyor','Open'),basarisiz:L('Kaçtı','Missed')}[st];
      return `<span class="dgoal" title="${dEsc(pr||'')}"><span class="gst ${cls}">${l}</span>${dEsc(tx(g.x))}</span>`; }).join('')}</div>`;
}

function dashBook(){
  const rows=[];
  for(const id in S.fut){ const p=S.fut[id]; rows.push([labelOf(id), signed(p.lots,0)+' lot', sgn(p.lots)]); }
  for(const key in S.opt){ const {fid,type,k}=parseKey(key); const o=S.opt[key]; rows.push([`${labelOf(fid)} ${type==='C'||type==='call'?'Call':'Put'} ${k}`, signed(o.lots,0)+' lot', sgn(o.lots)]); }
  for(const f of S.fwd) rows.push(['EUR fwd', signed(f.eur/1e6,1)+' M€', sgn(f.eur)]);
  const fu=futUnreal();
  dq('#dBook').innerHTML=`<span class="dsl">${L('Açık pozisyonlar','Open positions')}</span>`+
    (rows.length?`<div class="dbchips">${rows.slice(0,6).map(r=>`<span class="dbchip">${dEsc(r[0])}<b class="${r[2]}">${r[1]}</b></span>`).join('')}${rows.length>6?`<span class="dbchip">+${rows.length-6}</span>`:''}</div>`:`<span class="dbnone">${L('Açık vadeli, opsiyon ya da forward pozisyonu yok.','No open futures, options or forwards.')}</span>`)+
    `<span class="dbpl">${L('Gün içi K/Z','Intraday P&amp;L')} <b class="${sgn(fu)}">${signed(fu,0)} $</b></span>`;
}

function dashNews(){
  dq('#dNews').innerHTML=S.log.slice(0,8).map(e=>`<div class="dnews ${e.t}"><span class="dnd">${L('G','D')}${e.d+1}</span><p>${dEsc(tx(e.m))}</p></div>`).join('');
}

function renderDash(){
  if(typeof VIEW!=='undefined' && VIEW==='defter' && S) renderLedTop();
  if(typeof VIEW==='undefined' || VIEW!=='dash' || !S || !dq('#dashView')) return;
  dashTiles(); dashMarket(); dashLadder(); dashRisk(); dashActions(); dashOpp(); dashPipe(); dashScn(); dashBook(); dashNews();
}
function renderDashTick(){
  if(typeof VIEW!=='undefined' && VIEW==='defter' && S) renderLedTop();
  if(typeof VIEW==='undefined' || VIEW!=='dash' || !S) return;
  dashTiles(); dashMarket(); dashLadder(); dashRisk(); dashBook();
}

document.addEventListener('mousemove', e=>{
  const sv=e.target.closest && e.target.closest('svg.dchart');
  if(!sv){ if(DASH.hov.eq!=null||DASH.hov.mk!=null){ const had=Object.keys(DASH.hov).filter(k=>DASH.hov[k]!=null); DASH.hov={}; if(had.includes('eq')) dashEquity(); if(had.includes('mk')) dashMarket(); } return; }
  const id=sv.dataset.chart, n=+sv.dataset.n, ml=+sv.dataset.ml, mr=+sv.dataset.mr, r=sv.getBoundingClientRect();
  const W=+sv.dataset.w, vx=(e.clientX-r.left)/r.width*W, i=Math.round((vx-ml)/(W-ml-mr)*(n-1));
  const v=Math.max(0,Math.min(n-1,i)); if(DASH.hov[id]===v) return; DASH.hov={[id]:v};
  if(id==='eq') dashEquity(); else dashMarket();
});
document.addEventListener('click', e=>{
  const b=e.target.closest && e.target.closest('[data-dmk],[data-drng],[data-dled],[data-gov]'); if(!b) return;
  if(b.dataset.gov){ setViewMode(b.dataset.gov); return; }
  if(b.dataset.dmk){ DASH.mk=b.dataset.dmk; dashMarket(); }
  else if(b.dataset.drng){ DASH.rng=+b.dataset.drng; dashMarket(); }
  else if(b.dataset.dled){ LEDSEL=+b.dataset.dled; setViewMode('defter'); }
});

// ---------- Ledger: summary + P&L bridge ----------
function ledTopHTML(){
  const PF=ledProds(), all=PF.length===PRODUCT_ORDER.length, st=stAll(PF), sumF=fn=>{ let v=0; for(const id of PF) v+=withProduct(id,fn); return v; };
  const fw=st.fwdReal+sumF(()=>S.fwd.reduce((a,f)=>a+fwdMtM(f),0)), op=st.optCash+sumF(optValue), fu=st.futReal+sumF(futUnreal);
  const cargos=[]; for(const id of PF) cargos.push(...R.prods[id].cargos);
  const openC=cargos.filter(c=>c.state!=='tamam'&&c.state!=='iptal');
  const done=cargos.filter(c=>c.state==='tamam'), doneT=done.reduce((a,c)=>a+c.qty,0);
  // one product: its P&L is the sum of its own parts (open cargoes at estimate); all: account equity change
  const openEst=all?0:sumF(()=>S.cargos.filter(c=>c.state!=='tamam'&&c.state!=='iptal').reduce((a,c)=>a+pnlOf(c).phys,0));
  if(!all) st.interest=0;
  const eq=equity(), pl=all ? eq-START_EQ : st.physMargin+fu+op+fw-st.fees+openEst;
  const avg=doneT?st.physMargin/doneT:null, wins=done.filter(c=>(c.result||0)>0).length;
  const parts=[
    [L('Tamamlanan kargolar','Completed cargoes'), st.physMargin],
    [L('Vadeli','Futures'), fu],
    [L('Opsiyon','Options'), op],
    [L('Kur forward','FX forwards'), fw],
    [L('Komisyon','Fees'), -st.fees],
  ];
  if(all) parts.push([L('Kredi faizi','Interest'), -st.interest]);
  const known=parts.reduce((a,p)=>a+p[1],0); parts.push([L('Açık kargolar ve diğer','Open cargoes & other'), pl-known]);
  let run=0, lo=0, hi=0; const steps=parts.map(([n,v])=>{ const a=run; run+=v; lo=Math.min(lo,a,run); hi=Math.max(hi,a,run); return {n,v,a,b:run}; });
  const span=(hi-lo)||1, pos=x=>((x-lo)/span*100);
  const rows=steps.map(s=>{ const l=pos(Math.min(s.a,s.b)), w=Math.max(.6,Math.abs(pos(s.b)-pos(s.a)));
    return `<div class="wf"><span class="wfn">${s.n}</span><div class="wft"><i class="wfz" style="left:${pos(0)}%"></i><b class="${s.v>=0?'up':'down'}" style="left:${l}%;width:${w}%"></b></div><span class="wfv ${sgn(s.v)}">${s.v>=0?'+':'−'}${fmtN(Math.abs(s.v)/1e6,2)}M</span></div>`; }).join('');
  const tot=`<div class="wf tot"><span class="wfn">${L('Toplam K/Z','Total P&amp;L')}</span><div class="wft"><i class="wfz" style="left:${pos(0)}%"></i><b class="${pl>=0?'upT':'downT'}" style="left:${pos(Math.min(0,pl))}%;width:${Math.max(.6,Math.abs(pos(pl)-pos(0)))}%"></b></div><span class="wfv ${sgn(pl)}">${pl>=0?'+':'−'}${fmtN(Math.abs(pl)/1e6,2)}M</span></div>`;
  const tiles=[
    [L('Toplam K/Z','Total P&amp;L'), `<span class="${sgn(pl)}">${(pl>=0?'+':'')+fmtM(pl)}</span>`, signed(pl/START_EQ*100,2)+' %'],
    [L('Tamamlanan kargo','Cargoes closed'), `${st.done}`, done.length?L(`${wins}/${done.length} kârlı`,`${wins}/${done.length} profitable`):L('henüz yok','none yet')],
    [L('Ortalama fiziki marj','Avg physical margin'), avg==null?'—':`<span class="${sgn(avg)}">${signed(avg)}</span> <small>$/t</small>`, fmtN(doneT)+' t'],
    [L('Açık kargolar','Open cargoes'), `${openC.length}`, fmtN(openC.reduce((a,c)=>a+c.qty,0))+' t'],
    [L('Türev sonucu','Derivatives result'), `<span class="${sgn(fu+op+fw)}">${(fu+op+fw>=0?'+':'−')+fmtN(Math.abs(fu+op+fw)/1e6,2)}M</span>`, L('vadeli + opsiyon + forward','futures + options + forwards')],
    [L('Maliyetler','Costs'), `<span class="down">−${fmtN((st.fees+st.interest+st.storage+st.demurrage+st.claims)/1e6,2)}M</span>`, L('komisyon, faiz, depo, demuraj, kalite','fees, interest, storage, demurrage, claims')],
  ];
  return `<div class="ltiles">${tiles.map(t=>`<div class="dtile lt"><div class="dtl">${t[0]}</div><div class="dtv sm2">${t[1]}</div><div class="dts muted">${t[2]}</div></div>`).join('')}</div>
   <section class="panel"><div class="ph"><h2>${L('Kâr-zarar köprüsü','P&amp;L bridge')}</h2><span class="sub">${L('başlangıçtan bugüne kâr nereden geldi','where the result came from since day one')}</span></div><div class="pb">${rows}${tot}</div></section>`;
}

// ---------- Map: fleet board (default card) ----------
function fleetCardHTML(){
  const act=S.cargos.filter(c=>c.state!=='tamam'&&c.state!=='iptal');
  const sea=act.filter(c=>c.state==='yolda'), dis=act.filter(c=>c.state==='bosaltmada'), term=act.filter(c=>c.state==='stokta'), wait=act.filter(c=>c.state==='bekliyor');
  const afloat=sea.reduce((a,c)=>a+c.qty,0);
  const stat=(l,v)=>`<div><div class="dtl">${l}</div><div class="dtv sm">${v}</div></div>`;
  let h=`<h3>${L('Filo ve limanlar','Fleet &amp; ports')}</h3><div class="fstats">${stat(L('Denizde','At sea'),sea.length)}${stat(L('Boşaltmada','Discharging'),dis.length)}${stat(L('Terminalde','In terminal'),term.length+wait.length)}${stat(L('Yüzen mal','Afloat'),fmtN(afloat)+' t')}</div>`;
  h+=`<h4>${L('Seferler','Voyages')}</h4>`;
  const voy=act.filter(c=>c.sale);
  h+=voy.length?voy.map(c=>{ const s=c.sale; let prog=0, meta='';
    if(c.state==='yolda'&&s.arrDay>s.depDay){ prog=(S.day-s.depDay)/(s.arrDay-s.depDay); meta=L(`varış ${s.arrDay-S.day} gün`,`ETA ${s.arrDay-S.day} d`); }
    else if(c.state==='bosaltmada'){ prog=1; meta=L('boşaltmada','discharging'); }
    else { meta=L(`yükleme ${Math.max(0,c.loadDay-S.day)} gün`,`loads in ${Math.max(0,c.loadDay-S.day)} d`); }
    return `<button class="fvoy" ${c.state==='yolda'||c.state==='bosaltmada'?`data-fship="${c.id}"`:`data-dled="${c.id}"`}><div class="dcr"><b>${nm(c.o)} → ${nm(s.d)}</b><span class="muted">${meta}</span></div><div class="dprog"><i style="width:${Math.min(100,Math.max(2,prog*100)).toFixed(0)}%"></i></div><div class="dcr muted"><span>${fmtN(c.qty)} t · ${CLS[c.cls].ad}</span></div></button>`; }).join(''):`<p class="hint">${L('Satılmış ve yola çıkacak kargon yok. Bir menşe limanına tıklayıp rotaları incele.','No sold cargoes on the water yet. Click an origin port to explore routes.')}</p>`;
  h+=`<h4>${L('Bugün limanlarda','Ports today')}</h4><table class="calc fports">`;
  for(const o in ORIG){ const offs=S.offers.filter(x=>x.o===o); const best=offs.length?Math.min(...offs.map(x=>x.price)):null;
    h+=`<tr data-fport="${o}"><td><i class="fdot o"></i>${nm(o)}</td><td class="n">${best==null?'<span class="muted">—</span>':'FOB '+fmtN(best,2)}</td><td class="n muted">${offs.length} ${L('teklif','offers')}</td></tr>`; }
  for(const d in DEST){ const bs=S.bids.filter(b=>b.d===d); const best=bs.length?Math.max(...bs.map(b=>bidPrice(b))):null, cg=congExtra(d);
    h+=`<tr data-fport="${d}"><td><i class="fdot d"></i>${nm(d)}${cg?` <span class="down" title="${L('sıkışık','congested')}">●</span>`:''}</td><td class="n">${best==null?'<span class="muted">—</span>':'CFR '+fmtN(best,2)}</td><td class="n muted">${bs.length} ${L('talep','bids')}</td></tr>`; }
  h+=`</table><details class="fhow"><summary>${L('Harita nasıl kullanılır','How to use the map')}</summary><p>${L('Bir menşe limanına (turuncu) tıkla, ardından bir varış limanına (mavi): sefer süresi, boğazlar, gemi tipine göre navlun ve bugünkü fırsatlar burada görünür. Yeşil oklar denizdeki gemilerin. Fare tekerleğiyle yakınlaş, sürükleyerek kaydır.','Click an origin port (amber), then a destination (blue): voyage time, chokepoints, freight by vessel and today’s opportunities appear here. Green arrows are your ships. Scroll to zoom, drag to pan.')}</p></details>`;
  return h;
}

function renderLedTop(){ const el=dq('#ledTop'); if(el && VIEW==='defter') el.innerHTML=ledTopHTML(); }
document.addEventListener('click', e=>{
  const r=e.target.closest && e.target.closest('[data-fport],[data-fship]'); if(!r || !window.mapSelect) return;
  if(r.dataset.fship) mapSelect({ship:+r.dataset.fship}); else { const k=r.dataset.fport; mapSelect(ORIG[k]?{o:k}:{d:k}); }
});
