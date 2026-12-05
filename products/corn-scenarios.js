/* Grain Desk · corn scenarios (agent B). Extends window.PRODUCTS.corn; loaded after products/corn.js.
 *
 * Provides:
 *  P.SCN        12 history-based corn scenarios + 'serbest' (free play, current market Dec 2026)
 *  P.SCN_DAY    {scenarioId: fn}  daily script, called by corn onDay() after newTargets():
 *               steers the CBOT level along the real price path, fires dated news/shocks, keeps the
 *               scenario's "world" (market access, war risk, Panama delay) applied.
 *  P.GOALS      extra goal kinds {kind: g => [status, progressText]} (status tamam|bekliyor|basarisiz):
 *               sold      {n, o?:[orig], d?:[dest], nd?:[dest]}  cargoes SOLD (not cancelled) matching the filters
 *               unhedged  {n, hold}   days with |NOP| > 50% of unsold stock must stay <= n
 *               short     {n, t, hold} days net short more than t tonnes must stay <= n (short squeeze risk)
 *               line      {v, hold}   peak bank-line use must stay <= v $
 *               odsHit    {hold}      no Odesa cargo caught by a port closure
 *               odsProfit {n, m}      n Odesa cargoes sold at >= m $/t margin after freight + war risk
 *               war       {v, hold}   war-risk insurance paid on Odesa cargoes <= v $
 *               reject    {hold}      no cargo rejected at a Chinese port
 *  Scenario-only events are appended to P.EVENTS with w:0 and scheduled by P.EVENTS.indexOf(ev).
 *
 * Scenario state lives in S.scn (saved): S.scn.w = world flags, S.scn.k = counters, S.scn.br = branch.
 * Shared helpers of corn.js (P.setLevel, P.freightShock, P.access, P.warRisk, P.panamaDelay,
 * P.chinaUSTariff) are used when present; small guarded fallbacks keep this file working alone.
 */
(function(){
const P = window.PRODUCTS.corn;
const LL = (tr,en)=>({tr,en});
const US = ['GLF','PNW'], SAM = ['SAN','PAR','ROS'], ASIA = ['CHN','JPN','KOR'];
const REAL = LL('Gerçek olaylara dayanır; fiyatlar sadeleştirilmiştir. ', 'Based on real events; prices are simplified. ');
const brief = (tr,en)=>LL(REAL.tr+tr, REAL.en+en);

// ---------- helpers (run at call time inside the corn context: S, log, rnd ... are engine globals) ----------
function news(tr,en){ log('haber',tr,en); }
function lesson(tr,en){ log('ders',tr,en); }
function warn(tr,en){ log('uyari',tr,en); }
function K(){ return S.scn.k || (S.scn.k={line:0, short:0, war:0, hit:0, rej:0, rejLoss:0, warSeen:{}}); }
// scenario world: corn.js persists access flags, war risk and Panama delay (dated defaults); set only what changes
function world(o){
  if(o.acc) for(const k in o.acc) P.access[k]=o.acc[k];
  if(o.war!==undefined) P.warRisk.ODS=o.war;
  if(o.pan!==undefined) P.panamaDelay=o.pan;
}
const warNow = ()=> P.warODS ? P.warODS() : ((P.warRisk&&P.warRisk.ODS)||0);
// jump CBOT to a historical level (keeps curve shape), and line the price history up with it
function level(c){
  if(P.setLevel) P.setLevel(c);
  else { const d=c-S.X; S.X+=d; S.open=S.target=S.X; }
  const last=S.hist && S.hist[S.hist.length-1];
  if(last!=null && Math.abs(last-S.X)>15){ const d=S.X-last; S.hist=S.hist.map(h=>+(h+d).toFixed(2)); }
}
let inSetup=false;
// persistent basis / CFR premium shift: moves the mean-reversion target, `now` share applied immediately
function bias(kind, key, v, now){
  if(!(kind==='B'?S.B:S.P) || (kind==='B'?S.B:S.P)[key]==null) return;
  if(!S.bias) S.bias={B:{},P:{},until:9999};
  S.bias.B=S.bias.B||{}; S.bias.P=S.bias.P||{}; S.bias.until=9999;
  const old=S.bias[kind][key]||0; S.bias[kind][key]=v;
  if(!inSetup) (kind==='B'?S.B:S.P)[key]+=(v-old)*(now==null?0.6:now);   // at setup initMarket applies S.bias itself
}
const basis=(o,v,now)=>bias('B',o,v,now), prem=(d,v,now)=>bias('P',d,v,now);
function freightMult(m){ if(P.freightShock) P.freightShock(m, 10); else S.fIdx=Math.min(1.8, Math.max(0.6, S.fIdx*m)); }
function freightFloor(f){ if(S.fIdx<f) S.fIdx+= (f-S.fIdx)*0.5; }
function straits(extra, days){ S.eff.straits={extra, until:S.day+days}; }
// CBOT follows the real path: interpolate the dated points, pull today's target towards it, keep some noise
function pathAt(pts, iso){
  if(iso<=pts[0][0]) return pts[0][1];
  for(let i=1;i<pts.length;i++) if(iso<=pts[i][0]){ const a=pts[i-1], b=pts[i], t=diffD(a[0],iso)/Math.max(1,diffD(a[0],b[0])); return a[1]+(b[1]-a[1])*t; }
  return null;
}
function steer(pts, pull, noise){
  const lv=pathAt(pts, curDate()); if(lv==null) return;
  const rev=DYN.mr/252*(DYN.mean-S.X)*5, nz=S.target-S.X-rev;
  S.target = S.X + nz*(noise??0.6) + (pull??0.5)*(lv-S.X);
}
// Odesa ports shut: unloaded Odesa cargoes are washed out (force majeure); stock in the silo is stuck
function odsClose(){
  const k=K(); let fm=0, stuck=0;
  for(const c of S.cargos){ if(c.o!=='ODS') continue;
    if(c.state==='bekliyor'){ c.state='iptal'; fm++; k.hit++; S.st.defaults++;
      tl(c,'iptal',null,'Mücbir sebep: liman kapandı, satıcı yükleyemiyor. Kontrat iptal'+(c.sale?', alıcıyla satış da düştü.':'.')+' Bu mal için açtığın hedge artık açık pozisyon.','Force majeure: the port is shut and the seller cannot load. Contract cancelled'+(c.sale?', and the sale to your buyer falls away too.':'.')+' Any hedge on this cargo is now an open position.'); }
    else if(c.state==='stokta'){ stuck++; k.hit++; }
  }
  if(fm) warn(`Odesa kapandı: yüklenmemiş ${fm} kargo mücbir sebeple iptal edildi. Bu kargolar için açtığın vadeli short’lar artık hedge değil; hemen kapat.`, `Odesa is shut: ${fm} unloaded cargo(es) cancelled under force majeure. The futures shorts you held against them are no longer hedges; buy them back now.`);
  if(stuck) warn(`${stuck} kargon Odesa silosunda kaldı. Liman açılana kadar satamazsın; değeri Ukrayna FOB’undan, yani çok düşük bir fiyattan ölçülüyor.`, `${stuck} cargo(es) are stuck in an Odesa silo. You cannot sell until the port reopens; they are marked at Ukrainian FOB, which has collapsed.`);
}
// China rejects US corn (MIR162): US cargoes sold to China are diverted to Korea/Japan at a discount
function chinaRejects(){
  const k=K(), alt=(S.P.KOR!=null)?'KOR':'JPN'; let n=0;
  for(const c of S.cargos){ const s=c.sale; if(!s || s.d!=='CHN' || !US.includes(c.o) || ['iptal','tamam','bosaltmada'].includes(c.state)) continue;
    const disc=+(14+rnd()*8).toFixed(2); n++; k.rej++; k.rejLoss+=disc*c.qty;
    s.d=alt; if(s.pricing && !s.pricing.fixed) s.pricing.basis-=disc; else s.price-=disc;
    if(c.state==='yolda' && s.arrDay!=null) s.arrDay+=5;
    tl(c,'kalite',-disc*c.qty,`Çin limanı MIR162 nedeniyle reddetti; kargo ${nm(alt,'tr')}’a ${fmtN(disc,2)} $/t indirimle yeniden satıldı.`,`Rejected at the Chinese port over MIR162; resold to ${nm(alt,'en')} at a ${fmtN(disc,2)} $/t discount.`);
    warn(`${fmtN(c.qty)} t ABD mısırın Çin’de reddedildi. Kargoyu ${nm(alt,'tr')}’a ${fmtN(disc,2)} $/t indirimle sattın (zarar ${fmtM(disc*c.qty)}), yol da uzadı.`, `Your ${fmtN(c.qty)} t of US corn was rejected in China. You resold it to ${nm(alt,'en')} at a ${fmtN(disc,2)} $/t discount (cost ${fmtM(disc*c.qty)}), and the voyage is longer.`);
  }
  return n;
}
// daily bookkeeping for the custom goals
function track(){
  const k=K();
  k.line=Math.max(k.line||0, lineUse());
  if(nop() < -(k.shortT||15000)) k.short=(k.short||0)+1;
  const wr=warNow();
  for(const c of S.cargos) if(c.o==='ODS' && c.sale && c.state!=='iptal' && !k.warSeen[c.id]){ k.warSeen[c.id]=1; k.war+=wr*c.qty; }
}
function margin(c){ const s=c.sale; if(!s) return null; const px=(s.pricing&&!s.pricing.fixed)?sp(s):s.price; return px - s.claim - s.freight - c.buyPrice; }
// run one scenario day: world, price path, dated events, extra daily logic, bookkeeping
function run(def){
  if(!S.scn) return;
  inSetup=false;
  const pts=typeof def.path==='function'?def.path():def.path; if(pts) steer(pts, def.pull, def.noise);
  const ev=def.ev && def.ev[curDate()]; if(ev) ev();
  if(def.daily) def.daily();
  track();
}

// ---------- goal kinds ----------
const G = P.GOALS = P.GOALS || {};
const cnt = f => S.cargos.filter(f).length;
const d_ = (n,tr,en)=> n+' '+L(tr,en);
const kk = ()=> (S.scn && S.scn.k) || {};
const after = g => g.after ? diffD(S.start, g.after) : -1e9;
// hold goals with `until`: still at risk (bekliyor) until that date has passed, then tamam if never broken
const held = (g, broken, txt) => broken ? ['basarisiz', txt] : (g.until && curDate()<g.until) ? ['bekliyor', L('kontrol: ','checked on ')+fmtDateShort(g.until)] : ['tamam', txt];
G.sold = g => { const n=cnt(c=>c.sale && c.state!=='iptal' && c.sale.soldDay>=after(g) && (!g.o||g.o.includes(c.o)) && (!g.d||g.d.includes(c.sale.d)) && (!g.nd||!g.nd.includes(c.sale.d))); return [n>=g.n?'tamam':'bekliyor', Math.min(n,g.n)+'/'+g.n]; };
G.unhedged = g => { const n=S.st.unhedgedDays||0; return [n>g.n?'basarisiz':'tamam', d_(n,'gün açık','days open')]; };
G.short = g => { const n=kk().short||0; return [n>g.n?'basarisiz':'tamam', d_(n,'gün net short','days net short')]; };
G.line = g => { const v=kk().line||0; return [v>g.v?'basarisiz':'tamam', L('en yüksek ','peak ')+fmtM(v)]; };
G.odsHit = g => { const n=kk().hit||0; return held(g, n>0, n?d_(n,'kargo','cargo(es)'):''); };
G.odsProfit = g => { const n=cnt(c=>c.o==='ODS' && c.sale && c.state!=='iptal' && margin(c)>=(g.m||0)); return [n>=g.n?'tamam':'bekliyor', Math.min(n,g.n)+'/'+g.n]; };
G.war = g => { const v=kk().war||0; return held(g, v>g.v, fmtM(v)); };
// any engine goal kind held until a date: {k:'holdTo', base:'noBreach'|'noForced'|'dem'..., until}
G.holdTo = g => { const [st,pr]=goalState(Object.assign({},g,{k:g.base})); return held(g, st==='basarisiz', pr); };
G.reject = g => { const k=kk(); return held(g, k.rej>0, k.rej?fmtM(k.rejLoss||0):''); };

// ---------- scenario-only events (w:0, scheduled by index at setup) ----------
const EV = {
  // MIR162: China starts rejecting US cargoes
  reject:{w:0, f(){ world({acc:{CHN_rejects_US:true}}); prem('CHN',-6,0.8); basis('GLF',-5); basis('PNW',-8);
    news('Çin karantina kurumu AQSIQ, ABD mısırında onaysız MIR162 genetiği buldu ve kargoları geri çeviriyor. Yoldaki ABD gemileri yeni alıcı arıyor.','China’s quarantine agency AQSIQ has found the unapproved MIR162 trait in US corn and is turning cargoes away. US vessels afloat are hunting for new homes.');
    const n=chinaRejects();
    lesson('GDO onay riski CBOT’ta hedge edilemez: vadeli fiyat kıpırdamadı ama reddedilen kargo indirimle başka limana gider. Satmadan önce varış ülkesinin onaylı genetik listesine bak; kontrata “onaysız genetik yok” şartı ve yön değiştirme opsiyonu koy.'+(n?'':' Bu sefer Çin’e ABD malı satmamıştın; zarar yok.'),'GMO approval risk cannot be hedged on CBOT: futures did not move, but a rejected cargo goes elsewhere at a discount. Check the destination’s approved-events list before you sell, and write a “no unapproved events” clause and a diversion option into the contract.'+(n?'':' You had not sold US corn to China this time, so no damage.')); }},
  // China flash sale (Phase One / 2020-21)
  flash:{w:0, f(){ const t=pick([0.5,0.68,1.36,0.84]); prem('CHN',(S.bias&&S.bias.P&&S.bias.P.CHN||0)+2,0.7); S.B.PNW!=null&&(S.B.PNW+=3+rnd()*2); S.B.GLF!=null&&(S.B.GLF+=1.5); S.target+=4+rnd()*4;
    news(`USDA “flash sale” duyurdu: Çin’e ${fmtN(t,2)} Mt ABD mısırı satıldı. PNW bazı ve CBOT yükseliyor.`, `USDA flash sale: ${fmtN(t,2)} Mt of US corn sold to China. PNW basis and CBOT are firming.`); }},
  // US-China: tariff truce headline (positive) / collapse (negative)
  truce:{w:0, f(){ S.target+=6+rnd()*4; basis('PNW',(S.bias&&S.bias.B&&S.bias.B.PNW||0)+4); news('Pekin-Washington hattında olumlu sinyal: ticaret bakanlığı ABD mısırında gümrük indirimini “değerlendireceğini” yineledi. PNW bazı sıkılaştı.','Positive signal from Beijing: the commerce ministry repeated it will “consider” cutting tariffs on US corn. PNW basis firmed.'); }},
  threat:{w:0, f(){ S.target-=6+rnd()*4; basis('PNW',(S.bias&&S.bias.B&&S.bias.B.PNW||0)-4); basis('SAN',(S.bias&&S.bias.B&&S.bias.B.SAN||0)+2);
    news('USTR, Çin mallarına yeni gümrük vergileri önerdi; Pekin’den misilleme uyarısı geldi. PNW bazı geriledi, Brezilya primi güçlendi.','USTR proposed new tariffs on Chinese goods and Beijing warned of retaliation. PNW basis slipped and the Brazil premium firmed.'); }}
};
for(const e of Object.values(EV)) (P.EVENTS=P.EVENTS||[]).push(e);
const sched = (day, e) => S.scn.sched.push({day, ev:P.EVENTS.indexOf(e)});

// guarded fallbacks for corn.js contract hooks (only if corn.js does not define them)
if(!P.goalState) P.goalState = g => (P.GOALS[g.k] ? P.GOALS[g.k](g) : null);
if(!P.onDay) P.onDay = () => { P.SCN_DAY && S.scn && P.SCN_DAY[S.scn.id] && P.SCN_DAY[S.scn.id](); };

const DEF = {};      // per-scenario script: {path, pull, noise, ev:{'YYYY-MM-DD':fn}, daily}
P.SCN_DAY = {};
const SCN = [];
// world: corn.js sets dated defaults (tariffs, war risk, Panama queues); scenarios override only what they script
const HIST = o=>Object.assign({}, o||{}), NOW = HIST;
function begin(w, lv){ inSetup=true; S.scn.k=null; K(); world(w); if(lv!=null) level(lv); }
function add(sc, def){ if(Array.isArray(def.path)) sc.lv=def.path[0][1]; SCN.push(sc); DEF[sc.id]=def; P.SCN_DAY[sc.id]=()=>run(DEF[sc.id]); }
const gNoBreach = {k:'noBreach',hold:1,x:LL('Hiç limit ihlali yapma','No limit breaches')};
const gEq = v => ({k:'eq',v,x:LL(`Özkaynağı en az ${String(v/1e6).replace('.',',')} M$ yap`,`Get equity to at least USD ${v/1e6}m`)});
const gUnh = n => ({k:'unhedged',n,hold:1,x:LL(`Stokun hedge’siz (net pozisyon stoğun yarısından fazla) kaldığı gün sayısı ${n}’ü geçmesin`,`Unsold stock left unhedged (net position over half the stock) on no more than ${n} days`)});

// ====================================================================================
// 1 · 2008 ethanol boom + June Midwest floods
add({id:'etanol2008', ad:LL('2008 · Etanol patlaması ve Ortabatı selleri','2008 · Ethanol boom and Midwest floods'), start:'2008-05-27', setup(){
  begin(HIST(), 590); S.fIdx=1.55; S.ivAdj=0.04; basis('GLF',3,1); prem('JPN',3,1);
  news('Mısırın fiyatı bir yılda %80’den fazla arttı: ABD’nin yenilenebilir yakıt zorunluluğu (RFS) etanol tesislerini mısır alımına boğuyor. Kuru yük navlunları tüm zamanların zirvesinde.','Corn is up more than 80% in a year: the US Renewable Fuel Standard has ethanol plants buying everything. Dry bulk freight is at all-time highs.');
  return {days:50, brief:brief('Mayıs 2008. Etanol talebi mısırı rekora taşıdı, navlun çok pahalı. Hava tahminleri Iowa ve Ortabatı’da aşırı yağış gösteriyor. Fiyat iki yöne de sert oynayacak: hedge’siz long mal taşıma, yükselişi kovalama, yükseliş dönünce de hazırlıksız yakalanma.',
      'May 2008. Ethanol demand has pushed corn to records and freight is very expensive. Forecasts show excessive rain across Iowa and the Midwest. Prices will swing hard both ways: do not carry unhedged long cargoes, do not chase the rally, and do not be caught out when it turns.'),
    goals:[gUnh(4), {k:'cargos',n:2,x:LL('2 kargoyu tamamla','Complete 2 cargoes')}, gNoBreach, gEq(20.2e6)]}; }},
{ path:[['2008-05-27',590],['2008-06-05',612],['2008-06-10',650],['2008-06-13',700],['2008-06-18',728],['2008-06-24',742],['2008-06-27',760],['2008-07-03',752],['2008-07-08',708],['2008-07-11',685],['2008-07-15',650]],
  daily(){ if(curDate()<'2008-07-01') freightFloor(1.45); },
  ev:{
  '2008-06-02':()=>{ news('Ortabatı’da haftalardır süren yağışlar ekimi geciktiriyor; Iowa’da tarlaların bir kısmı hâlâ ekilemedi.','Weeks of Midwest rain are delaying planting; parts of Iowa are still unplanted.'); },
  '2008-06-09':()=>{ S.ivAdj+=0.05; news('Iowa’da sel: Cedar ve Iowa nehirleri taştı. Analistler 2-5 milyon akre mısırın zarar gördüğünü tahmin ediyor. CBOT sert yükseliyor, opsiyon primleri pahalandı.','Flooding in Iowa: the Cedar and Iowa rivers are over their banks. Analysts see 2-5 million acres of corn damaged. CBOT is surging and option premiums are up.');
    lesson('Fiyat sıçradığında short vadeli hedge’in her gün teminat çağrısı üretir. Bu zarar değil, nakit akışıdır: fizikteki kazanç mal satılınca gelir. Banka hattını buna göre ayarla.','When prices jump, your short futures hedge triggers margin calls every day. That is cash flow, not a loss: the gain on the physical arrives when you sell the grain. Size your bank line for it.'); },
  '2008-06-10':()=>{ news('USDA Haziran raporu: ABD mısır stokları daha da sıkışıyor, etanol kullanımı tahmini yükseltildi.','USDA June report: US corn stocks tighten further; ethanol use raised.'); },
  '2008-06-13':()=>{ basis('GLF',8); news('Cedar Rapids sular altında. Mississippi’de kilitler kapandı, mavna trafiği durdu: Körfez’e mal akışı kesildi, ABD Körfezi FOB bazı yükseliyor.','Cedar Rapids is under water. Mississippi locks are closed and barge traffic has stopped: grain flow to the Gulf is cut and US Gulf FOB basis is climbing.'); },
  '2008-06-18':()=>{ news('Mississippi boyunca setler yıkıldı; Missouri ve Illinois’de de tarlalar su altında.','Levees break along the Mississippi; fields in Missouri and Illinois are flooded too.'); },
  '2008-06-27':()=>{ news('Aralık 2008 mısır vadelisi gün içinde 785 sente kadar çıktı. Fonlar rekor long pozisyonda.','December 2008 corn traded as high as 785 cents intraday. Funds hold a record long.'); },
  '2008-06-30':()=>{ news('USDA ekim alanı raporu: mısır alanı beklenenden fazla (87,3 milyon akre). Selin hasarı ilk tahminler kadar büyük olmayabilir.','USDA Acreage report: more corn acres than expected (87.3 million). Flood damage may be smaller than first feared.'); },
  '2008-07-07':()=>{ basis('GLF',3); news('Ortabatı’da hava düzeldi, nehirler çekiliyor. Etanol üreticileri yüksek mısır fiyatı yüzünden üretimi yavaşlatıyor; Credit Suisse 2008 etanol kapasite tahminini 9,5 milyar galona indirdi.','Midwest weather has improved and rivers are receding. Ethanol makers are slowing output on high corn prices; Credit Suisse cut its 2008 ethanol capacity forecast to 9.5 billion gallons.');
    lesson('Talep tayınlaması: fiyat yeterince yükselince alıcılar almayı bırakır ve ralli kendi kendini bitirir.','Demand rationing: once the price is high enough, buyers stop buying and the rally kills itself.'); },
  '2008-07-11':()=>{ news('Ham petrol 147 $ ile tüm zamanların zirvesini gördü, ardından sert sattı. Emtia fonları pozisyon azaltıyor; mısır düşüşte.','Crude oil printed an all-time high of $147, then sold off hard. Commodity funds are cutting positions; corn is falling.'); },
  '2008-07-15':()=>{ freightMult(0.9); lesson('İki yönlü risk: sel rallisi birkaç haftada geri döndü. Yükselişte hedge’siz mal alan da, düşüşte short’unu açık bırakan da aynı hatayı yapar: fiyat yönüne bahis.','Two-way risk: the flood rally reversed within weeks. Buying unhedged cargoes into the rally and leaving shorts open into the fall are the same mistake: a bet on direction.'); }
  }});

// ====================================================================================
// 2 · 2012 US drought
add({id:'kuraklik2012', ad:LL('2012 · ABD kuraklığı','2012 · US drought'), start:'2012-06-15', setup(){
  begin(HIST(), 595); S.carry=-8; S.ivAdj=0.03; basis('SAN',-4,1); basis('ROS',-3,1);
  news('ABD Mısır Kuşağı’nda yağış normalin çok altında; Haziran sıcakları erken geldi. Eski ürün (Temmuz) yeni üründen (Aralık) çok daha pahalı: eğri ters (backwardation).','Rainfall across the US Corn Belt is far below normal and June heat came early. Old crop (July) trades far above new crop (December): the curve is inverted (backwardation).');
  return {days:60, brief:brief('Haziran 2012. ABD’de “ani kuraklık” başlıyor; Temmuz’daki tozlaşma dönemi sıcak ve kuru geçerse rekolte çöker. Hava piyasasında opsiyonu Temmuz’dan önce al, sonra değil. Fiziki stoğunu hedge’li tut ama net short’a geçme: sıkışan short’lar teminat çağrısıyla kasanı boşaltır. Güney Amerika malı ABD’ye göre ucuz.',
      'June 2012. A US “flash drought” is starting; if July pollination is hot and dry the crop collapses. In a weather market, buy options before July, not after. Keep your physical hedged but never go net short: squeezed shorts drain your cash through margin calls. South American corn is cheap against US corn.'),
    goals:[{k:'put',x:LL('Stoğunun bir kısmını put opsiyonuyla koru (teminat çağrısı yok)','Protect part of your stock with puts (no margin calls)')}, gUnh(3),
      {k:'short',n:3,hold:1,x:LL('Net short pozisyonun 15.000 t’u en fazla 3 gün aşsın','Be net short more than 15,000 t on 3 days at most')}, {k:'cargos',n:2,x:LL('2 kargoyu tamamla','Complete 2 cargoes')}, gEq(20.2e6)]}; }},
{ path:[['2012-06-15',595],['2012-06-21',610],['2012-06-26',640],['2012-06-29',655],['2012-07-03',700],['2012-07-09',745],['2012-07-11',760],['2012-07-19',800],['2012-07-24',788],['2012-07-31',805],['2012-08-06',822],['2012-08-10',849],['2012-08-13',832]],
  daily(){ if(S.carry>-6) S.carry-=0.6; if(curDate()>='2012-07-01') S.ivAdj=Math.max(S.ivAdj||0,0.08); },
  ev:{
  '2012-06-19':()=>{ news('USDA ürün durumu: mısırın “iyi-mükemmel” oranı %63’e indi, iki haftada 9 puan kayıp.','USDA crop progress: corn rated good-to-excellent fell to 63%, down 9 points in two weeks.'); },
  '2012-06-26':()=>{ news('Ortabatı’da sıcaklık rekorları kırılıyor; toprak nemi hızla tükeniyor.','Heat records are falling across the Midwest and soil moisture is running out.'); },
  '2012-07-02':()=>{ S.ivAdj+=0.05; news('Mısır tarlalarının durumu %48 iyi-mükemmel: 1988’den beri en sert düşüş. CBOT limit yükseldi.','Corn condition 48% good-to-excellent: the steepest drop since 1988. CBOT went limit up.');
    lesson('Hava piyasasında opsiyon primi tam da korktuğun anda pahalanır. Put’u ya da call’u sakin günlerde alırsın; yangın çıkınca sigorta pahalıdır.','In a weather market option premiums jump exactly when you get scared. You buy puts or calls on quiet days; insurance is expensive once the house is on fire.'); },
  '2012-07-06':()=>{ news('Tozlaşma döneminde gündüz sıcaklıkları 40°C’yi aşıyor. Analistler verim tahminlerini hızla düşürüyor.','Daytime highs above 40°C during pollination. Analysts are slashing yield estimates.'); },
  '2012-07-11':()=>{ basis('GLF',8); basis('PNW',6); news('USDA verim tahminini 166’dan 146 bushel/akreye indirdi; 1.000’den fazla ilçe afet bölgesi ilan edildi. ABD iç piyasa bazı patladı.','USDA cut its yield estimate from 166 to 146 bu/acre; more than 1,000 counties declared disaster areas. US interior basis has exploded.'); },
  '2012-07-16':()=>{ news('Mısır tarlalarının durumu %31 iyi-mükemmel. ABD ihracat satışları çöküyor; Meksika ve Japonya Güney Amerika malına yöneldi.','Corn condition 31% good-to-excellent. US export sales are collapsing; Mexico and Japan are switching to South American corn.'); },
  '2012-07-25':()=>{ basis('GLF',12); news('Mississippi’de su seviyesi düştü: mavnalar eksik yükle gidiyor, Körfez’e taşıma pahalandı.','Low water on the Mississippi: barges are light-loaded and moving grain to the Gulf costs more.'); },
  '2012-08-10':()=>{ S.ivAdj+=0.04; news('USDA verimi 123,4 bushel/akreye indirdi: üretim bir ayda 2 milyar bushel’den fazla düştü. CBOT mısır 849 sentle tüm zamanların zirvesinde.','USDA cut yield to 123.4 bu/acre: production down more than 2 billion bushels in a month. CBOT corn hit an all-time high of 849 cents.'); },
  '2012-08-13':()=>{ lesson('Kıt ürün yıllarında eğri tersine döner: eski ürün yeni üründen pahalıdır. Hedge’li tüccar fiyat seviyesinden değil, bazdan ve zamanlamadan kazanır; hedge’siz long da net short da kumardır.','In short-crop years the curve inverts: old crop trades over new crop. A hedged trader earns on basis and timing, not on the flat price; an unhedged long and a net short are both gambles.'); }
  }});

// ====================================================================================
// 3 · 2013-14 China rejects US corn (MIR162)
add({id:'mir162', ad:LL('2013 · Çin ABD mısırını reddediyor (MIR162)','2013 · China rejects US corn (MIR162)'), start:'2013-11-18', setup(){
  begin({acc:{CHN_rejects_US:false, CHN_US_extra_tariff:false}}, 425); prem('CHN',9,1); prem('KOR',1,1);
  sched(6+Math.floor(rnd()*5), EV.reject);
  news('Çin’in yem talebi güçlü: Güney Çin limanlarına CFR teklifler yükseldi. Syngenta’nın MIR162 genetiği Çin’de 2010’dan beri onay bekliyor.','Chinese feed demand is strong: CFR bids into South China have firmed. Syngenta’s MIR162 trait has been awaiting Chinese approval since 2010.');
  return {days:45, brief:brief('Kasım 2013. Çin’in teklifleri cazip görünüyor ama ABD mısırı, Çin’de onaylanmamış MIR162 genetiğini içerebilir. Söylentiye göre karantina kurumu AQSIQ her ABD kargosunu test ediyor. CBOT’u değil varış limanının kurallarını izle: Asya’ya sat ama malının reddedilmesine izin verme.',
      'November 2013. China’s bids look attractive, but US corn may contain the MIR162 trait, which China has not approved. Rumour says the quarantine agency AQSIQ is testing every US cargo. Watch the destination’s rules, not CBOT: sell into Asia, but do not let a cargo get rejected.'),
    goals:[{k:'reject',hold:1,until:'2013-11-29',x:LL('Hiçbir kargon Çin limanında reddedilmesin','No cargo of yours rejected at a Chinese port')}, {k:'sold',d:ASIA,n:2,x:LL('Asya’ya (Çin, Japonya ya da Kore) 2 kargo sat','Sell 2 cargoes into Asia (China, Japan or Korea)')}, gNoBreach, gEq(20.15e6)]}; }},
{ path:[['2013-11-18',425],['2013-11-27',428],['2013-12-10',435],['2013-12-20',430],['2014-01-01',422]], pull:0.3,
  ev:{
  '2013-11-21':()=>{ news('Shenzhen’de 60.000 tonluk bir ABD mısır kargosu gümrükte bekletiliyor. Tüccarlar AQSIQ’ten açıklama bekliyor.','A 60,000 t US corn cargo is being held by customs in Shenzhen. Traders are waiting for a statement from AQSIQ.'); },
  '2013-12-10':()=>{ news('USDA Aralık raporu: ABD stokları bol. CBOT sakin; risk vadelide değil, fiziki piyasada.','USDA December report: ample US stocks. CBOT is calm; the risk is in the physical market, not in futures.'); },
  '2013-12-20':()=>{ prem('CHN',-10,0.5); news('Çin’in geri çevirdiği ABD mısırı 545.000 tona ulaştı; DDGS sevkiyatları da teste takılıyor. Çin’in ABD’den alımları neredeyse durdu.','China’s rejections of US corn have reached 545,000 t, and DDGS shipments are being tested too. Chinese buying of US corn has nearly stopped.'); },
  '2013-12-30':()=>{ lesson('Sonuç: sektör derneği NGFA 1,45 Mt reddedilen mal ve 427 milyon $ zarar saydı; Çin MIR162’yi ancak Aralık 2014’te onayladı. Kontratta “onaysız genetik yok” şartı ve yön değiştirme opsiyonu bu riskin tek ilacıdır.','Aftermath: the NGFA counted 1.45 Mt rejected and $427m of losses; China only approved MIR162 in December 2014. A “no unapproved events” clause and a diversion option are the only cure.'); }
  }});

// ====================================================================================
// 4 · 2020-21 China buying spree (Phase One)
add({id:'cin2020', ad:LL('2020 · Çin’in alım çılgınlığı','2020 · China’s buying spree'), start:'2020-08-10', setup(){
  begin({acc:{CHN_US_extra_tariff:false}}, 318); S.carry=5; S.fIdx=0.85; prem('CHN',5); basis('PNW',3);
  for(const d of [5,12,19,26,33,41,48,55]) sched(d+Math.floor(rnd()*3), EV.flash);
  news('Iowa’yı “derecho” vurdu: saatte 160 km’yi aşan rüzgâr milyonlarca akre mısırı yere yatırdı. Çin, Afrika domuz vebasından sonra domuz sürüsünü yeniden kuruyor ve Birinci Aşama anlaşması gereği ABD malı alıyor.','A derecho has hit Iowa: winds above 100 mph flattened millions of acres of corn. China is rebuilding its hog herd after African swine fever and buying US grain under the Phase One deal.');
  return {days:60, brief:brief('Ağustos 2020. CBOT on yılın en düşüğüne yakın ama Çin her hafta “flash sale” ile ABD mısırı alıyor. Talep şoku yavaş ve kalıcı bir trend yaratır: Çin’e sat, uzun fiziki defterini hedge’li tut ve vadeleri zamanında roll et (Eylül kontratı 14 Eylül’de doluyor).',
      'August 2020. CBOT is near ten-year lows, but China is buying US corn in weekly flash sales. Demand shocks build slow, persistent trends: sell to China, keep your long physical book hedged and roll on time (the September contract expires on 14 September).'),
    goals:[{k:'sold',d:['CHN'],n:2,x:LL('Çin’e 2 kargo sat','Sell 2 cargoes to China')}, gUnh(4), {k:'holdTo',base:'noForced',hold:1,until:'2020-09-15',x:LL('Eylül vadesinde hiçbir vadeli pozisyonun zorla kapanmasın (roll et)','No futures force-closed at the September expiry (roll them)')}, gEq(20.3e6)]}; }},
{ path:[['2020-08-10',318],['2020-08-12',312],['2020-08-21',335],['2020-08-31',352],['2020-09-11',365],['2020-09-18',372],['2020-09-29',368],['2020-09-30',382],['2020-10-08',395]],
  daily(){ freightFloor(0.85+0.004*S.day); },
  ev:{
  '2020-08-12':()=>{ news('USDA Ağustos raporu rekor verim (181,8 bushel/akre) öngördü; derecho hasarı henüz hesapta yok. CBOT geriledi.','The USDA August report projects a record yield (181.8 bu/acre); the derecho damage is not in yet. CBOT dipped.'); },
  '2020-08-21':()=>{ news('Pro Farmer tarla turu: derecho’nun vurduğu Iowa’da verim beklentinin çok altında.','Pro Farmer crop tour: yields in derecho-hit Iowa far below expectations.'); },
  '2020-09-08':()=>{ lesson('Eylül vadesi 14 Eylül’de doluyor. Hedge’ini Aralık’a roll et: Eylül’ü geri al, Aralık’ı sat. Unutursan pozisyon vadede zorla kapatılır.','The September contract expires on 14 September. Roll your hedge to December: buy back September, sell December. Forget it and the position is force-closed at expiry.'); },
  '2020-09-11':()=>{ news('USDA verimi 178,5’e indirdi; Çin’e satışlar tahmini yükseltildi.','USDA cut yield to 178.5 and raised projected sales to China.'); },
  '2020-09-30':()=>{ news('Çeyreklik stok raporu beklentinin çok altında çıktı. CBOT sert yükseldi.','The quarterly stocks report came in well below expectations. CBOT jumped.'); },
  '2020-10-08':()=>{ lesson('Takvim yılı 2020’de Çin 11,3 Mt ile rekor mısır ithal etti; 2020/21’de ~29,5 Mt’a çıktı ve CBOT Mayıs 2021’de 735¼ sente kadar yükseldi. Talep trendinde hedge’i bırakmazsın, roll edersin.','China imported a record 11.3 Mt of corn in calendar 2020, about 29.5 Mt in 2020/21, and CBOT ran to 735¼ cents by May 2021. In a demand trend you do not drop the hedge, you roll it.'); }
  }});

// ====================================================================================
// 5 · 2021 Brazil safrinha drought + frost
add({id:'safrinha2021', ad:LL('2021 · Brezilya safrinha kuraklığı ve don','2021 · Brazil safrinha drought and frost'), start:'2021-05-03', setup(){
  begin(HIST(), 680); S.carry=-10; S.ivAdj=0.05; basis('SAN',12); basis('PAR',12); basis('ROS',4); basis('GLF',3);
  news('Brezilya’da soya hasadı geç bitti, safrinha (ikinci ürün) mısır geç ekildi ve Nisan’dan beri yağmur yok. Brezilya FOB primleri yükseliyor.','Brazil’s soybean harvest finished late, the safrinha (second-crop) corn went in late, and it has not rained since April. Brazilian FOB premiums are climbing.');
  return {days:60, brief:brief('Mayıs 2021. Brezilya’nın ikinci ürün mısırı kuraklıkla eriyor; Temmuz’da don da gelecek. Bir menşe çökünce diğer menşelerin bazı yükselir. Alıcılarını Brezilya yerine ABD ya da Arjantin malıyla karşıla; eğri ters, opsiyonlar pahalı. Hedge’ini bırakma.',
      'May 2021. Brazil’s second-crop corn is shrinking in a drought, and frost is coming in July. When one origin fails, the other origins’ basis rises. Cover your buyers with US or Argentine corn instead of Brazilian; the curve is inverted and options are expensive. Keep the hedge on.'),
    goals:[{k:'sold',o:['GLF','PNW','ROS'],n:2,x:LL('ABD ya da Arjantin menşeli 2 kargo sat','Sell 2 cargoes of US or Argentine origin')}, {k:'cargos',n:1,x:LL('1 kargoyu tamamla','Complete 1 cargo')}, gUnh(4), gEq(20.2e6)]}; }},
{ path:[['2021-05-03',680],['2021-05-07',735],['2021-05-12',702],['2021-05-14',690],['2021-05-21',650],['2021-05-28',665],['2021-06-04',690],['2021-06-10',685],['2021-06-17',640],['2021-06-25',635],['2021-06-29',642],['2021-06-30',700],['2021-07-01',705]],
  daily(){ if(S.carry>-6) S.carry-=0.5; },
  ev:{
  '2021-05-07':()=>{ news('CBOT mısır 735¼ sentle 2013’ten beri en yüksek seviyede.','CBOT corn at 735¼ cents, the highest since 2013.'); },
  '2021-05-11':()=>{ prem('CHN',4); news('USDA: Çin’e tek günde 1,36 Mt ABD mısırı satıldı, tarihin en büyük günlük satışlarından biri.','USDA: 1.36 Mt of US corn sold to China in a single day, one of the largest daily sales on record.'); },
  '2021-05-12':()=>{ basis('SAN',18); basis('PAR',18); news('CONAB Brezilya mısır tahminini 109 Mt’dan 106 Mt’a indirdi; USDA da Brezilya ihracatını düşürdü.','CONAB cut its Brazil corn estimate from 109 to 106 Mt; USDA also lowered Brazilian exports.'); },
  '2021-05-21':()=>{ news('ABD’de ekim hızlı, Mısır Kuşağı’na yağmur geldi. Fonlar kâr alıyor.','US planting is fast and rain has reached the Corn Belt. Funds are taking profits.'); },
  '2021-06-10':()=>{ basis('SAN',24); basis('PAR',24); basis('ROS',8); basis('GLF',6); news('CONAB tahmini 96 Mt’a indi. Brezilya, Arjantin, Paraguay ve hatta ABD’den mısır ithal etmeye başladı.','CONAB’s estimate is down to 96 Mt. Brazil itself has started importing corn from Argentina, Paraguay and even the US.');
    lesson('Menşe ikamesi: Brezilya’nın Temmuz-Aralık ihracat penceresini ABD Körfezi ve Arjantin dolduruyor. Brezilya malıyla yaptığın satışları başka menşeden karşılamak zorunda kalırsan, o menşelerin bazı da artık pahalı.','Origin substitution: the US Gulf and Argentina are filling Brazil’s July-December export window. If you have to cover Brazilian sales from elsewhere, those origins’ basis is now expensive too.'); },
  '2021-06-17':()=>{ news('ABD’de beklenenden iyi yağışlar: CBOT bir haftada sert düştü.','Better-than-expected US rains: CBOT fell sharply in a week.'); },
  '2021-06-29':()=>{ basis('SAN',30); basis('PAR',32); news('Paraná ve Mato Grosso do Sul’da don: hasada yakın safrinha tarlaları zarar gördü.','Frost in Paraná and Mato Grosso do Sul has hit safrinha fields close to harvest.'); },
  '2021-06-30':()=>{ news('USDA ekim alanı raporu beklentinin altında: CBOT mısır limit yükseldi.','USDA acreage came in below expectations: CBOT corn went limit up.'); },
  '2021-07-01':()=>{ lesson('Sonuç: safrinha verimi %29 düştü, CONAB tahmini 109 Mt’dan 85,75 Mt’a indi, Brezilya ihracatı 39 Mt’dan 22 Mt’a geriledi.','Aftermath: safrinha yields fell 29%, CONAB’s estimate went from 109 to 85.75 Mt, and Brazilian exports dropped from 39 to 22 Mt.'); }
  }});

// ====================================================================================
// 6 · 24 Feb 2022: Russia invades Ukraine
add({id:'isgal2022', ad:LL('2022 · Rusya Ukrayna’yı işgal ediyor','2022 · Russia invades Ukraine'), start:'2022-02-21', setup(){
  begin({acc:{ODS_open:true}, war:3}, 668); basis('ODS',-5); prem('EGY',2);
  news('Rus birlikleri Ukrayna sınırında. Odesa limanından mısır teklifleri ucuz; sigortacılar Karadeniz için ek prim istemeye başladı.','Russian troops are massed on the Ukrainian border. Corn offers out of Odesa are cheap; insurers have started asking for extra Black Sea premium.');
  return {days:60, brief:brief('21 Şubat 2022. Ukrayna dünya mısır ticaretinin yaklaşık %15’ini yapıyor ve gerilim zirvede. Odesa malı ucuz ama limanlar kapanırsa yüklenmemiş kargolar mücbir sebeple iptal olur, silodaki mal içeride kalır. Ukrayna’yı kaybeden Mısırlı, Türk ve İspanyol alıcılara başka menşelerden mal sat.',
      '21 February 2022. Ukraine ships about 15% of world corn trade, and tension is at its peak. Odesa grain is cheap, but if the ports close, unloaded cargoes are cancelled under force majeure and grain in the silo is stuck. Supply the buyers in Egypt, Türkiye and Spain who lose Ukraine from other origins.'),
    goals:[{k:'odsHit',hold:1,until:'2022-02-25',x:LL('Limanlar kapandığında elinde Odesa kargosu olmasın','Hold no Odesa cargo when the ports close')}, {k:'sold',d:['EGY','ESP','TUR'],n:2,after:'2022-02-24',x:LL('İşgalden sonra Damietta (Mısır), Tarragona ya da Mersin’e 2 kargo sat','After the invasion, sell 2 cargoes to Egypt, Spain or Türkiye')}, gNoBreach, gEq(20.3e6)]}; }},
{ path:[['2022-02-21',668],['2022-02-23',688],['2022-02-24',715],['2022-02-25',700],['2022-03-01',742],['2022-03-04',755],['2022-03-09',738],['2022-03-18',745],['2022-03-25',755],['2022-03-31',748],['2022-04-08',765],['2022-04-14',790],['2022-04-18',807],['2022-04-21',815]],
  daily(){ if(curDate()>='2022-02-24' && curDate()<'2022-03-20') freightFloor(1.2); },
  ev:{
  '2022-02-22':()=>{ world({war:8}); news('Moskova, Donetsk ve Luhansk’taki ayrılıkçı bölgeleri tanıdı. Batı yaptırım hazırlıyor; Karadeniz savaş riski primi yükseldi.','Moscow has recognised the separatist regions of Donetsk and Luhansk. The West is preparing sanctions; Black Sea war-risk premiums are up.'); },
  '2022-02-24':()=>{ world({acc:{ODS_open:false}, war:60}); S.ivAdj+=0.08; basis('ODS',-45,1); prem('EGY',10); prem('TUR',12); prem('ESP',8); basis('GLF',4); basis('SAN',4); freightMult(1.15);
    news('Rusya Ukrayna’yı işgal etti. Ukrayna limanları kapandı; Karadeniz’den ayda yaklaşık 6 Mt tahıl ihracatı durdu. CBOT sert yükseliyor.','Russia has invaded Ukraine. Ukrainian ports are closed; about 6 Mt a month of Black Sea grain exports have stopped. CBOT is surging.');
    odsClose();
    lesson('Arz şoku boşluk bırakır: fiyat bir günde sıçrar, fiziki mal hiç gelmez. Fiziki karşılığı olmayan Karadeniz FOB short’ları teslim edilemez hale geldi; mücbir sebep davaları yıllarca sürdü. Menşeyi çeşitlendir.','Supply shocks gap: the price jumps overnight and the physical never comes. Black Sea FOB shorts with no grain behind them became undeliverable, and force majeure disputes ran for years. Diversify your origins.'); },
  '2022-03-01':()=>{ news('Büyük konteyner ve dökme yük armatörleri Ukrayna seferlerini durdurdu. Mısırlı, Türk ve İspanyol alıcılar ABD, Brezilya ve Arjantin malı arıyor.','Major container and bulk owners have suspended Ukraine calls. Buyers in Egypt, Türkiye and Spain are scrambling for US, Brazilian and Argentine corn.'); },
  '2022-03-09':()=>{ news('USDA, Ukrayna’nın mısır ihracat tahminini 6 Mt indirdi.','USDA cut its Ukraine corn export estimate by 6 Mt.'); },
  '2022-03-16':()=>{ news('Ukrayna mısırı demiryolu ve Tuna üzerinden Romanya’ya taşımaya çalışıyor; kapasite normal ihracatın küçük bir kısmı.','Ukraine is trying to move corn by rail and via the Danube to Romania; capacity is a fraction of normal exports.'); },
  '2022-03-31':()=>{ news('USDA ekim niyeti raporu: ABD mısır alanı beklenenden az. Gübre fiyatları çiftçiyi soyaya itiyor.','USDA Prospective Plantings: fewer US corn acres than expected. Fertiliser costs are pushing farmers to soybeans.'); },
  '2022-04-18':()=>{ news('Temmuz 2022 mısır vadelisi 807 senti geçti: 2012’den beri ilk kez bushel başına 8 dolar.','July 2022 corn traded above 807 cents: $8 a bushel for the first time since 2012.'); },
  '2022-04-21':()=>{ lesson('Ukrayna limanları ancak Temmuz 2022’de imzalanan Karadeniz Tahıl Koridoru ile yeniden açıldı. O zamana kadar ithalatçılar başka menşelere, ihracatçılar da navlun ve sigortaya çok daha fazla ödedi.','Ukrainian ports only reopened with the Black Sea Grain Initiative signed in July 2022. Until then importers paid up for other origins, and everyone paid far more for freight and insurance.'); }
  }});

// ====================================================================================
// 7 · Black Sea Grain Initiative (Jul-2022) and its collapse (17-Jul-2023)
add({id:'koridor', ad:LL('2023 · Tahıl Koridoru çöküyor','2023 · The Grain Corridor collapses'), start:'2023-06-05', setup(){
  begin({acc:{ODS_open:true}, war:6}, 600); straits(3, 45); basis('ODS',-8); prem('TUR',3); prem('ESP',2);
  news('Karadeniz Tahıl Koridoru (22 Temmuz 2022’de İstanbul’da imzalandı) işliyor ama Rusya her uzatmada pazarlık yapıyor. Boğaz’daki ortak denetimler yavaşladı; gemiler günlerce sıra bekliyor.','The Black Sea Grain Initiative (signed in Istanbul on 22 July 2022) is running, but Russia bargains over every extension. Joint inspections at the Bosphorus have slowed and ships queue for days.');
  return {days:56, brief:brief('Haziran 2023. Koridordan bugüne kadar 30 Mt’u aşkın tahıl çıktı, yarısı mısır. Rusya anlaşmanın 17 Temmuz’da sona ereceğini söylüyor. Ukrayna FOB’u derin iskontolu: savaş riski sigortasını fiyata katarak kârlı bir Odesa kargosu sat, ama 17 Temmuz’da limanda malın kalmasın. Siyasi son tarihler olay riskidir; manşet rallileri temeller zayıfsa söner.',
      'June 2023. Over 30 Mt of grain has left through the corridor, half of it corn. Russia says the deal will end on 17 July. Ukrainian FOB trades at a deep discount: sell a profitable Odesa cargo with war-risk insurance priced in, but have nothing left in port on 17 July. Political deadlines are event risk; headline rallies fade when the fundamentals are heavy.'),
    goals:[{k:'odsProfit',n:1,m:0,x:LL('Navlun ve savaş sigortası sonrası kârlı 1 Odesa kargosu sat','Sell 1 Odesa cargo at a profit after freight and war risk')}, {k:'odsHit',hold:1,until:'2023-07-18',x:LL('Anlaşma bittiğinde Odesa’da yüklenmemiş kargon kalmasın','No unloaded cargo left in Odesa when the deal ends')}, gNoBreach, gEq(20.2e6)]}; }},
{ path:[['2023-06-05',600],['2023-06-12',612],['2023-06-21',655],['2023-06-26',622],['2023-06-30',560],['2023-07-06',548],['2023-07-12',512],['2023-07-17',505],['2023-07-19',545],['2023-07-21',540],['2023-07-25',525],['2023-07-30',490]],
  ev:{
  '2023-06-06':()=>{ news('Kahovka barajı yıkıldı: Güney Ukrayna’da sulama kanalları kurudu, gelecek yılın üretimi tehlikede.','The Kakhovka dam has been destroyed: irrigation canals in southern Ukraine have run dry, threatening next year’s output.'); },
  '2023-06-13':()=>{ straits(5, 30); news('Rusya: “Taleplerimiz karşılanmazsa koridoru 17 Temmuz’da uzatmayız.” Denetim ekipleri günde ancak birkaç gemiye bakıyor.','Russia: “If our demands are not met, we will not extend the corridor on 17 July.” Inspection teams are clearing only a few ships a day.'); },
  '2023-06-21':()=>{ news('ABD Ortabatı’sında kuru Haziran: CBOT kısa bir hava rallisi yaptı.','A dry June in the US Midwest: CBOT staged a short weather rally.'); },
  '2023-06-30':()=>{ news('USDA ekim alanı 94,1 milyon akre çıktı, beklentinin çok üstünde. CBOT sert düştü.','USDA acreage came in at 94.1 million acres, well above expectations. CBOT fell hard.'); },
  '2023-07-10':()=>{ lesson('Son tarih yaklaşıyor. 17 Temmuz’dan sonra yüklenecek bir Odesa kargosu iptal olabilir: hedge’in açıkta kalır, alıcın da malsız kalır.','The deadline is close. An Odesa cargo loading after 17 July may be cancelled: your hedge is left naked and your buyer gets nothing.'); },
  '2023-07-17':()=>{ world({acc:{ODS_open:false}, war:30}); basis('ODS',-30,1); prem('EGY',4); prem('TUR',7); prem('ESP',5);
    news('Rusya Karadeniz Tahıl Koridoru’nu uzatmadı. Bir yılda 1.000’i aşkın sefer ve yaklaşık 33 Mt tahıl taşınmıştı. Ukrayna limanları fiilen kapandı.','Russia has let the Black Sea Grain Initiative expire. Over a year it carried about 33 Mt in more than 1,000 voyages. Ukrainian ports are effectively shut.');
    odsClose(); },
  '2023-07-19':()=>{ S.ivAdj+=0.04; news('Rus füzeleri Odesa ve Çornomorsk tahıl terminallerini vurdu; yaklaşık 60.000 t tahıl yok oldu. Moskova, Ukrayna limanlarına giden gemileri “askerî hedef” sayacağını açıkladı. CBOT sıçradı.','Russian missiles hit grain terminals in Odesa and Chornomorsk; about 60,000 t of grain destroyed. Moscow says ships heading to Ukrainian ports may be treated as military targets. CBOT spiked.'); },
  '2023-07-24':()=>{ news('Tuna üzerindeki Reni limanı da vuruldu. Romanya’nın karşı kıyısında hasar var.','The Danube port of Reni has been hit too, across the river from Romania.'); },
  '2023-07-26':()=>{ news('Ralli sönüyor: ABD’de rekor yakın rekolte ve bol dünya stokları manşetlerden ağır basıyor.','The rally is fading: a near-record US crop and ample world stocks outweigh the headlines.'); },
  '2023-07-30':()=>{ lesson('Manşet rallisini sat: koridorun çöküşü CBOT’u birkaç gün yükseltti, sonra temeller geri aldı. Ukrayna 16 Ağustos’ta kendi koridorunu açtı (ilk gemi Joseph Schulte). Ucuz Ukrayna FOB’u ancak sigortayı fiyata katınca ucuzdur.','Sell the headline rally: the collapse lifted CBOT for a few days, then fundamentals took it back. Ukraine opened its own corridor on 16 August (first ship: Joseph Schulte). Cheap Ukrainian FOB is only cheap once insurance is priced in.'); }
  }});

// ====================================================================================
// 8 · 2023 Argentina drought + export tax / FX schemes
add({id:'arjantin2023', ad:LL('2023 · Arjantin kuraklığı','2023 · Argentina drought'), start:'2023-01-09', setup(){
  begin(HIST(), 655); basis('ROS',8); prem('ESP',4); prem('EGY',4);
  news('Arjantin onlarca yılın en kötü kuraklığını yaşıyor. İhraç edilen mısıra %12 vergi uygulanıyor; hükümet çiftçiyi satışa ikna etmek için özel döviz kuru programları deniyor.','Argentina is in its worst drought in decades. Corn carries a 12% export tax, and the government is trying special exchange-rate schemes to coax farmers into selling.');
  return {days:50, brief:brief('Ocak 2023. Arjantin rekoltesi eriyor ama CBOT pek kıpırdamıyor: yerel felaket vadeliyi değil bazı oynatır. Up-River (Rosario) FOB primleri yükseliyor; döviz programları çiftçi satışını açıp kapatıyor. İspanyol ve Mısırlı alıcıları Brezilya ya da ABD malıyla karşıla, stoğunu hedge’li tut.',
      'January 2023. Argentina’s crop is shrinking, yet CBOT barely moves: a local disaster moves basis, not futures. Up-River (Rosario) FOB premiums are rising, and FX schemes switch farmer selling on and off. Supply buyers in Spain and Egypt with Brazilian or US corn, and keep your stock hedged.'),
    goals:[{k:'sold',o:['SAN','PAR','GLF'],d:['ESP','EGY'],n:2,x:LL('Tarragona (İspanya) ya da Damietta’ya (Mısır) Brezilya veya ABD menşeli 2 kargo sat','Sell 2 Brazilian or US cargoes to Spain or Egypt')}, {k:'cargos',n:1,x:LL('1 kargoyu tamamla','Complete 1 cargo')}, gUnh(4), gEq(20.2e6)]}; }},
{ path:[['2023-01-09',655],['2023-01-12',675],['2023-01-20',680],['2023-01-31',680],['2023-02-08',685],['2023-02-15',680],['2023-02-22',665],['2023-02-27',640]], pull:0.35,
  ev:{
  '2023-01-12':()=>{ basis('ROS',14); news('USDA, Arjantin mısır tahminini 52 Mt’dan 47 Mt’a indirdi. Up-River primleri yükseldi.','USDA cut Argentina’s corn estimate from 52 to 47 Mt. Up-River premiums rose.'); },
  '2023-01-26':()=>{ basis('ROS',20); news('Buenos Aires Tahıl Borsası tahminini 44,5 Mt’a indirdi; bazı bölgelerde verim kaybı %50’ye ulaşıyor.','The Buenos Aires Grain Exchange cut its estimate to 44.5 Mt; yield losses reach 50% in some areas.'); },
  '2023-02-08':()=>{ basis('SAN',-3); prem('ESP',7); prem('EGY',6); news('Brezilya rekor safrinha ekiyor. İspanyol, Mısırlı ve Vietnamlı alıcılar Arjantin yerine Brezilya’ya yöneliyor.','Brazil is planting a record safrinha. Buyers in Spain, Egypt and Vietnam are switching from Argentina to Brazil.'); },
  '2023-02-14':()=>{ basis('ROS',6,1); news('Hükümet ihracatçılara özel döviz kuru programını genişletti: çiftçiler stoklarını hızla satıyor, Up-River teklifleri geçici olarak ucuzladı.','The government widened its special export exchange rate: farmers are selling stocks fast and Up-River offers are temporarily cheaper.');
    lesson('Politika (vergi, kur) çiftçinin ne zaman satacağını belirler. Program açıkken FOB bol ve ucuz, kapanınca kurur. Bu pencereler kısa sürer.','Policy (taxes, FX) decides when farmers sell. While a scheme is open FOB is plentiful and cheap; when it closes it dries up. These windows are short.'); },
  '2023-02-21':()=>{ basis('ROS',24,0.8); news('Döviz programı sona erdi; çiftçi satışı yine durdu, Up-River primleri eski seviyesinin üstüne çıktı.','The FX scheme has ended; farmer selling has stopped again and Up-River premiums are back above where they were.'); },
  '2023-02-27':()=>{ lesson('Sonuç: Mart’ta tahmin 37,5 Mt’a indi (bir önceki yıl 52 Mt). Brezilya 2023’te ABD’yi geçerek dünyanın 1 numaralı mısır ihracatçısı oldu; CBOT ise yıl sonunda ~470 sente düştü.','Aftermath: by March the estimate was down to 37.5 Mt (52 Mt the year before). Brazil overtook the US as the world’s top corn exporter in 2023, while CBOT fell to about 470 cents by year-end.'); }
  }});

// ====================================================================================
// 9 · Panama Canal drought (2023-24; repeats in 2026)
add({id:'panama', ad:LL('2023 · Panama Kanalı kuraklığı','2023 · Panama Canal drought'), start:'2023-08-01', setup(){
  begin({pan:4}, 490); basis('GLF',-2); basis('PNW',2);
  news('Gatun Gölü normalin 2,5 metre altında. Panama Kanalı su çekimini 44 feet’e, günlük geçişi 32 gemiye indirdi; kanal ağzında 130’a yakın gemi bekliyor.','Gatun Lake is 2.5 metres below normal. The Panama Canal has cut maximum draft to 44 feet and daily transits to 32; nearly 130 ships are queuing at the entrances.');
  return {days:60, brief:brief('Ağustos 2023. ABD Körfezi’nden Asya’ya giden mısırın yolu Panama’dan geçiyor ve kanal kuraklıkla tıkanıyor. Asya’ya satarken her rotanın teslim (CFR) maliyetini ayrı hesapla: PNW ve Brezilya alternatiflerini kullan, gecikme ve demurajı fiyata kat. Aynı senaryo 2026’da tekrarlandı: su çekimi 47,5 feet, Körfez-Japonya navlunu 72,83 $/t, PNW-Japonya 39,75 $/t.',
      'August 2023. US Gulf corn reaches Asia through Panama, and the canal is choking on drought. When you sell into Asia, price the delivered (CFR) cost of each route: use the PNW and Brazil alternatives and price in delays and demurrage. It happened again in 2026: 47.5 ft draft, Gulf-Japan freight $72.83/t vs PNW-Japan $39.75/t.'),
    goals:[{k:'sold',d:ASIA,n:2,x:LL('Asya’ya (Çin, Japonya ya da Kore) 2 kargo sat','Sell 2 cargoes into Asia (China, Japan or Korea)')}, {k:'holdTo',base:'dem',v:150000,hold:1,until:'2023-09-29',x:LL('Senaryo sonuna kadar toplam demuraj 150.000 $’ın altında kalsın','Keep total demurrage under USD 150,000 to the end')}, gNoBreach, gEq(20.15e6)]}; }},
{ path:[['2023-08-01',490],['2023-08-11',480],['2023-08-25',470],['2023-09-12',476],['2023-09-29',475]], pull:0.3,
  ev:{
  '2023-08-08':()=>{ world({pan:7}); basis('GLF',-4); news('Kanal idaresi günlük 32 geçiş kısıtının aylarca süreceğini açıkladı. Rezervasyonsuz gemiler için bekleme 3 haftayı aştı.','The canal authority says the 32-transit daily limit will last for months. Waits for ships without a booking now exceed three weeks.'); },
  '2023-08-11':()=>{ news('USDA Ağustos raporu: ABD’de büyük rekolte. CBOT geriliyor; hikâye vadelide değil, rotada.','USDA August report: a big US crop. CBOT is easing; the story is in the route, not in futures.'); },
  '2023-08-30':()=>{ world({pan:10}); basis('GLF',-6); basis('PNW',4); news('Bir geçiş hakkı ihalede 2,4 milyon dolara gitti. Körfez’den Asya’ya Panamax navlunu PNW’ye göre hızla açılıyor.','A transit slot sold at auction for $2.4 million. Gulf-to-Asia Panamax freight is blowing out against the PNW.'); },
  '2023-09-07':()=>{ world({pan:12}); news('Körfez’den Asya’ya giden Panamax’ların çoğu Süveyş üzerinden dolaşıyor: yaklaşık 10 gün daha uzun, kiralar günlük 32.000 $ (ortalama 12.400 $).','Most Gulf Panamaxes bound for Asia are now going via Suez: about 10 days longer, at $32,000 a day versus a $12,400 average.');
    lesson('Rota opsiyonu: aynı Japon alıcısına PNW’den, Brezilya’dan ya da Körfez’den mal götürebilirsin. Fiyatı FOB’a göre değil, gecikme dahil teslim maliyetine göre seç.','Route optionality: you can serve the same Japanese buyer from the PNW, Brazil or the Gulf. Choose on delivered cost including delays, not on FOB.'); },
  '2023-09-26':()=>{ world({pan:14}); basis('GLF',-7); news('Kanal idaresi Kasım’dan itibaren günlük geçişi daha da azaltacağını açıkladı.','The canal authority announced further cuts to daily transits from November.'); },
  '2023-09-29':()=>{ lesson('Sonuç: Aralık’ta geçişler günde 22-24’e indi, Kızıldeniz’de Husi saldırıları başlayınca gemiler Ümit Burnu’na yöneldi. 2024 ikinci yarısında kanal normale döndü; 2026’da El Niño ile kısıtlar geri geldi.','Aftermath: transits fell to 22-24 a day by December, and once Houthi attacks started in the Red Sea ships went round the Cape. The canal normalised in late 2024; with El Niño in 2026 the limits came back.'); }
  }});

// ====================================================================================
// 10 · Mexico GM-corn decree, USMCA panel (20-Dec-24) and Mexico backing down (5-Feb-25)
add({id:'meksika', ad:LL('2024 · Meksika GDO kararnamesi ve USMCA paneli','2024 · Mexico GM-corn decree and the USMCA panel'), start:'2024-12-09', setup(){
  begin(HIST(), 440); prem('MEX',-2); prem('JPN',1);
  news('Meksika’nın Şubat 2023 kararnamesi GDO’lu mısırı tortilla ve hamurda yasakladı, yem ve sanayide de aşamalı yasak öngörüyor. ABD itiraz etti; USMCA tahkim paneli kararını bekliyoruz.','Mexico’s February 2023 decree banned GM corn in tortillas and dough and plans a phase-out for feed and industry. The US objected; the USMCA dispute panel’s ruling is due.');
  return {days:60, brief:brief('Aralık 2024. Meksika dünyanın en büyük mısır ithalatçısı ve neredeyse tamamen ABD malı alıyor. GDO kararnamesi yüzünden Veracruz teklifleri iskontolu. En büyük müşterindeki düzenleme riskini yönet: Meksika’ya teslim et ama tek alıcıya bağlı kalma. Panel kararı ve Ocak’taki yeni ABD yönetiminin gümrük tehditleri yolda.',
      'December 2024. Mexico is the world’s largest corn importer and buys almost only US corn. The GM decree has Veracruz bids at a discount. Manage the regulatory risk in your biggest customer: deliver to Mexico, but do not depend on a single buyer. The panel ruling and the new US administration’s tariff threats are coming.'),
    goals:[{k:'sold',d:['MEX'],n:2,x:LL('Veracruz’a 2 kargo sat','Sell 2 cargoes to Veracruz')}, {k:'sold',nd:['MEX'],n:1,x:LL('Riski dağıt: Meksika dışına en az 1 kargo sat','Diversify: sell at least 1 cargo outside Mexico')}, gNoBreach, gEq(20.25e6)]}; }},
{ path:[['2024-12-09',440],['2024-12-13',446],['2024-12-20',448],['2024-12-31',458],['2025-01-10',472],['2025-01-21',485],['2025-01-31',490],['2025-02-03',478],['2025-02-06',492]], pull:0.4,
  ev:{
  '2024-12-10':()=>{ news('USDA Aralık raporu: ABD ihracat tahmini yükseltildi, Meksika alımları güçlü.','USDA December report: US export forecast raised on strong Mexican buying.'); },
  '2024-12-20':()=>{ prem('MEX',5,0.8); news('USMCA paneli ABD’yi haklı buldu: Meksika’nın GDO’lu mısır önlemleri bilimsel temele dayanmıyor. Meksika’nın uymak için 45 günü var.','The USMCA panel ruled for the US: Mexico’s GM-corn measures are not science-based. Mexico has 45 days to comply.');
    lesson('Tahkim takvimini bilmek bir ticaret avantajıdır: karar 45 günlük uyum süresini başlattı. Meksika primleri belirsizlik azaldıkça toparlanır.','Knowing the dispute timeline is a trading edge: the ruling starts a 45-day compliance clock. Mexican premiums recover as uncertainty fades.'); },
  '2025-01-10':()=>{ news('USDA ABD verimini 183,1’den 179,3 bushel/akreye indirdi. CBOT sert yükseldi.','USDA cut the US yield from 183.1 to 179.3 bu/acre. CBOT rallied hard.'); },
  '2025-01-20':()=>{ prem('MEX',1); news('Yeni ABD yönetimi göreve başladı ve 1 Şubat’tan itibaren Meksika mallarına %25 gümrük vergisi getireceğini açıkladı.','The new US administration took office and announced 25% tariffs on Mexican goods from 1 February.'); },
  '2025-02-01':()=>{ prem('MEX',-2,0.8); basis('GLF',-4); S.target-=10; news('ABD, Meksika ve Kanada’ya %25 gümrük vergisini imzaladı. Meksika misilleme sözü verdi; ABD tarım ürünleri listede olabilir.','The US signed 25% tariffs on Mexico and Canada. Mexico vowed retaliation, and US farm goods may be on the list.'); },
  '2025-02-03':()=>{ prem('MEX',4,0.8); S.target+=8; news('Telefon görüşmesinin ardından ABD, Meksika’ya gümrük vergisini 30 gün erteledi.','After a phone call, the US paused the Mexico tariffs for 30 days.'); },
  '2025-02-05':()=>{ prem('MEX',7,0.8); news('Meksika resmî gazetesi: GDO’lu mısır önlemleri yürürlükten kaldırıldı. ABD Ticaret Temsilciliği adımı memnuniyetle karşıladı.','Mexico’s official gazette: the GM-corn measures are no longer in force. USTR welcomed the move.'); },
  '2025-02-06':()=>{ lesson('Meksika 2024’ün ilk on ayında 4,8 milyar $’lık ABD mısırı aldı. En büyük müşterin olan ülke kuralları değiştirebilir: alıcıları çeşitlendir, gerekirse GDO’suz ayrıştırılmış malı fiyatla ve uyuşmazlık takvimini izle.','Mexico bought $4.8bn of US corn in the first ten months of 2024. Your biggest customer can change the rules: diversify buyers, price non-GMO segregated supply if needed, and track dispute timelines.'); }
  }});

// ====================================================================================
// 11 · CURRENT: Black Sea shipping war 2026
add({id:'karadeniz2026', ad:LL('Güncel · Karadeniz’de savaş riski (2026)','Current · Black Sea war risk (2026)'), start:'2026-10-05', setup(){
  begin({acc:{ODS_open:true, CHN_US_extra_tariff:true}, war:10}, 470); S.fIdx=1.15; basis('ODS',-8); prem('EGY',9); prem('TUR',10); prem('ESP',6); straits(2,20);
  news('Karadeniz’de saldırılar tırmanıyor: Ağustos’ta Odesa ağır bombardımana tutuldu, Novorossiysk’in üç tahıl terminali vuruldu. Armatörlerin bir kısmı Büyük Odesa limanlarına gitmeyi reddediyor.','Attacks in the Black Sea are escalating: Odesa was heavily bombarded in August and Novorossiysk’s three grain terminals were hit. Some owners refuse to call at Greater Odesa ports.');
  return {days:60, brief:brief('Ekim 2026, bugünün piyasası. CBOT dünya stokları bol olduğu için uyuyor, ama fiziki piyasada Ukrayna FOB’u iki yılın en düşüğüne iniyor; Karadeniz navlunu ve savaş riski sigortası patlıyor. Mısırlı ithalatçılar alımlarının çoğunu Güney Amerika’dan yapıyor; Türkiye GDO’suz mısır için Karadeniz’e bağlı. Spread’den kazan, ama sigorta maliyetini kontrol et.',
      'October 2026, today’s market. CBOT is asleep because world stocks are ample, but in the physical market Ukrainian FOB is sliding to a two-year low while Black Sea freight and war-risk insurance blow out. Egypt is sourcing mostly from South America; Türkiye depends on the Black Sea for non-GMO corn. Earn the spread, but keep the insurance bill under control.'),
    goals:[{k:'odsProfit',n:1,m:0,x:LL('Savaş sigortası sonrası kârlı 1 Odesa kargosu sat','Sell 1 Odesa cargo at a profit after war-risk insurance')}, {k:'war',v:1.5e6,hold:1,until:'2026-11-02',x:LL('Toplam savaş riski sigortası 1,5 M$’ı aşmasın','Keep total war-risk insurance under USD 1.5m')},
      {k:'sold',o:SAM,d:['EGY','ESP'],n:1,x:LL('Damietta (Mısır) ya da Tarragona’ya (İspanya) Güney Amerika menşeli 1 kargo sat','Sell 1 South American cargo to Egypt or Spain')}, gNoBreach, gEq(20.25e6)]}; }},
{ path:[['2026-10-05',470],['2026-10-09',479],['2026-10-16',465],['2026-10-23',450],['2026-10-30',432],['2026-11-05',438],['2026-11-10',441],['2026-11-20',449],['2026-11-27',446],['2026-12-03',450]], pull:0.4,
  daily(){ if(warNow()>=14) freightFloor(1.2); },
  ev:{
  '2026-10-09':()=>{ news('USDA Ekim raporu: dünya mısır stokları rahat. CBOT Aralık vadesi 479 sentte.','USDA October report: world corn stocks are comfortable. CBOT December at 479 cents.'); },
  '2026-10-13':()=>{ world({war:14}); straits(3,10); news('“Chelsea 3” Bulgaristan açıklarında vuruldu. Sigortacılar Karadeniz seferleri için savaş riski primini yeniden artırdı.','The “Chelsea 3” was hit off Bulgaria. Insurers have raised Black Sea war-risk premiums again.'); },
  '2026-10-21':()=>{ prem('TUR',12); news('Tüccarlar: Ankara, Karadeniz arzı daraldığı için GDO’lu mısır kurallarını gevşetmeyi değerlendiriyor (resmî teyit yok).','Traders say Ankara is weighing an easing of its GMO corn rules as Black Sea supply tightens (not confirmed).'); },
  '2026-10-26':()=>{ world({war:20}); basis('ODS',-16); news('2026’da Karadeniz’de saldırıya uğrayan gemi sayısı 570’i aştı. Savaş riski primi bazı gemiler için gövde değerinin %15’ine çıktı; armatörler sefer reddediyor.','More than 570 ships have been attacked in the Black Sea in 2026. War-risk premiums have reached 15% of hull value for some ships, and owners are refusing calls.');
    lesson('Savaş riski sigortası sefer başına ödenir: %1 prim, 50.000 t’luk bir gemide yaklaşık 5 $/t eder. %15’te sefer ekonomik olmaktan çıkar. Bu maliyet CBOT’ta hedge edilemez.','War-risk cover is paid per call: a 1% premium is roughly $5/t on a 50,000 t ship. At 15% the voyage stops making sense. None of this can be hedged on CBOT.'); },
  '2026-11-02':()=>{ basis('ODS',-22); news('Ukrayna mısırı FOB 199 $/t: iki yılda ilk kez 200 doların altında. İzmail’de 170-175 $/t.','Ukrainian corn FOB $199/t: below $200 for the first time in two years. Izmail trades at $170-175/t.'); },
  '2026-11-10':()=>{ prem('EGY',12); news('USDA: AB ithalatı 22,0 Mt’a, Ukrayna ihracatı 22 Mt’dan 20 Mt’a indirildi. Mısırlı ithalatçılar bu yıl alımlarının %88’ini Güney Amerika’dan yaptı.','USDA: EU imports cut to 22.0 Mt and Ukrainian exports from 22 to 20 Mt. Egypt has sourced 88% of its corn from South America this year.'); },
  '2026-11-14':()=>{ world({war:22}); news('Bazı Novorossiysk seferleri için gövde değerinin %20’si savaş primi teklif edildi; çoğu teklif bunun “çok altında”.','War-risk quotes of 20% of hull value were reported for some Novorossiysk calls; most quotes are “well below” that.'); },
  '2026-11-20':()=>{ news('CBOT Aralık mısırı 449 sent: Ekim başından beri yalnızca 30 sent oynadı. Karadeniz’den Doğu Akdeniz’e navlun ise 120 $/t’u aştı.','CBOT December corn at 449 cents: it has moved only 30 cents since early October. Black Sea to East Med freight is over $120/t.'); },
  '2026-11-28':()=>{ world({war:20}); basis('ODS',-25); news('Odesa’da bir tahıl deposu vuruldu ve tamamen yandı.','A grain storage site in Odesa was hit and burned out.'); },
  '2026-12-03':()=>{ lesson('Fiziki spread patlarken vadeli uyuyordu: Ukrayna FOB’u düştü, CFR alıcısı daha çok ödedi, aradaki farkı navlun ve sigorta yuttu. Menşeyi teslim maliyetine göre seç, sigortayı sefer başına fiyatla.','The physical spread blew out while futures slept: Ukrainian FOB fell, CFR buyers paid more, and freight and insurance swallowed the gap. Choose the origin by delivered cost and price insurance per call.'); }
  }});

// ====================================================================================
// 12 · CURRENT: US-China tariffs 2025-26 (truce to 10-Jan-2027; the end is open)
add({id:'abdcin2026', lv:440, ad:LL('Güncel · ABD-Çin gümrük savaşı (2026)','Current · US-China tariffs (2026)'), start:'2026-11-16', setup(){
  begin({acc:{CHN_US_extra_tariff:true}}, 440); prem('CHN',4); basis('SAN',2); basis('PNW',-2);
  S.scn.br = rnd()<0.35?'deal':rnd()<0.55?'collapse':'extend';
  sched(30+Math.floor(rnd()*4), S.scn.br==='deal'?EV.truce:S.scn.br==='collapse'?EV.threat:EV.truce);
  news('Çin, Mart 2025’te ABD mısırına koyduğu ek %15 vergiyi 10 Kasım 2025’te kaldırdı ama %10’luk taban vergi duruyor. Teslim maliyetinde ABD mısırı Brezilya’nın gerisinde: Ekim’de Güney Çin’de ABD ¥2.754, Brezilya ¥2.249.','China lifted its extra 15% tariff on US corn (from March 2025) on 10 November 2025, but a 10% baseline remains. Delivered, US corn trails Brazil: in October, US ¥2,754 vs Brazil ¥2,249 in South China.');
  return {days:60, brief:brief('Kasım 2026, bugünün piyasası. Ateşkes 10 Ocak 2027’ye kadar uzatıldı; Pekin’in 17 milyar $’lık tarım alımı vaadi tutmayacak gibi. Gümrüğü teslim maliyetine kat: Çin’e Brezilya ya da Arjantin malı sat, ABD malını başka alıcılara yönlendir ve bir vaade güvenip ABD malı stoklama. Bugünden sonrası kurgudur: ateşkes anlaşmaya da, çöküşe de dönebilir.',
      'November 2026, today’s market. The truce now runs to 10 January 2027; Beijing’s $17bn farm-purchase pledge looks set to be missed. Price the tariff into delivered cost: sell Brazilian or Argentine corn to China, route US corn to other buyers, and do not stockpile US corn on a pledge. Everything after today is fiction: the truce can turn into a deal or a collapse.'),
    goals:[{k:'sold',o:SAM,d:['CHN'],n:1,x:LL('Çin’e Güney Amerika menşeli 1 kargo sat','Sell 1 South American cargo to China')}, {k:'sold',o:US,nd:['CHN'],n:2,x:LL('2 ABD kargosunu Çin dışındaki alıcılara sat','Sell 2 US cargoes to buyers other than China')}, {k:'holdTo',base:'noBreach',hold:1,until:'2027-01-11',x:LL('10 Ocak ateşkes tarihini limit ihlali yapmadan geç','Get past the 10 January truce deadline with no limit breaches')}, gEq(20.25e6)]}; }},
{ path(){ const base=[['2026-11-16',440],['2026-11-20',449],['2026-11-25',444],['2026-12-04',450]], br=S.scn.br;
    return base.concat(br==='deal'?[['2026-12-18',456],['2027-01-09',462],['2027-01-12',482],['2027-01-14',480]]: br==='collapse'?[['2026-12-18',446],['2027-01-09',438],['2027-01-12',418],['2027-01-14',415]]:[['2026-12-18',448],['2027-01-10',452],['2027-01-14',450]]); }, pull:0.4,
  ev:{
  '2026-11-19':()=>{ news('APEC Shenzhen zirvesinden anlaşma çıkmadı; ateşkes 10 Ocak 2027’ye uzatıldı.','No deal at the APEC Shenzhen summit; the truce has been extended to 10 January 2027.'); },
  '2026-11-25':()=>{ EV.threat.f(); },
  '2026-12-04':()=>{ news('Çin’in soya dışı ABD tarım alımları Ocak-Eylül’de 7,2 milyar $ ile yedi yılın en düşüğünde. Analistler 17 milyar $’lık vaadin bu yıl tutmayacağını düşünüyor.','China’s non-soy US farm purchases were $7.2bn in January-September, a seven-year low. Analysts expect the $17bn pledge to be missed this year.');
    lesson('Buradan sonraki manşetler kurgudur; gerçek sonuç henüz belli değil. Vaade değil, teslim maliyetine göre ticaret yap.','Headlines from here on are fiction; the real outcome is not known yet. Trade on delivered cost, not on pledges.'); },
  '2026-12-10':()=>{ news('(Kurgu) USDA Aralık raporu: ABD ihracat tahmini değişmedi, Çin satırı yine zayıf.','(Fiction) USDA December report: US export forecast unchanged, the China line weak again.'); },
  '2027-01-05':()=>{ const br=S.scn.br; if(br==='collapse') news('(Kurgu) Washington’dan yeni gümrük listesi: Pekin “karşılık vereceğiz” dedi. Ateşkesin uzatılması şüpheli.','(Fiction) A new US tariff list from Washington: Beijing says it “will respond”. An extension of the truce looks doubtful.');
    else if(br==='deal') news('(Kurgu) Müzakereciler Pekin’de: ABD mısırı ve buğdayında gümrük indirimi masada.','(Fiction) Negotiators are in Beijing: tariff cuts on US corn and wheat are on the table.');
    else news('(Kurgu) İki taraf da açıklama yapmıyor; piyasa ateşkesin sessizce uzatılmasını bekliyor.','(Fiction) Neither side is talking; the market expects the truce to be quietly extended.'); },
  '2027-01-10':()=>{ const br=S.scn.br;
    if(br==='deal'){ world({acc:{CHN_US_extra_tariff:false}}); prem('CHN',6); basis('PNW',8,1); basis('SAN',-2); EV.flash.f();
      news('(Kurgu) Anlaşma: Çin ABD mısırındaki %10 ek vergiyi kaldırdı. COFCO aynı gün ABD’den kargo aldı.','(Fiction) Deal: China removed the extra 10% on US corn. COFCO bought US cargoes the same day.'); }
    else if(br==='collapse'){ prem('CHN',-2); basis('PNW',-10,1); basis('SAN',7,1);
      news('(Kurgu) Ateşkes bitti: Çin ABD tarım ürünlerine ek gümrükleri yeniden devreye aldı. PNW bazı çöktü, Brezilya primi yükseldi.','(Fiction) The truce has ended: China has reinstated extra tariffs on US farm goods. PNW basis collapsed and the Brazil premium jumped.'); }
    else news('(Kurgu) Ateşkes 90 gün daha uzatıldı; %10 taban vergi duruyor.','(Fiction) The truce was extended by another 90 days; the 10% baseline stays.');
    lesson('Manşet ticaretinde kazanan, her senaryoda çalışan pozisyondur: Brezilya opsiyonunu elinde tut, ABD malını gümrüksüz alıcılara yönlendir, vaatle stok yapma.','In headline trading the winner is the position that works in every outcome: keep the Brazil option, route US corn to tariff-free buyers, and never build stock on a pledge.'); }
  }});

// ====================================================================================
// 13 · TENDERS: Korean feed-corn tenders (KFA / NOFI)
add({id:'koreihale', ad:LL('İhale · Kore yem mısırı (KFA/NOFI)','Tender · Korean feed corn (KFA/NOFI)'), start:'2026-12-07', setup(){
  begin({}, null); S.scn.tp=[{day:1,b:'KFA'},{day:10,b:'NOFI'},{day:22,b:'KFA'}];
  return {days:60, brief:LL('Kore Yem Birliği (KFA) ve Nonghyup Feed (NOFI) opsiyonel menşeli yem mısırı ihaleleri açıyor. Teklif C&F Kore, en düşük fiyat kazanır; her menşenin yükleme dönemi farklı: Güney Amerika erken, ABD Körfezi orta, PNW geç. Panama kuyruğu Körfez malını pahalılaştırıyor, PNW kısa yoldan geliyor. Bir ihale kazan, short’unu hedge et, malı bul ve döneminde yükle.',
      'The Korea Feed Association (KFA) and Nonghyup Feed (NOFI) are tendering for optional-origin feed corn. Offers are C&F Korea and the lowest price wins; each origin has its own shipment period: South America early, the US Gulf in the middle, the PNW late. The Panama queue makes Gulf corn dear while the PNW has the short run. Win a tender, hedge your short, source the grain and ship it on time.'),
    goals:[{k:'tndWin',n:1,x:LL('Bir Kore ihalesi kazan','Win a Korean tender')},{k:'tndDone',n:1,x:LL('Kazandığın ihaleyi zamanında teslim et (teminat iadesi)','Deliver a won tender on time (bond released)')},{k:'tndNoDef',hold:1,x:LL('Hiç ihale temerrüdüne düşme','No tender defaults')}, gNoBreach]}; }},
{});

// ====================================================================================
// free play: today's market (Dec 2026)
add({id:'serbest', ad:LL('Serbest oyun · Bugünkü piyasa','Free play · Today’s market'), start:'2026-12-07', setup(){
  begin({}, null);
  return {days:90, brief:LL('Aralık 2026 piyasası: CBOT ~450 sent, Karadeniz’de savaş riski yüksek, Panama’da su çekimi kısıtlı, Çin’de ABD mısırına %10 ek vergi var. Hedef yok, yalnızca masa: al, hedge et, sat, gemiyi yola çıkar.',
      'The December 2026 market: CBOT around 450 cents, high war risk in the Black Sea, draft limits at Panama, and a 10% extra Chinese tariff on US corn. No script, just the desk: buy, hedge, sell, ship.'),
    goals:[{k:'cargos',n:4,x:LL('4 kargoyu tamamla','Complete 4 cargoes')}, gNoBreach, gEq(20.5e6)]}; }},
{});

P.SCN = SCN;
})();
