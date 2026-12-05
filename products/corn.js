/* Grain Desk · product module: CORN (Mısır)
 *
 * Same interface as products/wheat.js (read the header there and ARCH.md). Numbers come from the corn research
 * pack (misir-terminali/arastirma.md, Dec 2026). Extension files load after this one and add to the same object:
 *   corn-scenarios.js (P.SCN, P.SCN_DAY, P.GOALS, scenario-only events) · corn-lessons.js (P.TUT, P.LESSONS,
 *   P.LESSON_META) · corn-map.js (P.MAP).
 *
 * PRICE MODEL
 *  - anchor = CBOT corn 'ZC', ¢/bu, 1 t = 39.3679 bu, lot 5,000 bu ≈ 127 t, months H K N U Z (Mar May Jul Sep Dec),
 *    expiry ~14th. S.X is the CBOT level at m=0 in ¢/bu; S.carry is ¢/bu per month (ZC = X + carry·m).
 *  - secondary = Euronext corn 'EMA', €/t, 50 t, months Mar Jun Aug Nov, expiry 5th.
 *    EMA = (CBOT $/t + S.cb + S.cbCarry·m) / EURUSD  → it carries EUR/USD exposure.
 *  - FOB = REF_USD + beta·(CBOT $/t − REF_USD) + origin basis ($/t). CFR bid = CBOT $/t + destination premium.
 *  - Freight: corn uses its own curve (freightAdj replaces the engine's wheat curve):
 *      fIdx·(12 + origin offset + k[class]·nm/1000) + Panama toll/queue | Suez toll/Red Sea risk | ODS war risk |
 *      Up-River top-off. canalFee is 0; DIST flags are 'P' (Panama) / 'S' (Suez) / 0 (open sea, Cape, Gibraltar).
 *  - Physical corn is dollar-priced off CBOT, so the only EUR exposure is Euronext corn futures (+ forwards).
 *
 * SHARED HELPERS for corn-scenarios.js / corn-lessons.js (always act on the corn book, from any context):
 *  P.setLevel(centsPerBu)            jump the CBOT anchor (curve shape kept). Also moves the mean-reversion level,
 *                                    and at scenario setup it shifts the 40-day price history with it.
 *  P.drift(centsPerDay, days)        push the anchor's daily target (and its mean) by centsPerDay for N days.
 *  P.basisShock(origin, usdPerT, days)  temporary FOB basis change: jumps now, held in the seasonal target N days.
 *  P.premShock(dest, usdPerT, days)  temporary CFR premium change (same mechanics).
 *  P.freightShock(mult, days)        freight index × mult now; the engine's pull back to 1 is suspended N days.
 *  P.access   {TUR_GMO_open, CHN_US_extra_tariff, CHN_rejects_US, ODS_open}   market-access flags (read/write).
 *             TUR_GMO_open: Türkiye takes GM corn (US/Brazil/Argentina). CHN_US_extra_tariff: +10% duty on US corn
 *             in China (sales of US corn to China are blocked with an explanation). CHN_rejects_US: China rejects US
 *             corn. ODS_open: Odesa ports open (false = no Ukrainian offers).
 *  P.warRisk  {ODS: usdPerT}          war-risk insurance added to every Odesa cargo's freight.
 *  P.panamaDelay = days               extra queue days for Panama routes (also costs 1.4 $/t per day).
 *  P.redSea = usdPerT                 Red Sea / Bab el-Mandeb war-risk add-on for Suez routes.
 *  P.argTax = percent                 Argentine corn export tax (shown in the Rosario quality line).
 *  P.shock(kind, key, value, days)    generic temporary shock (kinds: 'B' basis, 'P' premium, 'W' war risk $/t,
 *                                     'PD' Panama days, 'SZ' Suez closed, 'RS' Red Sea $/t, 'TO' Rosario top-off $/t,
 *                                     'OD' Odesa days, 'D' drift ¢/day, 'F' freight hold).
 *  P.tempAccess(flag, value, days)    set an access flag for N days, then restore the previous value.
 *  P.state()                          the persisted corn state object (R.prods.corn.cs).
 * All of it lives in R.prods.corn.cs, so it is saved with the game. Defaults depend on the start date (e.g. no
 * China tariff before 2025, no war risk before 2022, Panama queues in 2023-24 and from Sep 2026); scenario setup()
 * may override any of them.
 * Hooks implemented: freightAdj, voyageExtra, viaLabel, canSell, onDay (calls P.SCN_DAY[S.scn.id] for corn
 * scenarios), goalState (delegates to P.GOALS[g.k]), basisFmt (¢/bu with $/t underneath).
 */
(function(){
const LL=(tr,en)=>({tr,en});
const BU = 39.3679;
const P = {};
const R0 = ()=>R.prods.corn;                       // engine globals (R, S, rnd...) exist only at call time
const inCorn = fn => (typeof CUR!=='undefined' && CUR!=='corn') ? withProduct('corn', fn) : fn();

// ===================== PORTS =====================
// basis targets by month (Jan..Dec), $/t over CBOT; research §2 and §7 (Nov-26: Gulf +90¢, PNW +110¢,
// Paranaguá +80¢, Up-River +52¢, Odesa +55¢). Seasonality: US harvest pressure Sep-Nov and Brazil competition
// Jul-Sep; Brazil safrinha exports Jul-Jan; Argentina Apr-Aug; Ukraine Oct-Feb.
const B0 = {
  GLF:[36,35,33,32,31,30,27,26,28,30,32,35],
  PNW:[44,43,42,39,38,37,36,37,40,41,42,43],
  SAN:[38,42,44,44,42,36,26,22,23,26,29,31],
  PAR:[37,41,43,43,41,35,25,22,22,25,28,30],
  ROS:[24,22,18,12,10,10,12,14,16,18,20,21],
  ODS:[22,23,24,26,28,30,30,28,24,18,19,21]
};
// offer frequency: base weight × seasonal factor (month 0-11)
const W0 = {
  GLF:[.24, m=> m>=9||m<=2 ? 1.2 : m>=6&&m<=8 ? .8 : 1],
  PNW:[.12, m=> m>=8||m<=2 ? 1.2 : .8],
  SAN:[.15, m=> m>=6||m===0 ? 1.4 : .5],
  PAR:[.12, m=> m>=6||m===0 ? 1.4 : .5],
  ROS:[.20, m=> m>=3&&m<=7 ? 1.5 : m>=8 ? 1 : .7],
  ODS:[.17, m=> m>=9||m<=2 ? 1.3 : m<=5 ? .9 : .5]
};
function weights(){
  const m=month(), a=P.access, w={}; let t=0;
  for(const o in W0){ w[o]=W0[o][0]*W0[o][1](m)*(o==='ODS' && !a.ODS_open ? 0 : 1); t+=w[o]; }
  for(const o in w) w[o]/=t;
  w.GLF+=0.002;                                    // makeOffers walks keys in order; keep the sum just over 1
  return w;
}
function port(o, d){
  const x=Object.assign({}, d);
  Object.defineProperty(x,'b0',{get(){ return P.b0(o, month()); }, enumerable:true});
  Object.defineProperty(x,'w',{get(){ return weights()[o]; }, enumerable:true});
  return x;
}
const ORIG = {
  GLF:port('GLF',{ad:'ABD Körfezi', en:'US Gulf', ulke:'ABD', ulkeEn:'USA', kal:'NOLA · 2 No. sarı, %15 nem', kalEn:'NOLA · No.2 yellow, 15% moisture', beta:1.0, maxC:3, bs:false, load:[5,18]}),
  PNW:port('PNW',{ad:'ABD PNW', en:'US PNW', ulke:'ABD', ulkeEn:'USA', kal:'Kalama · 2 No. sarı · Asya’ya kısa yol', kalEn:'Kalama · No.2 yellow · short haul to Asia', beta:1.0, maxC:3, bs:false, load:[6,20]}),
  SAN:port('SAN',{ad:'Santos', en:'Santos', ulke:'Brezilya', ulkeEn:'Brazil', kal:'sarı, %14 nem · aflatoksin değişken', kalEn:'yellow, 14% moisture · aflatoxin varies', beta:0.95, maxC:3, bs:false, load:[10,28]}),
  PAR:port('PAR',{ad:'Paranaguá', en:'Paranaguá', ulke:'Brezilya', ulkeEn:'Brazil', kal:'sarı, %14 nem · yağmurda yükleme durur', kalEn:'yellow, 14% moisture · no loading in rain', beta:0.95, maxC:3, bs:false, load:[9,26]}),
  ROS:port('ROS',{ad:'Rosario', en:'Rosario', ulke:'Arjantin', ulkeEn:'Argentina', beta:0.92, maxC:2, bs:false, load:[6,20]}),
  ODS:port('ODS',{ad:'Odesa', en:'Odesa', ulke:'Ukrayna', ulkeEn:'Ukraine', kal:'GDO’suz yem mısırı · savaş riski', kalEn:'non-GMO feed corn · war risk', beta:0.85, maxC:1, bs:true, load:[5,16]})
};
// Rosario quality line shows the live export tax and the river draft limit
Object.defineProperty(ORIG.ROS,'kal',{get(){ return `Up-River · Grado 2 · %${fmtN(P.argTax,1)} ihracat vergisi · 34 ft`; }});
Object.defineProperty(ORIG.ROS,'kalEn',{get(){ return `Up-River · Grado 2 · ${fmtN(P.argTax,1)}% export tax · 34 ft`; }});

// CFR premium over CBOT $/t (calibrated so the natural route earns a few $/t: PNW→Asia, Gulf→Mexico/Spain,
// Brazil/Argentina→China/Egypt, Odesa→Türkiye), plus any premShock still running.
const P0 = {CHN:90, JPN:84, KOR:85, MEX:56, ESP:69, EGY:70, TUR:74};
// CFR premiums follow the basis of each market's usual suppliers through the year (80% pass-through, vs December),
// so the cheapest origin rotates with the seasons while route margins stay a few dollars.
const SUP = {CHN:['PNW','SAN','PAR','ROS'], JPN:['PNW','SAN'], KOR:['PNW','SAN','PAR','ROS'], MEX:['GLF'],
  ESP:['GLF','SAN','PAR','ROS','ODS'], EGY:['GLF','SAN','PAR','ROS','ODS'], TUR:['ODS']};
function pSeason(d, m){ const o=SUP[d]; return 0.8*o.reduce((a,k)=>a+B0[k][m]-B0[k][11],0)/o.length; }
function dest(d, x){ Object.defineProperty(x,'p0',{get(){ return P0[d]+pSeason(d, month())+shockSum('P',d); }, enumerable:true}); return x; }
const DEST = {
  CHN:dest('CHN',{ad:'Guangzhou', en:'Guangzhou', ulke:'Çin', ulkeEn:'China', maxC:3, cong:2, bs:false}),
  JPN:dest('JPN',{ad:'Kashima', en:'Kashima', ulke:'Japonya', ulkeEn:'Japan', maxC:3, cong:1, bs:false}),
  KOR:dest('KOR',{ad:'Gunsan', en:'Gunsan', ulke:'Güney Kore', ulkeEn:'South Korea', maxC:3, cong:1, bs:false}),
  MEX:dest('MEX',{ad:'Veracruz', en:'Veracruz', ulke:'Meksika', ulkeEn:'Mexico', maxC:3, cong:2, bs:false}),
  ESP:dest('ESP',{ad:'Tarragona', en:'Tarragona', ulke:'İspanya', ulkeEn:'Spain', maxC:3, cong:1, bs:false}),
  EGY:dest('EGY',{ad:'Damietta', en:'Damietta', ulke:'Mısır', ulkeEn:'Egypt', maxC:3, cong:3, bs:false}),
  TUR:dest('TUR',{ad:'Mersin', en:'Mersin', ulke:'Türkiye', ulkeEn:'Türkiye', maxC:3, cong:2, bs:false})
};
// [nautical miles, canal flag] — research §4 matrix. 'P' = Panama, 'S' = Suez/Red Sea, 0 = open sea / Cape /
// Gibraltar (flag is truthy for a canal route, as the engine and map expect; the corn freight curve reads the letter).
const DIST = {
  GLF:{CHN:[10750,'P'], JPN:[9150,'P'], KOR:[9950,'P'], MEX:[800,0],    ESP:[5100,0],    EGY:[6450,0],    TUR:[6600,0]},
  PNW:{CHN:[5800,0],    JPN:[4350,0],   KOR:[4950,0],   MEX:[5400,'P'], ESP:[8900,'P'],  EGY:[10300,'P'], TUR:[10400,'P']},
  SAN:{CHN:[10400,0],   JPN:[11800,0],  KOR:[11400,0],  MEX:[5100,0],   ESP:[4950,0],    EGY:[6300,0],    TUR:[6450,0]},
  PAR:{CHN:[10350,0],   JPN:[11750,0],  KOR:[11350,0],  MEX:[5250,0],   ESP:[5100,0],    EGY:[6450,0],    TUR:[6600,0]},
  ROS:{CHN:[11050,0],   JPN:[12450,0],  KOR:[12050,0],  MEX:[6150,0],   ESP:[5950,0],    EGY:[7300,0],    TUR:[7450,0]},
  ODS:{CHN:[7750,'S'],  JPN:[9200,'S'], KOR:[8800,'S'], MEX:[7150,0],   ESP:[1950,0],    EGY:[1100,0],    TUR:[1100,0]}
};
// routing label (freight table tooltip, map captions)
const VIA = {
  GLF:{CHN:'P',JPN:'P',KOR:'P',MEX:'D',ESP:'G',EGY:'G',TUR:'G'},
  PNW:{CHN:'D',JPN:'D',KOR:'D',MEX:'P',ESP:'PG',EGY:'PG',TUR:'PG'},
  SAN:{CHN:'C',JPN:'C',KOR:'C',MEX:'D',ESP:'G',EGY:'G',TUR:'G'},
  PAR:{CHN:'C',JPN:'C',KOR:'C',MEX:'D',ESP:'G',EGY:'G',TUR:'G'},
  ROS:{CHN:'C',JPN:'C',KOR:'C',MEX:'D',ESP:'G',EGY:'G',TUR:'G'},
  ODS:{CHN:'BS',JPN:'BS',KOR:'BS',MEX:'BG',ESP:'B',EGY:'B',TUR:'B'}
};
const VIA_N = {P:LL('Panama Kanalı','Panama Canal'), S:LL('Süveyş','Suez'), C:LL('Ümit Burnu','Cape of Good Hope'), G:LL('Cebelitarık','Gibraltar'),
  B:LL('Boğazlar','Turkish Straits'), D:LL('doğrudan','direct')};
// freight curve: fIdx·(12 + OFF[o] + K[cls]·nm/1000). At fIdx 1.1: PNW→Japan ≈ 34, Gulf→Japan ≈ 66 with the
// 2026 Panama queue of 10 days (USDA GTR Nov-26: 39.75 vs 72.83; spread ≈ 32 vs ~20 without queues),
// Brazil→China ≈ 51 (GTR 47.5-51), Gulf→Spain ≈ 30, Gulf→Veracruz ≈ 16.
const FR_OFF = {GLF:0, PNW:6, SAN:3, PAR:3, ROS:4, ODS:2};
const FR_K = {1:4.8, 2:3.6, 3:3.0};
const PANAMA_TOLL = 9, PANAMA_DAY = 1.4, SUEZ_TOLL = 4, TOPOFF = 3;

// ===================== STATE (persisted in R.prods.corn.cs) & SHARED HELPERS =====================
const between=(d,a,b)=> d>=a && d<=b;
function defaults(date){
  const d=date||'2026-12-07';
  const war = d<'2022-02-24' ? 0 : d<'2022-08-01' ? 40 : d<'2023-07-17' ? 8 : d<'2025-01-01' ? 12 : d<'2026-10-01' ? 15 : 26;   // late Oct 2026: JWC top category, quotes up to 15% of hull
  return {
    mean:null, sh:[],
    access:{ TUR_GMO_open:false,
      CHN_US_extra_tariff: between(d,'2018-07-06','2020-02-28') || d>='2025-03-10',
      CHN_rejects_US: between(d,'2013-11-15','2014-12-20'),
      ODS_open: !between(d,'2022-02-24','2022-07-31') },
    warRisk:{ODS:war},
    panamaDelay: between(d,'2023-08-01','2024-06-30') ? 14 : d>='2026-09-01' ? 10 : 1,
    redSea: between(d,'2023-11-19','2025-12-31') ? 12 : d>='2026-01-01' ? 3 : 0.5,
    argTax: d<'2022-01-01' ? 12 : d<'2025-01-01' ? 12 : d<'2025-12-09' ? 9.5 : 8.5
  };
}
function cs(){ const b=R0(); if(!b.cs) b.cs=defaults(R && R.start ? dayDate(R.day||0) : null); return b.cs; }
P.state = cs;
function shockSum(k, key){ if(!R||!R.prods||!R.prods.corn) return 0; let v=0; for(const s of cs().sh) if(s.k===k && (key==null || s.key===key) && s.until>=R.day) v+=s.v; return v; }
function shockOn(k, key){ if(!R||!R.prods||!R.prods.corn) return false; return cs().sh.some(s=>s.k===k && (key==null || s.key===key) && s.until>=R.day); }
P.shock = (k, key, v, days)=>{ cs().sh.push({k, key:key??null, v, until:R.day+Math.max(1,Math.round(days))}); };
P.setLevel = c => inCorn(()=>{
  const d=c-S.X; S.X=S.target=S.open=c; cs().mean=c;
  if(!S.hs && S.hist) S.hist=S.hist.map(v=>+(v+d).toFixed(2));   // scenario setup: move the seeded history too
});
P.drift = (cpd, days)=> inCorn(()=>P.shock('D', null, cpd, days));
P.basisShock = (o, usd, days)=> inCorn(()=>{ if(S.B && S.B[o]!=null) S.B[o]+=usd; P.shock('B', o, usd, days); });
P.premShock = (d, usd, days)=> inCorn(()=>{ if(S.P && S.P[d]!=null) S.P[d]+=usd; P.shock('P', d, usd, days); });
P.freightShock = (mult, days)=> inCorn(()=>{ S.fIdx=Math.min(1.8, Math.max(0.6, S.fIdx*mult)); P.shock('F', null, mult, days); });
P.tempAccess = (flag, val, days)=>{ const a=cs().access; cs().sh.push({k:'A', key:flag, v:val, prev:a[flag], until:R.day+days}); a[flag]=val; };
for(const [k,f] of [['access','access'],['warRisk','warRisk']])
  Object.defineProperty(P, k, {get(){ return cs()[f]; }, set(v){ Object.assign(cs()[f], v); }, enumerable:true});
for(const k of ['panamaDelay','redSea','argTax'])
  Object.defineProperty(P, k, {get(){ return cs()[k]; }, set(v){ cs()[k]=+v; }, enumerable:true});
// effective values (base + running shocks)
const warODS = ()=> (P.warRisk.ODS||0) + shockSum('W','ODS');
const panDays = ()=> Math.max(0, Math.round((P.panamaDelay||0) + shockSum('PD')));
const suezShut = ()=> shockOn('SZ');
P.warODS = warODS; P.panDays = panDays; P.suezShut = suezShut;

// ===================== HOOKS =====================
function b0(o, m){
  let b=B0[o][m]+shockSum('B',o);
  if(o==='ROS') b+=0.6*((P.argTax||0)-8.5);      // higher tax → farmers hold → FOB firms (and the reverse)
  return b;
}
function freightAdj(o, d, cls){
  const [nm, flag]=DIST[o][d], base=7 + nm/1000*CLS[cls].rate*S.fIdx;   // engine curve (canalFee 0)
  let f=S.fIdx*(12 + FR_OFF[o] + FR_K[cls]*nm/1000);
  if(flag==='P') f+=PANAMA_TOLL + PANAMA_DAY*panDays();                          // toll + queue/slot-auction cost
  if(flag==='S') f+= suezShut() ? S.fIdx*FR_K[cls]*5.2 : SUEZ_TOLL + (P.redSea||0) + shockSum('RS');   // closed → round the Cape
  if(o==='ODS') f+=warODS();
  if(o==='ROS' && cls>=2) f+=TOPOFF + shockSum('TO');                     // 34 ft river draft: light load + top-off
  return f-base;
}
function voyageExtra(o, d){
  const flag=DIST[o][d][1]; let x=0;
  if(flag==='P') x+=panDays();
  if(flag==='S' && suezShut()) x+=12;
  if(o==='ODS') x+=2+Math.round(shockSum('OD'));   // corridor inspections, convoy windows
  if(o==='ROS') x+=1;                              // top-off call at Bahía Blanca / Quequén
  return x;
}
function viaLabel(o, d){ const v=VIA[o][d]; return v.split('').map(c=>tx(VIA_N[c])).join(' + ') + (v==='P'||v.includes('P') ? ` (+${panDays()} ${L('gün','d')})` : ''); }
const US = o=> o==='GLF' || o==='PNW';
function canSell(c, b){
  const a=P.access;
  if(b.d==='TUR' && c.o!=='ODS' && !a.TUR_GMO_open)
    return L(`Türkiye bu kargoyu almaz: Biyogüvenlik Kanunu GDO’lu mısırı fiilen yasaklıyor ve ${nm(c.o)} mısırı Türkiye’de onaylanmamış GDO çeşitleri içeriyor. Mersin’e yalnızca GDO’suz mal (Odesa) satabilirsin. Türk alıcının yüksek primi de bu kıtlıktan geliyor. Ankara kuralları gevşetirse kapı açılır.`,
      `Türkiye won’t take this cargo: its Biosafety Law effectively bans GM corn, and ${nm(c.o)} corn carries GM events Türkiye has not approved. Only non-GMO grain (Odesa) can be sold into Mersin. That scarcity is why the Turkish bid is so high. If Ankara eases the rules, the door opens.`);
  if(b.d==='CHN' && US(c.o) && a.CHN_rejects_US)
    return L(`Çin ABD mısırını kabul etmiyor: onaylanmamış bir GDO çeşidi (2013-14’teki MIR162 gibi) ya da siyasi yasak yüzünden kargolar limanda geri çevriliyor. Bu malı Japonya, Kore ya da Meksika’ya sat; Çin’e Brezilya veya Arjantin malı götür.`,
      `China is not accepting US corn: cargoes are being turned away at the port over an unapproved GM event (like MIR162 in 2013-14) or a political ban. Sell this grain to Japan, Korea or Mexico, and take Brazilian or Argentine corn to China.`);
  if(b.d==='CHN' && US(c.o) && a.CHN_US_extra_tariff){
    const duty=0.10*bidPrice(b);
    return L(`Çin, ABD menşeli mısıra kota içi %1’in üstüne ek %10 gümrük vergisi uyguluyor. Bu CFR fiyatında vergi ≈ ${fmtN(duty,0)} $/t; Çinli alıcının teklifi vergisiz menşe (Brezilya, Arjantin, Ukrayna) için ve ABD malına bu fiyatı ödemez. ABD mısırını Japonya, Kore veya Meksika’ya sat.`,
      `China charges an extra 10% duty on US corn on top of the 1% in-quota rate. At this CFR price that is ≈ ${fmtN(duty,0)} $/t; the Chinese buyer’s bid is for duty-free origins (Brazil, Argentina, Ukraine) and will not pay it for US grain. Sell US corn to Japan, Korea or Mexico instead.`);
  }
  return '';
}
// engine basis values are $/t; corn traders quote basis in ¢/bu ($/t ÷ 0.393679)
function basisFmt(x){ return `${signed(x*100/BU,0)}¢<div class="hint">${signed(x,1)} $/t</div>`; }

function onDay(){
  const c=cs(), day=S.day;
  for(const s of c.sh){
    if(s.until<day) continue;
    if(s.k==='D'){ S.target+=s.v; if(c.mean!=null) c.mean+=s.v; }
    if(s.k==='F') S.fIdx=Math.min(1.8, S.fIdx+0.03*(S.fIdx-1));             // hold the freight shock
  }
  c.sh=c.sh.filter(s=>{ if(s.until>=day) return true; if(s.k==='A') c.access[s.key]=s.prev; return false; });
  if(P.SCN_DAY && S.scn && S.scn.prod==='corn' && P.SCN_DAY[S.scn.id]) P.SCN_DAY[S.scn.id]();
}
function goalState(g){ return (P.GOALS && P.GOALS[g.k]) ? P.GOALS[g.k](g) : null; }

// rough CBOT front-month path (¢/bu, approximate monthly levels from memory, ±10%) so a wheat scenario's date
// gets a sensible corn market. Linear between points, clamped at the ends.
const HIST = [['2006-01',210],['2006-10',300],['2007-02',420],['2007-07',320],['2008-01',480],['2008-06',700],['2008-12',380],
  ['2009-06',400],['2010-06',350],['2010-12',580],['2011-06',700],['2011-12',620],['2012-06',560],['2012-08',800],['2012-12',720],
  ['2013-06',650],['2013-12',430],['2014-06',440],['2014-10',330],['2015-06',380],['2016-06',400],['2016-12',350],['2017-12',350],
  ['2018-06',360],['2019-06',440],['2019-12',385],['2020-04',320],['2020-08',330],['2020-12',430],['2021-05',680],['2021-09',520],
  ['2021-12',590],['2022-05',780],['2022-12',650],['2023-06',600],['2023-12',475],['2024-06',440],['2024-08',390],['2024-12',440],
  ['2025-06',440],['2025-12',440],['2026-05',520],['2026-11',445],['2026-12',450]];
function histLevel(date){
  const t=+new Date(date.slice(0,7)+'-15'), pts=HIST.map(([d,v])=>[+new Date(d+'-15'),v]);
  if(t<=pts[0][0]) return pts[0][1]; if(t>=pts[pts.length-1][0]) return pts[pts.length-1][1];
  for(let i=1;i<pts.length;i++) if(t<=pts[i][0]){ const [a,va]=pts[i-1],[b,vb]=pts[i]; return va+(vb-va)*(t-a)/(b-a); }
}
function initLevels(date){
  const m=+date.slice(5,7)-1, lvl=Math.round(histLevel(date)), carry = m>=8 && m<=10 ? 5 : 3.5;
  cs().mean=lvl;
  return {X:lvl, carry};
}

// ===================== RANDOM EVENTS =====================
// w may be a getter (seasonal weight; month() is the engine's current month 0-11). Scenarios append their own
// events with w:0 and schedule them by P.EVENTS.indexOf(ev).
const mon = ()=> month();
const inM = (...ms)=> ms.includes(mon());
function move(c, share=0.4){ S.X+=c*share; S.target+=c*(1-share); }          // part now, the rest by the close
function delayLoad(o, lo, hi, tr, en){
  let n=0; for(const c of S.cargos){ if(c.o!==o || c.state!=='bekliyor') continue;
    const k=lo+Math.floor(rnd()*(hi-lo+1)); c.loadDay+=k; n++; tl(c,'gecikme',null,`${tr} Yükleme ${k} gün gecikti.`,`${en} Loading delayed ${k} days.`); }
  return n;
}
function delayAtSea(pred, k, tr, en){
  let n=0; for(const c of S.cargos){ if(c.state!=='yolda' || !c.sale || !pred(c)) continue;
    c.sale.arrDay+=k; n++; tl(c,'gecikme',null,`${tr} Varış ${k} gün gecikti.`,`${en} Arrival ${k} days late.`); }
  return n;
}
const EVENTS = [
  // 0 · WASDE bullish
  {get w(){ return 3; }, f(){ const j=8+rnd()*12; move(j); S.ivAdj=(S.ivAdj||0)+0.02;
    log('haber',`USDA WASDE raporu ABD verim tahminini düşürdü, stok/kullanım oranı geriledi. CBOT mısır ${fmtN(j,0)}¢ civarı yükseliyor.`,`The USDA WASDE cut the US yield estimate and the stocks-to-use ratio fell. CBOT corn is up about ${fmtN(j,0)}¢.`);
    log('ders','WASDE her ay 9-12’si arasında yayımlanır ve mısırın en önemli fiyat olayıdır. Piyasa rakamın kendisine değil, beklentiden sapmasına tepki verir. Stok/kullanım oranı düştükçe fiyat yükselir.','The WASDE comes out around the 9th-12th of each month and is the biggest scheduled price event in corn. The market reacts to the surprise against expectations, not to the number itself. Lower stocks-to-use means higher prices.'); }},
  // 1 · WASDE bearish
  {get w(){ return 3; }, f(){ const j=8+rnd()*12; move(-j);
    log('haber',`WASDE sürprizi: ABD verimi ve Brezilya rekoltesi beklentinin üstünde. CBOT mısır ${fmtN(j,0)}¢ civarı düşüyor.`,`WASDE surprise: US yield and the Brazilian crop came in above expectations. CBOT corn is down about ${fmtN(j,0)}¢.`);
    log('ders','Hedge’siz stok tutan bu tür günlerde para kaybeder. CBOT’ta short’un varsa vadelideki kazanç fiziki maldaki kaybı karşılar.','Unhedged stock loses money on days like this. A CBOT short offsets the loss on the physical.'); }},
  // 2 · US weather scare (pollination, Jun-Aug)
  {get w(){ return inM(5,6) ? 7 : inM(7) ? 4 : 0; }, f(){ const j=15+rnd()*20; move(j); S.ivAdj=(S.ivAdj||0)+0.05;
    log('haber',`ABD Mısır Kuşağı’nda sıcak ve kuru hava, tozlaşma dönemine denk geldi. CBOT mısır ${fmtN(j,0)}¢ civarı fırladı, opsiyon primleri pahalandı.`,`Hot, dry weather over the US Corn Belt right at pollination. CBOT corn jumped about ${fmtN(j,0)}¢ and option premiums are up.`);
    log('ders','“Hava piyasası”: Haziran-Temmuz’da mısır fiyatı hava tahminleriyle oynar ve zımni oynaklık yılın zirvesindedir. Mal hedge’liyse fiyat riskin yok ama short vadeli bugün teminat çağrısı üretir; nakdini buna göre ayarla.','The “weather market”: in June-July corn trades the forecast and implied volatility is at its yearly peak. If your grain is hedged you have no price risk, but the short futures still call margin today; plan your cash for it.'); }},
  // 3 · rains in the Corn Belt (relief)
  {get w(){ return inM(5,6,7) ? 4 : 0; }, f(){ const j=12+rnd()*15; move(-j); S.ivAdj=(S.ivAdj||0)-0.03;
    log('haber',`Mısır Kuşağı’na beklenen yağmurlar düştü. Hava primi siliniyor: CBOT mısır ${fmtN(j,0)}¢ geriledi.`,`The rains arrived over the Corn Belt and the weather premium is coming out: CBOT corn fell ${fmtN(j,0)}¢.`);
    log('ders','Hava primi hızlı gelir, hızlı gider. Yaz rallisinde hedge’siz mal alıp “daha çıkar” diye beklemek mısırda en sık yapılan hatadır.','Weather premium comes in fast and goes out fast. Buying unhedged grain in a summer rally and waiting for “more” is the classic corn mistake.'); }},
  // 4 · US harvest pressure (Sep-Nov)
  {get w(){ return inM(8,9,10) ? 5 : 0; }, f(){ const j=5+rnd()*8; move(-j); S.carry=Math.min(DYN.carryMax, S.carry+1.5); P.basisShock('GLF',-3,12);
    log('haber',`ABD hasadı hızlandı, elevatörler doluyor. CBOT mısır ${fmtN(j,0)}¢ düştü, vadeler arası taşıma farkı (carry) açıldı, Körfez bazı zayıfladı.`,`The US harvest is rolling and elevators are filling up. CBOT corn fell ${fmtN(j,0)}¢, the carry between months widened and Gulf basis softened.`);
    log('ders','Hasat baskısı: Eylül-Kasım’da arz bir anda piyasaya iner, yakın vade ve baz zayıflar, ileri vadeler primli kalır (kontango). Bu carry, malı depolayan ve ileri vadede satan tüccara depo masrafını öder.','Harvest pressure: in September-November supply hits the market all at once, the nearby and the basis weaken and deferred months hold a premium (contango). That carry pays a trader who stores grain and sells it forward.'); }},
  // 5 · safrinha frost / drought (Apr-Jul)
  {get w(){ return inM(3,4,5,6) ? 4 : 0.3; }, f(){ const j=6+rnd()*10; move(j); const b=6+rnd()*5; P.basisShock('SAN',b,20); P.basisShock('PAR',b,20);
    log('haber',`Brezilya’da safrinha bölgelerinde (Paraná, Mato Grosso do Sul) don ve kuraklık. Rekolte tahminleri düştü; Santos ve Paranaguá FOB bazı ${fmtN(b,0)} $/t güçlendi, CBOT ${fmtN(j,0)}¢ yükseldi.`,`Frost and drought across Brazil’s safrinha areas (Paraná, Mato Grosso do Sul). Crop estimates are down; Santos and Paranaguá FOB basis firmed ${fmtN(b,0)} $/t and CBOT rose ${fmtN(j,0)}¢.`);
    log('ders','Brezilya mısırının dörtte üçü soyadan sonra ekilen ikinci üründür (safrinha); Haziran-Eylül’de hasat edilir ve Temmuz-Ocak arasında ihraç edilir. 2021’deki don ABD’nin ihracat sezonunu uzatmıştı.','Three quarters of Brazil’s corn is the second crop (safrinha), planted after soybeans, harvested June-September and exported July-January. The 2021 frost stretched the US export season.'); }},
  // 6 · Argentine export tax change
  {get w(){ return 2; }, f(){
    const cut=rnd()<0.6, old=P.argTax, nw=Math.max(0, Math.round((old+(cut?-(1+rnd()*2):(1+rnd()*2.5)))*2)/2); P.argTax=nw;
    if(cut){ P.basisShock('ROS',-3,15);
      log('haber',`Arjantin mısır ihracat vergisini %${fmtN(old,1)}’den %${fmtN(nw,1)}’e indirdi. Çiftçi satışı hızlandı, Up-River FOB bazı zayıfladı.`,`Argentina cut its corn export tax from ${fmtN(old,1)}% to ${fmtN(nw,1)}%. Farmers are selling faster and Up-River FOB basis eased.`); }
    else { P.basisShock('ROS',4,15); let hit=0;
      for(const c of S.cargos){ if(c.o!=='ROS'||c.state!=='bekliyor'||c.sale) continue; const p=c.rating==='C'?.35:c.rating==='B'?.12:.03;
        if(rnd()<p){ hit++; c.state='iptal'; S.st.defaults++; tl(c,'iptal',null,'İhracatçı vergi artışı yüzünden teslim etmedi; kontrat iptal. Bu mala karşı açtığın hedge artık açık pozisyon.','The exporter defaulted over the tax rise; contract cancelled. Any hedge against it is now an open position.');
          log('uyari',`Arjantinli satıcı (not ${c.rating}) vergi artışı yüzünden ${fmtN(c.qty)} tonluk kontratı yerine getirmedi. Kargo iptal; vadeli short’un artık açık pozisyon!`,`Your Argentine seller (rating ${c.rating}) washed out the ${fmtN(c.qty)} t contract over the tax rise. Cargo cancelled; your futures short is now a naked position!`); } }
      log('haber',`Arjantin mısır ihracat vergisini %${fmtN(old,1)}’den %${fmtN(nw,1)}’e çıkardı. Çiftçi malı tutuyor, Up-River FOB bazı güçlendi.`,`Argentina raised its corn export tax from ${fmtN(old,1)}% to ${fmtN(nw,1)}%. Farmers are holding grain and Up-River FOB basis firmed.`); }
    log('ders','Arjantin’de ihracat vergisi (retenciones) FOB fiyattan kesilir ve çiftçinin eline geçen fiyatı düşürür. Vergi inince çiftçi satar, FOB baz gevşer; vergi artınca mal tutulur ve zayıf ihracatçılar kontrattan kaçabilir.','Argentina’s export tax (retenciones) is taken out of the FOB price and lowers what the farmer gets. A cut makes farmers sell and FOB basis eases; a rise makes them hold, and weak exporters may walk away from contracts.'); }},
  // 7 · Rosario strike
  {get w(){ return 2; }, f(){ const n=delayLoad('ROS',3,6,'Rosario’da liman ve yağlı tohum işçileri grevi.','Rosario port and oilseed workers’ strike.'); P.basisShock('ROS',3,10); if(window.TND) TND.fmMark('ROS',6,'Rosario’da grev.','Strike at Rosario.');
    log('haber',`Rosario’da liman ve yağlı tohum işçileri greve gitti; Up-River terminallerinde yükleme durdu.${n?` ${n} kargonun yüklemesi gecikti.`:''}`,`Port and oilseed workers are on strike at Rosario; loading has stopped at the Up-River terminals.${n?` ${n} of your cargoes will load late.`:''}`);
    log('ders','Yükleme gecikince satış kontratındaki son yükleme tarihini kaçırma riski doğar ve mal parası daha uzun süre bağlı kalır. Arjantin’de grevler sık ve kısa sürer; yükleme penceresine birkaç gün pay bırak.','A loading delay risks the last shipment date in your sale contract and ties up cash for longer. Strikes in Argentina are frequent and short; leave a few days of slack in the loading window.'); }},
  // 8 · Paraná low water
  {get w(){ return inM(6,7,8,9,10,11) ? 3 : 0.8; }, f(){ P.shock('TO','ROS',3+rnd()*2,25); P.basisShock('ROS',-3,20);
    log('haber','Paraná Nehri’nde su seviyesi düştü: Rosario’dan çıkan gemiler daha az yükle ayrılıyor, tamamlama (top-off) maliyeti arttı.','Low water on the Paraná River: ships leave Rosario lighter and the cost of topping off has risen.');
    log('ders','Up-River kanalı 34 fit; Panamax burada tam yüklenemez ve Bahía Blanca, Quequén ya da Brezilya’da tamamlanır. Su bir fit düşerse gemi başına 2.000-2.500 t daha az yük alınır. İhracatçı bu maliyeti FOB bazına yansıtır.','The Up-River channel is 34 ft; a Panamax cannot load full there and tops off at Bahía Blanca, Quequén or in Brazil. Each foot of lost water means 2,000-2,500 t less per ship, and exporters price that into the FOB basis.'); }},
  // 9 · Panama draft cut / queue
  {get w(){ return inM(0,1,2,3,4) ? 3 : 1.5; }, f(){ const k=5+Math.floor(rnd()*6); P.shock('PD',null,k,25); P.basisShock('PNW',3,15);
    const n=delayAtSea(c=>DIST[c.o][c.sale.d][1]==='P', Math.ceil(k/2),'Panama Kanalı kuyruğu.','Panama Canal queue.');
    log('haber',`Gatun Gölü’nde su azaldı, Panama Kanalı draftı ve günlük geçiş sayısını düşürdü. Kanal rotalarına ${k} gün ek bekleme ve ton başına ${fmtN(k*PANAMA_DAY,0)} $ civarı maliyet geldi.${n?` Yoldaki ${n} gemin kuyrukta bekliyor.`:''}`,`Gatun Lake is low: the Panama Canal cut its draft and daily transits. Canal routes face ${k} extra days and roughly ${fmtN(k*PANAMA_DAY,0)} $/t more.${n?` ${n} of your ships at sea are stuck in the queue.`:''}`);
    log('ders','Körfez’den Asya’ya en kısa yol Panama’dır. Kanal sıkışınca Körfez→Japonya navlunu PNW→Japonya’dan çok daha fazla artar (2026 Kasım: 73 $ vs 40 $). Asyalı alıcı PNW’ye döner, PNW bazı güçlenir.','The Gulf’s shortest road to Asia is Panama. When the canal tightens, Gulf→Japan freight rises far more than PNW→Japan (Nov 2026: $73 vs $40). Asian buyers switch to the PNW and PNW basis firms.'); }},
  // 10 · Red Sea / Bab el-Mandeb
  {get w(){ return 1.5; }, f(){ const d=15+Math.floor(rnd()*15); P.shock('SZ',null,1,d);
    log('haber',`Babülmendep’te bir dökme yük gemisine saldırı. Sigortacılar Kızıldeniz’i kapattı: Süveyş rotaları ${d} gün boyunca Ümit Burnu’ndan dolanacak (+12 gün).`,`A bulk carrier was attacked in the Bab el-Mandeb. Underwriters have shut the Red Sea: Suez routes will go round the Cape of Good Hope for the next ${d} days (+12 days).`);
    log('ders','Karadeniz’den Asya’ya giden mal Süveyş’ten geçer. Kızıldeniz kapanınca yol 5.000 mil uzar: navlun, finansman ve varış tarihi birlikte kötüleşir. Satış yapmadan önce navlun ekranında rotayı kontrol et.','Black Sea grain to Asia goes through Suez. When the Red Sea shuts, the voyage grows by 5,000 miles: freight, financing and arrival date all get worse. Check the route on the freight screen before you sell.'); }},
  // 11 · Black Sea port strike
  {get w(){ return P.access.ODS_open ? 3 : 0; }, f(){ const add=4+rnd()*6; P.shock('W','ODS',add,20); P.basisShock('ODS',-4,15); P.shock('OD',null,2,15);
    const n=delayLoad('ODS',2,6,'Odesa limanına füze/İHA saldırısı.','Missile and drone strike on Odesa port.'); if(window.TND) TND.fmMark('ODS',6,'Odesa’ya saldırı.','Strike on Odesa.'); let lost=0;
    for(const c of S.cargos){ if(c.o!=='ODS'||c.state!=='bekliyor'||c.sale||c.rating!=='C'||rnd()>0.3) continue; c.state='iptal'; S.st.defaults++; lost++;
      tl(c,'iptal',null,'Terminal saldırıda hasar gördü; satıcı mücbir sebep ilan etti. Kontrat iptal, hedge’in açık kaldı.','The terminal was damaged in the strike; the seller declared force majeure. Contract cancelled, your hedge is now open.'); }
    log('haber',`Odesa ve Çornomorsk’a füze ve İHA saldırısı. Terminaller hasar gördü, savaş riski primi ${fmtN(add,0)} $/t arttı, Ukrayna FOB’u geriledi.${n?` ${n} kargonun yüklemesi gecikiyor.`:''}${lost?` ${lost} kargo mücbir sebeple iptal edildi!`:''}`,`Missile and drone strikes on Odesa and Chornomorsk. Terminals were damaged, war-risk cover is up ${fmtN(add,0)} $/t and Ukrainian FOB fell.${n?` ${n} of your cargoes will load late.`:''}${lost?` ${lost} cargo(es) cancelled under force majeure!`:''}`);
    log('ders','Ukrayna malı ucuzdur çünkü alıcı savaş riskini, sigortayı ve gecikmeyi fiyatlar. Ucuz FOB’u net varış maliyetiyle (navlun + savaş primi + gecikmenin finansmanı) karşılaştır; zayıf notlu satıcı mücbir sebebe sığınabilir.','Ukrainian grain is cheap because buyers price in war risk, insurance and delay. Compare the cheap FOB with the full delivered cost (freight + war premium + financing the delay); a weakly rated seller may hide behind force majeure.'); }},
  // 12 · war-risk insurance spike
  {get w(){ return P.access.ODS_open ? 2 : 0; }, f(){ const add=8+rnd()*8; P.shock('W','ODS',add,25);
    log('haber',`Londra’daki Ortak Savaş Komitesi (JWC) Karadeniz’in tamamını en riskli kategoriye aldı. Ukrayna limanları için savaş riski primi ${fmtN(add,0)} $/t yükseldi; bazı armatörler Odesa’ya gitmeyi reddediyor.`,`The Joint War Committee in London moved the whole Black Sea into its top risk category. War-risk cover for Ukrainian ports is up ${fmtN(add,0)} $/t and some owners refuse to call at Odesa.`);
    log('ders','Savaş riski primi gemi değerinin yüzdesi olarak her sefer için ödenir: 25 milyon dolarlık bir gemide %1, 50 bin tonda ≈ 5 $/t eder. Prim %5-15’e çıkınca sefer ekonomik olmaktan çıkar.','War-risk cover is a percentage of hull value per call: 1% on a USD 25m ship is ≈ $5/t on 50,000 t. At 5-15% the voyage stops making sense.'); }},
  // 13 · China flash purchase
  {get w(){ return 3; }, f(){ const j=5+rnd()*5, us=!P.access.CHN_rejects_US && !P.access.CHN_US_extra_tariff; move(j); P.premShock('CHN',6,15); if(us) P.basisShock('PNW',3,10); else { P.basisShock('SAN',2,10); P.basisShock('PAR',2,10); }
    if(us) log('haber',`USDA anlık satış duyurusu: Çin’e 1,1 milyon ton ABD mısırı satıldı. CBOT ${fmtN(j,0)}¢ yükseldi, Çin CFR primi ve PNW bazı güçlendi.`,`USDA flash sale: 1.1 million t of US corn sold to China. CBOT rose ${fmtN(j,0)}¢; the China CFR premium and PNW basis firmed.`);
    else log('haber',`Çin bir haftada 1,1 milyon ton Brezilya mısırı aldı. CBOT ${fmtN(j,0)}¢ yükseldi; Çin CFR primi ve Brezilya bazı güçlendi.`,`China bought 1.1 million t of Brazilian corn in a week. CBOT rose ${fmtN(j,0)}¢; the China CFR premium and Brazilian basis firmed.`);
    log('ders','100 bin ton üstü ihracat satışları ertesi sabah “anlık satış” olarak duyurulur. Çin’in alımları hem CBOT’u hem bazı oynatır; ama Çin ABD malına ek vergi uyguladığı sürece alımın çoğu Brezilya’dan gelir.','Export sales of 100,000 t or more are announced the next morning as “flash sales”. Chinese buying moves both CBOT and basis; but while China taxes US corn extra, most of its buying goes to Brazil.'); }},
  // 14 · China cancellation
  {get w(){ return 2; }, f(){ const j=5+rnd()*5; move(-j); P.premShock('CHN',-7,15);
    log('haber',`Çinli alıcılar Brezilya ve ABD’den aldıkları mısır kargolarının bir kısmını iptal etti (washout). CBOT ${fmtN(j,0)}¢ düştü, Çin CFR primi zayıfladı.`,`Chinese buyers cancelled part of their corn purchases from Brazil and the US (washouts). CBOT fell ${fmtN(j,0)}¢ and the China CFR premium weakened.`);
    log('ders','Çin’in yurt içi fiyatı (Dalian) ithal maldan ucuzlayınca alıcılar kargoları iptal eder ya da ertelemek ister. Tek bir alıcıya yoğunlaşmak bu yüzden risklidir.','When China’s domestic price (Dalian) drops below imported grain, buyers cancel or defer cargoes. That is why concentrating on a single buyer is risky.'); }},
  // 15 · ethanol / RVO policy
  {get w(){ return 2; }, f(){ const up=rnd()<0.55, j=6+rnd()*8; move(up?j:-j);
    log('haber', up?`ABD Çevre Koruma Ajansı (EPA) yenilenebilir yakıt hacimlerini (RVO) beklentinin üstünde açıkladı. Etanol talebi artacak: CBOT ${fmtN(j,0)}¢ yükseldi.`:`EPA rafinerilere geniş muafiyet verdi, yenilenebilir yakıt hacimleri (RVO) düşük kaldı. CBOT mısır ${fmtN(j,0)}¢ geriledi.`,
      up?`The EPA set renewable fuel volumes (RVO) above expectations. Ethanol demand will rise: CBOT is up ${fmtN(j,0)}¢.`:`The EPA granted broad refinery exemptions and renewable fuel volumes (RVO) came in low. CBOT corn fell ${fmtN(j,0)}¢.`);
    log('ders','ABD mısırının yaklaşık %35’i etanole gider (yılda 5,6 milyar bushel). Etanol tesisleri kullandığı mısırın üçte birini DDGS adlı yem olarak geri verir. Yakıt politikası bu yüzden mısır fiyatını doğrudan oynatır.','About 35% of US corn goes into ethanol (5.6 bn bushels a year). Ethanol plants return a third of that tonnage as DDGS feed. Fuel policy therefore moves the corn price directly.'); }},
  // 16 · Mexico demand
  {get w(){ return 2.5; }, f(){ P.premShock('MEX',5+rnd()*3,15); P.basisShock('GLF',2,10);
    log('haber','Meksikalı yem ve nişasta üreticileri alıma çıktı: Veracruz CFR talepleri güçlendi.','Mexican feed and starch makers are buying: CFR bids into Veracruz firmed.');
    log('ders','Meksika dünyanın en büyük mısır ithalatçısıdır (26,7 Mt) ve neredeyse tamamını ABD’den alır. NOLA→Veracruz 800 mil; navlun düşük olduğu için küçük bir prim artışı bile Körfez malına iyi bir netback verir.','Mexico is the world’s largest corn importer (26.7 Mt) and buys almost all of it from the US. NOLA→Veracruz is 800 miles; with freight that low, even a small premium gain gives Gulf grain a good netback.'); }},
  // 17 · Egypt buying
  {get w(){ return 2.5; }, f(){ P.premShock('EGY',5+rnd()*3,12);
    log('haber','Mısırlı kanatlı ve yem üreticileri büyük alım yapıyor. Damietta CFR talebi güçlendi.','Egyptian poultry and feed importers are buying in size. Damietta CFR demand is up.');
    log('ders','Mısır (ülke) eskiden mısırını Ukrayna’dan alırdı; 2026’da Brezilya %60, Arjantin %28 pay aldı. Damietta’da boşaltma yavaştır; demuraj riskini fiyatına kat.','Egypt used to buy its corn from Ukraine; in 2026 Brazil took 60% and Argentina 28%. Discharge at Damietta is slow; price the demurrage risk in.'); }},
  // 18 · Ankara GMO easing
  {get w(){ return P.access.TUR_GMO_open ? 0 : 1.5; }, f(){ const d=20+Math.floor(rnd()*15); P.tempAccess('TUR_GMO_open',true,d); P.premShock('TUR',-4,d);
    log('haber',`Ankara, Karadeniz arzı daralınca GDO’lu mısır ithalatına ${d} günlük geçici izin verdi. ABD, Brezilya ve Arjantin malı da artık Mersin’e satılabilir; Türk primi biraz geriledi.`,`With Black Sea supply tight, Ankara gave a temporary ${d}-day window for GM corn imports. US, Brazilian and Argentine grain can now be sold into Mersin; the Turkish premium eased a little.`);
    log('ders','Pazar erişimi de bir fiyattır: Türkiye’nin GDO kuralı GDO’suz mala 50 $/t’nın üstünde prim yaratmıştı. Kapı açılınca bu prim daralır; ilk satanlar kazanır. İzin süreli; malın süre bitmeden boşaltılmalı.','Market access has a price: Türkiye’s GMO rule gave non-GMO grain a premium of more than $50/t. When the door opens that premium narrows and the first sellers win. The window is temporary; your cargo must be sold before it closes.'); }},
  // 19 · freight spike
  {get w(){ return 3; }, f(){ const m=1.12+rnd()*0.1; P.freightShock(m,15);
    log('haber',`Kuru yük navlunları yükseliyor: Panamax arzı sıkışık, Baltık Kuru Yük Endeksi sıçradı. Navlun endeksi %${fmtN((m-1)*100,0)} arttı.`,`Dry bulk freight is rising on tight Panamax supply and the Baltic Dry Index jumped. The freight index is up ${fmtN((m-1)*100,0)}%.`);
    log('ders','Navlunu satış anında bağlarsın. Uzun rotalar (Brezilya→Çin, Körfez→Asya) navlun artışından en çok etkilenir; kısa rotalar (Körfez→Meksika) neredeyse hiç.','You lock freight when you sell. Long routes (Brazil→China, Gulf→Asia) suffer most from a freight rally; short ones (Gulf→Mexico) hardly at all.'); }},
  // 20 · aflatoxin / quality claim
  {get w(){ return 2; }, f(){
    const c=S.cargos.find(x=>x.state==='yolda' && x.sale && x.sale.qt==='boşaltma' && !x.sale.claim && x.o!=='GLF' && x.o!=='PNW');
    if(c){ const disc=4+Math.round(rnd()*4); c.sale.claim=disc; S.st.claims+=disc*c.qty;
      tl(c,'kalite',-disc*c.qty,`Aflatoksin talebi: ${disc} $/t indirim.`,`Aflatoxin claim: ${disc} $/t discount.`);
      log('uyari',`${nm(c.sale.d,'tr')} alıcısının laboratuvarı yoldaki ${nm(c.o,'tr')} kargonda sınırın üstünde aflatoksin buldu. Kalite boşaltmada kesin olduğu için ${disc} $/t indirim (${fmtM(disc*c.qty)}) kesilecek.`,`The ${nm(c.sale.d,'en')} buyer’s lab found aflatoxin above the limit in your ${nm(c.o,'en')} cargo at sea. Quality is final at discharge, so a ${disc} $/t discount (${fmtM(disc*c.qty)}) will be deducted.`); }
    else { P.premShock('ESP',-3,10);
      log('haber','AB, Güney Amerika mısırında aflatoksin kontrollerini sıkılaştırdı. İspanyol alıcılar primlerini düşürdü.','The EU tightened aflatoxin checks on South American corn. Spanish buyers lowered their premiums.'); }
    log('ders','Aflatoksin, sıcak ve nemli koşullarda küflenen mısırda oluşan bir toksindir. AB sınırı çok düşüktür (≈5 µg/kg B1). Kaliteyi “yüklemede kesin” satarsan bu risk alıcıya geçer; “boşaltmada kesin” birkaç dolar daha iyi fiyat getirir ama riski sana bırakır.','Aflatoxin is a toxin from mould on corn stored warm and wet. The EU limit is very low (≈5 µg/kg B1). Selling quality final at loading passes that risk to the buyer; final at discharge earns a few dollars more but leaves it with you.'); }},
  // 21 · Gulf hurricane
  {get w(){ return inM(7,8,9) ? 2.5 : 0; }, f(){ const n=delayLoad('GLF',2,4,'Kasırga nedeniyle Mississippi ağzı kapandı.','Hurricane closed the Mississippi mouth.'); P.basisShock('GLF',4,8);
    log('haber',`Meksika Körfezi’nde kasırga: Mississippi ağzı ve NOLA elevatörleri birkaç gün kapalı. Körfez FOB bazı güçlendi.${n?` ${n} kargonun yüklemesi gecikiyor.`:''}`,`Hurricane in the Gulf of Mexico: the Mississippi mouth and NOLA elevators are shut for a few days. Gulf FOB basis firmed.${n?` ${n} of your cargoes will load late.`:''}`);
    log('ders','ABD Körfezi ihracatının yarısından fazlasını taşır; kasırga ve nehir seviyesi (mavna navlunu) Körfez bazını oynatan iki ana lojistik risktir.','The US Gulf ships more than half of US exports; hurricanes and the river level (barge freight) are the two big logistics drivers of Gulf basis.'); }},
  // 22 · Brazil port line-ups (soy priority)
  {get w(){ return inM(1,2,3,4,5) ? 2.5 : 0.5; }, f(){ const n=delayLoad('SAN',3,7,'Santos’ta soya önceliği, uzun gemi kuyruğu.','Soy priority and a long line-up at Santos.')+delayLoad('PAR',3,7,'Paranaguá’da yağmur ve soya kuyruğu.','Rain and the soy line-up at Paranaguá.');
    log('haber',`Brezilya limanlarında soya sezonu: Santos ve Paranaguá’da gemi kuyrukları 2-3 haftaya uzadı.${n?` ${n} kargonun yüklemesi gecikiyor.`:''}`,`Soybean season in Brazilian ports: line-ups at Santos and Paranaguá stretch to 2-3 weeks.${n?` ${n} of your cargoes will load late.`:''}`);
    log('ders','Brezilya limanları Şubat-Haziran’da soyaya öncelik verir; mısır asıl Temmuz-Ocak arasında yüklenir. Paranaguá’da yağmur yağarken yükleme yapılmaz. Brezilya malı alırken yükleme penceresine pay bırak.','Brazilian ports give soybeans priority from February to June; corn mostly loads July-January. Paranaguá cannot load in rain. Leave slack in the loading window when you buy Brazilian grain.'); }}
];

// ===================== DEFAULT SCENARIO (corn-scenarios.js replaces P.SCN) =====================
const SCN = [
  {id:'serbest', ad:LL('Serbest oyun','Free play'), start:'2026-12-07', setup(){
    return {days:60, brief:LL('Aralık 2026 piyasası: CBOT mısır 450¢ civarında, Panama’da kuyruk var, Karadeniz’de savaş riski yüksek, Çin ABD mısırına ek vergi uyguluyor, Türkiye yalnızca GDO’suz mal alıyor. Altı menşe ve yedi alıcı arasında kârlı rotaları bul, CBOT’ta hedge et, limitleri çiğneme.',
        'The December 2026 market: CBOT corn around 450¢, queues at Panama, high war risk in the Black Sea, an extra Chinese duty on US corn, and Türkiye buying non-GMO grain only. Find the profitable routes between six origins and seven buyers, hedge on CBOT and stay within limits.'),
      goals:[{k:'cargos',n:3,x:LL('3 kargoyu tamamla','Complete 3 cargoes')},{k:'noBreach',hold:1,x:LL('Hiç limit ihlali yapma','No limit breaches')},{k:'eq',v:20.4e6,x:LL('Özkaynağı en az 20,4 M$ yap','Get equity to at least USD 20.4m')}]}; }}
];
// minimal guide (corn-lessons.js replaces TUT / LESSONS / LESSON_META)
const TUT = [
  {sel:'#tOffers', t:()=>L('1 · Mısır al','1 · Buy a corn cargo'), m:()=> physLong()>0 ? L('Elinde satılmamış mısır var; bu adım tamam.','You already hold unsold corn; this step is done.') : L('FOB tekliflerinden birini “Al” ile satın al. Baz sütunu teklifin CBOT’a göre farkıdır (sent/bushel, altında $/t).','Buy one of the FOB offers with “Buy”. The Basis column is the offer against CBOT (cents per bushel, $/t underneath).'),
    why:()=>L('Mısır tüccarı CBOT’a göre bazı alır ve satar.','A corn trader buys and sells basis against CBOT.'), done:()=>physLong()>0},
  {sel:'#tEUR', t:()=>L('2 · CBOT’ta hedge et','2 · Hedge on CBOT'), m:()=>{ const n=nop(); return L(`Satılmamış ${fmtN(physLong())} ton mısırın var. 1 CBOT lotu 5.000 bushel ≈ 127 t. Lot kutusuna ${Math.max(0,anchorLots(n))} yazdım; vadesi iki haftadan uzak bir ayda “Sat”a bas.`,`You hold ${fmtN(physLong())} t of unsold corn. One CBOT lot is 5,000 bushels ≈ 127 t. I’ve put ${Math.max(0,anchorLots(n))} in the lot box; press “Sell” in a month more than two weeks out.`); },
    why:()=>L('CBOT dolar bazlıdır: mısırı CBOT ile hedge edince kur riski doğmaz.','CBOT is in dollars: hedging corn on CBOT creates no FX risk.'),
    prep:()=>{ $('#lotEUR').value=Math.max(1,anchorLots(nop())); renderFutures(); }, done:()=>physLong()>0 && Math.abs(nop())<=0.15*physLong(), next:true, last:true}
];
const LESSON_META = { temel:{t:LL('Mısır: ilk işlem','Corn: first trade'), d:LL('Mısır al ve CBOT’ta hedge et.','Buy corn and hedge it on CBOT.')} };
const LESSONS = { temel:TUT };

// ===================== GLOSSARY [tr, en, defTr, defEn] =====================
const GLOSS = [
  ['CBOT mısır (ZC)','CBOT corn (ZC)','Chicago’da işlem gören mısır vadelisi; sent/bushel. 1 lot = 5.000 bushel ≈ 127 t. Aylar: Mart, Mayıs, Temmuz, Eylül, Aralık. Fiziki mısırın dünya referansı.','Corn futures traded in Chicago, in cents per bushel. 1 lot = 5,000 bushels ≈ 127 t. Months: March, May, July, September, December. The world reference for physical corn.'],
  ['Bushel (mısır)','Bushel (corn)','Hacim kökenli ABD ölçüsü; mısırda 56 libre. 1 ton = 39,3679 bushel. $/t = sent/bushel × 0,393679; sent/bushel = $/t × 2,54.','A US measure; for corn 56 lb. 1 t = 39.3679 bu. $/t = ¢/bu × 0.393679; ¢/bu = $/t × 2.54.'],
  ['Euronext mısır (EMA)','Euronext corn (EMA)','Paris’te €/t ile işlem gören mısır vadelisi; 1 lot = 50 t, aylar Mart, Haziran, Ağustos, Kasım. Dolar bazlı mal için kur riski yaratır.','Corn futures in Paris in €/t; 50 t per lot, months March, June, August, November. Creates FX risk against dollar-priced grain.'],
  ['Baz','Basis','Fiziki (FOB ya da CFR) fiyat eksi vadeli fiyat. Mısırda sent/bushel ile konuşulur: “Körfez Mart üstü +90”.','Physical (FOB or CFR) price minus futures. Corn traders quote it in cents per bushel: “Gulf +90 over March”.'],
  ['FOB primi','FOB premium','İhraç limanında gemiye yüklenmiş malın CBOT’a göre bazı.','The basis for grain loaded on a vessel at the export port.'],
  ['CFR / CIF','CFR / CIF','Navlun dahil (CIF’te sigorta da dahil) varış limanı fiyatı.','Cost and freight (plus insurance for CIF) to the destination port.'],
  ['Netback','Netback','Varış fiyatından navlun ve masraflar düşülerek menşeye geri hesaplanan fiyat. Hangi alıcının en iyi olduğunu netback söyler.','The destination price minus freight and costs, worked back to origin. Netback tells you which buyer is really best.'],
  ['Taşıma farkı (kontango)','Carry / contango','İleri vadenin yakın vadeden pahalı olması; depolamanın bedelini öder. Hasatta açılır.','Deferred futures above the nearby; it pays for storage. It widens at harvest.'],
  ['Ters piyasa','Inverse / backwardation','Yakın vadenin ileri vadeden pahalı olması; piyasa malı hemen istiyor.','Nearby above deferred: the market wants grain now.'],
  ['Eski ürün / yeni ürün','Old crop / new crop','Temmuz (eski ürün) ile Aralık (yeni ürün) vadeleri arasındaki fark.','The July (old crop) versus December (new crop) futures spread.'],
  ['2 No. sarı mısır (YC)','No.2 yellow corn (YC)','CBOT’un esas aldığı ABD standardı: en az 54 lb/bu hektolitre, en çok %3 kırık-yabancı madde.','The US grade CBOT delivers against: test weight at least 54 lb/bu, at most 3% broken corn and foreign material.'],
  ['Hektolitre ağırlığı','Test weight','Bushel başına ağırlık; 2 No. için en az 54 libre. Tane doluluğunu gösterir.','Weight per bushel; at least 54 lb for No.2. It shows how well the kernels filled.'],
  ['Kırık tane ve yabancı madde','BCFM','Broken corn and foreign material: kırık tane, toz ve yabancı madde oranı.','Broken corn and foreign material.'],
  ['Nem','Moisture','Tanedeki su oranı; kontratlarda genelde en çok %14-15. Yüksek nem küf ve aflatoksin riski demektir.','Water content; contracts usually allow 14-15% at most. High moisture means mould and aflatoxin risk.'],
  ['Aflatoksin','Aflatoxin','Küf (Aspergillus) kaynaklı toksin. ABD sınırı 20 ppb, AB sınırı B1 için ≈5 µg/kg. Brezilya malında risk daha yüksektir.','A mould toxin (Aspergillus). US limit 20 ppb, EU limit ≈5 µg/kg for B1. The risk is higher on Brazilian grain.'],
  ['DDGS','DDGS','Kurutulmuş damıtık tahıl: etanol üretiminin yan ürünü olan protein yemi. Etanole giren mısırın üçte biri DDGS olarak döner.','Distillers dried grains with solubles: the protein feed left after ethanol. A third of ethanol corn comes back as DDGS.'],
  ['Etanol','Ethanol','ABD mısırının %35’i etanole gider. Yakıt politikası (RFS/RVO) mısır talebini doğrudan değiştirir.','35% of US corn goes into ethanol. Fuel policy (RFS/RVO) shifts corn demand directly.'],
  ['Glikoz şurubu (NBŞ)','HFCS','Yüksek fruktozlu mısır şurubu; nişasta sanayisinin ürünü.','High-fructose corn syrup, made by the starch industry.'],
  ['Safrinha','Safrinha','Brezilya’nın soyadan sonra ekilen ikinci mısır ürünü; üretimin %75-80’i. Haziran-Eylül hasat, Temmuz-Ocak ihracat.','Brazil’s second corn crop, planted after soybeans; 75-80% of output. Harvested June-September, exported July-January.'],
  ['Birinci ürün (verão)','First crop (verão)','Brezilya’nın güneyinde yazın ekilen birinci mısır ürünü; çoğu iç piyasaya gider.','Brazil’s summer corn crop in the south; mostly used at home.'],
  ['NOLA','NOLA','New Orleans ve Mississippi üzerindeki ABD Körfezi ihracat elevatörleri. Mal mavnayla nehirden gelir.','The US Gulf export elevators on the Mississippi around New Orleans. Grain arrives by barge.'],
  ['PNW','PNW','Kuzeybatı Pasifik (Columbia Nehri, Puget Sound) ihracat elevatörleri. Asya’ya Körfez’den çok daha yakın.','Pacific Northwest export elevators (Columbia River, Puget Sound). Much closer to Asia than the Gulf.'],
  ['Up-River','Up-River','Rosario çevresindeki Paraná Nehri terminalleri. Kanal 34 fit; Panamax tam yüklenemez.','The Paraná River terminals around Rosario. The channel is 34 ft, so a Panamax cannot load full.'],
  ['Tamamlama yüklemesi (top-off)','Top-off','Sığ limanda eksik yüklenen geminin daha derin bir limanda (Bahía Blanca, Quequén) tamamlanması.','Finishing a ship’s load at a deeper second port (Bahía Blanca, Quequén) after a shallow first port.'],
  ['İhracat vergisi (retenciones)','Export tax (retenciones)','Arjantin’in tahıl ihracat vergisi; mısırda 2026’da %8,5. FOB fiyattan kesilir, çiftçinin fiyatını düşürür.','Argentina’s grain export tax; 8.5% on corn in 2026. Taken out of the FOB price, it lowers the farmer’s price.'],
  ['GDO onayı (eşzamansız)','GMO approval (asynchronous)','Her ithalatçı ülke GDO çeşitlerini ayrı ve farklı zamanlarda onaylar. Onaysız çeşit içeren kargo reddedilebilir (Çin 2013-14, MIR162).','Each importing country approves GM events separately and at different times. A cargo with an unapproved event can be rejected (China 2013-14, MIR162).'],
  ['Bitki sağlık sertifikası','Phytosanitary certificate','İthalatçının istediği, malın zararlı ve hastalıktan ari olduğunu gösteren resmi belge.','The official plant-health certificate the importer requires.'],
  ['Panamax / Kamsarmax','Panamax / Kamsarmax','60-75 bin tonluk dökme yük gemileri. Kamsarmax 229 m’dir. Mısır ticaretinin ana gemisi.','60-75 kt bulk carriers; the Kamsarmax is 229 m long. The workhorse of the corn trade.'],
  ['Supramax / Handysize','Supramax / Handysize','50-60 bin ton / 25-40 bin ton, vinçli gemiler. Sığ ve küçük limanlara, savaş bölgelerine bunlar gider.','50-60 kt / 25-40 kt geared ships. They serve shallow and small ports, and war zones.'],
  ['Sürastarya (demuraj)','Demurrage / despatch','İzin verilen yükleme-boşaltma süresi aşılırsa ödenen ceza; erken biterse alınan prim (despatch).','The penalty for exceeding laytime; finishing early earns despatch.'],
  ['Yükleme-boşaltma süresi','Laytime','Kontratta yükleme ya da boşaltma için izin verilen süre.','The time the contract allows for loading or discharge.'],
  ['Savaş riski primi','War-risk premium','Savaş bölgesine giden gemi için ek sigorta; sefer başına gemi değerinin yüzdesi. Karadeniz’de 2026’da %1’den %15’e çıktı.','Extra insurance for a ship calling in a war zone, a percentage of hull value per call. In the Black Sea it went from 1% to 15% in 2026.'],
  ['JWC riskli bölge listesi','JWC listed area','Londra sigorta piyasasının Ortak Savaş Komitesi’nin yüksek riskli bölge listesi; listedeki limana giden gemi savaş primi öder.','The London market Joint War Committee’s list of high-risk areas; a ship calling there pays war-risk premium.'],
  ['Panama Kanalı','Panama Canal','ABD Körfezi’nden Asya’ya en kısa yol. Kuraklıkta (2023-24, 2026) draft ve geçiş sayısı düşer, kuyruk ve maliyet artar.','The US Gulf’s shortest road to Asia. In drought (2023-24, 2026) draft and transits are cut, and queues and costs rise.'],
  ['WASDE','WASDE','USDA’nın aylık dünya arz-talep raporu (her ay 9-12’si). Mısırda yılın en önemli fiyat olayları.','USDA’s monthly world supply and demand report (around the 9th-12th). The biggest scheduled price events in corn.'],
  ['Ürün gelişim raporu','Crop Progress / G/E','USDA’nın Nisan-Kasım arası her pazartesi yayımladığı ekim, gelişim ve “iyi/mükemmel” oranı raporu.','USDA’s weekly Monday report (April-November) on planting, development and the good/excellent rating.'],
  ['İhracat denetimleri / satışları','Export inspections / sales','USDA’nın haftalık sevkiyat (pazartesi) ve satış (perşembe) verileri.','USDA’s weekly shipped (Monday) and sold (Thursday) data.'],
  ['Anlık satış duyurusu','Flash sale','100 bin ton ve üstü ihracat satışının USDA tarafından ertesi sabah duyurulması.','USDA’s next-morning announcement of an export sale of 100,000 t or more.'],
  ['Stok/kullanım oranı','Stocks-to-use','Dönem sonu stok bölü toplam kullanım. Mısır fiyatının ana belirleyicisi; ABD 2026/27 için %10,8.','Ending stocks divided by total use; the main corn price driver. US 2026/27: 10.8%.'],
  ['Tarife kontenjanı','TRQ','Belirli miktara düşük vergi (Çin mısırda 7,2 Mt %1), fazlasına yüksek vergi (%65) uygulanan kota.','A quota with a low duty up to a set volume (China corn 7.2 Mt at 1%) and a high one above it (65%).'],
  ['İhale','Tender','Kamu ya da büyük alıcının açık alım daveti (Kore’de KFA, NOFI; Türkiye’de TMO).','A public purchase invitation by a state or big buyer (KFA, NOFI in Korea; TMO in Türkiye).'],
  ['Limit yukarı/aşağı','Limit up/down','Günlük azami fiyat hareketi; CBOT mısırda 30¢ (genişlerse 45¢).','The maximum daily price move; 30¢ for CBOT corn (45¢ when expanded).'],
  ['Zımni oynaklık','Implied volatility','Opsiyon fiyatının içindeki beklenen oynaklık. Mısırda Haziran sonu-Temmuz başında zirve yapar.','The volatility priced into options. In corn it peaks from late June to early July.'],
  ['Hava piyasası','Weather market','Haziran-Temmuz’da ABD hava tahminleriyle oynayan, sert yükselip sert düşebilen piyasa.','The June-July market that trades the US weather forecast and can rally and drop hard.'],
  ['Hasat baskısı','Harvest pressure','Eylül-Kasım’da ABD hasadıyla arzın artması; yakın vade ve baz zayıflar, carry açılır.','The flood of supply during the US harvest (September-November): the nearby and basis weaken and the carry widens.'],
  ['GDO’suz mısır','Non-GMO corn','Genetiği değiştirilmemiş mısır (Ukrayna, Romanya, Bulgaristan). Türkiye fiilen yalnızca bunu ithal eder; bu yüzden primlidir.','Corn that is not genetically modified (Ukraine, Romania, Bulgaria). Türkiye in practice imports only this, so it trades at a premium.']
];

// ===================== HEDGE LAB (anchor units: ¢/bu) =====================
const LAB_SC = {
  up:{n:LL('ABD kuraklığı: tozlaşmada sert yükseliş','US drought at pollination: sharp rally'), path:(d,r)=> d<3?r(2): d===3?30+r(4): d<9?7+r(4): r(3), vol:d=>d>=3?0.09*Math.exp(-(d-3)/10):0},
  down:{n:LL('Rekor WASDE: sert düşüş','Record WASDE: sharp fall'), path:(d,r)=> d<3?r(2): d===3?-30+r(4): d<9?-7+r(4): r(3), vol:d=>d>=3?0.05*Math.exp(-(d-3)/10):0},
  wx:{n:LL('Hava piyasası: yükseliş, sonra yağmur','Weather market: rally, then rain'), path:(d,r)=> d<=8?6+r(3): d<=14?-9+r(3): r(3), vol:d=>0.07*Math.exp(-Math.abs(d-8)/6)},
  harvest:{n:LL('Hasat baskısı: yavaş düşüş','Harvest pressure: slow grind lower'), path:(d,r)=> -2.2+r(2.5), vol:d=>-0.01},
  flat:{n:LL('Sakin, yatay piyasa','Quiet, sideways market'), path:(d,r)=>r(2.8), vol:d=>-0.02},
  rnd:{n:LL('Rastgele (her seferinde farklı)','Random (different every time)'), path:(d,r,j)=> r(6.5)+(d===j.d?j.s:0), vol:d=>0.02}
};

// ===================== HOW TO PLAY =====================
function helpHTML(){ return L(`<h3>Nasıl oynanır · mısır</h3>
<p><b>Ne yapıyorsun?</b> İsviçre’de bir tahıl ticaret evinin mısır masasındasın. Mısırı ihraç limanında <b>FOB</b> alırsın, gemiyle taşır ve varış limanında <b>CFR</b> satarsın. Kârın, satış fiyatı ile alış fiyatı + navlun arasındaki farktır. Kasa, banka hattı ve takvim buğday masasıyla ortaktır.</p>
<p><b>Fiyat nasıl okunur?</b> Mısırın dünya referansı Chicago’daki <b>CBOT</b> vadelisidir; fiyat sent/bushel (¢/bu) ile verilir. 1 ton = 39,37 bushel, yani <b>450¢ = 177 $/t</b>. Fiziki mal CBOT’a göre <b>baz</b> ile konuşulur: “Körfez +90” CBOT’un 90¢/bu (≈35 $/t) üstü demektir. Masada baz önce ¢/bu, altında $/t gösterilir.</p>
<p><b>Bir işlem, adım adım</b></p>
<ol>
<li><b>Al:</b> FOB tekliflerinden birini seç. Menşeler: ABD Körfezi (NOLA), ABD PNW, Santos, Paranaguá, Rosario, Odesa.</li>
<li><b>Hedge et:</b> malı aldığın an fiyat riskin var. Aynı tonaj kadar CBOT sat (1 lot = 5.000 bu ≈ 127 t). CBOT dolar bazlıdır, kur riski doğmaz.</li>
<li><b>Sat:</b> CFR taleplerinden birine sat. Navlun ekranında rotanın maliyetine bak; <b>netback = CFR − navlun</b> alış fiyatından yüksek olmalı.</li>
<li><b>Hedge’i kapat:</b> mal satılınca CBOT short’unu geri al.</li>
<li><b>Gemiyi izle:</b> yükleme, yolculuk, boşaltma, tahsilat. Gecikme ve demuraj marjı yer.</li>
</ol>
<p><b>Mısıra özgü kurallar</b></p>
<ul>
<li><b>Mevsimler:</b> ABD hasadı Eylül-Kasım (Körfez bazı zayıflar), Brezilya safrinha’sı Temmuz-Ocak ihraç edilir, Arjantin Nisan-Ağustos ucuzdur, Ukrayna Ekim-Şubat. Haziran-Temmuz “hava piyasası”dır; oynaklık zirvededir.</li>
<li><b>Rotalar:</b> Körfez’den Asya’ya yol Panama’dan geçer (kuyruk ve ek maliyet); PNW Asya’ya çok daha yakındır. Brezilya ve Arjantin Asya’ya Ümit Burnu’ndan gider. Rosario’da nehir sığdır: büyük gemi tamamlama yüklemesi yapar.</li>
<li><b>Pazar erişimi:</b> Türkiye yalnızca GDO’suz mısır alır (Odesa); ABD/Brezilya/Arjantin malı Mersin’e satılamaz. Çin ABD mısırına ek %10 vergi uygular; ABD malını Çin’e satamazsın. Masada bu talepleri görürsün ama satış denediğinde nedenini söyler.</li>
<li><b>Odesa:</b> ucuzdur ama savaş riski primi navluna eklenir, yükleme gecikebilir, zayıf satıcı mücbir sebep ilan edebilir. Yalnızca Handysize yüklenir.</li>
<li><b>Euronext mısır</b> (€/t, 50 t) ikinci borsadır; kur riski taşır.</li>
</ul>
<p>Turuncu çizgili notlar derstir. Takıldığında “İpucu”ya, terimler için “Sözlük”e bak.</p>
<div class="mfoot"><button class="primary" data-close>Masaya geç</button></div>`,
`<h3>How to play · corn</h3>
<p><b>What are you doing?</b> You run the corn desk of a Swiss grain trading house. You buy corn <b>FOB</b> at an export port, ship it and sell it <b>CFR</b> at the destination. Your profit is the sale price minus the purchase price and freight. Cash, the bank line and the calendar are shared with the wheat desk.</p>
<p><b>Reading the price.</b> Corn’s world reference is the <b>CBOT</b> futures market in Chicago, quoted in cents per bushel (¢/bu). 1 t = 39.37 bushels, so <b>450¢ = $177/t</b>. Physical corn trades as <b>basis</b> against CBOT: “Gulf +90” means 90¢/bu (≈$35/t) over CBOT. The desk shows basis in ¢/bu with $/t underneath.</p>
<p><b>One trade, step by step</b></p>
<ol>
<li><b>Buy:</b> pick a FOB offer. Origins: US Gulf (NOLA), US PNW, Santos, Paranaguá, Rosario, Odesa.</li>
<li><b>Hedge:</b> the moment you own grain you carry price risk. Sell the same tonnage on CBOT (1 lot = 5,000 bu ≈ 127 t). CBOT is in dollars, so no FX risk.</li>
<li><b>Sell:</b> pick a CFR bid. Check the route on the freight screen: <b>netback = CFR − freight</b> must beat your purchase price.</li>
<li><b>Lift the hedge:</b> once the grain is sold, buy back the CBOT short.</li>
<li><b>Follow the ship:</b> loading, voyage, discharge, payment. Delays and demurrage eat the margin.</li>
</ol>
<p><b>Corn-specific rules</b></p>
<ul>
<li><b>Seasons:</b> US harvest is September-November (Gulf basis softens), Brazil’s safrinha ships July-January, Argentina is cheapest April-August, Ukraine October-February. June-July is the “weather market”, with volatility at its peak.</li>
<li><b>Routes:</b> Gulf to Asia goes through Panama (queues and extra cost); the PNW is much closer to Asia. Brazil and Argentina reach Asia round the Cape of Good Hope. The river at Rosario is shallow, so bigger ships top off elsewhere.</li>
<li><b>Market access:</b> Türkiye buys non-GMO corn only (Odesa); US, Brazilian and Argentine grain can’t be sold into Mersin. China charges an extra 10% duty on US corn, so you can’t sell US grain to China. You will still see those bids; when you try to sell, the desk tells you why.</li>
<li><b>Odesa</b> is cheap, but war-risk insurance is added to freight, loading can slip and a weak seller may declare force majeure. Handysize only.</li>
<li><b>Euronext corn</b> (€/t, 50 t) is the second exchange; it carries FX risk.</li>
</ul>
<p>Amber-striped notes are lessons. Stuck? Press “Hint”; for terms, open the “Glossary”.</p>
<div class="mfoot"><button class="primary" data-close>Go to the desk</button></div>`); }

// ===================== MAP (placeholder; corn-map.js replaces P.MAP) =====================
const MAP = {
  proj:{lon0:-128, lon1:146, latTop:60, latBot:-50},
  nodes:{ GLF:[-89.4,28.9], PNW:[-122.85,46.0], SAN:[-46.3,-23.96], PAR:[-48.52,-25.5], ROS:[-60.64,-32.95], ODS:[30.74,46.49],
    CHN:[113.65,22.75], JPN:[140.7,35.9], KOR:[126.58,35.98], MEX:[-96.13,19.2], ESP:[1.23,41.1], EGY:[31.76,31.47], TUR:[34.63,36.79],
    GULF:[-87.0,25.0], YUC:[-85.5,21.5], CARIB:[-80.0,14.0], COL:[-79.9,9.4], BAL:[-79.57,8.9], PACE:[-100.0,12.0], PACN:[-126.0,40.0],
    FLS:[-80.5,23.9], ATL:[-50.0,31.0], AZO:[-28.0,36.5], GIB:[-5.6,35.95], MEDW:[5.0,37.7], SIC:[12.0,36.8], MEDE:[31.5,34.0], PS:[32.4,31.6],
    SUEZS:[32.58,29.88], REDS:[39.6,18.0], BAB:[43.35,12.55], ARAB:[62.0,12.0], SRI:[81.0,5.0], SING:[104.2,1.2], SCS:[112.0,12.0], LUZ:[121.0,21.0],
    ECS:[125.0,30.0], JPNS:[134.0,31.5], AEG:[25.5,37.5], DARD:[26.4,40.2], BOS:[29.07,41.12], BLK:[30.5,43.5],
    RPX:[-54.0,-36.0], SANX:[-40.0,-28.0], NEBR:[-34.0,-6.0], SATLX:[-10.0,-38.0], CAPE:[18.5,-36.0], IOC:[80.0,-20.0], SUNDA:[105.6,-5.95] },
  edges:'GLF-GULF GULF-MEX GULF-YUC YUC-CARIB CARIB-COL COL-BAL BAL-PACE PACE-PACN PACN-PNW GULF-FLS FLS-ATL ATL-AZO AZO-GIB GIB-ESP GIB-MEDW MEDW-SIC SIC-MEDE MEDE-EGY MEDE-TUR SIC-AEG AEG-DARD DARD-BOS BOS-BLK BLK-ODS AEG-MEDE MEDE-PS PS-SUEZS SUEZS-REDS REDS-BAB BAB-ARAB ARAB-SRI SRI-SING SING-SCS SCS-CHN SCS-LUZ LUZ-ECS ECS-KOR LUZ-JPNS JPNS-JPN ROS-RPX RPX-SANX PAR-SANX SAN-SANX SANX-NEBR NEBR-ATL NEBR-CARIB SANX-SATLX SATLX-CAPE CAPE-IOC IOC-SUNDA SUNDA-SCS',
  canal:['PS','SUEZS'],
  choke:[
    {id:'PAN', ad:LL('Panama Kanalı','Panama Canal'), at:[-79.7,9.1], info:LL('ABD Körfezi’nden Asya’ya en kısa yol; kuraklıkta draft ve geçiş sayısı düşer.','The US Gulf’s shortest road to Asia; in drought draft and transits are cut.')},
    {id:'SUEZ', ad:LL('Süveyş Kanalı','Suez Canal'), at:[32.5,30.6], info:LL('Karadeniz’den Asya’ya yol; Kızıldeniz’de savaş riski.','The Black Sea’s road to Asia; war risk in the Red Sea.')},
    {id:'BOS', ad:LL('Boğazlar','Turkish Straits'), at:[29.07,41.12], info:LL('Karadeniz çıkışı; sis ve denetim gecikmeleri.','The Black Sea exit; fog and inspection delays.'), straits:true},
    {id:'CAPE', ad:LL('Ümit Burnu','Cape of Good Hope'), at:[18.6,-34.9], info:LL('Güney Amerika’dan Asya’ya rota.','The route from South America to Asia.')}
  ],
  via:[{n:LL('Süveyş','Suez'), all:['SUEZS','PS']},{n:LL('Ümit Burnu','Cape of Good Hope'), all:['CAPE']},{n:LL('Panama','Panama'), all:['BAL']},{n:LL('Malakka','Malacca'), all:['SING']}],
  views:{ dunya:{n:LL('Dünya','World'), world:true}, amerika:{n:LL('Amerika','Americas'), box:[-128,50,-30,-45]} },
  defaultView:'dunya'
};

// ===================== PRODUCT DEFINITION =====================
const DYN = {vol:0.22, mr:0.6, carryMean:3.5, carrySd:0.3, carryMax:12, cbCarryMean:-0.5, cbCarrySd:0.08, cbMean:70, cbSd:1.2};
Object.defineProperty(DYN,'mean',{get(){ const c=(typeof R!=='undefined' && R && R.prods && R.prods.corn && R.prods.corn.cs); return c && c.mean!=null ? c.mean : 450; }, enumerable:true});
Object.assign(P, {
  id:'corn', order:1, realScn:true,
  name:LL('Mısır','Corn'), noun:{tr:'mısır', en:'corn', trAcc:'mısırı'},
  BU, ORIG, DEST, DIST,
  INST:{
    // CBOT corn: initial margin $1,250 (research §1, game value); ¼¢ tick = $12.50/lot
    ZC:{ad:'CBOT', adTe:'CBOT’ta', months:[2,4,6,8,11], expDay:14, lotT:5000/BU, im:1250, half:0.25, ccy:'USD', pv:50, unit:'¢/bu', unitLong:LL('sent/bushel','c/bu'), bu:BU, kStep:10},
    // Euronext corn: €/t, 50 t, last trading day the 5th of the month; margin ~€900-1,500
    EMA:{ad:'Euronext', adTe:'Euronext’te', months:[2,5,7,10], expDay:5, lotT:50, im:1000, half:0.25, ccy:'EUR', pv:50, unit:'€/t', unitLong:LL('€/t','€/t'), kStep:5}
  },
  anchor:'ZC', second:'EMA',
  price(inst, m, X, FX){ if(inst==='ZC') return X + S.carry*m; return (X*BU/100 + S.cb + S.cbCarry*m) / FX; },
  refUSD(X, FX){ return X*BU/100; },
  REF_USD:177,
  // vol 22% × seasonVol: ~19% Oct-Dec, ~21% Jan-Mar, ~24% Apr-May, ~31-33% Jun-Jul (research §1)
  DYN,
  init:{X:449, carry:4, cb:70, cbCarry:-0.5, fIdx:1.1, histSd:6},
  initLevels, b0,
  seasonVol(m){ return [0.95,0.95,1.0,1.05,1.1,1.4,1.5,1.12,1.02,0.88,0.85,0.85][m]; },
  // physical corn is dollar-priced; EUR exposure comes only from Euronext corn futures (notional in €)
  fxExpo(){ let e=0; for(const id in S.fut) if(INST_ccy(id)==='EUR') e+=S.fut[id].lots*lotT(id)*price(id); return e; },
  pxScale:2.5,
  cargoSizes:[30000,45000,55000,66000], canalFee:0, LIMIT_NOP:60000, LIMIT_GROSS:250000,
  freightAdj, voyageExtra, viaLabel, canSell, basisFmt, onDay, goalState,
  EVENTS, SCN, TUT, LESSONS, LESSON_META, GLOSS, LAB_SC, helpHTML, MAP,
  I18N:{
    dFut:['CBOT mısır vadeli','CBOT corn futures'],
    hEur:['CBOT mısır · sent/bushel','CBOT corn · cents/bushel'],
    sEur:['1 lot = 5.000 bushel ≈ 127 t · 450¢ = 177 $/t','1 lot = 5,000 bushel ≈ 127 t · 450¢ = $177/t'],
    hCbt:['Euronext mısır · €/t','Euronext corn · €/t'],
    sCbt:['1 lot = 50 t · kur riski','1 lot = 50 t · FX risk'],
    hOpt:['CBOT mısır opsiyon zinciri · prim sent/bushel','CBOT corn option chain · premium c/bu'],
    pOpt:['Delta: vadeli 1 sent/bushel oynadığında primin ne kadar oynadığı. Renkli satır piyasaya en yakın (ATM) kullanım fiyatı. Mısır opsiyonları Haziran-Temmuz’da en pahalıdır.','Delta: how much the premium moves for a 1 c/bu futures move. The highlighted row is the strike nearest the market (ATM). Corn options are most expensive in June-July.']
  },
  TXT:{
    qualShort:LL('nem ve aflatoksin yüksek','high moisture and aflatoxin'),
    qualLong:LL('nemi ve aflatoksini sınırın üstünde ölçtü','found moisture and aflatoxin above the limits'),
    fwdLesson:LL('Avro sattın: kur düşerse forward’dan kazanırsın. Mısırda avro riski yalnızca Euronext mısır pozisyonlarından gelir.','You sold euros forward: you gain if EUR falls. In corn, euro risk comes only from Euronext corn positions.'),
    fxHint(){ const e=P.fxExpo(), fw=S.fwd.reduce((a,f)=>a+f.eur,0);
      return L(`Euronext mısır pozisyonlarının avro karşılığı ${signed(e/1e6,1)} M€ · forward ${signed(fw/1e6,1)} M€ · <b>net avro ${signed((e+fw)/1e6,1)} M€</b>. CBOT dolar bazlıdır; mısırı CBOT ile hedge edersen kur riski doğmaz.`,
        `Euro value of your Euronext corn positions ${signed(e/1e6,1)} M€ · forwards ${signed(fw/1e6,1)} M€ · <b>net euro ${signed((e+fw)/1e6,1)} M€</b>. CBOT is in dollars; hedging corn on CBOT creates no FX risk.`); }
  }
});
function INST_ccy(id){ return P.INST[id.split('-')[0]].ccy; }
window.PRODUCTS = window.PRODUCTS || {};
window.PRODUCTS.corn = P;
})();
