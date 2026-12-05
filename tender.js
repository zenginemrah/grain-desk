/* Grain Desk · TENDERS (İhaleler). Shared by every product; loaded after the product modules, before the engine.
 *
 * State buyers (OAIC, GFSA, TMO, KFA/NOFI, Mostakbal Misr) announce tenders. The player and rival trading
 * houses send sealed CFR offers; the lowest price wins. GAFTA-style terms are modelled:
 *   bid bond 2 $/t (blocked cash) → 5% performance bond on award, released on discharge
 *   shipment window; extension clause (up to 8 days, 0.5 / 1 / 1.5 % price discount)
 *   default after the window: bond forfeited + buyer's replacement cost + 2-tender ban
 *   prevention of shipment (force majeure): sudden port events, notice within 7 days, the period is extended
 *     by the event; still blocked 21 days after the period → buyer cancels, bond back
 *   prohibition: an export ban on the contract origin cancels the contract without penalty
 *   cargo war-risk cover (optional) on war-zone origins: pays a cargo hit at sea, not the delay
 * Buyer styles: acik (offers published), pazarlik (improve round), pas (often passes and re-tenders),
 *   donem (Korea: shipment period by origin), ozel (Egypt: private direct deal, nothing published).
 *
 * Everything runs at call time in the engine context (S, CUR, ORIG, DEST, nm, L, LL, log, tl, fobMkt, freight...).
 * Tender randomness uses its own stream (TR), so product price streams are untouched.
 * window.TND_OFF = true switches the whole system off (used by the wheat identity test).
 * State: S.tenders (per product book), S.tndBan {buyer: tenders left}, S.tndHist (last results),
 *        S.eff.fmb {origin: {start, until, k}}, S.eff.ban {origin: until}; cargo flags c.ins, c.atk.
 */
(function(){
const LL=(tr,en)=>({tr,en});
function mb(seed){ let a=seed>>>0; return function(){ a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
let seed; try{ const u=new Uint32Array(1); crypto.getRandomValues(u); seed=u[0]; }catch(e){ seed=(Date.now()*2654435761)>>>0; }
let TR=mb(seed);
const tr=()=>TR(), tn=()=>{ let u=0,v=0; while(!u)u=TR(); while(!v)v=TR(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v); };
const tpick=a=>a[Math.floor(TR()*a.length)];
const q4=x=>Math.round(x*4)/4;

// ---------------- buyers ----------------
const BUYERS={
  wheat:{
    OAIC:{ad:LL('OAIC · Cezayir','OAIC · Algeria'), d:'ALG', w:3, qty:[30000,50000], orig:['NOV','CON','BBL'], style:'pazarlik', every:9,
      note:LL('Opsiyonel menşe ama Fransız buğdayı 2024’ten beri fiilen dışarıda. Teklifler açıldıktan sonra pazarlık ertesi güne sarkar; fiyatlar resmî açıklanmaz, tüccarlardan sızar.','Optional origin, but French wheat has been shut out since 2024. Talks run into the next day after the offers open; prices are never official, they leak from traders.')},
    GFSA:{ad:LL('GFSA · Suudi Arabistan','GFSA · Saudi Arabia'), d:'JED', w:2, qty:[60000,70000], orig:['NOV','CON','ROU','BBL'], style:'acik', every:14,
      note:LL('Büyük partiler, açık sonuç: kazanan firmalar ve fiyatlar aynı gün yayılır.','Large lots and open results: winners and prices circulate the same day.')},
    TMO:{ad:LL('TMO · Türkiye','TMO · Türkiye'), d:'MER', w:2, qty:[30000,50000], orig:['NOV','CON','ROU','BBL'], style:'pas', every:12,
      note:LL('Fiyatı beğenmezse ihaleyi pas geçip birkaç gün sonra yeniden açar.','If it doesn’t like the prices it passes and re-tenders a few days later.')},
    MM:{ad:LL('Mostakbal Misr · Mısır','Mostakbal Misr · Egypt'), d:'DAM', w:2, qty:[50000,60000], orig:['NOV','CON','ROU'], style:'ozel', every:11,
      note:LL('Aralık 2024’ten beri Mısır ihale açmıyor: ordu bağlantılı Mostakbal Misr firmalardan gizli teklif toplayıp doğrudan pazarlık ediyor. Sonuçlar yayımlanmaz.','Since December 2024 Egypt no longer tenders: the army-linked Mostakbal Misr collects private offers and negotiates directly. Nothing is published.')}
  },
  corn:{
    KFA:{ad:LL('KFA · Güney Kore','KFA · South Korea'), d:'KOR', w:3, qty:[60000,70000], orig:['GLF','PNW','SAN','PAR','ROS'], style:'donem', every:9,
      note:LL('Kore Yem Birliği opsiyonel menşe alır; her menşenin yükleme dönemi farklıdır (Güney Amerika erken, PNW geç). Teklif C&F Kore.','The Korea Feed Association buys optional origin with a different shipment period per origin (South America early, PNW late). Offers are C&F Korea.')},
    NOFI:{ad:LL('NOFI · Güney Kore','NOFI · South Korea'), d:'KOR', w:2, qty:[60000,70000], orig:['GLF','PNW','SAN','PAR'], style:'donem', every:12,
      note:LL('Nonghyup Feed. Bazı dönemleri almadan geçebilir; menşeye göre yükleme dönemi.','Nonghyup Feed. It may pass on some positions; shipment period depends on origin.')},
    TMO:{ad:LL('TMO · Türkiye','TMO · Türkiye'), d:'TUR', w:2, qty:[30000,50000], orig:['ODS','SAN','PAR','ROS'], style:'pas', every:13,
      note:LL('GDO’suz mal ister; fiyat beğenmezse pas geçer.','Wants non-GMO grain; passes if it doesn’t like the price.')},
    MM:{ad:LL('Mostakbal Misr · Mısır','Mostakbal Misr · Egypt'), d:'EGY', w:2, qty:[50000,60000], orig:['SAN','PAR','ROS','GLF','ODS'], style:'ozel', every:12,
      note:LL('Gizli doğrudan alım: teklifler ve kazanan fiyat yayımlanmaz.','Private direct purchase: offers and the winning price are not published.')}
  }
};
// Korea: days added to the shipment period by origin (South America first, PNW last)
const DONEM={SAN:0,PAR:0,ROS:0,GLF:6,ODS:6,PNW:14};
// rival trading houses (fictional)
const FIRMS=[
  {n:'Northgate Grain', m:3.2, pref:['GLF','PNW','ROU']},
  {n:'Danube Agri', m:3.6, pref:['CON','NOV','ODS']},
  {n:'Pampa Commodities', m:3.0, pref:['BBL','ROS','SAN','PAR']},
  {n:'Meridian Trading', m:3.9, pref:[]},
  {n:'Bosphorus Grain', m:3.4, pref:['NOV','ODS','CON']},
  {n:'Kestrel Agri', m:4.4, pref:['GLF','SAN']},
  {n:'Atlas Feed & Grain', m:3.7, pref:['PNW','PAR','ROS']}
];
// sudden port events that count as force majeure (prevention of shipment)
const FMEV={
  wheat:[{o:'NOV', k:'saldiri', d:[6,14], tr:'Novorossiysk tahıl terminallerine İHA saldırısı: yükleme durdu.', en:'Drone strike on the Novorossiysk grain terminals: loading has stopped.'},
         {o:'CON', k:'firtina', d:[3,6], tr:'Köstence’de fırtına: liman kapandı.', en:'Storm at Constanța: the port is shut.'},
         {o:'ROU', k:'grev', d:[4,9], tr:'Rouen’da liman işçileri greve gitti.', en:'Dockers at Rouen have gone on strike.'},
         {o:'BBL', k:'grev', d:[3,8], tr:'Bahía Blanca’da yağlı tohum işçileri grevi: yükleme durdu.', en:'Oilseed workers’ strike at Bahía Blanca: loading has stopped.'}],
  corn:[{o:'GLF', k:'firtina', d:[4,10], m:[7,8,9], tr:'Meksika Körfezi’nde kasırga: NOLA terminalleri kapandı.', en:'Hurricane in the Gulf of Mexico: the NOLA terminals are shut.'},
        {o:'SAN', k:'firtina', d:[3,7], tr:'Santos’ta şiddetli yağmur: yükleme durdu.', en:'Heavy rain at Santos: loading has stopped.'},
        {o:'PAR', k:'firtina', d:[3,7], tr:'Paranaguá’da günlerdir yağmur: ambarlar açılamıyor.', en:'Days of rain at Paranaguá: holds cannot be opened.'},
        {o:'PNW', k:'grev', d:[3,7], tr:'Kalama’da demiryolu kesildi: terminale tren gelmiyor.', en:'Rail line cut near Kalama: no trains are reaching the terminal.'}]
};
// export bans (prohibition clause)
const BANS={ wheat:[{o:'NOV', tr:'Rusya buğday ihracatını geçici olarak yasakladı (lisanslı mevcut kargolar hariç).', en:'Russia has temporarily banned wheat exports (licensed cargoes excepted).'}],
             corn:[{o:'ROS', tr:'Arjantin mısır ihracat kaydını geçici olarak kapattı (kayıtlı kargolar hariç).', en:'Argentina has temporarily closed corn export registrations (registered cargoes excepted).'}] };
// cargo war-risk cover: hit probability per voyage, premium $/t
const WAR={ wheat:{NOV:{p:.035, r:1.2}, CON:{p:.012, r:0.6}}, corn:{ODS:{p:.06, r:1.6}} };
function warOf(o){ const w=(WAR[CUR]||{})[o]; if(!w) return null;
  let r=w.r; if(CUR==='corn'){ const P=PRODUCTS.corn, lv=(P.warODS?P.warODS():((P.warRisk&&P.warRisk.ODS)||10)); r=q4(Math.max(0.8, lv/8)); }
  return {p:w.p, r}; }

const off=()=>!!window.TND_OFF;
const B=()=>BUYERS[CUR]||{};
function T(){ if(!S.tenders) S.tenders=[]; return S.tenders; }
function eff(){ S.eff.fmb=S.eff.fmb||{}; S.eff.ban=S.eff.ban||{}; return S.eff; }
function banned(o){ const b=eff().ban[o]; return b!=null && b>=S.day; }
function blocked(o){ const b=eff().fmb[o]; return b && b.until>=S.day ? b : null; }
function bname(t){ return tx((B()[t.b]||{}).ad)||t.b; }
function clsT(t){ return Math.min(clsOf(t.qty), DEST[t.d].maxC); }
function win(t,o){ const k=t.style==='donem'?(DONEM[o]||0):0; return [t.ws+k, t.we+k]; }
function deadline(t){ return win(t,t.o)[1] + (t.ext||0) + (t.fm?t.fm.days:0); }
// delivered cost today: FOB market + freight (rivals source here; the player buys offers at about +1)
function cost(o,t){ return fobMkt(o) + freight(o,t.d,clsT(t)); }
function allowed(t){ return t.orig.filter(o=>ORIG[o] && !banned(o) && ORIG[o].maxC>=clsT(t)); }
function bestCost(t){ const a=allowed(t); return a.length ? Math.min(...a.map(o=>cost(o,t))) : null; }
function canAccess(o,d){ if(!PM.canSell) return true; try{ return !PM.canSell({o, qty:30000, cls:1, loadDay:S.day+1, sale:null, state:'bekliyor'}, {d, lastLoad:S.day+99, maxQ:1e9}); }catch(e){ return true; } }
function stInc(k,v){ S.st[k]=(S.st[k]||0)+(v==null?1:v); }

// ---------------- announce ----------------
function announce(bid, quiet){
  const cfg=B()[bid]; if(!cfg||!DEST[cfg.d]) return null;
  const orig=cfg.orig.filter(o=>ORIG[o] && canAccess(o,cfg.d));
  const qty=tpick(cfg.qty), cls=Math.min(clsOf(qty), DEST[cfg.d].maxC);
  if(!orig.some(o=>ORIG[o].maxC>=cls && !banned(o))) return null;
  const close=S.day+2+Math.floor(tr()*3), ws=close+8+Math.floor(tr()*8), we=ws+10+Math.floor(tr()*6);
  const t={id:uid(), b:bid, d:cfg.d, style:cfg.style, qty, orig, ann:S.day, close, ws, we, state:'acik', my:null, offers:null, win:null, ext:0, fm:null, cid:null, bond:0};
  const ban=(S.tndBan||{})[bid]; if(ban>0){ t.barred=true; S.tndBan[bid]=ban-1; }
  T().unshift(t);
  if(!quiet){
    const os=orig.map(o=>nm(o,'tr')).join(', '), oe=orig.map(o=>nm(o,'en')).join(', ');
    if(t.style==='ozel') log('haber',`${tx(cfg.ad,'tr')} tüccarlardan gizli teklif istiyor: ${fmtN(qty)} t, ${nm(t.d,'tr')} C&F. Kapanış ${close-S.day} gün sonra.`,`${tx(cfg.ad,'en')} is asking traders for private offers: ${fmtN(qty)} t C&F ${nm(t.d,'en')}. Closes in ${close-S.day} days.`);
    else log('haber',`${tx(cfg.ad,'tr')} ihale açtı: ${fmtN(qty)} t, C&F ${nm(t.d,'tr')}, menşe ${os}. Teklifler ${close-S.day} gün sonra kapanıyor, yükleme ${ws-S.day}-${we-S.day} gün sonra.`,`${tx(cfg.ad,'en')} has issued a tender: ${fmtN(qty)} t C&F ${nm(t.d,'en')}, origins ${oe}. Offers close in ${close-S.day} days; shipment ${ws-S.day}-${we-S.day} days out.`);
    if(t.barred) log('uyari',`Önceki temerrüdün yüzünden bu ihaleye giremiyorsun (kalan yasak: ${S.tndBan[bid]} ihale).`,`Because of your earlier default you are barred from this tender (${S.tndBan[bid]} more to go).`);
  }
  return t;
}
function maybeAnnounce(){
  // scheduled tenders (scenarios): S.scn.tp = [{day, b}]
  if(S.scn && S.scn.prod===CUR && S.scn.tp) for(const p of S.scn.tp) if(p.day===S.day && !p.done){ p.done=true; announce(p.b); }
  for(const t of T()) if(t.retender===S.day){ t.retender=null; announce(t.b); }
  const open=T().filter(t=>t.state==='acik'||t.state==='pazarlik').length;
  if(open>=3) return;
  const bs=B(), keys=Object.keys(bs); if(!keys.length) return;
  for(const k of keys){
    const last=T().find(t=>t.b===k), gap=last?S.day-last.ann:99;
    if(gap<bs[k].every*0.6) continue;
    if(tr()<0.035*bs[k].w){ announce(k); return; }
  }
}

// ---------------- offers ----------------
function bondBid(t){ return 2*t.qty; }
function canOffer(t){
  if(S.over) return L('Oyun bitti.','The game is over.');
  if(t.state!=='acik') return L('Bu ihale teklif almıyor.','This tender is not taking offers.');
  if(t.barred) return L('Temerrüt yasağı: bu alıcının ihalesine giremezsin.','Default ban: you are barred from this buyer’s tender.');
  return '';
}
function offer(tid, o, price){
  const t=T().find(x=>x.id===tid); if(!t) return false;
  const why=canOffer(t); if(why){ log('uyari',why,why); return false; }
  price=q4(+price); if(!(price>0)) return false;
  if(!allowed(t).includes(o)){ log('uyari','Bu menşe ihalede kabul edilmiyor.','That origin is not accepted in this tender.'); return false; }
  if(t.my){ t.my.o=o; t.my.price=price;
    log('kargo',`${bname(t)} teklifini güncelledin: ${nm(o,'tr')}, C&F ${fmtN(price,2)} $/t.`,`You amended your ${bname(t)} offer: ${nm(o,'en')}, ${fmtN(price,2)} $/t C&F.`); return true; }
  const bond=bondBid(t);
  if(freeCash()<bond){ log('uyari',`Teklif teminatı (${fmtM(bond)}) için boş nakit alanın yetmiyor.`,`Not enough free cash for the bid bond (${fmtM(bond)}).`); return false; }
  S.cash-=bond; t.bond=bond; t.my={o, price, bond}; stInc('tndBids');
  log('kargo',`${bname(t)} ihalesine teklif verdin: ${fmtN(t.qty)} t ${nm(o,'tr')} ${nounTr(1)}, C&F ${nm(t.d,'tr')} ${fmtN(price,2)} $/t. Teklif teminatı ${fmtM(bond)} bloke edildi.`,`You offered into the ${bname(t)} tender: ${fmtN(t.qty)} t ${nm(o,'en')} ${PM.noun.en} at ${fmtN(price,2)} $/t C&F ${nm(t.d,'en')}. Bid bond of ${fmtM(bond)} blocked.`);
  log('ders','Teklif teminatı (bid bond), kazanırsan sözleşmeyi imzalayacağının güvencesidir. Kaybedersen ya da alıcı pas geçerse aynı gün geri gelir. Kazanırsan teminat sözleşme bedelinin %5’ine (kesin teminat) çıkar ve mal boşaltılana kadar bloke kalır.','The bid bond guarantees you will sign if you win. It comes back the same day if you lose or the buyer passes. If you win it is topped up to 5% of the contract value (performance bond) and stays blocked until discharge.');
  return true;
}
function withdraw(tid){
  const t=T().find(x=>x.id===tid); if(!t||!t.my||t.state!=='acik') return;
  S.cash+=t.my.bond; t.bond=0; t.my=null;
  log('kargo',`${bname(t)} teklifini geri çektin; teminat iade edildi.`,`You withdrew your ${bname(t)} offer; bid bond returned.`);
}
function improve(tid, price){
  const t=T().find(x=>x.id===tid); if(!t||t.state!=='pazarlik'||!t.my||!t.asked) return false;
  price=q4(+price); if(!(price>0) || price>t.my.price) return false;
  t.my.price=price; t.my.imp=true;
  log('kargo',`${bname(t)}: fiyatını ${fmtN(price,2)} $/t’a indirdin.`,`${bname(t)}: you improved to ${fmtN(price,2)} $/t.`);
  return true;
}
function rivalOffers(t){
  const a=allowed(t); if(!a.length) return [];
  const firms=FIRMS.slice().sort(()=>tr()-0.5).slice(0, 3+Math.floor(tr()*3));
  return firms.map(f=>{
    let bo=null, bc=1e9;
    for(const o of a){ const c=cost(o,t)-(f.pref.includes(o)?1.2:0)+tn()*0.8; if(c<bc){ bc=c; bo=o; } }
    const px=q4(cost(bo,t)+Math.max(0.5, f.m+tn()*1.6));
    return {f:f.n, o:bo, price:px};
  });
}
function closeT(t){
  const rv=rivalOffers(t);
  const offers=rv.concat(t.my?[{f:'me', o:t.my.o, price:t.my.price}]:[]).sort((a,b)=>a.price-b.price);
  t.offers=offers;
  const bc=bestCost(t);
  t.reserve=q4(bc + (t.style==='pas'? 2.2 : 4.5) + tn()*1.4);
  if(!offers.length){ pass(t); return; }
  const round = t.style==='pazarlik' || (t.style!=='ozel' && tr()<0.25 && offers.length>2 && offers[2].price-offers[0].price<3);
  if(round && !t.rounded){
    t.rounded=true; t.state='pazarlik'; t.roundDay=S.day+1; const top=offers.slice(0,3); t.asked=top.some(x=>x.f==='me');
    publish(t, true);
    log('haber',`${bname(t)} en düşük üç firmadan fiyatlarını iyileştirmelerini istedi. Görüşmeler yarın sürecek.`,`${bname(t)} asked the three lowest offerors to improve. Talks continue tomorrow.`);
    if(t.asked) log('ders','Alıcı seni de pazarlığa çağırdı. İhale panelinde fiyatını indirebilirsin (ya da aynı bırakırsın). Rakipler de genelde 0-1,5 $/t iner; ama marjını hesaplamadan inme.','The buyer has called you into the round too. You can cut your price in the tender panel (or leave it). Rivals usually shave 0-1.5 $/t; don’t cut without checking your margin.');
    else if(t.my) log('uyari',`${bname(t)}: teklifin ilk üçe giremedi, pazarlığa çağrılmadın.`,`${bname(t)}: your offer was not in the top three; you were not called into the round.`);
    return;
  }
  award(t);
}
function pass(t){
  t.state='pas';
  if(t.my){ S.cash+=t.bond; t.bond=0; }
  if(t.style!=='ozel') publish(t, false);
  log('haber',`${bname(t)} ihaleyi pas geçti: teklifler hedef fiyatının üstünde kaldı.${t.my?' Teminatın iade edildi.':''} Birkaç gün içinde yeniden ihale bekleniyor.`,`${bname(t)} passed: offers were above its target.${t.my?' Your bond was returned.':''} A re-tender is expected within days.`);
  const nt=T().find(x=>x.id===t.id); nt.retender=S.day+4+Math.floor(tr()*4);
}
function award(t){
  const os=t.offers.slice().sort((a,b)=>a.price-b.price);
  if(!os.length || os[0].price>t.reserve){ pass(t); return; }
  const w=os[0]; t.win=w; (S.tndHist=S.tndHist||[]).unshift({b:t.b, d:S.day, o:w.o, price:w.price, cost:bestCost(t), me:w.f==='me', style:t.style}); if(S.tndHist.length>12) S.tndHist.length=12;
  if(w.f==='me'){
    t.state='kazandi'; t.o=w.o; t.price=w.price;
    const perf=0.05*t.price*t.qty, top=perf-t.bond; S.cash-=top; t.bond=perf; stInc('tndWon');
    log('kargo',`${bname(t)} ihalesini KAZANDIN: ${fmtN(t.qty)} t ${nm(t.o,'tr')} ${nounTr(1)}, C&F ${fmtN(t.price,2)} $/t. Yükleme dönemi ${win(t,t.o)[0]-S.day}-${win(t,t.o)[1]-S.day} gün sonra. Kesin teminat ${fmtM(perf)} (bedelin %5’i) bloke edildi.`,`You WON the ${bname(t)} tender: ${fmtN(t.qty)} t ${nm(t.o,'en')} ${PM.noun.en} at ${fmtN(t.price,2)} $/t C&F. Shipment ${win(t,t.o)[0]-S.day}-${win(t,t.o)[1]-S.day} days out. Performance bond of ${fmtM(perf)} (5% of value) blocked.`);
    log('ders',`Artık elinde olmayan malı sabit fiyata sattın: ${fmtN(t.qty)} ton SHORT’sun. Fiyat yükselirse malı daha pahalıya alacaksın. Hemen ${ANte()} yaklaşık ${anchorLots(t.qty)} lot AL (long hedge); malı bulup ihaleye atadığında bu vadelileri sat.`,`You have sold grain you don’t own at a fixed price: you are SHORT ${fmtN(t.qty)} t. If prices rise you will pay more for the grain. Buy about ${anchorLots(t.qty)} ${AN()} lots now (a long hedge); sell them when you buy the cargo and assign it to the tender.`);
  } else {
    t.state=t.my?'kaybetti':'sonuc';
    if(t.my){ S.cash+=t.bond; t.bond=0; }
    if(t.my) log('kargo',`${bname(t)} ihalesini kaybettin. ${t.style==='ozel'?'Kazanan fiyat açıklanmadı.':`Kazanan ${w.f}, ${nm(w.o,'tr')} menşeli, ${fmtN(w.price,2)} $/t (senin teklifin ${fmtN(t.my.price,2)}).`} Teminatın iade edildi.`,`You lost the ${bname(t)} tender. ${t.style==='ozel'?'The winning price was not disclosed.':`${w.f} won with ${nm(w.o,'en')} at ${fmtN(w.price,2)} $/t (you offered ${fmtN(t.my.price,2)}).`} Your bond was returned.`);
    // rival washes out later → re-tender
    if(tr()<0.05) t.rivalDef=S.day+Math.max(3, t.ws-S.day);
  }
  if(t.style!=='ozel') publish(t, false);
}
function publish(t, round){
  const os=(t.offers||[]).slice().sort((a,b)=>a.price-b.price);
  const s=os.map(x=>`${x.f==='me'?L('Sen','You'):x.f} ${nm(x.o)} ${fmtN(x.price,2)}`);
  const head=round?L(`${bname(t)} teklifleri açıldı (tüccarlar):`,`${bname(t)} offers opened (traders say):`):L(`${bname(t)} sonucu (tüccarlar):`,`${bname(t)} result (traders say):`);
  const lst=os.map(x=>`${x.f==='me'?'Sen':x.f} ${nm(x.o,'tr')} ${fmtN(x.price,2)}`).join(' · '), lstE=os.map(x=>`${x.f==='me'?'You':x.f} ${nm(x.o,'en')} ${fmtN(x.price,2)}`).join(' · ');
  if(!round && t.win) log('haber',`${bname(t)} ${fmtN(t.qty)} t aldı: kazanan ${t.win.f==='me'?'SEN':t.win.f}, ${nm(t.win.o,'tr')} ${fmtN(t.win.price,2)} $/t C&F. Teklifler: ${lst}.`,`${bname(t)} bought ${fmtN(t.qty)} t: won by ${t.win.f==='me'?'YOU':t.win.f}, ${nm(t.win.o,'en')} at ${fmtN(t.win.price,2)} $/t C&F. Offers: ${lstE}.`);
  else if(round) log('haber',`${bname(t)} teklifleri (tüccarlara göre): ${lst}.`,`${bname(t)} offers (traders say): ${lstE}.`);
  else if(os.length) log('haber',`${bname(t)} teklifleri (tüccarlara göre): ${lst}.`,`${bname(t)} offers (traders say): ${lstE}.`);
  return head+' '+s.join(' · ');
}

// ---------------- after the award ----------------
function eligible(t,c){
  if(c.o!==t.o) return L(`Menşe ${nm(t.o)} olmalı.`,`Origin must be ${nm(t.o)}.`);
  if(c.sale||c.state==='iptal'||c.state==='yolda'||c.state==='tamam'||c.state==='bosaltmada') return L('Kargo satılmış ya da yolda.','Cargo already sold or sailing.');
  if(Math.abs(c.qty-t.qty)>0.2*t.qty) return L(`Miktar ${fmtN(t.qty)} t ±%20 olmalı.`,`Quantity must be ${fmtN(t.qty)} t ±20%.`);
  if(c.cls>DEST[t.d].maxC) return L('Gemi bu limana büyük.','Vessel too big for this port.');
  if(c.state==='bekliyor' && c.loadDay>deadline(t)) return L('Yükleme günü dönemin sonundan sonra.','Loads after the end of the shipment period.');
  return '';
}
function allocate(tid, cid){
  const t=T().find(x=>x.id===tid), c=S.cargos.find(x=>x.id===cid); if(!t||!c||t.state!=='kazandi'||t.cid) return false;
  const why=eligible(t,c); if(why){ log('uyari',why,why); return false; }
  const fr=freight(c.o,t.d,c.cls);
  c.sale={d:t.d, price:t.price, pricing:null, pay:'LC', qt:'yükleme', rating:'A', freight:fr, freightPaid:false, received:false, claim:0, soldDay:S.day, depDay:null, arrDay:null, dischEnd:null, payDay:null, tender:t.id};
  t.cid=c.id; touch(c);
  const m=t.price-fr-c.buyPrice, [a,b]=win(t,t.o);
  tl(c,'satis',null,`${bname(t)} ihale sözleşmesine atandı: C&F ${fmtN(t.price,2)} $/t, navlun ${fmtN(fr,2)}, marj ${fmtN(m,2)} $/t, akreditif. Yükleme dönemi ${a-S.day}-${b-S.day} gün sonra.`,`Assigned to the ${bname(t)} tender: ${fmtN(t.price,2)} $/t C&F, freight ${fmtN(fr,2)}, margin ${fmtN(m,2)} $/t, LC. Shipment period ${a-S.day}-${b-S.day} days out.`);
  log('kargo',`${nm(c.o,'tr')} ${fmtN(c.qty)} t kargosunu ${bname(t)} sözleşmesine atadın. Beklenen marj ${signed(m)} $/t. Dönem başlamadan yükleme yapılmaz.`,`Assigned your ${fmtN(c.qty)} t ${nm(c.o,'en')} cargo to the ${bname(t)} contract. Expected margin ${signed(m)} $/t. It will not load before the period opens.`);
  log('ders',`Mal geldi, ihale satışı karşılandı: fiziki pozisyonun düzleşti. İhaleyi kazanınca aldığın ${AN()} long hedge’i şimdi sat (yaklaşık ${anchorLots(t.qty)} lot); yoksa açık long pozisyon taşırsın.`,`The grain is in place and the tender sale is covered: your physical position is flat. Sell the ${AN()} long hedge you bought on winning (about ${anchorLots(t.qty)} lots), or you are carrying an open long.`);
  return true;
}
const EXT=[[4,0.5],[6,1],[8,1.5]];
function extPct(d){ for(const [n,p] of EXT) if(d<=n) return p; return null; }
function canExtend(t){ return t.state==='kazandi' && !t.ext && S.day<=win(t,t.o)[1]+1 && !shipped(t); }
function extend(tid, d){
  const t=T().find(x=>x.id===tid); d=Math.round(+d); if(!t||!canExtend(t)||d<1||d>8) return false;
  const p=extPct(d), old=t.price; t.ext=d; t.price=q4(t.price*(1-p/100)); stInc('tndExt'); stInc('tndExtCost',(old-t.price)*t.qty);
  const c=t.cid&&S.cargos.find(x=>x.id===t.cid); if(c&&c.sale) c.sale.price=t.price;
  log('kargo',`${bname(t)}: yükleme dönemini ${d} gün uzattın (uzatma maddesi). Fiyat %${fmtN(p,1)} indirildi: ${fmtN(old,2)} → ${fmtN(t.price,2)} $/t.`,`${bname(t)}: you extended shipment by ${d} days (extension clause). Price cut ${fmtN(p,1)}%: ${fmtN(old,2)} → ${fmtN(t.price,2)} $/t.`);
  log('ders','GAFTA uzatma maddesi: satıcı dönem bitmeden haber vererek 8 güne kadar uzatma alır, sebep göstermez; karşılığında 1-4 gün için %0,5, 5-6 gün %1, 7-8 gün %1,5 indirim yapar. Uzatmadan dönemi kaçırmak temerrüttür.','GAFTA extension clause: the seller may extend by up to 8 days by notice before the period ends, no reason needed, paying 0.5% for 1-4 days, 1% for 5-6, 1.5% for 7-8. Missing the period without an extension is a default.');
  return true;
}
function shipped(t){ const c=t.cid&&S.cargos.find(x=>x.id===t.cid); return !!(c&&c.sale&&c.sale.depDay!=null); }
function fmOpen(t){ if(t.state!=='kazandi'||t.fm||shipped(t)) return null; const b=blocked(t.o)||(eff().fmb[t.o]); if(!b) return null;
  if(S.day>b.start+7) return null; if(b.start>deadline(t)) return null; return b; }
function declareFM(tid){
  const t=T().find(x=>x.id===tid); if(!t) return false; const b=fmOpen(t); if(!b) return false;
  t.fm={start:b.start, until:b.until, days:b.until-b.start+1}; stInc('tndFM');
  log('kargo',`${bname(t)}: mücbir sebep (yükleme engeli) bildirdin. Olay sürdükçe yükleme yükümlülüğün askıda; dönem ${t.fm.days} gün uzadı.`,`${bname(t)}: you gave prevention-of-shipment notice. Your obligation is suspended while the event lasts; the period is extended by ${t.fm.days} days.`);
  log('ders','Mücbir sebep yalnızca öngörülemez ve kaçınılmaz olaylarda işler ve bildirim 7 gün içinde yapılmalıdır; geç bildirim hakkı düşürür. Olay dönemin bitişinden 21 gün sonra hâlâ sürüyorsa alıcı sözleşmeyi cezasız iptal edebilir. Boğaz kuyruğu ya da liman sıkışıklığı mücbir sebep sayılmaz.','Force majeure only covers unforeseeable, unavoidable events, and notice must be given within 7 days; late notice loses the right. If the event is still running 21 days after the period, the buyer may cancel without penalty. Straits queues or port congestion do not count.');
  return true;
}
function release(t, why){ if(t.bond){ S.cash+=t.bond; t.bond=0; } const c=t.cid&&S.cargos.find(x=>x.id===t.cid); if(c&&c.sale&&c.sale.depDay==null){ c.sale=null; tl(c,'iptal',null,'İhale sözleşmesi düştü, kargo yeniden satılık.','Tender contract fell away; the cargo is unsold again.'); } t.cid=null; t.state='iptal'; t.why=why; }
function defaultT(t){
  const pen=t.bond, rep=(bestCost(t)??t.price)+2, diff=Math.max(0,rep-t.price)*t.qty;
  t.bond=0; S.cash-=diff; stInc('tndDef'); stInc('tndPen',pen+diff); S.st.defaults++;
  const c=t.cid&&S.cargos.find(x=>x.id===t.cid); if(c&&c.sale&&c.sale.depDay==null){ c.sale=null; tl(c,'iptal',null,'İhale sözleşmesinde temerrüt: kargo yeniden satılık.','Default on the tender contract: the cargo is unsold again.'); }
  t.cid=null; t.state='temerrut'; S.tndBan=S.tndBan||{}; S.tndBan[t.b]=2;
  log('uyari',`${bname(t)} sözleşmesinde TEMERRÜT: yükleme dönemi kaçtı. Kesin teminatın (${fmtM(pen)}) yandı${diff>0?`, alıcının yerine koyma maliyeti ${fmtM(diff)} sana yazıldı`:''}. Bu alıcının sonraki 2 ihalesine giremezsin.`,`DEFAULT on the ${bname(t)} contract: the shipment period was missed. Your performance bond (${fmtM(pen)}) is forfeited${diff>0?` and the buyer’s replacement cost of ${fmtM(diff)} is charged to you`:''}. You are barred from this buyer’s next 2 tenders.`);
  if(t.qty && !t.cid) log('ders','İhale satışı düştüğü için short’un da kapandı: ihaleye karşı aldığın vadeli long artık açık pozisyon. Kapat ya da yeni bir satışa bağla.','With the tender sale gone your short is gone too: any futures long you bought against it is now an open position. Close it or tie it to a new sale.');
}

// ---------------- daily ----------------
function worldEvents(){
  const ev=(FMEV[CUR]||[]).filter(e=>ORIG[e.o] && (!e.m||e.m.includes(month())));
  if(ev.length && tr()<0.012){ const e=tpick(ev), d=e.d[0]+Math.floor(tr()*(e.d[1]-e.d[0]+1)); fmMark(e.o, d, e.tr, e.en, true); }
  const bn=(BANS[CUR]||[]).filter(e=>ORIG[e.o] && !banned(e.o));
  if(bn.length && tr()<0.0025){ const e=tpick(bn); banOrigin(e.o, 20+Math.floor(tr()*20), e); }
}
function banOrigin(o, days, e){
  e=e||(BANS[CUR]||[]).find(x=>x.o===o)||{o, tr:`${nm(o,'tr')} ihracatı yasaklandı.`, en:`Exports from ${nm(o,'en')} are banned.`};
  { eff().ban[e.o]=S.day+days; S.B[e.o]-=8;
    log('haber',e.tr+` (${eff().ban[e.o]-S.day} gün)`, e.en+` (${eff().ban[e.o]-S.day} days)`);
    for(const t of T()) if(t.state==='kazandi' && t.o===e.o && !shipped(t)){ release(t,'yasak'); stInc('tndBanned');
      log('kargo',`${bname(t)} sözleşmen yasak maddesi gereği cezasız iptal edildi; teminatın iade edildi.`,`Your ${bname(t)} contract was cancelled without penalty under the prohibition clause; bond returned.`); }
    log('ders','Yasak maddesi: menşe hükümeti ihracatı yasaklarsa sözleşme cezasız düşer. Ama ihaleye karşı aldığın vadeli hedge kendiliğinden kapanmaz; onu sen kapatmalısın.','Prohibition clause: if the origin government bans exports, the contract is void without penalty. Your futures hedge against it does not close itself; you have to close it.');
  }
}
// register a force-majeure port event (also called by product events, e.g. corn Rosario strike / Odesa strike)
function fmMark(o, days, trTxt, enTxt, own){
  if(off()||!ORIG[o]) return;
  const e=eff(), prev=e.fmb[o], until=S.day+days;
  e.fmb[o]={start:(prev&&prev.until>=S.day)?prev.start:S.day, until:Math.max(until, prev&&prev.until>=S.day?prev.until:0)};
  if(own){
    let n=0; for(const c of S.cargos){ if(c.o===o && c.state==='bekliyor' && c.loadDay<=until){ c.loadDay=until+1; n++; tl(c,'gecikme',null,`${trTxt} Yükleme ertelendi.`,`${enTxt} Loading postponed.`); } }
    log('haber',`${trTxt} Tahmini süre ${days} gün.${n?` ${n} kargonun yüklemesi ertelendi.`:''}`,`${enTxt} Expected to last ${days} days.${n?` ${n} of your cargoes will load late.`:''}`);
  }
  for(const t of T()) if(t.state==='kazandi' && t.o===o && !t.fm && !shipped(t))
    log('uyari',`${bname(t)} sözleşmen ${nm(o,'tr')} menşeli: bu olay mücbir sebep sayılabilir. 7 gün içinde ihale panelinden bildirim yap, yoksa hakkın düşer.`,`Your ${bname(t)} contract is ${nm(o,'en')} origin: this event may count as force majeure. Give notice from the tender panel within 7 days or lose the right.`);
}
function day(){
  if(off()) return;
  T(); eff();
  for(const o in S.eff.fmb) if(S.eff.fmb[o].until<S.day-30) delete S.eff.fmb[o];
  worldEvents();
  for(const t of T().slice()){
    if(t.state==='acik' && S.day>=t.close) closeT(t);
    else if(t.state==='pazarlik' && S.day>=t.roundDay){
      for(const x of t.offers) if(x.f!=='me' && t.offers.indexOf(x)<3) x.price=q4(x.price-tr()*1.5);
      const me=t.offers.find(x=>x.f==='me'); if(me&&t.my) me.price=t.my.price;
      award(t);
    }
    else if(t.state==='kazandi'){
      const c=t.cid&&S.cargos.find(x=>x.id===t.cid);
      if(c && c.state==='iptal'){ t.cid=null; c.sale=null; log('uyari',`${bname(t)} sözleşmesine atadığın kargo iptal oldu. Dönem bitmeden yeni bir ${nm(t.o)} kargosu bulup ata.`,`The cargo assigned to ${bname(t)} was cancelled. Find and assign another ${nm(t.o,'en')} cargo before the period ends.`); }
      if(t.fm){ const b=eff().fmb[t.o]; if(b && b.until>t.fm.until){ t.fm.days+=b.until-t.fm.until; t.fm.until=b.until; }
        const base=win(t,t.o)[1]+(t.ext||0); if(b && b.until>=S.day && S.day>base+21){ release(t,'mucbir'); log('kargo',`${bname(t)}: engel dönemin bitişinden 21 gün sonra hâlâ sürüyor; alıcı sözleşmeyi cezasız iptal etti, teminatın iade edildi.`,`${bname(t)}: the event is still running 21 days after the period; the buyer cancelled without penalty and returned your bond.`); continue; } }
      else { const b=eff().fmb[t.o]; if(b && S.day===b.start+8 && b.start<=deadline(t) && !t.fmMissed){ t.fmMissed=true; log('uyari',`${bname(t)}: mücbir sebep bildirim süresi (7 gün) doldu; artık bu olaya dayanamazsın.`,`${bname(t)}: the 7-day force majeure notice period has passed; you can no longer rely on this event.`); } }
      if(S.day>deadline(t) && !shipped(t)) defaultT(t);
    }
    else if(t.state==='sevk'){
      const c=S.cargos.find(x=>x.id===t.cid);
      if(!c){ t.state='tamam'; continue; }
      if(c.sale && c.sale.discharged){ S.cash+=t.bond; const b=t.bond; t.bond=0; t.state='tamam'; stInc('tndDone');
        tl(c,'teminat',null,`Kesin teminat (${fmtM(b)}) iade edildi.`,`Performance bond (${fmtM(b)}) released.`);
        log('kargo',`${bname(t)} teslimatı tamamlandı; kesin teminatın (${fmtM(b)}) iade edildi.`,`${bname(t)} delivery completed; your performance bond (${fmtM(b)}) was released.`); }
    }
    if(t.rivalDef===S.day){ t.rivalDef=null; log('haber',`${t.win.f} ${bname(t)} sözleşmesini yerine getiremedi (temerrüt). Alıcı yeniden ihaleye çıkıyor.`,`${t.win.f} failed to perform on the ${bname(t)} contract (default). The buyer is re-tendering.`); t.retender=S.day+1; }
  }
  // cargo war-risk hits at sea
  for(const c of S.cargos){ const a=c.atk; if(!a||a.done||S.day<a.day||c.state!=='yolda') continue; a.done=true; const s=c.sale, loss=a.pct*sp(s)*c.qty;
    s.claim=(s.claim||0)+a.pct*sp(s); s.arrDay+=7;
    if(c.ins){ S.cash+=loss; c.insPaid=(c.insPaid||0)+loss; tl(c,'sigorta',loss,`Gemi seferde vuruldu; yükün %${Math.round(a.pct*100)}’i hasarlı. Yük savaş sigortası ödedi.`,`The ship was hit at sea; ${Math.round(a.pct*100)}% of the cargo is damaged. Cargo war cover paid out.`);
      log('uyari',`${nm(c.o,'tr')} çıkışlı gemin seferde saldırıya uğradı: yükün %${Math.round(a.pct*100)}’i hasarlı, varış 7 gün gecikecek. Sigortan ${fmtM(loss)} ödedi; gecikmenin finansmanı ise sende.`,`Your ship out of ${nm(c.o,'en')} was attacked at sea: ${Math.round(a.pct*100)}% of the cargo is damaged and arrival is 7 days late. Your cover paid ${fmtM(loss)}; the cost of the delay stays with you.`); }
    else { stInc('warLoss',loss); tl(c,'hasar',-loss,`Gemi seferde vuruldu; yükün %${Math.round(a.pct*100)}’i hasarlı, sigorta yok.`,`The ship was hit at sea; ${Math.round(a.pct*100)}% of the cargo is damaged, uninsured.`);
      log('uyari',`${nm(c.o,'tr')} çıkışlı gemin seferde saldırıya uğradı: yükün %${Math.round(a.pct*100)}’i hasarlı, kayıp ${fmtM(loss)}. Yük savaş sigortası yoktu.`,`Your ship out of ${nm(c.o,'en')} was attacked at sea: ${Math.round(a.pct*100)}% of the cargo is damaged, a ${fmtM(loss)} loss. There was no cargo war cover.`); }
  }
  maybeAnnounce();
}
// called by depart(c)
function onDepart(c){
  if(off()) return;
  const t=c.sale && c.sale.tender && T().find(x=>x.id===c.sale.tender);
  if(t && t.state==='kazandi'){ t.state='sevk'; t.shipped=S.day;
    log('kargo',`${bname(t)} kargosu yükleme döneminde yola çıktı.${t.ext?' (uzatmalı)':''}`,`The ${bname(t)} cargo sailed within the shipment period.${t.ext?' (with extension)':''}`); }
  const w=warOf(c.o);
  if(w && tr()<w.p) c.atk={day:S.day+1+Math.floor(tr()*3), pct:0.15+tr()*0.25};
}
// does this cargo have to wait in the terminal? (port closed, or tender window not open yet)
function hold(c){
  if(off()) return false;
  if(blocked(c.o)) return true;
  if(c.sale && c.sale.tender){ const t=T().find(x=>x.id===c.sale.tender); if(t && t.state==='kazandi' && S.day<win(t,t.o)[0]) return true; }
  return false;
}
function insure(cid){
  const c=S.cargos.find(x=>x.id===cid); if(!c||c.ins||!(c.state==='bekliyor'||c.state==='stokta')) return false;
  const w=warOf(c.o); if(!w) return false;
  const cst=w.r*c.qty; S.cash-=cst; c.ins=true; c.insCost=cst; stInc('tndIns',cst);
  tl(c,'sigorta',-cst,`Yük savaş riski sigortası alındı: ${fmtN(w.r,2)} $/t.`,`Cargo war-risk cover bought: ${fmtN(w.r,2)} $/t.`);
  log('kargo',`${nm(c.o,'tr')} ${fmtN(c.qty)} t kargon için yük savaş sigortası aldın (${fmtM(cst)}). Saldırıda yük hasarını öder, gecikmeyi ödemez.`,`Bought cargo war cover on your ${fmtN(c.qty)} t ${nm(c.o,'en')} cargo (${fmtM(cst)}). It pays for cargo damage in an attack, not for delay.`);
  return true;
}
// equity: bonds are an asset; an unassigned tender sale is marked at price minus today's delivered cost
function nav(){ if(off()||!S.tenders) return 0; let v=0; for(const t of S.tenders){ v+=t.bond||0; if(t.state==='kazandi' && !t.cid){ const c=cost(t.o,t); v+=(t.price-c)*t.qty; } } return v; }
function shortQty(){ if(off()||!S.tenders) return 0; let q=0; for(const t of S.tenders) if(t.state==='kazandi' && !t.cid) q+=t.qty; return q; }
function bonds(){ if(!S.tenders) return 0; let v=0; for(const t of S.tenders) v+=t.bond||0; return v; }
// lesson helper: make sure an open tender exists now
function ensureOpen(){ if(off()) return null; let t=T().find(x=>x.state==='acik'&&!x.barred); if(t) return t;
  const ks=Object.keys(B()).filter(k=>B()[k].style!=='ozel'); return announce(tpick(ks)); }

// ---------------- UI ----------------
const stLbl=s=>({acik:L('teklif alıyor','open'),pazarlik:L('pazarlık','negotiating'),kaybetti:L('kaybettin','lost'),sonuc:L('sonuçlandı','awarded'),pas:L('pas geçildi','passed'),kazandi:L('kazandın · yükleme bekliyor','won · to ship'),sevk:L('yolda','shipped'),tamam:L('teslim edildi','delivered'),temerrut:L('temerrüt','default'),iptal:L('iptal','cancelled')}[s]||s);
const stCls=s=>({acik:'bekliyor',pazarlik:'bekliyor',kazandi:'stokta',sevk:'yolda',tamam:'tamam',kaybetti:'iptal',temerrut:'iptal',iptal:'iptal',pas:'iptal',sonuc:'iptal'}[s]||'');
function render(){
  const el=document.getElementById('tndBody'); if(!el||!S) return;
  const h=document.getElementById('tndH'); if(h) h.textContent=L('İhaleler · devlet alıcıları','Tenders · state buyers');
  const sub=document.getElementById('tndSub');
  if(off()){ el.innerHTML=`<p class="muted">${L('İhaleler kapalı.','Tenders are off.')}</p>`; return; }
  const ts=T(), act=ts.filter(t=>['acik','pazarlik','kazandi','sevk'].includes(t.state)), old=ts.filter(t=>!act.includes(t)).slice(0,5);
  if(sub) sub.textContent=L(`${act.length} aktif · en düşük fiyat kazanır`,`${act.length} active · lowest price wins`);
  let x='';
  if(!ts.length) x+=`<p class="muted">${L('Şu an açık ihale yok. Günü bitirdikçe devlet alıcıları ihale açar.','No tenders open right now. State buyers issue tenders as the days go by.')}</p>`;
  for(const t of act.concat(old)){
    const cfg=B()[t.b]||{}, [a,b]=win(t,t.o||allowed(t)[0]||t.orig[0]);
    let body='', btn='';
    const wtxt=t.style==='donem'?L('dönem menşeye göre','period by origin'):`${L('yükleme','ship')} ${Math.max(0,a-S.day)}-${b-S.day} ${L('gün sonra','d out')}`;
    if(t.state==='acik'){
      body=`${L('kapanış','closes in')} ${t.close-S.day} ${L('gün','d')} · ${wtxt}`+(t.my?` · <b>${L('teklifin','your offer')} ${nm(t.my.o)} ${fmtN(t.my.price,2)}</b>`:'');
      btn=t.barred?`<span class="hint">${L('yasaklısın','barred')}</span>`:`<button class="buy" data-tnd="${t.id}">${t.my?L('Teklifi düzenle','Edit offer'):L('Teklif ver…','Make offer…')}</button>`+(t.my?` <button class="ghost sm" data-tndw="${t.id}">${L('Geri çek','Withdraw')}</button>`:'');
    } else if(t.state==='pazarlik'){
      body=`${L('pazarlık turu, sonuç yarın','improvement round, result tomorrow')}`+(t.my?` · ${L('teklifin','your offer')} ${fmtN(t.my.price,2)}`:'');
      btn=t.asked?`<button class="buy" data-tndi="${t.id}">${L('Fiyatı iyileştir…','Improve…')}</button>`:'';
    } else if(t.state==='kazandi'){
      const c=t.cid&&S.cargos.find(y=>y.id===t.cid), dl=deadline(t), [wa,wb]=win(t,t.o);
      body=`${nm(t.o)} · C&F ${fmtN(t.price,2)} · ${L('dönem','period')} ${Math.max(0,wa-S.day)}-${wb-S.day} ${L('gün','d')}${t.ext?` +${t.ext}`:''}${t.fm?` +${t.fm.days} ${L('mücbir','FM')}`:''} · ${L('son gün','last day')} ${dl-S.day} · ${L('teminat','bond')} ${fmtM(t.bond)}`
        +(c?`<div class="hint">${L('atanan kargo','assigned')}: ${nm(c.o)} ${fmtN(c.qty)} t · ${L('yükleme','loads')} ${Math.max(0,c.loadDay-S.day)} ${L('gün','d')}</div>`:`<div class="hint down">${L(`Kargo atanmadı: ${fmtN(t.qty)} t short’sun.`,`No cargo assigned: you are short ${fmtN(t.qty)} t.`)}</div>`);
      btn=(c?'':`<button class="buy" data-tnda="${t.id}">${L('Kargo ata…','Assign cargo…')}</button>`)+(canExtend(t)?` <button class="ghost sm" data-tnde="${t.id}">${L('Uzat…','Extend…')}</button>`:'')+(fmOpen(t)?` <button class="sell" data-tndf="${t.id}">${L('Mücbir sebep bildir','Declare force majeure')}</button>`:'');
    } else if(t.state==='sevk'){ body=`${nm(t.o)} · C&F ${fmtN(t.price,2)} · ${L('teminat boşaltmada iade','bond back on discharge')}`; }
    else { body=t.win&&t.style!=='ozel'?`${L('kazanan','won by')} ${t.win.f==='me'?L('sen','you'):esc(t.win.f)} · ${nm(t.win.o)} ${fmtN(t.win.price,2)}`:(t.state==='pas'?L('teklifler hedefin üstünde kaldı','offers above target'):t.state==='temerrut'?L('teminat yandı, 2 ihale yasak','bond forfeited, 2-tender ban'):(t.why==='yasak'?L('ihracat yasağı, cezasız','export ban, no penalty'):t.why==='mucbir'?L('mücbir sebep, cezasız','force majeure, no penalty'):L('sonuç açıklanmadı','not disclosed'))); }
    x+=`<div class="tndRow"><div class="tndTop"><b>${esc(tx(cfg.ad)||t.b)}</b> <span class="hint">→ ${nm(t.d)} · ${fmtN(t.qty)} t</span><span class="state ${stCls(t.state)}">${stLbl(t.state)}</span></div><div class="hint">${body}</div>${btn?`<div class="tndBtns">${btn}</div>`:''}</div>`;
  }
  const hs=(S.tndHist||[]).slice(0,4);
  if(hs.length) x+=`<p class="hint" style="margin:8px 2px 0">${L('Son sonuçlar','Recent results')}: ${hs.map(r=>`${esc(r.b)} ${r.style==='ozel'?'—':fmtN(r.price,2)} (${r.style==='ozel'?L('gizli','private'):signed(r.price-r.cost)+L(' maliyete göre',' vs cost')})`).join(' · ')}</p>`;
  el.innerHTML=x;
}
function costRows(t){
  return allowed(t).map(o=>{ const fob=fobMkt(o)+1, fr=freight(o,t.d,clsT(t)), w=warOf(o), [a,b]=win(t,o);
    return {o, fob, fr, cfr:fob+fr, w, a, b}; }).sort((p,q)=>p.cfr-q.cfr);
}
function dialog(tid){
  const t=T().find(x=>x.id===tid); if(!t) return;
  const cfg=B()[t.b]||{}, rows=costRows(t), def=t.my?t.my:{o:rows[0]&&rows[0].o, price:rows[0]?q4(rows[0].cfr+2):0};
  const last=(S.tndHist||[]).find(r=>r.b===t.b && r.style!=='ozel');
  openModal(`<h3>${esc(tx(cfg.ad))} · ${fmtN(t.qty)} t C&F ${nm(t.d)}</h3>
   <p class="hint">${esc(tx(cfg.note))}</p>
   <table><tr><th>${L('Menşe','Origin')}</th><th class="n">${L('FOB (teklif)','FOB (offer)')}</th><th class="n">${L('Navlun','Freight')}</th><th class="n">${L('C&F maliyetin','Your C&F cost')}</th><th>${L('Yükleme dönemi','Shipment')}</th></tr>
   ${rows.map(r=>`<tr><td><b>${nm(r.o)}</b>${r.w?`<div class="hint">${L('savaş riski','war risk')}</div>`:''}${blocked(r.o)?`<div class="hint down">${L('liman kapalı','port shut')}</div>`:''}</td><td class="n">${fmtN(r.fob,2)}</td><td class="n">${fmtN(r.fr,2)}</td><td class="n"><b>${fmtN(r.cfr,2)}</b></td><td>${r.a-S.day}-${r.b-S.day} ${L('gün','d')}</td></tr>`).join('')}</table>
   <p class="hint">${L('Maliyet bugünkü FOB teklif seviyesi (+1 $/t) ve navlunla hesaplandı; yükleme ileride olduğu için fiyat riski kazandığın an başlar.','Cost uses today’s FOB offer level (+1 $/t) and freight; shipment is weeks away, so price risk starts the moment you win.')}${last?' '+L(`Bu alıcının son ihalesi ${fmtN(last.price,2)} $/t’dan gitti (o günkü maliyete göre ${signed(last.price-last.cost)}).`,`This buyer’s last tender went at ${fmtN(last.price,2)} $/t (${signed(last.price-last.cost)} vs cost that day).`):''}</p>
   <div class="row" style="gap:8px;flex-wrap:wrap;margin:10px 0"><label class="hint" for="tndO">${L('Menşe','Origin')}</label><select id="tndO">${rows.map(r=>`<option value="${r.o}" ${r.o===def.o?'selected':''}>${nm(r.o)}</option>`).join('')}</select>
   <label class="hint" for="tndP">C&F $/t</label><input type="number" id="tndP" step="0.25" value="${def.price}" style="width:96px"></div>
   <p class="hint">${L(`Teklif teminatı ${fmtM(bondBid(t))} (2 $/t) bloke edilir. Kazanırsan kesin teminat bedelin %5’i olur ve boşaltmaya kadar kalır. En düşük fiyat kazanır; teklifler kapanışta yayımlanır${t.style==='ozel'?' (bu alıcı hariç: Mısır sonuç açıklamaz)':''}.`,`A bid bond of ${fmtM(bondBid(t))} (2 $/t) is blocked. If you win, the performance bond is 5% of value until discharge. Lowest price wins; offers are published at the close${t.style==='ozel'?' (except this buyer: Egypt discloses nothing)':''}.`)}</p>
   <div class="mfoot"><button data-close>${L('Vazgeç','Cancel')}</button><button class="primary" data-tndok="${t.id}">${t.my?L('Teklifi güncelle','Update offer'):L('Teklifi gönder','Send offer')}</button></div>`);
}
function improveDialog(tid){
  const t=T().find(x=>x.id===tid); if(!t||!t.my) return;
  openModal(`<h3>${esc(bname(t))} · ${L('fiyat iyileştirme','improvement round')}</h3><p>${L(`Mevcut teklifin ${fmtN(t.my.price,2)} $/t. En düşük üç teklif: ${t.offers.slice(0,3).map(x=>fmtN(x.price,2)).join(', ')}.`,`Your offer is ${fmtN(t.my.price,2)} $/t. The three lowest: ${t.offers.slice(0,3).map(x=>fmtN(x.price,2)).join(', ')}.`)}</p>
   <div class="row" style="gap:8px;margin:10px 0"><label class="hint" for="tndP">C&F $/t</label><input type="number" id="tndP" step="0.25" value="${t.my.price}" style="width:96px"></div>
   <div class="mfoot"><button data-close>${L('Aynı kalsın','Keep it')}</button><button class="primary" data-tndiok="${t.id}">${L('Yeni fiyatı gönder','Send new price')}</button></div>`);
}
function allocDialog(tid){
  const t=T().find(x=>x.id===tid); if(!t) return;
  const cs=S.cargos.filter(c=>!c.sale && c.state!=='iptal');
  let rows=cs.map(c=>{ const why=eligible(t,c), fr=freight(c.o,t.d,c.cls), m=t.price-fr-c.buyPrice;
    return `<tr><td><b>${nm(c.o)}</b> · ${fmtN(c.qty)} t<div class="hint">${L('alış','bought')} ${fmtN(c.buyPrice,2)} · ${c.state==='bekliyor'?L(`yükleme ${c.loadDay-S.day} gün`,`loads in ${c.loadDay-S.day} d`):L('terminalde','in terminal')}</div></td><td class="n ${sgn(m)}">${signed(m)} $/t</td><td>${why?`<span class="hint">${esc(why)}</span>`:`<button class="sell" data-tndaok="${t.id}" data-cid="${c.id}">${L('Ata','Assign')}</button>`}</td></tr>`; }).join('');
  const [a,b]=win(t,t.o);
  openModal(`<h3>${esc(bname(t))} · ${L('kargo ata','assign a cargo')}</h3><p class="hint">${L(`Gerekli: ${nm(t.o)} menşeli ${fmtN(t.qty)} t (±%20), yükleme dönemi ${Math.max(0,a-S.day)}-${b-S.day} gün sonra (son gün ${deadline(t)-S.day}). Uygun kargo yoksa FOB tekliflerinden yükleme günü döneme uyan bir ${nm(t.o)} kargosu al.`,`Needed: ${fmtN(t.qty)} t (±20%) of ${nm(t.o)} origin, shipping ${Math.max(0,a-S.day)}-${b-S.day} days out (last day ${deadline(t)-S.day}). If none fits, buy a ${nm(t.o)} cargo from the FOB offers whose loading falls in the period.`)}</p>
   ${cs.length?`<table><tr><th>${L('Kargo','Cargo')}</th><th class="n">${L('Marj','Margin')}</th><th></th></tr>${rows}</table>`:`<p class="muted">${L('Satılmamış kargon yok.','You have no unsold cargo.')}</p>`}
   <div class="mfoot"><button data-close>${L('Kapat','Close')}</button><button data-spot="#tOffers">${L('FOB tekliflerini göster','Show FOB offers')}</button></div>`);
}
function extDialog(tid){
  const t=T().find(x=>x.id===tid); if(!t) return;
  openModal(`<h3>${esc(bname(t))} · ${L('uzatma maddesi','extension clause')}</h3><p>${L('Dönem bitmeden haber vererek yüklemeyi 8 güne kadar uzatabilirsin. Sebep göstermen gerekmez ama fiyattan indirim yaparsın.','By notice before the period ends you can extend shipment by up to 8 days. No reason is needed, but you give a price discount.')}</p>
   <table><tr><th>${L('Gün','Days')}</th><th class="n">${L('İndirim','Discount')}</th><th class="n">${L('Maliyet','Cost')}</th><th></th></tr>${[2,4,6,8].map(d=>{ const p=extPct(d); return `<tr><td>${d}</td><td class="n">%${fmtN(p,1)}</td><td class="n">${fmtM(t.price*p/100*t.qty)}</td><td><button data-tndeok="${t.id}" data-d="${d}">${L('Uzat','Extend')}</button></td></tr>`; }).join('')}</table>
   <div class="mfoot"><button data-close>${L('Vazgeç','Cancel')}</button></div>`);
}
function onClick(t){
  const d=t.dataset;
  if(d.tnd){ dialog(+d.tnd); return true; }
  if(d.tndok){ const o=document.getElementById('tndO').value, p=document.getElementById('tndP').value; if(offer(+d.tndok,o,p)){ closeModal(); save(); window.render(); } return true; }
  if(d.tndw){ withdraw(+d.tndw); save(); window.render(); return true; }
  if(d.tndi){ improveDialog(+d.tndi); return true; }
  if(d.tndiok){ improve(+d.tndiok, document.getElementById('tndP').value); closeModal(); save(); window.render(); return true; }
  if(d.tnda){ allocDialog(+d.tnda); return true; }
  if(d.tndaok){ if(allocate(+d.tndaok, +d.cid)){ closeModal(); save(); window.render(); } return true; }
  if(d.tnde){ extDialog(+d.tnde); return true; }
  if(d.tndeok){ extend(+d.tndeok, +d.d); closeModal(); save(); window.render(); return true; }
  if(d.tndf){ declareFM(+d.tndf); save(); window.render(); return true; }
  if(d.ins){ insure(+d.ins); save(); window.render(); return true; }
  return false;
}
// insurance button for the cargo list
function insBtn(c){ if(off()) return ''; const w=warOf(c.o); if(!w||c.state==='iptal') return '';
  if(c.ins) return `<div class="hint">${L('yük savaş sigortalı','cargo war cover')}</div>`;
  if(c.state==='bekliyor'||c.state==='stokta') return `<button class="ghost sm" data-ins="${c.id}" title="${L('Saldırıda yük hasarını öder, gecikmeyi ödemez','Pays for cargo damage in an attack, not for delay')}">${L('Savaş sigortası','War cover')} ${fmtN(w.r,2)} $/t</button>`;
  return ''; }
function hintsT(){
  const h=[]; if(off()||!S.tenders) return h;
  const sq=shortQty(), n=nop();
  if(sq>0 && n<-0.3*sq) h.push({p:1, sel:'#tPos', t:L(`İhale satışın için ${fmtN(sq)} t short’sun ve bunu korumuyorsun. Fiyat 10 $/t yükselirse ${fmtM(sq*10)} kaybedersin. ${ANte()} yaklaşık ${anchorLots(-n)} lot al.`,`Your tender sale leaves you short ${fmtN(sq)} t, unhedged. A 10 $/t rally costs ${fmtM(sq*10)}. Buy about ${anchorLots(-n)} ${AN()} lots.`)});
  for(const t of S.tenders){
    if(t.state==='kazandi'){ const dl=deadline(t)-S.day;
      if(fmOpen(t)) h.push({p:1, sel:'#tndPanel', t:L(`${bname(t)}: ${nm(t.o)} limanında mücbir sebep olayı var. 7 gün içinde bildirmezsen hakkın düşer.`,`${bname(t)}: there is a force majeure event at ${nm(t.o)}. Give notice within 7 days or lose the right.`)});
      if(!t.cid) h.push({p:dl<=6?1:2, sel:'#tndPanel', t:L(`${bname(t)} için kargo atamadın; son yükleme gününe ${dl} gün var. FOB tekliflerinden yükleme günü döneme uyan bir ${nm(t.o)} kargosu al ve “Kargo ata” ile bağla.`,`No cargo assigned to ${bname(t)}; ${dl} days to the last shipment day. Buy a ${nm(t.o)} cargo whose loading falls in the period and link it with “Assign cargo”.`)});
      else { const c=S.cargos.find(x=>x.id===t.cid); if(c && c.state==='bekliyor' && c.loadDay>deadline(t)-0 && canExtend(t)) h.push({p:1, sel:'#tndPanel', t:L(`${bname(t)}: kargon dönemin sonundan sonra yükleniyor. Uzatma maddesini kullan (8 güne kadar, %0,5-1,5 indirim); yoksa temerrüde düşersin.`,`${bname(t)}: your cargo loads after the period ends. Use the extension clause (up to 8 days, 0.5-1.5% discount) or you will default.`)}); }
    }
    if(t.state==='acik' && !t.my && !t.barred && freeCash()>15e6) h.push({p:4, sel:'#tndPanel', t:L(`${bname(t)} ihalesi açık (${fmtN(t.qty)} t, kapanış ${t.close-S.day} gün). Maliyetini hesapla, kârlıysa teklif ver.`,`The ${bname(t)} tender is open (${fmtN(t.qty)} t, closes in ${t.close-S.day} days). Work out your cost and offer if it pays.`)});
  }
  return h;
}
function helpHTML(){
  return `<h4>${L('İhaleler','Tenders')}</h4><p>${L('Devlet alıcıları (Cezayir OAIC, Suudi GFSA, Türkiye TMO, Kore KFA/NOFI) ihale açar. Sen ve rakip tüccarlar kapalı zarfla C&F teklif verirsiniz; en düşük fiyat kazanır, teklifler kapanışta yayılır. Bazı alıcılar en düşük üçten fiyat iyileştirmesi ister, bazıları fiyatı beğenmezse pas geçer. Mısır artık ihale açmaz, gizli doğrudan alım yapar.','State buyers (Algeria’s OAIC, Saudi GFSA, Türkiye’s TMO, Korea’s KFA/NOFI) issue tenders. You and rival houses send sealed C&F offers; the lowest price wins and offers leak at the close. Some buyers ask the lowest three to improve, some pass if they dislike the prices. Egypt no longer tenders; it buys privately.')}</p>
  <p>${L('Kazanırsan elinde olmayan malı sattın: short’sun, vadeli alarak hedge et. Malı FOB tekliflerinden bul, “Kargo ata” ile bağla, yükleme döneminde yola çıkar. Teminat: teklifte 2 $/t, kazanınca bedelin %5’i, boşaltmada iade. Dönemi kaçırırsan teminat yanar, yerine koyma maliyeti sana yazılır ve o alıcının 2 ihalesine giremezsin. Koruma: uzatma maddesi (8 güne kadar, %0,5-1,5 indirim), mücbir sebep (ani liman olayı, 7 gün içinde bildirim), ihracat yasağı (cezasız iptal), yük savaş sigortası (saldırı hasarını öder, gecikmeyi ödemez).','If you win you have sold grain you don’t own: you are short, so hedge by buying futures. Find the grain in the FOB offers, link it with “Assign cargo” and sail within the shipment period. Bonds: 2 $/t with the offer, 5% of value on award, released at discharge. Miss the period and the bond is forfeited, the buyer’s replacement cost is charged and you are barred from its next 2 tenders. Protection: extension clause (up to 8 days, 0.5-1.5% discount), force majeure (sudden port event, notice within 7 days), export ban (cancelled without penalty), cargo war cover (pays attack damage, not delay).')}</p>`;
}
const GL=[
 ['İhale','Tender','Devlet alıcısının (OAIC, GFSA, TMO, KFA) kapalı zarfla teklif toplayıp en düşük fiyatı seçtiği alım. Sonuçlar tüccarlardan sızar.','A state buyer (OAIC, GFSA, TMO, KFA) collects sealed offers and takes the lowest price. Results leak from traders.'],
 ['Teklif teminatı','Bid bond','Teklifle verilen güvence (oyunda 2 $/t). Kaybedersen geri gelir.','Security posted with an offer (2 $/t in the game). Returned if you lose.'],
 ['Kesin teminat','Performance bond','Kazanınca sözleşme bedelinin %5’i; teslimata kadar bloke, temerrütte yanar.','5% of contract value on award; blocked until delivery, forfeited on default.'],
 ['Yükleme dönemi','Shipment period','Malın gemiye yüklenmesi gereken tarih aralığı. Önce yüklenemez, sonra yüklemek temerrüttür.','The dates within which the grain must load. You can’t load before it; loading after it is a default.'],
 ['Uzatma maddesi','Extension clause','GAFTA: dönem bitmeden haber vererek 8 güne kadar uzatma; 1-4 gün %0,5, 5-6 gün %1, 7-8 gün %1,5 indirim.','GAFTA: extend up to 8 days by notice before the period ends; 0.5% for 1-4 days, 1% for 5-6, 1.5% for 7-8.'],
 ['Mücbir sebep','Force majeure','Öngörülemez ve kaçınılmaz olay (liman saldırısı, kasırga, grev). 7 gün içinde bildirilmezse hak düşer. 21 gün sürerse alıcı cezasız iptal edebilir. Kuyruk ve sıkışıklık sayılmaz.','An unforeseeable, unavoidable event (port strike, hurricane, attack). Notice within 7 days or the right is lost. After 21 days the buyer may cancel without penalty. Queues and congestion don’t count.'],
 ['Yasak maddesi','Prohibition clause','Menşe hükümeti ihracatı yasaklarsa sözleşme cezasız düşer.','If the origin government bans exports, the contract is void without penalty.'],
 ['Yük savaş sigortası','Cargo war-risk cover','Saldırıda yükün hasarını öder; gecikmeyi ve finansman maliyetini ödemez.','Pays for cargo damaged in an attack; does not pay for delay or financing.'],
 ['Temerrüt','Default','Sözleşmeyi yerine getirmemek. İhalede teminat yanar, alıcının yerine koyma maliyeti ödenir, firma yasaklanır.','Failing to perform. In a tender the bond is forfeited, the buyer’s replacement cost is paid and the firm is barred.']
];

// ---------------- lesson (both products) ----------------
function mine(){ return (S.tenders||[]).find(t=>t.my && ['acik','pazarlik','kazandi','sevk','tamam','kaybetti','pas','temerrut','iptal'].includes(t.state)); }
function won(){ return (S.tenders||[]).find(t=>['kazandi','sevk','tamam'].includes(t.state) && t.my); }
const LESSON=[
  {sel:'#tndPanel', side:'m', t:()=>L('İhale dersi · ihale nedir?','Tender lesson · what is a tender?'),
    m:()=>L('Devlet alım kurumları (Cezayir OAIC, Suudi GFSA, Türkiye TMO, Kore KFA/NOFI) yılda milyonlarca tonu ihaleyle alır. Miktarı, varış limanını, kabul ettikleri menşeleri ve yükleme dönemini duyururlar. Firmalar kapalı zarfla C&F fiyat verir; en düşük fiyat kazanır. Teklifler resmî açıklanmaz ama tüccarlardan aynı gün sızar ve ajanslarda yayımlanır.','State buyers (Algeria’s OAIC, Saudi GFSA, Türkiye’s TMO, Korea’s KFA/NOFI) buy millions of tonnes by tender. They announce the quantity, port, accepted origins and shipment period. Houses send sealed C&F prices and the lowest wins. Offers are never official, but they leak from traders the same day and run on the wires.'),
    why:()=>L('İhale sonuçları dünya fiziki fiyatlarının barometresidir; her tüccar onları izler.','Tender results are the barometer of world physical prices; every trader watches them.'), next:true, prep:()=>{ ensureOpen(); }},
  {sel:'#tndPanel', t:()=>L('1 · Maliyetini hesapla','1 · Work out your cost'),
    m:()=>{ const t=ensureOpen(); if(!t) return L('Açık ihale yok; günü bitir.','No open tender; end the day.'); const r=costRows(t)[0];
      return r?L(`${bname(t)} ${fmtN(t.qty)} t istiyor. En ucuz menşe bugün ${nm(r.o)}: FOB ${fmtN(r.fob,2)} + navlun ${fmtN(r.fr,2)} = C&F ${fmtN(r.cfr,2)} $/t. Teklifin bunun üstünde olmalı, ama rakipler de aynı hesabı yapıyor.`,`${bname(t)} wants ${fmtN(t.qty)} t. The cheapest origin today is ${nm(r.o)}: FOB ${fmtN(r.fob,2)} + freight ${fmtN(r.fr,2)} = ${fmtN(r.cfr,2)} $/t C&F. Your offer has to beat that cost, and the rivals are doing the same sum.`):''; },
    why:()=>L('İhalede kazanmak kolay, kazanırken para kazanmak zordur. Rakiplerin 2-4 $/t marj ister; maliyetini bilmeden fiyat verme.','Winning a tender is easy; making money on it is hard. Rivals want 2-4 $/t; never price without knowing your cost.'), next:true},
  {sel:'#tndPanel', t:()=>L('2 · Teklif ver','2 · Send an offer'),
    m:()=>L('İhale satırındaki “Teklif ver…” düğmesine bas, menşeyi seç ve C&F fiyatını yaz. Maliyetinin 1,5-3 $/t üstü makul bir başlangıç. Teklifle 2 $/t teminat bloke edilir.','Press “Make offer…” on the tender row, pick the origin and type your C&F price. 1.5-3 $/t over your cost is a sensible start. A 2 $/t bid bond is blocked with the offer.'),
    why:()=>L('Teminat, kazanırsan imzalayacağının güvencesidir. Ciddi olmayan teklifleri eler.','The bond guarantees you’ll sign if you win. It keeps out frivolous offers.'), done:()=>!!mine()},
  {sel:'#btnEnd', t:()=>L('3 · Sonucu bekle','3 · Wait for the result'), mark:true,
    m:()=>L('Günü bitir. Kapanış günü bütün teklifler haber akışına düşer: firma, menşe, fiyat. Alıcı bazen en düşük üç firmadan fiyat iyileştirmesi ister; çağrılırsan ihale panelinde “Fiyatı iyileştir” çıkar. Fiyatları beğenmezse pas geçip yeniden ihale açar.','End the day. At the close every offer lands in the news feed: house, origin, price. Sometimes the buyer asks the lowest three to improve; if you are called, “Improve…” appears in the tender panel. If it dislikes the prices it passes and re-tenders.'),
    why:()=>L('Rakiplerin teklifleri bir sonraki ihalede en iyi bilgi kaynağındır.','Rival prices are your best guide to the next tender.'), done:()=>{ const t=mine(); return t && !['acik','pazarlik'].includes(t.state); }},
  {sel:'#tPos', t:()=>won()?L('4 · Kazandın: artık short’sun','4 · You won: now you are short'):L('4 · Bu sefer olmadı','4 · Not this time'),
    m:()=>{ const t=won(); return t?L(`Elinde olmayan ${fmtN(t.qty)} t malı sabit fiyata sattın. Fiyat yükselirse malı pahalıya alırsın. ${AN()} vadeliden yaklaşık ${anchorLots(t.qty)} lot AL (long hedge).`,`You sold ${fmtN(t.qty)} t you don’t own at a fixed price. If prices rise you’ll pay more for it. BUY about ${anchorLots(t.qty)} ${AN()} lots (a long hedge).`)
      :L('Kaybettin ya da alıcı pas geçti; teminatın geri geldi. Haber akışındaki teklif listesine bak: kazanan senden ne kadar ucuzdu? Bir sonraki ihalede tekrar dene. Dersi burada bitirebilirsin.','You lost or the buyer passed; your bond is back. Look at the offer list in the news feed: how much cheaper was the winner? Try again on the next tender. You can finish the lesson here.'); },
    why:()=>L('İhale satışı fiyatı sabit bir short pozisyondur; malı alana kadar fiyat riski sende.','A tender sale is a fixed-price short; the price risk is yours until you buy the grain.'),
    done:()=>{ const t=won(); if(!t) return false; return t.cid || nop()>-0.3*t.qty; }, next:true, skip:true},
  {sel:'#tOffers', t:()=>L('5 · Malı bul ve ata','5 · Find the grain and assign it'),
    m:()=>{ const t=won(); return t?L(`FOB tekliflerinden ${nm(t.o)} menşeli, yaklaşık ${fmtN(t.qty)} t ve yükleme günü döneme (${win(t,t.o)[0]-S.day}-${deadline(t)-S.day} gün) uyan bir kargo al. Sonra ihale panelinde “Kargo ata…”. Malı alınca hedge’deki vadelileri sat.`,`Buy a ${nm(t.o)} cargo of about ${fmtN(t.qty)} t from the FOB offers, loading within the period (${win(t,t.o)[0]-S.day}-${deadline(t)-S.day} days). Then “Assign cargo…” in the tender panel. Once you own the grain, sell the hedge futures.`):''; },
    why:()=>L('Ucuz malı bulmak ihaleyi kâra çevirir. Döneme uymayan mal temerrüt demektir.','Finding cheap grain is what turns the tender into profit. Grain outside the period means default.'),
    done:()=>{ const t=won(); return !t || !!t.cid || t.state!=='kazandi'; }, skip:true},
  {sel:'#tndPanel', t:()=>L('Ders bitti · koruma maddeleri','Lesson complete · protective clauses'),
    m:()=>L('Kargo yükleme döneminde yola çıkınca kesin teminatın boşaltmada geri gelir. Yetişemiyorsan dönem bitmeden “Uzat…” ile 8 güne kadar uzatma al (%0,5-1,5 indirim). Liman saldırısı, kasırga ya da grev gibi ani bir olay olursa 7 gün içinde “Mücbir sebep bildir”. İhracat yasağında sözleşme cezasız düşer. Karadeniz kargolarına yük savaş sigortası alabilirsin; hasarı öder, gecikmeyi ödemez.','Sail within the period and your performance bond comes back at discharge. If you can’t make it, take an extension with “Extend…” before the period ends (up to 8 days, 0.5-1.5% off). For a sudden port event (strike, hurricane, attack) use “Declare force majeure” within 7 days. An export ban voids the contract without penalty. Black Sea cargoes can carry cargo war cover; it pays damage, not delay.'),
    why:()=>L('Boğaz kuyruğu ya da liman sıkışıklığı mücbir sebep değildir: onlara karşı tek korunma döneme pay bırakmaktır.','Straits queues and port congestion are not force majeure: the only protection is leaving slack in the period.'), next:true, last:true}
];
const META={t:LL('İhaleler ve teminat','Tenders and bonds'), d:LL('İhaleye teklif ver, kazanınca short’u hedge et, malı bul ve döneminde yükle; uzatma ve mücbir sebebi öğren.','Offer into a tender, hedge the short when you win, source the grain and ship it on time; learn the extension and force majeure clauses.')};
for(const id in window.PRODUCTS||{}){ const P=window.PRODUCTS[id];
  if(P.LESSONS) P.LESSONS.ihale=LESSON; if(P.LESSON_META) P.LESSON_META.ihale=META;
  if(P.GLOSS) for(const g of GL) P.GLOSS.push(g); }

window.TND={banOrigin, day, onDepart, hold, nav, shortQty, bonds, render, onClick, insBtn, hintsT, helpHTML, fmMark, announce, offer, improve, withdraw, allocate, extend, declareFM, insure, ensureOpen, costRows, deadline, win, BUYERS, reseed:s=>{ TR=mb(s); }};
})();
