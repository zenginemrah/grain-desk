/* Grain Desk · product module: WHEAT (Buğday)
 *
 * A product module is a plain script that registers ONE object on window.PRODUCTS[id].
 * The engine (index.html, "MOTOR") is product-agnostic: when a product is active (or when the
 * engine processes it at end of day) useProduct(id) copies the module tables below into the
 * engine globals ORIG, DEST, DIST, INST, EVENTS, SCN, TUT, LESSONS, LESSON_META, GLOSS, LAB_SC,
 * BU, REF_USD, ANCHOR, SECOND, DYN, LIMIT_NOP, LIMIT_GROSS, and points `S` at that product's
 * market/book (S.X, S.B, S.cargos, S.fut ...) while account fields (S.cash, S.margin, S.day,
 * S.FX, S.log, S.scn ...) stay shared. Module functions run at call time inside that context, so
 * they may use engine globals freely: S, rnd, randn, pick, q4, log, tl, nm, fmtN, fmtM, L, LL,
 * price, contracts, fobMkt, inheritCargo, syncMargin, unpriced, ... (see ARCH.md for the list).
 * Nothing in a module may call engine code at load time (the engine script loads after it).
 *
 * INTERFACE (fields marked * are required)
 *  id*            'wheat'                         key in window.PRODUCTS, also used in saves
 *  order*         0                               tab order; the FIRST product's random stream is
 *                                                 Math.random and it also drives EUR/USD
 *  name*          {tr,en}                         tab label ("Buğday" / "Wheat")
 *  noun*          {tr,en,trAcc}                   used in prose ("buğday", "wheat", "buğdayı")
 *  BU*            bushels per tonne (36.7437 wheat, 39.3679 corn)
 *  INST*          {instId:{ad, months[0-11], expDay, lotT (t/lot), im (initial margin per lot in ccy),
 *                  half (half spread), ccy:'EUR'|'USD', pv (ccy per 1 price unit per lot),
 *                  unit:'€/t'|'¢/bu'|'$/t', unitLong:{tr,en}, bu (only for ¢/bu), kStep (option strike step)}}
 *                 Instrument ids must be unique across ALL products and contain no '-' or '|'
 *                 (contract ids are `${inst}-${yyyy}-${mm}`, option keys `${fid}|C|${k}`).
 *  anchor*        instrument id of the main hedge/option market (wheat 'EUR' = Euronext)
 *  second*        secondary futures market (wheat 'CBT' = CBOT wheat)
 *  price*(inst,m,X,FX)  futures price of `inst` m months before expiry given anchor level X and
 *                 EUR/USD FX. Reads curve state S.carry (anchor carry/month), S.cb (secondary
 *                 spread in $/t vs anchor) and S.cbCarry (secondary carry/month).
 *  refUSD*(X,FX)  anchor front level in $/t (wheat: X*FX). Basis, bids and FOB are built on it.
 *  REF_USD*       $/t pivot for origin beta: FOB = REF_USD + beta*(refUSD-REF_USD) + basis
 *  DYN*           {vol (annual), mean (X mean-reversion level), mr (reversion speed),
 *                  carryMean, carrySd, carryMax, cbCarryMean, cbCarrySd, cbMean, cbSd}
 *  init*          start levels {X, carry, cb, cbCarry, fIdx, histSd}
 *  initLevels?(dateISO)  optional overrides of `init` for the product that is NOT the scenario's
 *  b0*(o,m)       seasonal FOB basis target of origin o in month m (0-11)
 *  seasonVol*(m)  volatility multiplier by month
 *  fxExpo*()      EUR exposure of this book excluding forwards (engine adds forwards)
 *  ORIG*, DEST*, DIST*  ports and distances (see below; DIST[o][d] = [nm, canalFlag])
 *  cargoSizes?    offer sizes in t (default [30000,50000,60000,70000])
 *  canalFee?      $/t added when DIST flag is set (default 4, Suez)
 *  LIMIT_NOP?, LIMIT_GROSS?   per-product limits in t (default 60,000 / 250,000)
 *  EVENTS*        [{w (weight), f()}]  random daily events; scenarios schedule them by index
 *  SCN*           [{id, ad:{tr,en}, start:'YYYY-MM-DD', setup() → {days, brief:{tr,en}, goals:[...]}}]
 *  TUT*, LESSONS* {temel:TUT, ...}, LESSON_META* {key:{t,d}}   guided lessons (coach steps)
 *  GLOSS*         [[tr, en, defTr, defEn]]
 *  helpHTML*()    "How to play" modal body (uses LANG)
 *  LAB_SC*        hedge-lab price paths {key:{n, path(d,r,j), vol(d)}} in anchor price units
 *  I18N*          {key:[tr,en]} product-specific static strings (panel titles etc.)
 *  TXT*           product-specific prose snippets used by the engine/UI (see below)
 *  MAP*           {proj:{lon0,lon1,latTop,latBot}, nodes:{key:[lon,lat]}, edges:'A-B C-D ...',
 *                  canal:['SUEZS','PS'], choke:[{id,ad,at,info,straits?}], via:[{n, all:[nodes]}],
 *                  views:{key:{n, box:[lonW,latN,lonE,latS]} | {n, world:true}}, defaultView}
 *                 Every ORIG/DEST key needs a node; waypoints are free names.
 */
(function(){
const LL=(tr,en)=>({tr,en});
const BU = 36.7437;
const ORIG = {
  NOV:{ad:'Novorossiysk', en:'Novorossiysk', ulke:'Rusya', ulkeEn:'Russia', kal:'12,5 protein', kalEn:'12.5% protein', beta:0.85, maxC:3, b0:-8, bs:true, w:.38, load:[5,18]},
  CON:{ad:'Köstence', en:'Constanța', ulke:'Romanya', ulkeEn:'Romania', kal:'12,5 protein', kalEn:'12.5% protein', beta:0.92, maxC:3, b0:-5, bs:true, w:.26, load:[5,18]},
  ROU:{ad:'Rouen', en:'Rouen', ulke:'Fransa', ulkeEn:'France', kal:'11,5 protein', kalEn:'11.5% protein', beta:1.0, maxC:2, b0:0, bs:false, w:.18, load:[6,20]},
  BBL:{ad:'Bahía Blanca', en:'Bahía Blanca', ulke:'Arjantin', ulkeEn:'Argentina', kal:'12 protein', kalEn:'12% protein', beta:0.8, maxC:3, b0:-10, bs:false, w:.18, load:[10,28]}
};
const DEST = {
  MER:{ad:'Mersin', en:'Mersin', ulke:'Türkiye', ulkeEn:'Türkiye', maxC:3, p0:8, cong:1, bs:false},
  SAM:{ad:'Samsun', en:'Samsun', ulke:'Türkiye', ulkeEn:'Türkiye', maxC:2, p0:4, cong:1, bs:true},
  DAM:{ad:'Damietta', en:'Damietta', ulke:'Mısır', ulkeEn:'Egypt', maxC:3, p0:8, cong:3, bs:false},
  ALG:{ad:'Cezayir', en:'Algiers', ulke:'Cezayir', ulkeEn:'Algeria', maxC:2, p0:13, cong:2, bs:false},
  JED:{ad:'Cidde', en:'Jeddah', ulke:'Suudi Arabistan', ulkeEn:'Saudi Arabia', maxC:3, p0:14, cong:1, bs:false},
  JKT:{ad:'Jakarta', en:'Jakarta', ulke:'Endonezya', ulkeEn:'Indonesia', maxC:3, p0:36, cong:2, bs:false}
};
const DIST = {
  NOV:{MER:[1100,0],SAM:[250,0],DAM:[1150,0],ALG:[1950,0],JED:[1800,1],JKT:[6700,1]},
  CON:{MER:[950,0],SAM:[300,0],DAM:[1000,0],ALG:[1800,0],JED:[1650,1],JKT:[6550,1]},
  ROU:{MER:[3150,0],SAM:[3650,0],DAM:[3150,0],ALG:[1650,0],JED:[3800,1],JKT:[8750,1]},
  BBL:{MER:[7300,0],SAM:[7800,0],DAM:[7200,0],ALG:[5900,0],JED:[8300,0],JKT:[8800,0]}
};
const INST = {
  EUR:{ad:'Euronext', adTe:'Euronext’te', months:[2,4,8,11], expDay:10, lotT:50, im:700, half:0.25, ccy:'EUR', pv:50, unit:'€/t', unitLong:LL('€/t','€/t'), kStep:5},
  CBT:{ad:'CBOT', adTe:'CBOT’ta', months:[2,4,6,8,11], expDay:14, lotT:5000/BU, im:1700, half:0.5, ccy:'USD', pv:50, unit:'¢/bu', unitLong:LL('sent/bushel','c/bu'), bu:BU}
};

// ---- EVENTS (moved verbatim from index.html v17) ----
const EVENTS = [
  {w:5, f(){ const up=6+rnd()*5; S.X+=up*0.5; S.target+=up*0.5; S.B.NOV-=9+rnd()*5;
      S.ivAdj=(S.ivAdj||0)+0.03; log('haber','Rusya buğday ihracatına vergi getirdi. Euronext yükseliyor, Rus FOB bazı sert zayıfladı.','Russia has imposed a wheat export duty. Euronext is rallying and Russian FOB basis has collapsed.');
      let hit=0;
      for(const c of S.cargos){ if(c.o!=='NOV'||c.state!=='bekliyor') continue;
        const p=c.rating==='C'?.5:c.rating==='B'?.2:.05;
        if(rnd()<p){ hit++;
          if(c.sale){ const rep=q4(fobMkt('NOV')+3); const extra=(rep-c.buyPrice)*c.qty; c.origBuy=c.origBuy||c.buyPrice; tl(c,'ikame',null,`Satıcı vergi yüzünden teslim etmedi; yerine ${fmtN(rep,2)} $/t’dan mal bulundu (fark ${fmtM(extra)}).`,`Seller defaulted over the duty; replaced at ${fmtN(rep,2)} $/t (cost ${fmtM(extra)}).`); c.buyPrice=rep;
            log('uyari',`Rus satıcı vergi yüzünden teslim etmedi. Kargo satılmış olduğu için yerine piyasadan ${fmtN(rep,2)} $/t’dan mal buldun (fark ${fmtM(extra)}).`, `Your Russian seller defaulted because of the duty. The cargo was already sold, so you replaced it in the market at ${fmtN(rep,2)} $/t (cost ${fmtM(extra)}).`); }
          else { c.state='iptal'; S.st.defaults++; tl(c,'iptal',null,'Satıcı teslim etmedi, kontrat iptal. Bu mal için açılan hedge artık açık pozisyon.','Seller defaulted, contract cancelled. Any hedge against it is now an open position.');
            log('uyari',`Rus satıcı (not ${c.rating}) vergi yüzünden ${fmtN(c.qty)} tonluk kontratı yerine getirmedi. Kargo iptal. Bu mal için açtığın vadeli short artık hedge değil, açık pozisyon!`, `Your Russian seller (rating ${c.rating}) washed out the ${fmtN(c.qty)} t contract because of the duty. Cargo cancelled. The futures short you put on against it is now a naked position!`); } } }
      log('ders','İhracat vergisi, ülke içindeki malın değerini düşürür, ülke dışındakini yükseltir. Vergiyi ihracatçı öder; tezin “doğru” çıktığı anda zayıf satıcılar teslim etmeyebilir. Karşı taraf notu bu yüzden önemli.'+(hit?'':' Bu sefer satıcıların teslim etti.'), 'An export duty cuts the value of grain inside the country and lifts it outside. The exporter pays the duty, so weak sellers may default exactly when your view is right. That is why counterparty rating matters.'+(hit?'':' This time your sellers performed.')); }},
  {w:3, f(){ S.B.NOV+=6+rnd()*4; S.X-=2; S.target-=2;
      log('haber','Rusya ihracat kotasını genişletti, vergi baskısı azaldı. Rus FOB bazı güçlendi.','Russia widened its export quota and duty pressure eased. Russian FOB basis firmed.');
      log('ders','Baz long (malı almış, vadeli satmış) olan tüccar baz güçlenince kazanır. Elinde Rus malı varsa bugün iyi bir gün.','A trader who is long basis (long physical, short futures) makes money when basis firms. A good day if you hold Russian grain.'); }},
  {w:4, f(){ const j=7+rnd()*6; S.X+=j*0.4; S.target+=j*0.6; S.B.BBL+=4;
      S.ivAdj=(S.ivAdj||0)+0.05; log('haber','Arjantin’de kuraklık: rekolte tahminleri düşürüldü. Küresel fiyatlar yükseliyor, opsiyon primleri pahalandı.','Drought in Argentina: crop estimates cut. World prices are rallying and option premiums are up.');
      log('ders','Fiyat sıçradığında short vadeli pozisyonlar teminat çağrısı üretir. Hedge’li olsan bile nakit çıkar; fizikteki kazanç ancak mal satılınca gelir.','When prices spike, short futures trigger margin calls. Even fully hedged, cash goes out now; the gain on the physical only comes when you sell it.'); }},
  {w:4, f(){ const j=7+rnd()*6; S.X-=j*0.4; S.target-=j*0.6;
      log('haber','AB ve ABD rekolte tahminleri beklentinin üstünde. Fiyatlar düşüyor.','EU and US crop estimates came in above expectations. Prices are falling.');
      log('ders','Hedge’siz stok tutan tüccar böyle günlerde zarar eder. Vadeli short’u olan ise fizikteki kaybını vadelide karşılar.','Unhedged stock loses money on days like this. If you are short futures, the gain there offsets the loss on the physical.'); }},
  {w:4, f(){ const ex=2+Math.floor(rnd()*3); S.eff.straits={extra:ex, until:S.day+6};
      log('haber',`İstanbul ve Çanakkale Boğazları’nda sis: geçişlerde ${ex} gün ek bekleme (6 gün boyunca).`, `Fog in the Bosphorus and Dardanelles: ${ex} extra days of waiting for transits (for the next 6 days).`);
      log('ders','Karadeniz’den Akdeniz’e (ya da tersine) giden her gemi Boğazlar’dan geçer. Bekleme, varışı geciktirir: finansman maliyeti artar, alıcıya geç kalma riski doğar.','Every ship between the Black Sea and the Med goes through the Turkish Straits. Delays push out arrival: more financing cost, and a risk of missing the buyer’s window.'); }},
  {w:3, f(){ S.P.DAM+=5+rnd()*3;
      log('haber','Mısır’ın devlet alım kurumu büyük bir buğday ihalesi açtı. Damietta talebi güçlendi.','Egypt’s state buyer launched a large wheat tender. Demand at Damietta is up.');
      log('ders','Varış ülkesindeki talep artışı CFR fiyatlarını vadeliye göre yükseltir. Bu, menşe-varış farkından kazanan tüccarın fırsatıdır.','Strong destination demand lifts CFR basis against futures. That is the spread an origin-to-destination trader earns.'); }},
  {w:3, f(){ S.P.MER-=5+rnd()*3; S.P.SAM-=5+rnd()*3;
      log('haber','Türkiye Dahilde İşleme Rejimi (DİR) kurallarını sıkılaştırdı. Türk değirmencilerinin ithalat talebi düştü.','Turkey tightened its Inward Processing Regime (DİR). Turkish millers’ import demand dropped.');
      log('ders','DİR: ithal buğdayı un ve makarna olarak ihraç etme şartıyla vergisiz getirme izni. Kurallar sıkılaşınca Türk limanlarına teklifler zayıflar; satışlarını başka limanlara yönlendirmen gerekebilir.','DİR lets millers import wheat duty-free if they export it as flour or pasta. Tighter rules weaken bids into Turkish ports; you may need to redirect sales elsewhere.'); }},
  {w:4, f(){ S.fIdx*=1.15; log('haber','Kuru yük navlunları yükseliyor: gemi arzı sıkışık. Navlun endeksi %15 arttı.','Dry bulk freight is rising on tight tonnage. The freight index is up 15%.');
      log('ders','FOB alıp CFR satan tüccar navlun riskini taşır. Satış fiyatını sabitleyip gemiyi kiralamadıysan, navlun artışı doğrudan marjından gider.','Buying FOB and selling CFR leaves you with freight risk. If you fixed the sale but not the ship, a freight rally comes straight out of your margin.'); }},
  {w:3, f(){ S.fIdx*=0.88; log('haber','Navlunlar geriliyor, Akdeniz’de boş gemi bol.','Freight is easing; plenty of open tonnage in the Med.'); }},
  {w:3, f(){ const j=(rnd()<.5?-1:1)*(0.025+rnd()*0.015); S.FX*=1+j; S.fxTarget*=1+j;
      log('haber',`Avro dolar karşısında sert ${j>0?'yükseldi':'düştü'} (%${(Math.abs(j)*100).toFixed(1)}).`, `The euro ${j>0?'jumped':'dropped'} sharply against the dollar (${(Math.abs(j)*100).toFixed(1)}%).`);
      log('ders','Euronext avroyla, fiziki buğday dolarla işlem görür. Kur değişince hedge’inin dolar değeri de değişir: Euronext ile yapılan hedge’de kur riski açıkta kalır.','Euronext trades in euros, physical wheat in dollars. When the rate moves, the dollar value of your hedge moves too: a Euronext hedge leaves FX risk open.'); }},
  {w:4, f(){ const d=pick(['DAM','ALG','JKT','MER']), ex=3+Math.floor(rnd()*4); S.eff.cong[d]={extra:ex, until:S.day+12};
      log('haber',`${nm(d,'tr')} limanında sıkışıklık: boşaltmada ${ex} gün ek bekleme bekleniyor (12 gün boyunca).`, `Congestion at ${nm(d,'en')}: ${ex} extra days expected for discharge (for the next 12 days).`);
      log('ders','Boşaltma izin verilen süreyi (laytime) aşarsa gemi sahibine günlük demuraj ödenir. Sıkışık limana satış yaparken bu maliyeti fiyata katmalısın.','If discharge runs over laytime, you pay the owner demurrage per day. Price that cost in when selling into a congested port.'); }},
  {w:3, f(){ S.P.JKT+=5+rnd()*3; log('haber','Endonezya değirmencileri Karadeniz buğdayına yöneldi. Jakarta talebi güçlü.','Indonesian millers are switching to Black Sea wheat. Strong demand at Jakarta.'); }},
  {w:3, f(){ const sh=(rnd()<.5?-1:1)*(2+rnd()*1.5); S.carry+=sh;
      if(sh>0) log('haber','Avrupa’da stoklar bol: ileri vadeler yakın vadeye göre pahalandı (contango derinleşti).','Ample European stocks: deferred months gained on the front (contango widened).');
      else log('haber','Yakın vadede mal sıkıntısı: yakın vade ileri vadelere göre pahalandı (backwardation).','Nearby tightness: the front month gained on deferreds (backwardation).');
      if(sh>0) log('ders','Contango’da piyasa stok tutmana para öder: short hedge’ini ileri vadeye roll etmek kazandırır.','In contango the market pays you to carry stock: rolling a short hedge forward earns the spread.');
      else log('ders','Backwardation’da piyasa “malı şimdi istiyorum” der: stok tutmak pahalıdır, malı hemen satmak avantajlı olur.','Backwardation is the market saying “I want the grain now”: carrying stock is costly, selling prompt pays.'); }},
  {w:2, f(){ S.P.ALG+=4+rnd()*3; log('haber','Cezayir alım kurumu ihale açtı, en fazla Supramax gemi kabul ediyor.','Algeria’s state buyer issued a tender; Supramax maximum.'); }}
];
// ---- SCN (moved verbatim from index.html v17) ----
const SCN = [
  {id:'devir', ad:LL('Devralınan stok','Inherited stock'), start:'2026-11-23', setup(){
    const q=pick([50000,60000,70000]), c=inheritCargo('NOV',q,3+rnd()*3,'B'); S.scn.inh=c.id; S.bias={B:{NOV:-3},until:10};
    return {days:35, brief:LL(`Önceki genel müdür ayrıldı. Novorossiysk terminalinde ${fmtN(q)} ton hedge’siz Rus buğdayı bekliyor; ton başına ${fmtN(c.buyPrice,2)} dolardan, piyasanın üstünde alınmış. Yönetim kurulu riski hemen kapatmanı ve malı en az zararla satmanı istiyor.`,
        `Your predecessor has left. ${fmtN(q)} t of unhedged Russian wheat sits in the Novorossiysk terminal, bought at ${fmtN(c.buyPrice,2)} $/t, above market. The board wants the risk closed immediately and the grain sold at the smallest possible loss.`),
      goals:[{k:'day0',x:LL('İlk gün sonunda stoğu hedge et (net açık pozisyon stoğun %15’inden az)','Hedge the stock by the end of day one (net open position under 15% of the stock)')},{k:'inhSold',d:15,x:LL('Devralınan stoğu 15 gün içinde sat','Sell the inherited stock within 15 days')},{k:'cargos',n:3,x:LL('3 kargoyu tamamla (devralınan dahil)','Complete 3 cargoes (including the inherited one)')},{k:'noBreach',hold:1,x:LL('Hiç limit ihlali yapma','No limit breaches')},{k:'eq',v:19.6e6,x:LL('Özkaynağı en az 19,6 M$ yap','Get equity to at least USD 19.6m')}]}; }},
  {id:'misir', ad:LL('Mısır ihalesi','Egyptian tender'), start:'2026-11-23', setup(){
    const b=6+Math.round(rnd()*3); S.bias={P:{DAM:b},until:20}; S.scn.sched.push({day:2+Math.floor(rnd()*3), ev:5});
    return {days:40, brief:LL(`Mısır’ın devlet alım kurumu önümüzdeki haftalarda büyük alımlar yapacak; Damietta’da CFR teklifleri normalden yaklaşık ${b} $/t güçlü bekleniyor. Fırsatı kaçırmadan, riskini kontrol ederek Mısır’a sat.`,
        `Egypt’s state buyer will be buying heavily over the coming weeks; CFR bids into Damietta are expected about ${b} $/t above normal. Catch the opportunity and sell into Egypt while keeping risk under control.`),
      goals:[{k:'dest',d:'DAM',n:2,x:LL('Damietta’ya 2 kargo teslim et','Deliver 2 cargoes to Damietta')},{k:'noBreach',hold:1,x:LL('Hiç limit ihlali yapma','No limit breaches')},{k:'noForced',hold:1,x:LL('Hiçbir vadeli pozisyonun zorla kapanmasın','No futures force-closed at expiry')},{k:'eq',v:20.3e6,x:LL('Özkaynağı en az 20,3 M$ yap','Get equity to at least USD 20.3m')}]}; }},
  {id:'vergi', ad:LL('Vergi söylentisi','Duty rumours'), start:'2026-11-23', setup(){
    S.scn.sched.push({day:7+Math.floor(rnd()*8), ev:0});
    return {days:35, brief:LL('Moskova’dan Rusya’nın buğday ihracatına vergi getireceğine dair söylentiler geliyor. Ne zaman olacağı belli değil. Rus malı alırken satıcı notuna ve hedge’ine dikkat et; zayıf satıcılar vergi gelince teslim etmeyebilir.',
        'Moscow is rumoured to be preparing a wheat export duty. Timing unknown. Watch seller ratings and your hedge when buying Russian; weak sellers may not perform once the duty lands.'),
      goals:[{k:'cargos',n:2,x:LL('2 kargoyu tamamla','Complete 2 cargoes')},{k:'noBreach',hold:1,x:LL('Hiç limit ihlali yapma','No limit breaches')},{k:'eq',v:20.2e6,x:LL('Özkaynağı en az 20,2 M$ yap','Get equity to at least USD 20.2m')}]}; }},
  {id:'arjantin', ad:LL('Arjantin hasadı','Argentine harvest'), start:'2026-12-07', setup(){
    S.bias={B:{BBL:-3},P:{JKT:4},until:30};
    return {days:50, brief:LL('Arjantin’de hasat başladı; çiftçiler satıyor, Bahía Blanca bazı zayıf. Endonezya değirmencileri alım yapıyor. Uzak Doğu rotası uzun ve Panamax ister: navlunu, sefer süresini ve finansman maliyetini hesaba kat.',
        'Argentine harvest is underway; farmers are selling and Bahía Blanca basis is weak. Indonesian millers are buying. The Far East run is long and needs a Panamax: account for freight, voyage time and financing.'),
      goals:[{k:'dest',d:'JKT',n:1,x:LL('Jakarta’ya 1 kargo teslim et','Deliver 1 cargo to Jakarta')},{k:'cargos',n:3,x:LL('Toplam 3 kargoyu tamamla','Complete 3 cargoes in total')},{k:'noBreach',hold:1,x:LL('Hiç limit ihlali yapma','No limit breaches')}]}; }},
  {id:'hava', ad:LL('Hava piyasası','Weather market'), start:'2027-05-03', setup(){
    S.ivAdj=0.05; const c=inheritCargo('CON',40000,0.5,'A'); const fid=contracts('EUR')[1].id; S.fut[fid]={lots:-800, ref:price(fid)}; syncMargin();
    return {days:30, brief:LL('Mayıs: kuzey yarımkürede kuraklık korkusu var, fiyatlar ve opsiyon primleri oynak. Köstence’de 40.000 ton hedge’li stoğun var. Oynaklığı yönetmek için opsiyonları kullanmayı dene ve vadeleri zamanında roll et.',
        'May: drought fears across the northern hemisphere, prices and option premiums are volatile. You hold 40,000 t of hedged stock in Constanța. Use options to manage the volatility and roll your futures on time.'),
      goals:[{k:'put',x:LL('Riskin bir kısmını put opsiyonuyla koru','Protect part of the risk with puts')},{k:'noForced',hold:1,x:LL('Hiçbir vadeli pozisyonun zorla kapanmasın','No futures force-closed at expiry')},{k:'cargos',n:2,x:LL('2 kargoyu tamamla','Complete 2 cargoes')},{k:'eq',v:19.9e6,x:LL('Özkaynağı en az 19,9 M$ yap','Get equity to at least USD 19.9m')}]}; }},
  {id:'avro', ad:LL('Avro fırtınası','Euro storm'), start:'2026-11-23', setup(){
    S.fxMult=2.5;
    return {days:40, brief:LL('Avrupa Merkez Bankası belirsizliği yüzünden EUR/USD her gün sert oynuyor. Euronext ile hedge ettiğin dolar bazlı malın kur riski büyük. Avro forward’larıyla net avro pozisyonunu kontrol altında tut.',
        'ECB uncertainty has EUR/USD swinging hard every day. Dollar-priced grain hedged on Euronext carries big FX risk. Keep your net euro position in check with EUR forwards.'),
      goals:[{k:'fx',n:2,hold:1,x:LL('Stokun varken net avro pozisyonunu ±8 M€ içinde tut (en fazla 2 gün aşım)','While holding stock, keep net euro exposure within ±8 M€ (2 days over at most)')},{k:'cargos',n:3,x:LL('3 kargoyu tamamla','Complete 3 cargoes')},{k:'noBreach',hold:1,x:LL('Hiç limit ihlali yapma','No limit breaches')}]}; }},
  {id:'navlun', ad:LL('Navlun krizi','Freight squeeze'), start:'2026-11-23', setup(){
    S.fIdx=1.35; S.scn.sched.push({day:2, ev:10});
    return {days:35, brief:LL('Kuru yük piyasasında gemi kıtlığı var, navlunlar yüksek ve limanlar sıkışık. Hangi limana, hangi gemiyle satacağını iyi seç: demuraj marjını yiyebilir.',
        'Dry bulk tonnage is tight, freight is high and ports are congested. Choose your discharge ports and vessel sizes carefully: demurrage can eat the margin.'),
      goals:[{k:'dem',v:150000,hold:1,x:LL('Toplam demuraj 150.000 $’ın altında kalsın','Keep total demurrage under USD 150,000')},{k:'cargos',n:2,x:LL('2 kargoyu tamamla','Complete 2 cargoes')},{k:'eq',v:20.1e6,x:LL('Özkaynağı en az 20,1 M$ yap','Get equity to at least USD 20.1m')}]}; }}
];
// ---- TUT (moved verbatim from index.html v17) ----
const TUT=[
  {sel:'#kpis', t:()=>L('Şirketin nabzı','The company’s vital signs'), m:()=>L('Üstteki kutular şirketin durumunu gösterir: özkaynak, kâr-zarar, kasa, borsa teminatı, ödeme taahhütleri, banka hattı ve net açık pozisyon. Her kararın etkisini önce burada görürsün.','The tiles at the top show the state of the company: equity, P&L, cash, exchange margin, payment commitments, the bank line and your net open position. Every decision shows up here first.'), why:()=>L('Genel müdür önce kârı değil, nakdi ve riski izler.','A GM watches cash and risk before profit.'), next:true},
  {sel:'#scn', t:()=>L('Görevin','Your objectives'), m:()=>L('Bu panel senaryonun hedeflerini ve kalan süreyi gösterir. “Korunuyor” yazan hedefleri sona kadar bozmaman gerekir.','This panel shows the scenario objectives and the time left. Objectives marked “Holding” must stay intact to the end.'), why:()=>L('Her senaryo gerçek bir masada karşılaşacağın bir durumu taklit eder.','Each scenario mirrors a situation you will meet on a real desk.'), next:true},
  {sel:'#tOffers', t:()=>L('1 · Mal al','1 · Buy a cargo'), m:()=> physLong()>0 ? L('Elinde zaten satılmamış mal var; bu adım tamam. Devam et.','You already hold unsold grain; this step is done.') : L('FOB tekliflerine bak. “Baz” sütunu teklifin Euronext’e göre ucuz mu pahalı mı olduğunu gösterir; satıcı notu teslim güvenilirliğidir. Beğendiğin bir teklifte “Al”a bas.','Look at the FOB offers. The Basis column shows whether an offer is cheap or rich against Euronext; the seller rating is performance risk. Press “Buy” on an offer you like.'), why:()=>L('Tüccar fiyatı değil bazı satın alır: aynı mal, vadeliye göre ne kadar ucuzsa o kadar iyi.','A trader buys basis, not flat price: the cheaper against futures, the better.'), done:()=>physLong()>0, hint:()=>{ const bo=bestOpportunity(); return bo&&bo.k.margin>0?L(`Şu an en iyi eşleşme ${nm(bo.of.o)} ${fmtN(bo.of.qty)} t teklifi: ${nm(bo.b.d)} alıcısına satılırsa navlundan sonra yaklaşık ${signed(bo.k.margin)} $/t kalıyor.`,`Best match right now is the ${fmtN(bo.of.qty)} t ${nm(bo.of.o)} offer: sold to the ${nm(bo.b.d)} buyer it leaves about ${signed(bo.k.margin)} $/t after freight.`):L('Bugün kârlı bir alış-satış eşleşmesi yok. Yine de öğrenmek için baz değeri en düşük, satıcı notu A veya B olan bir teklifi seçebilirsin.','No profitable match today. To learn the flow, pick the offer with the lowest basis and an A or B seller.'); }},
  {sel:'#tEUR', t:()=>L('2 · Fiyat riskini kapat','2 · Hedge the flat price'), m:()=>{ const n=nop(); return L(`Satılmamış ${fmtN(physLong())} ton malın var; ${fmtN(Math.max(0,n))} tonu hedge’siz. Lot kutusuna ${Math.max(0,Math.round(n/50))} yazdım. Vadesi en az iki hafta sonra dolan bir satırda “Sat”a bas.`,`You hold ${fmtN(physLong())} t unsold; ${fmtN(Math.max(0,n))} t is unhedged. I’ve put ${Math.max(0,Math.round(n/50))} in the lot box. Press “Sell” on a month that expires at least two weeks out.`); }, why:()=>L('Hedge ile fiyat riski borsaya geçer; elinde yalnızca baz riski kalır.','The hedge passes flat price risk to the exchange; you keep only basis risk.'), prep:()=>{ $('#lotEUR').value=Math.max(1,Math.round(nop()/50)); renderFutures(); }, done:()=>physLong()===0 ? S.cargos.some(c=>c.sale) : Math.abs(nop())<=0.15*physLong(), hint:()=>L('Satılmamış ton ÷ 50 = lot. En üstteki vadeye kalan gün azsa ikinci satırı seç; yoksa birkaç gün sonra roll etmen gerekir.','Unsold tonnes ÷ 50 = lots. If the front month expires soon, use the second row, or you’ll have to roll in a few days.')},
  {sel:'#fxPanel', t:()=>L('3 · Kur riskini kapat','3 · Hedge the FX'), m:()=>L(`Euronext avroyla, malın dolarla işlem görür. Net avro pozisyonun ${signed(eurExposure()/1e6,1)} M€. Tutar kutusuna yazdım: 3 ay satırında “Avro sat”a bas. İstersen bu adımı atlayabilirsin.`,`Euronext trades in euros, your grain in dollars. Your net euro exposure is ${signed(eurExposure()/1e6,1)} M€. I’ve filled in the amount: press “Sell EUR” on the 3-month row. You can skip this step.`), why:()=>L('Hedge’in avro, malın dolar olunca kur değişimi korumanı deler.','With the hedge in euros and the grain in dollars, currency moves leak through your hedge.'), prep:()=>{ $('#fxAmt').value=Math.max(0.5,Math.round(eurExposure()/1e5)/10); }, done:()=>physLong()===0 || Math.abs(eurExposure())<=Math.max(2e6,0.2*physLong()*S.X), skip:true, hint:()=>L('Satılmamış ton × Euronext fiyatı ≈ korunman gereken avro tutarı.','Unsold tonnes × Euronext price ≈ the euro amount to hedge.')},
  {sel:'#tBids', t:()=>L('4 · Alıcı bul','4 · Find a buyer'), m:()=>L('CFR taleplerinde “Sat…” düğmesine bas. Açılan pencerede netback’i (CFR fiyatı eksi navlun) alış fiyatınla karşılaştır. Gemi boyunun limana uyduğuna ve ödeme şekline bak; akreditif (LC) daha güvenlidir.','Press “Sell…” on a CFR bid. In the window, compare the netback (CFR price minus freight) with your purchase price. Check the vessel fits the port and the payment terms; an LC is safer.'), why:()=>L('Kâr, satış anında kilitlenir: satış bazı eksi alış bazı eksi masraflar.','Profit is locked when you sell: sale basis minus purchase basis minus costs.'), done:()=>S.cargos.some(c=>c.sale), hint:()=>{ const c=S.cargos.find(c=>!c.sale&&c.state!=='iptal'); const bb=c&&bestBidFor(c); return bb?L(`Kargon için şu an en iyi alıcı ${nm(bb.b.d)}: netback ${fmtN(bb.k.netback,2)}, alışına göre ${signed(bb.k.margin)} $/t.`,`Best bid for your cargo right now is ${nm(bb.b.d)}: netback ${fmtN(bb.k.netback,2)}, ${signed(bb.k.margin)} $/t vs your purchase.`):L('Bugün kargona uygun alıcı yok. “Günü bitir” ile yarına geçip yeni taleplere bak; bu arada hedge’in seni koruyor.','No bid fits your cargo today. Close the day and check tomorrow’s bids; your hedge protects you meanwhile.'); }},
  {sel:'#tPos', t:()=>L('5 · Hedge’i kapat','5 · Lift the hedge'), m:()=>{ const n=nop(); return n<0?L(`Malı sattın, fiyatın artık sabit. Vadeli short’un korunma değil açık pozisyon oldu. Lot kutusuna ${Math.round(-n/50)} yazdım: aynı vadede “Al”a bas ya da pozisyon panelinden kapat.`,`The grain is sold and your price is fixed. Your futures short is now an open position, not a hedge. I’ve put ${Math.round(-n/50)} in the lot box: press “Buy” on the same month.`):L('Hedge’ini kapattın.','Hedge lifted.'); }, why:()=>L('Satılmış malın hedge’ini açık bırakmak, farkında olmadan short spekülasyon yapmaktır.','Leaving the hedge on a sold cargo is an accidental naked short.'), prep:()=>{ const n=nop(); if(n<0){ $('#lotEUR').value=Math.max(1,Math.round(-n/50)); renderFutures(); } }, done:()=>nop()>=-2500, hint:()=>L('Euronext tablosunda pozisyon sütunu eksi olan satırda “Al”a bas. Net açık pozisyon sıfıra yaklaşınca adım tamamlanır.','Press “Buy” on the Euronext row with a negative position. The step completes when the net open position is near zero.')},
  {sel:'#fxPanel', t:()=>L('6 · Kur hedge’ini kapat','6 · Close the FX hedge'), m:()=>L('Satış fiyatın dolar olarak sabitlendiği için avro riskin de bitti. Açık forward’ın varsa “Kapat”a bas.','Your sale is fixed in dollars, so the euro risk is gone too. Press “Close” on any open forward.'), why:()=>L('Korunacak bir şey kalmayan hedge, bahse dönüşür.','A hedge with nothing left to protect becomes a bet.'), done:()=>S.fwd.length===0||Math.abs(eurExposure())<2e6, skip:true},
  {sel:'#btnEnd', t:()=>L('7 · Günü bitir','7 · Close the day'), m:()=>L('“Günü bitir”e bas. Borsa uzlaşma fiyatları, teminat hesabı, gemi hareketleri ve günün haberleri işlenir.','Press “End day”. Settlement prices, margin, ship movements and the day’s news are processed.'), why:()=>L('Gerçek masada da gün sonu, riskin ve nakdin ölçüldüğü andır.','On a real desk too, the close is when risk and cash get measured.'), mark:true, done:()=>S.day>(S.tut.mark||0)},
  {sel:'#tCargo', t:()=>L('8 · Gemini takip et','8 · Follow your ship'), m:()=>L('Kargo sırasıyla “yükleme bekliyor → denizde → boşaltmada → tamamlandı” olur. Yükleme günü satıcıya, gemi kalkınca navluna ödeme yaparsın; para alıcıdan sonra gelir. Aradaki dönemi banka hattın finanse eder. Aynı aşamaları Genel Bakış’taki kargo akışında, denizdeki gemileri Harita’da görürsün.','A cargo goes “awaiting loading → at sea → discharging → completed”. You pay the seller on loading and freight on sailing; the buyer pays later. The bank line funds the gap. The same stages appear in the cargo pipeline on the Overview, and ships at sea on the Map.'), why:()=>L('Kâr kâğıtta oluşur, nakit sonra gelir.','Profit shows on paper first; cash comes later.'), next:true},
  {sel:'.seg.nav', t:()=>L('9 · Ekranlar','9 · The screens'), m:()=>L('Üstteki sekmelerle ekran değiştirirsin. Genel Bakış: özkaynak, risk göstergeleri, piyasa, sıradaki adımlar, günün fırsatı ve kargo akışı tek bakışta. Masa: işlem yaptığın yer. Harita: rotalar ve gemilerin. Defter: her kargonun kâr-zararı ve kâr köprüsü. Laboratuvar: hedge stratejilerini dener, sonuçları karşılaştırırsın.','Switch screens with the tabs at the top. Overview: equity, risk gauges, market, next moves, today’s best trade and the cargo pipeline at a glance. Desk: where you trade. Map: routes and your ships. Ledger: P&L per cargo and the P&L bridge. Lab: try hedge strategies and compare the results.'), why:()=>L('Her sabah Genel Bakış’la başla: neyin acil olduğunu ve günün fırsatını orada görürsün; işlemi Masa’da yaparsın.','Start each morning on the Overview: it shows what is urgent and the best trade of the day; you trade on the Desk.'), next:true},
  {sel:'#logPanel', t:()=>L('Rehber bitti','That’s the walkthrough'), m:()=>L('Olaylardan sonra masa defterine turuncu çizgili ders notları düşer. Sıkıştığında üstteki “İpucu” düğmesi o anki duruma göre ne yapman gerektiğini söyler. Rehberi “Rehber” düğmesiyle yeniden başlatabilirsin. Şimdi görevine odaklan; ilerlemeni Genel Bakış’ta izlersin.','After events, lesson notes with an amber stripe appear in the desk log. When stuck, the “Hint” button tells you what to do given the current book. Restart this walkthrough with “Guide”. Now go after your objectives; the Overview tracks your progress.'), why:()=>'', next:true, last:true}
];
// ---- LESSON_META (moved verbatim from index.html v17) ----
const LESSON_META={
  temel:{t:LL('Temel ticaret döngüsü','The basic trade cycle'), d:LL('Mal al, hedge et, sat, hedge’i kapat, gemiyi takip et.','Buy, hedge, sell, lift the hedge, follow the ship.')},
  opsiyon:{t:LL('Opsiyonla korunma','Hedging with options'), d:LL('Put ile taban kur, call satarak collar yap, delta ve theta’yı gör.','Put a floor under your stock with puts, build a collar with calls, see delta and theta at work.')},
  capraz:{t:LL('Çapraz hedge ve hedge oranı','Cross hedging and hedge ratio'), d:LL('Kendi borsası olmayan malı Euronext ya da CBOT ile beta kadar hedge et.','Hedge grain without its own futures market on Euronext or CBOT, sized by beta.')},
  efp:{t:LL('Baz üzerinden satış ve EFP','Basis sales and EFP'), d:LL('Bazı kilitle, hedge’i doğru vadede tut, alıcı sabitlediğinde EFP ile kapat.','Lock the basis, keep the hedge in the right month, close it by EFP when the buyer fixes.')}
};
// ---- LESSONS (moved verbatim from index.html v17) ----
const LESSONS={ temel:TUT,
  opsiyon:[
    {sel:'#tOffers', side:'m', t:()=>L('Opsiyon dersi · korunacak mal','Options lesson · something to protect'),
      m:()=>physLong()>0?L(`Elinde ${fmtN(physLong())} ton fiyatı açık mal var. Bu derste bu malı vadeli satmadan, sadece opsiyonla koruyacağız.`,`You hold ${fmtN(physLong())} t with open flat price. In this lesson we protect it with options only, no futures.`):L('Önce korunacak bir mal lazım: FOB tekliflerinden bir kargo al. Yeşil çerçeveli tabloda “Al” düğmesine bas.','First you need something to protect: buy a cargo from the FOB offers.'),
      why:()=>L('Opsiyon bir pozisyonu korumak için alınır. Korunacak bir şey yokken alınan opsiyon sigorta değil, bahistir.','Options are bought to protect a position. Without one, an option is a bet, not insurance.'), done:()=>physLong()>0},
    {sel:'#tOpt', side:'m', wide:true, t:()=>L('1 · Opsiyon nedir?','1 · What is an option?'),
      m:()=>L('Opsiyon, belirli bir fiyattan alma ya da satma HAKKIDIR, zorunluluğu değildir. Bu hakkın bedeline prim denir.','An option is the RIGHT, not the obligation, to buy or sell at a set price. The price of that right is the premium.'),
      x:()=>{ const P=optPlan(); return `${legend([['v',L('Mor: CALL tarafı','Violet: CALL side')],['g',L('Yeşil: PUT tarafı','Green: PUT side')]])}
       <table class="ct"><tr><th></th><th>${L('Alan (long)','Buyer (long)')}</th><th>${L('Satan (short)','Seller (short)')}</th></tr>
       <tr><td><b>Call</b></td><td>${L('K fiyatından <b>alma hakkı</b>. Fiyat K’nın üstüne çıkarsa kazanır.','The <b>right to buy</b> at K. Gains if price goes above K.')}</td><td>${L('İstenirse K’dan <b>satmak zorunda</b>.','<b>Must sell</b> at K if asked.')}</td></tr>
       <tr><td><b>Put</b></td><td>${L('K fiyatından <b>satma hakkı</b>. Fiyat K’nın altına düşerse kazanır.','The <b>right to sell</b> at K. Gains if price falls below K.')}</td><td>${L('İstenirse K’dan <b>almak zorunda</b>.','<b>Must buy</b> at K if asked.')}</td></tr>
       <tr><td><b>${L('Prim','Premium')}</b></td><td>${L('Öder. Kaybı en fazla prim kadardır.','Pays it. Can lose at most the premium.')}</td><td>${L('Tahsil eder. Kaybı sınırsız olabilir, borsa teminat ister.','Collects it. Loss can be unlimited, so the exchange calls margin.')}</td></tr></table>
       <p>${L('K = kullanım fiyatı (strike): hakkın kullanılacağı fiyat. Bunu kasko gibi düşün: <b>put almak</b> malına kasko yaptırmaktır. Fiyat çökerse put zararı karşılar, çökmezse sadece primi (sigorta bedelini) ödemiş olursun. <b>Call satmak</b> ise birine “fiyat K’yı geçerse malı sana K’dan veririm” sözü verip karşılığında prim almaktır.','K = strike: the price at which the right can be used. Think of car insurance: <b>buying a put</b> insures your grain. If the price crashes the put pays; if not, you only paid the premium. <b>Selling a call</b> means promising someone “above K, I’ll sell to you at K” and getting a premium for that promise.')}</p>
       <p>${L(`Elinde mal olduğu için korkun fiyatın <b>düşmesi</b>. Bu yüzden ilk aracın put. Zincirde sol taraf call’lar, sağ taraf put’lar; ortadaki sütun kullanım fiyatları. Vade olarak ${labelOf(P.fid)} seçili.`,`You hold grain, so your fear is a price <b>fall</b>. That makes the put your first tool. In the chain, calls are on the left, puts on the right, strikes in the middle. ${labelOf(P.fid)} is selected.`)}</p>`; },
      why:()=>'', prep:()=>optPrep(), marks:()=>[{sel:'#tOpt td.cc',c:'v'},{sel:'#tOpt td.pp',c:'g'},{sel:'#tOpt tr:first-child th:first-child',c:'v',label:L('CALL = ALMA HAKKI','CALL = RIGHT TO BUY')},{sel:'#tOpt tr:first-child th:last-child',c:'g',label:L('PUT = SATMA HAKKI','PUT = RIGHT TO SELL')}], next:true},
    {sel:'#tOpt', side:'m', wide:true, t:()=>L('2 · Zinciri okumak','2 · Reading the chain'),
      m:()=>L('Mavi çerçeveli satır ATM satırı: kullanım fiyatı, vadeli fiyata en yakın olan.','The blue-framed row is the ATM row: the strike closest to the futures price.'),
      x:()=>{ const P=optPlan(), F=price(P.fid), a=atmOf(P.fid), pa=optQuote(P.fid,'P',a), dd=diffD(curDate(),expOf(P.fid)); return `${legend([['b',L('Mavi: ATM satırı ve vade seçimi','Blue: ATM row and expiry')],['s',L('Gri: kullanım fiyatı sütunu','Grey: strike column')]])}
       <ul class="cl"><li><b>${L('Vade','Expiry')}</b>: ${L(`${labelOf(P.fid)} vadeli kontratına bağlı opsiyonlar. Vadesine ${dd} gün var.`,`options on the ${labelOf(P.fid)} futures. ${dd} days to expiry.`)}</li>
       <li><b>${L('Kullanım (K)','Strike (K)')}</b>: ${L('5 €/t aralıklı fiyat basamakları.','strikes in 5 €/t steps.')}</li>
       <li><b>${L('Alış / Satış','Bid / Ask')}</b>: ${L('Primin ton başına €/t fiyatı. <b>Alırken sağdaki “Satış” fiyatını ödersin</b>, satarken soldaki “Alış” fiyatını alırsın. Aradaki fark piyasa yapıcının kazancıdır.','premium in €/t. <b>You buy at the Ask</b> and sell at the Bid. The gap is the market maker’s spread.')}</li>
       <li><b>Δ (delta)</b>: ${L('Vadeli 1 €/t oynarsa primin kaç €/t oynadığı. Put’larda eksidir.','how many €/t the premium moves per 1 €/t futures move. Negative for puts.')}</li></ul>
       <p>${L(`Şu an vadeli ${fmtN(F,2)} €/t. En yakın kullanım fiyatı ${a}, yani ATM (at the money, “paraya eşit”). ${a} put’un satış fiyatı ${fmtN(pa.ask,2)} €/t. Bir lot 50 ton olduğu için bir lot ${a} put ${fmtN(pa.ask*50)} € prim demek.`,`Futures are at ${fmtN(F,2)} €/t. The nearest strike, ${a}, is ATM (at the money). The ${a} put asks ${fmtN(pa.ask,2)} €/t. A lot is 50 t, so one lot costs ${fmtN(pa.ask*50)} € in premium.`)}</p>`; },
      why:()=>L('Opsiyonların değeri dayanak vadeli fiyattan türer; bu yüzden zincir hep o vadeli fiyatın etrafında kurulur.','Options derive their value from the underlying futures, so the chain is always centred on that price.'),
      prep:()=>optPrep(), marks:()=>{ const P=optPlan(), a=atmOf(P.fid); return [{sel:'#optFid',c:'b'},{sel:'#tOpt td.kk',c:'s'},{sel:`#tOpt tr[data-k="${a}"] td`,c:'b'},{sel:`#tOpt tr[data-k="${a}"] td.kk`,c:'b',label:'ATM'}]; }, next:true},
    {sel:'#tOpt', side:'m', wide:true, t:()=>L('3 · Para içinde, para dışında','3 · In and out of the money'),
      m:()=>L('Bir put, kullanım fiyatı vadeli fiyatın üstündeyse “para içinde”, altındaysa “para dışında”dır.','A put is in the money when its strike is above futures, out of the money when below.'),
      x:()=>{ const P=optPlan(), F=price(P.fid), a=atmOf(P.fid), ki=a+10, ko=P.putK-5, qi=optQuote(P.fid,'P',ki), qo=optQuote(P.fid,'P',ko), ii=Math.max(0,ki-F); return `${legend([['v',L('Mor: para içindeki put’lar (ITM)','Violet: in-the-money puts (ITM)')],['b',L('Mavi: ATM','Blue: ATM')],['s',L('Gri: para dışındaki put’lar (OTM)','Grey: out-of-the-money puts (OTM)')]])}
       <p>${L('Primin iki parçası var: <b>içsel değer</b> = opsiyonu bugün kullansan eline geçecek para (put için K − vadeli, eksi değilse). <b>Zaman değeri</b> = vadeye kadar fiyatın senin lehine gitme ihtimalinin bedeli.','A premium has two parts: <b>intrinsic value</b> = what you’d get by exercising today (for a put, K − futures, if positive). <b>Time value</b> = what the chance of a favourable move before expiry is worth.')}</p>
       <table class="ct"><tr><th>Put</th><th class="n">${L('Prim','Premium')}</th><th class="n">${L('İçsel','Intrinsic')}</th><th class="n">${L('Zaman','Time')}</th></tr>
       <tr><td>${ki} (ITM, ${L('para içinde','in the money')})</td><td class="n">${fmtN(qi.ask,2)}</td><td class="n">${fmtN(ii,2)}</td><td class="n">${fmtN(qi.ask-ii,2)}</td></tr>
       <tr><td>${ko} (OTM, ${L('para dışında','out of the money')})</td><td class="n">${fmtN(qo.ask,2)}</td><td class="n">0,00</td><td class="n">${fmtN(qo.ask,2)}</td></tr></table>
       <p>${L(`Para içindeki put pahalıdır çünkü içinde ${fmtN(ii,2)} €/t “gerçek para” var. Para dışındaki put ucuzdur; tamamı zaman değeridir ve fiyat düşmezse vadede sıfıra iner. Zaman değeri ATM’de en büyüktür, çünkü belirsizlik orada en fazladır. Call’larda tersi geçerli: kullanım fiyatı vadelinin altındaki call para içindedir.`,`The ITM put is expensive because it holds ${fmtN(ii,2)} €/t of “real money”. The OTM put is cheap: it’s all time value and goes to zero at expiry if the price doesn’t fall. Time value peaks at the money, where uncertainty is greatest. Calls are the mirror image: a call with a strike below futures is in the money.`)}</p>`; },
      why:()=>L('Hangi kullanım fiyatını seçtiğin, ne kadar prim ödediğini ve korumanın nereden başladığını belirler.','Your strike choice sets both what you pay and where protection starts.'),
      prep:()=>optPrep(), marks:()=>{ const P=optPlan(), F=price(P.fid), a=atmOf(P.fid), ks=strikes(P.fid), itm=ks.filter(k=>k>a), otm=ks.filter(k=>k<a);
        return [...itm.map(k=>({sel:`#tOpt tr[data-k="${k}"] td.pp`,c:'v'})),...otm.map(k=>({sel:`#tOpt tr[data-k="${k}"] td.pp`,c:'s'})),{sel:`#tOpt tr[data-k="${a}"] td.pp`,c:'b'},
          {sel:`#tOpt tr[data-k="${itm[0]}"] td.kk`,c:'v',label:'ITM'},{sel:`#tOpt tr[data-k="${otm[otm.length-1]}"] td.kk`,c:'s',label:'OTM'},{sel:`#tOpt tr[data-k="${a}"] td.kk`,c:'b',label:'ATM'}]; }, next:true},
    {sel:'#tOpt', side:'m', wide:true, t:()=>L('4 · Ödeme profili: sigortanın şekli','4 · The payoff: what insurance looks like'),
      m:()=>L('Aşağıdaki grafik vade günü vadeli fiyat nerede olursa ton başına ne kazanıp kaybedeceğini gösteriyor.','The chart shows your result per tonne for every futures price at expiry.'),
      x:()=>{ const P=optPlan(), F=price(P.fid), K=P.putK, p=optQuote(P.fid,'P',K).ask; const floor=-(F-K)-p;
        return payoffSVG(F,[{c:'#8A9BAC',dash:true,f:x=>x-F,n:L('Sadece mal (korumasız)','Grain only (unhedged)')},{c:'#3FB37F',f:x=>x-F+Math.max(0,K-x)-p,n:L(`Mal + ${K} put`,`Grain + ${K} put`)}],[{x:K,c:'#3FB37F',t:'K '+K}])+
        `<p>${L(`Gri kesikli çizgi korumasız mal: fiyat ne kadar düşerse o kadar kaybedersin. Yeşil çizgi mal + ${K} put: ${K}’nın altında çizgi <b>düzleşiyor</b>. Fiyat ne kadar düşerse düşsün zararın en fazla <b>${fmtN(-floor,2)} €/t</b>: ${fmtN(F-K,2)} €/t muafiyet (bugünkü fiyat ile K arası) + ${fmtN(p,2)} €/t prim. Fiyat yükselirse kazancın açık kalır, sadece prim kadar geriden gelir.`,`The grey dashed line is unhedged grain: the further the price falls, the more you lose. The green line is grain + the ${K} put: below ${K} it <b>goes flat</b>. However far prices fall, your loss is capped at <b>${fmtN(-floor,2)} €/t</b>: a ${fmtN(F-K,2)} €/t deductible (today’s price down to K) plus ${fmtN(p,2)} €/t premium. If prices rise, you keep the upside, just a premium behind.`)}</p>
        <p class="why">${L('Vadeli ile hedge’de çizgi tamamen yatay olurdu: düşüşte de yükselişte de sonuç sabit. Opsiyon sana asimetri satıyor: aşağıda koruma, yukarıda fırsat. Bedeli prim.','A futures hedge would make the line flat everywhere: no loss, no gain. The option sells you asymmetry: protection below, opportunity above. The premium is its price.')}</p>`; },
      why:()=>'', prep:()=>optPrep(), marks:()=>{ const P=optPlan(); return [{sel:`#tOpt tr[data-k="${P.putK}"] td.pp`,c:'g'},{sel:`#tOpt tr[data-k="${P.putK}"] td.kk`,c:'g',label:L('ÖRNEK','EXAMPLE')}]; }, next:true},
    {sel:'#tOpt', side:'m', wide:true, t:()=>L('5 · Hangi put? Seç ve al','5 · Which put? Choose and buy'),
      m:()=>{ const P=optPlan(); return L(`Yeşil çerçeveli ${P.putK} satırında, sağ taraftaki yeşil çerçeveli “Al” düğmesine bas (kullanım fiyatının altında “① PUT AL” yazıyor). Lot kutusuna ${optLots()} yazdım (${fmtN(optLots()*50)} t, malının tamamı).`,`On the green-framed ${P.putK} row, press the green-framed “Buy” button on the right (the strike is tagged “① BUY PUT”). I’ve put ${optLots()} in the lot box (${fmtN(optLots()*50)} t, all your grain).`); },
      x:()=>{ const P=optPlan(), F=price(P.fid), a=atmOf(P.fid); const rows=[a+5,a,P.putK,P.putK-5].filter((k,i,s)=>s.indexOf(k)===i);
        return `<table class="ct"><tr><th>K</th><th class="n">${L('Prim €/t','Prem. €/t')}</th><th class="n">${L('Muafiyet','Deductible')}</th><th class="n">${L('En kötü','Worst case')}</th><th class="n">${L('Toplam prim','Total prem.')}</th></tr>`+
        rows.map(k=>{ const p=optQuote(P.fid,'P',k).ask, ded=Math.max(0,F-k); return `<tr class="${k===P.putK?'pick':''}"><td>${k}${k===P.putK?' ◀':''}</td><td class="n">${fmtN(p,2)}</td><td class="n">${fmtN(ded,2)}</td><td class="n down">−${fmtN(ded+p-Math.max(0,k-F),2)}</td><td class="n">${fmtM(p*optLots()*50*S.FX)}</td></tr>`; }).join('')+`</table>
        <p>${L(`“Muafiyet”: fiyat bu kadar düşene kadar put devreye girmez. “En kötü”: fiyat çökse bile ton başına en fazla kaybın.`,`“Deductible”: how far the price must fall before the put kicks in. “Worst case”: your maximum loss per tonne even in a crash.`)}</p>
        <p>${L(`<b>Neden ${P.putK}?</b> Vadelinin biraz altında, para dışında bir put. ATM put’tan belirgin şekilde ucuz, ama asıl tehlikeye, yani büyük düşüşe karşı tam koruma veriyor. Küçük dalgalanmayı (muafiyeti) zaten baz kazancınla taşıyabilirsin. Bir tüccarı batıran küçük oynamalar değil, sert düşüşlerdir. Daha aşağıdaki put daha da ucuz ama muafiyet büyür; para içindeki put ise çoğunlukla içsel değeri, yani kendi paranı geri satın almaktır.`,`<b>Why ${P.putK}?</b> It’s a little below futures, out of the money. Clearly cheaper than the ATM put, yet fully protects against what actually hurts: a big drop. Small wiggles (the deductible) you can carry with your basis earnings. Traders are broken by crashes, not wiggles. A lower strike is cheaper still but the deductible grows; an ITM put is mostly intrinsic value, i.e. buying your own money back.`)}</p>`; },
      why:()=>'', prep:()=>{ optPrep(); $('#lotOPT').value=optLots(); renderOptions(); },
      marks:()=>{ const P=optPlan(); return [{sel:`#tOpt tr[data-k="${P.putK}"] td.pp`,c:'g'},{sel:`#tOpt tr[data-k="${P.putK}"] td.kk`,c:'g',label:L('① PUT AL','① BUY PUT')},{sel:`#tOpt tr[data-k="${P.putK}"] td.pp.act button.buy`,c:'g'},{sel:'#lotOPT',c:'g'}]; },
      done:()=>{ let lp=0; for(const k in S.opt){ const q=parseKey(k); if(q.type==='P'&&S.opt[k].lots>0) lp+=S.opt[k].lots; } return lp*50>=0.5*physLong(); },
      hint:()=>L('Put tarafı tablonun sağ yarısı. Her satırın en sağında iki düğme var: yeşil “Al”, kırmızı “Sat”. Yeşil çerçeveli satırdaki yeşil “Al”a bas.','The put side is the right half. At the far right of each row are two buttons: green “Buy” and red “Sell”. Press the green “Buy” on the green-framed row.')},
    {sel:'#risk', side:'m', wide:true, t:()=>L('6 · Delta: put ne kadar koruyor?','6 · Delta: how much does the put hedge?'),
      m:()=>L('Risk panelinde yeşil çerçeveli satır: opsiyonlarının bugünkü ton karşılığı.','The green-framed row in the risk panel: your options’ tonnage equivalent today.'),
      x:()=>{ const P=optPlan(), q=optQuote(P.fid,'P',P.putK), d=optDeltaT(), pl=physLong(); return `<p>${L(`${P.putK} put’un deltası ${fmtN(q.delta,2)}. Bu, her lotun bugün ${fmtN(Math.abs(q.delta)*50,1)} ton vadeli short gibi davrandığı anlamına gelir. Toplamda opsiyonların ${signed(d,0)} t; malın ${fmtN(pl)} t. Yani bugün fiyat riskinin yaklaşık %${fmtN(Math.min(100,Math.abs(d)/Math.max(1,pl)*100),0)}’i kapalı.`,`The ${P.putK} put has delta ${fmtN(q.delta,2)}: each lot behaves like ${fmtN(Math.abs(q.delta)*50,1)} t of short futures today. Your options total ${signed(d,0)} t against ${fmtN(pl)} t of grain, so about ${fmtN(Math.min(100,Math.abs(d)/Math.max(1,pl)*100),0)}% of your price risk is covered today.`)}</p>
       <p>${L('Bu bir eksiklik değil, opsiyonun doğası: fiyat düştükçe put para içine girer ve deltası −1’e yaklaşır, korunman tamamlanır. Fiyat yükseldikçe delta 0’a yaklaşır ve mal serbestçe kazanır. Deltanın fiyatla bu şekilde değişmesine <b>gamma</b> denir. Vadeli short ise her zaman −1’dir: ne aşağıda ne yukarıda değişir.','That’s not a gap, it’s how options work: as prices fall the put moves into the money and its delta approaches −1, completing your protection. As prices rise, delta goes towards 0 and your grain gains freely. Delta changing with price is called <b>gamma</b>. A futures short is always −1, up or down.')}</p>
       <p class="why">${L('Risk komitesi net pozisyonu deltayla ölçer. Sadece put’la korunan bir mal bugün “kısmen açık” görünür; bunu bilerek taşıdığını açıklayabilmelisin.','The risk committee measures net position with delta. Grain protected only with puts looks “partly open” today; be ready to explain that you carry it deliberately.')}</p>`; },
      why:()=>'', marks:()=>{ const P=optPlan(); return [{sel:'#risk tr:nth-child(3) td',c:'g'},{sel:'#risk tr:nth-child(3) td',c:'g',label:L('OPSİYON DELTASI','OPTION DELTA'),at:0},{sel:'#risk tr:nth-child(1) td',c:'s'}]; }, next:true},
    {sel:'#tOpt', side:'m', wide:true, t:()=>L('7 · Collar: korunmayı ucuzlat','7 · Collar: cheapen the hedge'),
      m:()=>{ const P=optPlan(); return L(`Kırmızı çerçeveli ${P.callK} satırında, soldaki kırmızı çerçeveli “Sat” düğmesine bas (kullanım fiyatının altında “② CALL SAT” yazıyor). Lot sayısı put’la aynı.`,`On the red-framed ${P.callK} row, press the red-framed “Sell” button on the left (the strike is tagged “② SELL CALL”). Same number of lots as the put.`); },
      x:()=>{ const P=optPlan(), F=price(P.fid), pp=optQuote(P.fid,'P',P.putK).ask, cb=optQuote(P.fid,'C',P.callK).bid, net=pp-cb; return `${legend([['g',L(`Yeşil: ${P.putK} put (aldığın taban)`,`Green: ${P.putK} put (your floor)`)],['r',L(`Kırmızı: ${P.callK} call (satacağın tavan)`,`Red: ${P.callK} call (the cap you sell)`)]])}
       <table class="ct"><tr><td>${L(`${P.putK} put ödediğin`,`${P.putK} put you pay`)}</td><td class="n down">−${fmtN(pp,2)} €/t</td></tr><tr><td>${L(`${P.callK} call aldığın`,`${P.callK} call you receive`)}</td><td class="n up">+${fmtN(cb,2)} €/t</td></tr><tr class="tot"><td>${L('Net maliyet','Net cost')}</td><td class="n">${fmtN(net,2)} €/t</td></tr></table>
       <p>${L(`Call satarak “fiyat ${P.callK}’nın üstüne çıkarsa oradan sonrası alıcının” demiş olursun. Karşılığında aldığın prim put’un maliyetinin %${fmtN(Math.min(100,cb/pp*100),0)}’ini karşılar. Sonuç: malının değeri vadede ${P.putK} ile ${P.callK} arasında bir <b>koridora</b> kilitlenir.`,`Selling the call says “above ${P.callK}, the upside belongs to the buyer”. The premium you collect covers ${fmtN(Math.min(100,cb/pp*100),0)}% of the put. Result: your grain is locked into a <b>corridor</b> between ${P.putK} and ${P.callK} at expiry.`)}</p>
       <p>${L(`<b>Neden ${P.callK}?</b> Vadelinin (${fmtN(F,2)}) yaklaşık ${fmtN(P.callK-F,0)} €/t üstü, para dışında. ATM call satsaydın daha çok prim alırdın ama yükselişin tamamını verirdin; o zaman vadeli satmaktan farkın kalmazdı. Daha yukarıdan call satmak az prim getirir. <b>Neden aynı lot?</b> Malından fazla call satarsan fazlası “çıplak” kalır: fiyat fırlarsa kaybı sınırsızdır ve teminat çağrısı gelir. Malın kadar sattığın call ise malının kendisiyle karşılanır.`,`<b>Why ${P.callK}?</b> About ${fmtN(P.callK-F,0)} €/t above futures (${fmtN(F,2)}), out of the money. An ATM call pays more premium but gives away all the upside, which is no better than selling futures. A higher strike brings little premium. <b>Why the same lots?</b> Calls beyond your grain are “naked”: if prices spike the loss is unlimited and margin calls follow. Calls up to your grain are covered by the grain itself.`)}</p>`; },
      why:()=>'', prep:()=>{ optPrep(); let lp=0; for(const k in S.opt){ const q=parseKey(k); if(q.type==='P'&&S.opt[k].lots>0) lp+=S.opt[k].lots; } $('#lotOPT').value=lp||optLots(); renderOptions(); },
      marks:()=>{ const P=optPlan(); return [{sel:`#tOpt tr[data-k="${P.callK}"] td.cc`,c:'r'},{sel:`#tOpt tr[data-k="${P.callK}"] td.kk`,c:'r',label:L('② CALL SAT','② SELL CALL')},{sel:`#tOpt tr[data-k="${P.callK}"] td.cc.act button.sell`,c:'r'},{sel:`#tOpt tr[data-k="${P.putK}"] td.pp`,c:'g'},{sel:`#tOpt tr[data-k="${P.putK}"] td.kk`,c:'g',label:L('① PUT ✓','① PUT ✓')}]; },
      done:()=>Object.keys(S.opt).some(k=>parseKey(k).type==='C'&&S.opt[k].lots<0), skip:true,
      hint:()=>L('Call tarafı tablonun sol yarısı. Satırın en solundaki kırmızı “Sat” düğmesi call satar.','The call side is the left half. The red “Sell” at the far left of the row sells the call.')},
    {sel:'#tOpt', side:'m', wide:true, t:()=>L('8 · Collar’ın sonucu','8 · What the collar does'),
      m:()=>L('Üç senaryoda, vade günü ton başına sonucun:','Your result per tonne at expiry in three scenarios:'),
      x:()=>{ const P=optPlan(), F=price(P.fid), pp=optQuote(P.fid,'P',P.putK).ask, cb=optQuote(P.fid,'C',P.callK).bid, hasC=Object.keys(S.opt).some(k=>parseKey(k).type==='C'&&S.opt[k].lots<0);
        const tot=x=>x-F+Math.max(0,P.putK-x)-pp+(hasC?cb-Math.max(0,x-P.callK):0);
        const sc=[F-20,F,F+20];
        return payoffSVG(F,[{c:'#8A9BAC',dash:true,f:x=>x-F,n:L('Korumasız mal','Unhedged grain')},{c:'#3FB37F',f:x=>x-F+Math.max(0,P.putK-x)-pp,n:L('Mal + put','Grain + put')}].concat(hasC?[{c:'#E2A93B',f:tot,n:'Collar'}]:[]),[{x:P.putK,c:'#3FB37F',t:'P '+P.putK}].concat(hasC?[{x:P.callK,c:'#E0675A',t:'C '+P.callK}]:[]))+
        `<table class="ct"><tr><th>${L('Vadede fiyat','Price at expiry')}</th><th class="n">${L('Mal','Grain')}</th><th class="n">Put</th>${hasC?'<th class="n">Call</th>':''}<th class="n">${L('Toplam','Total')}</th></tr>`+
        sc.map(x=>`<tr><td>${fmtN(x,0)} (${signed(x-F,0)})</td><td class="n ${sgn(x-F)}">${signed(x-F)}</td><td class="n">${signed(Math.max(0,P.putK-x)-pp)}</td>${hasC?`<td class="n">${signed(cb-Math.max(0,x-P.callK))}</td>`:''}<td class="n ${sgn(tot(x))}"><b>${signed(tot(x))}</b></td></tr>`).join('')+`</table>
        <p>${L('Düşüşte put malın kaybını karşılar. Yatay piyasada küçük bir net maliyetin olur. Yükselişte call, kazancını tavanda keser. Collar, “ne kadar kaybedebilirim” sorusuna kesin bir cevap verir ve bunu ucuza yapar.','In a fall the put covers the grain’s loss. In a flat market you carry a small net cost. In a rally the call caps your gain. A collar gives a hard answer to “how much can I lose?”, and does it cheaply.')}</p>`; },
      why:()=>'', prep:()=>optPrep(), marks:()=>{ const P=optPlan(); return [{sel:`#tOpt tr[data-k="${P.callK}"] td.cc`,c:'r'},{sel:`#tOpt tr[data-k="${P.putK}"] td.pp`,c:'g'}]; }, next:true},
    {sel:'#btnEnd', side:'m', wide:true, t:()=>L('9 · Zaman: theta','9 · Time: theta'),
      m:()=>L('İki kez “Günü bitir”e bas ve aşağıdaki değerin nasıl değiştiğini izle.','Press “End day” twice and watch the value below change.'),
      x:()=>{ const v0=S.tut.v0??optValue(), v=optValue(), F0=S.tut.F0??price(optPlan().fid), F=price(optPlan().fid); return `<table class="ct"><tr><td>${L('Opsiyon defterinin değeri, başlangıç','Option book value, at start')}</td><td class="n">${fmtM(v0)}</td></tr><tr><td>${L('Şimdi','Now')}</td><td class="n">${fmtM(v)}</td></tr><tr class="tot"><td>${L('Değişim','Change')}</td><td class="n ${sgn(v-v0)}">${fmtM(v-v0)}</td></tr><tr><td>${L('Bu sürede vadeli','Futures meanwhile')}</td><td class="n">${signed(F-F0)} €/t</td></tr></table>
       <p>${L('Fiyat hiç oynamasa bile aldığın put her gün biraz değer kaybeder: zaman değeri erir. Buna <b>theta</b> denir. Sattığın call da erir ama bu senin lehine, çünkü onu geri alman gerekirse daha ucuza alırsın. Collar’da iki etki kısmen birbirini götürür. Fiyat da oynadıysa değişimin bir kısmı deltadan gelir.','Even if prices don’t move, a bought put loses a little every day as time value melts. That is <b>theta</b>. The call you sold melts too, which helps you, since buying it back gets cheaper. In a collar the two partly cancel. If prices moved, part of the change comes from delta.')}</p>`; },
      why:()=>L('Opsiyon alan zamana karşı, satan zamanla birlikte çalışır. Vadesi kısa opsiyonların zaman değeri daha hızlı erir.','The option buyer works against time, the seller with it. Short-dated options decay faster.'),
      prep:()=>{ S.tut.v0=optValue(); S.tut.F0=price(optPlan().fid); }, mark:true, done:()=>S.day>=(S.tut.mark||0)+2, marks:()=>[{sel:'#btnEnd',c:'b',label:L('2 KEZ','TWICE')}]},
    {sel:'#tOpt', side:'m', wide:true, t:()=>L('10 · Oynaklık ve çıkış','10 · Volatility and getting out'),
      m:()=>L('Zincirin başlığındaki “zımni oynaklık”, piyasanın beklediği fiyat oynaklığıdır.','“Implied vol” in the chain header is the price swing the market expects.'),
      x:()=>`<p>${L('Kuraklık, ihracat vergisi gibi haberlerde zımni oynaklık yükselir ve tüm primler pahalanır: elindeki put’un değeri artar, sattığın call’un geri alım maliyeti de. Primin oynaklıkla değişimine <b>vega</b> denir. Bu yüzden korunmayı sakin günlerde, piyasa korkmadan almak daha ucuzdur.','News like a drought or an export duty lifts implied volatility and every premium gets dearer: your put gains, and so does the cost of buying back your call. Sensitivity to volatility is <b>vega</b>. That’s why protection is cheapest on calm days, before the market gets scared.')}</p>
       <p>${L('<b>Çıkış:</b> Malı sattığında korunmaya gerek kalmaz. Put’u “Sat” ile (alış fiyatından) geri sat, call’u “Al” ile (satış fiyatından) geri al. Bırakırsan pozisyonlar artık bir malı korumaz, spekülasyon olur; Defter ekranı da bunları öyle gösterir. Vade gününe kadar tutarsan opsiyonlar içsel değerleriyle otomatik uzlaşır.','<b>Exit:</b> once the grain is sold, the hedge has no job. Sell the put back (at the bid), buy the call back (at the ask). Left open, they no longer protect anything and become speculation; the Ledger shows them that way. Held to expiry, they settle automatically at intrinsic value.')}</p>`,
      why:()=>'', marks:()=>[{sel:'#optSub',c:'b',label:L('OYNAKLIK','VOL')}], next:true},
    {sel:'#tPos', side:'m', wide:true, t:()=>L('Ders bitti','Lesson complete'),
      m:()=>L(`Opsiyonlarının şu anki değeri ${fmtM(optValue())}.`,`Your options are worth ${fmtM(optValue())} now.`),
      x:()=>`<ul class="cl"><li>${L('<b>Put</b> = satma hakkı = malına taban. <b>Call</b> = alma hakkı; satarsan tavan verirsin.','<b>Put</b> = right to sell = a floor under your grain. <b>Call</b> = right to buy; selling one gives away a ceiling.')}</li>
       <li>${L('Prim = içsel değer + zaman değeri. Para dışındaki opsiyon ucuzdur ama muafiyeti vardır.','Premium = intrinsic + time value. OTM options are cheap but come with a deductible.')}</li>
       <li>${L('Delta opsiyonun bugünkü ton karşılığıdır ve fiyatla değişir (gamma). Theta zamanla erimedir, vega oynaklığa duyarlılıktır.','Delta is today’s tonnage equivalent and changes with price (gamma). Theta is time decay, vega is sensitivity to volatility.')}</li>
       <li>${L('Collar = put al + call sat: ucuz koruma, sınırlı kazanç. Malından fazla call satma.','Collar = buy put + sell call: cheap protection, capped upside. Never sell more calls than you hold grain.')}</li>
       <li>${L('Mal satılınca opsiyonları da kapat.','When the grain is sold, close the options too.')}</li></ul>`,
      why:()=>'', next:true, last:true}
  ],
  capraz:[
    {sel:'#tOffers', t:()=>L('Çapraz hedge dersi · mal','Cross-hedge lesson · the cargo'), m:()=>lessonCargo()?L(`Elinde ${nm(lessonCargo().o)} buğdayı var. Bu menşenin kendi likit vadelisi yok; başka bir borsayla hedge edeceğiz.`,`You hold ${nm(lessonCargo().o)} wheat. This origin has no liquid futures of its own; we’ll hedge it on another exchange.`):L('Önce bir Rus, Romen ya da Arjantin kargosu al: bu menşelerin kendi likit vadelisi yok.','First buy a Russian, Romanian or Argentine cargo: these origins have no liquid futures of their own.'), why:()=>L('Mal ile hedge aracı farklıysa buna çapraz hedge denir.','When the hedge instrument differs from the goods, it’s a cross hedge.'), done:()=>S.cargos.some(c=>unpriced(c)&&!c.sale&&ORIG[c.o].beta<1)},
    {sel:'#hcPanel', t:()=>L('1 · Hedge oranını hesapla','1 · Work out the hedge ratio'), m:()=>{ const c=lessonCargo(), st=c&&hedgeStats(c.o,'EUR'); return L(`Hesaplayıcıya ${c?nm(c.o):''} ve ${c?fmtN(unpricedQty(c.o)):''} ton yazdım. Beta, menşe fiyatının vadeli 1 $ oynadığında ortalama kaç $ oynadığıdır${st?`; Euronext için ${fmtN(st.beta,2)}`:''}. R² ise hedge etkinliğidir: vadelinin, malının fiyat hareketinin ne kadarını açıkladığı. Euronext ve CBOT satırlarını karşılaştır.`,`I’ve set the calculator to ${c?nm(c.o):''} and ${c?fmtN(unpricedQty(c.o)):''} t. Beta is how many dollars your origin price moves, on average, for a 1 $ futures move${st?`; ${fmtN(st.beta,2)} against Euronext`:''}. R² is hedge effectiveness: how much of your grain’s price movement the futures explain. Compare the Euronext and CBOT rows.`); }, why:()=>L('Hedge oranı istatistikle bulunur ve zamanla değişir; trader’lar bunu düzenli olarak yeniden hesaplar.','The hedge ratio comes from statistics and drifts over time; traders re-estimate it regularly.'), prep:()=>{ const c=lessonCargo(); if(c){ $('#hcO').value=c.o; $('#hcT').value=unpricedQty(c.o); renderHc(); } }, next:true},
    {sel:'#hcPanel', t:()=>L('2 · Beta kadar hedge et','2 · Hedge by beta'), m:()=>{ const c=lessonCargo(), st=c&&hedgeStats(c.o,'EUR'); const q=c?unpricedQty(c.o):0; return L(`Malın tamamı kadar değil, beta kadar hedge edilir: ${fmtN(q)} t × ${st?fmtN(st.beta,2):'β'} ≈ ${st?fmtN(Math.round(q*st.beta/50)):'?'} lot. Euronext satırındaki “lot sat” düğmesine bas.`,`Hedge by beta, not the full tonnage: ${fmtN(q)} t × ${st?fmtN(st.beta,2):'β'} ≈ ${st?fmtN(Math.round(q*st.beta/50)):'?'} lots. Press the “Sell” button on the Euronext row.`); }, why:()=>L('Malın fiyatı vadelinin tamamı kadar oynamıyorsa, bire bir hedge seni ters yönde riske sokar.','If your grain doesn’t move one-for-one with futures, a one-for-one hedge over-hedges you.'),
      done:()=>{ const c=lessonCargo(); if(!c) return true; const st=hedgeStats(c.o,'EUR'); let sh=0; for(const id in S.fut) sh-=S.fut[id].lots*lotT(id); return st && sh>=0.8*st.beta*unpricedQty(); }},
    {sel:'#hcPanel', t:()=>L('3 · CBOT mu, Euronext mi?','3 · CBOT or Euronext?'), m:()=>L('CBOT dolarla işlem görür: kur riski yaratmaz. Ama Chicago buğdayı Karadeniz’den uzak bir piyasadır; R² genelde daha düşüktür, yani baz riski daha büyüktür. Euronext malını daha iyi takip eder ama avroyla işlem gördüğü için kur hedge’i ister.','CBOT trades in dollars, so no FX risk. But Chicago wheat is a distant market for Black Sea grain; R² is usually lower, meaning more basis risk. Euronext tracks your grain better but trades in euros, so it needs an FX hedge.'), why:()=>L('Her hedge aracı bir riski kapatırken başka bir risk bırakır; seçim hangisini taşımayı tercih ettiğindir.','Every hedge closes one risk and leaves another; the choice is which one you prefer to carry.'), next:true},
    {sel:'#fxPanel', t:()=>L('4 · Kur riskini kapat','4 · Close the FX risk'), m:()=>L(`Net avro pozisyonun ${signed(eurExposure()/1e6,1)} M€. Tutar kutusuna yazdım; 3 ay satırında “Avro sat”a bas. CBOT ile hedge ettiysen bu adımı atlayabilirsin.`,`Your net euro exposure is ${signed(eurExposure()/1e6,1)} M€. I’ve filled in the amount; press “Sell EUR” on the 3-month row. If you hedged on CBOT, you can skip this.`), why:()=>L('Euronext hedge’inin dolar değeri kurla oynar.','The dollar value of a Euronext hedge moves with the exchange rate.'), prep:()=>{ $('#fxAmt').value=Math.max(0.5,Math.round(eurExposure()/1e5)/10); }, done:()=>physLong()===0||Math.abs(eurExposure())<=Math.max(2e6,0.25*physLong()*S.X), skip:true},
    {sel:'#risk', t:()=>L('Ders bitti','Lesson complete'), m:()=>L('Net açık pozisyonun artık sıfır değil, yaklaşık (1 − beta) × stok kadar long görünür. Bu bilinçli bir tercih: malının fiyatı vadelinin tamamı kadar oynamıyor. Limitler ton bazlı ölçülür; risk komitesine beta ile hedge ettiğini ve nedenini açıklayabilmen gerekir.','Your net open position now shows roughly (1 − beta) × stock as long. That’s deliberate: your grain doesn’t move one-for-one with futures. Limits are measured in tonnes, so be ready to explain to the risk committee that you hedged by beta, and why.'), why:()=>'', next:true, last:true}
  ],
  efp:[
    {sel:'#tOffers', t:()=>L('EFP dersi · mal','EFP lesson · the cargo'), m:()=>S.cargos.some(c=>!c.sale&&c.state!=='iptal')?L('Elinde satılmamış bir kargo var; onu baz üzerinden satacağız.','You have an unsold cargo; we’ll sell it on a basis contract.'):L('Önce FOB tekliflerinden bir kargo al.','First buy a cargo from the FOB offers.'), why:()=>L('EFP, baz üzerinden yapılan fiziki satışın vadeli tarafını kapatma yöntemidir.','EFP is how the futures side of a basis sale gets closed.'), done:()=>S.cargos.some(c=>!c.sale&&c.state!=='iptal')||!!efpCargo()},
    {sel:'#tEUR', t:()=>L('1 · Hedge et','1 · Hedge it'), m:()=>L(`Satılmamış malını Euronext’te hedge et; lot kutusuna ${Math.max(1,Math.round(nop()/50))} yazdım. Vadesi yükleme tarihinden sonra dolan bir ay seç: EFP’li alıcılar genelde ileri bir vadeyi referans alır.`,`Hedge your unsold grain on Euronext; I’ve put ${Math.max(1,Math.round(nop()/50))} in the lot box. Pick a month that expires after your loading date: EFP buyers usually reference a deferred month.`), why:()=>L('Baz üzerinden satışta fiyat sonra belirlenir; o güne kadar fiyat riski hedge ile kapalı olmalı.','On a basis sale the price is set later; until then the hedge carries the flat price risk.'), prep:()=>{ $('#lotEUR').value=Math.max(1,Math.round(nop()/50)); renderFutures(); }, done:()=>!!efpCargo() || (physLong()>0 && Math.abs(nop())<=0.15*physLong())},
    {sel:'#tBids', t:()=>L('2 · Baz üzerinden sat','2 · Sell on basis'), m:()=>L('CFR taleplerinde fiyatın altında “EFP · ay +X $” yazan bir alıcı bul ve “Sat…” ile kargonu ona sat. Bugün fiyatı değil, bazı kilitliyorsun. Uygun EFP talebi yoksa günü bitirip yarına bak.','Find a CFR bid showing “EFP · month +X $” under the price and sell your cargo to it with “Sell…”. You are locking the basis today, not the price. If no EFP bid fits, end the day and check tomorrow.'), why:()=>L('Alıcı fiyatı istediği gün sabitleme esnekliği ister; sen bazdan kazanırsın.','The buyer wants the flexibility to fix when it suits them; you earn the basis.'), done:()=>!!efpCargo(), hint:()=>{ const b=S.bids.find(x=>x.efp); return b?L(`${nm(b.d)} talebi EFP’li: ${labelOf(b.efp.fid)} ${signed(b.efp.basis)} $.`,`The ${nm(b.d)} bid is an EFP bid: ${labelOf(b.efp.fid)} ${signed(b.efp.basis)} $.`):L('Bugün EFP’li talep yok. “Günü bitir” ile yarına geç.','No EFP bids today. End the day and look tomorrow.'); }},
    {sel:'#tPos', t:()=>L('3 · Hedge’i tut, vadeyi eşle','3 · Keep the hedge, match the month'), m:()=>{ const c=efpCargo(); const fid=c&&c.sale.pricing.fid, lots=c?Math.round(c.qty/50):0; return L(`Alıcı ${fid?labelOf(fid):''} vadesini referans aldı. Short’un bu vadede yaklaşık ${lots} lot olmalı. Başka bir vadedeysen “Roll” ile bu vadeye taşı ya da kapatıp bu vadede yeniden sat. Hedge’i kapatma.`,`The buyer referenced ${fid?labelOf(fid):''}. Your short should be about ${lots} lots in that month. If it sits in another month, roll it across or close and re-sell in this month. Don’t lift the hedge.`); }, why:()=>L('EFP’de devredilen sözleşme alıcının referans vadesidir; farklı vadede tuttuğun short kapanmaz.','The EFP transfers contracts in the buyer’s reference month; a short in another month won’t be closed.'),
      done:()=>{ const c=efpCargo(); if(!c) return false; if(c.sale.pricing.fixed) return true; const p=S.fut[c.sale.pricing.fid]; return p && -p.lots>=0.8*Math.round(c.qty/50); }},
    {sel:'#btnEnd', t:()=>L('4 · Sabitlemeyi bekle','4 · Wait for the fixation'), m:()=>L('Günü bitirmeye devam et. Alıcı yükleme gününe kadar fiyatı sabitleyecek; o gün masa defterine EFP kaydı düşer ve short’un alıcıya devredilir.','Keep ending days. The buyer will fix before loading; that day an EFP entry appears in the desk log and your short is passed to the buyer.'), why:()=>L('Fiyat sabitleme zamanını alıcı seçer; sen hedge’li olduğun için hangi gün olduğu sonucunu değiştirmez.','The buyer chooses when to fix; since you’re hedged, the timing doesn’t change your result.'), done:()=>{ const c=efpCargo(); return !!(c && c.sale.pricing.fixed); }},
    {sel:'#tPos', t:()=>L('Ders bitti','Lesson complete'), m:()=>L('EFP ile short’un alıcıya devredildi ve kapandı: borsada işlem yapmadın, komisyon ödemedin, piyasayı oynatmadın. Satış fiyatın = sabitleme anındaki vadeli fiyat + baz. Hedge doğru vadede durduğu sürece fiyatın nereye gittiği sonucunu değiştirmedi; kazancın sattığın gün kilitlediğin bazdır.','The EFP passed your short to the buyer and closed it: no exchange trade, no commission, no market impact. Your sale price = futures at fixation + basis. With the hedge in the right month, wherever the price went made no difference; your result is the basis you locked on the day you sold.'), why:()=>'', next:true, last:true}
  ]
};
// ---- LAB_SC (moved verbatim from index.html v17) ----
const LAB_SC={
  up:{n:LL('Rusya ihracat vergisi: sert yükseliş','Russian export duty: sharp rally'), path:(d,r)=> d<3?r(0.8): d===3?12+r(1.5): d<9?3+r(1.5): r(1.2), vol:d=>d>=3?0.08*Math.exp(-(d-3)/10):0},
  down:{n:LL('Rekor hasat raporu: sert düşüş','Record crop report: sharp fall'), path:(d,r)=> d<3?r(0.8): d===3?-12+r(1.5): d<9?-3+r(1.5): r(1.2), vol:d=>d>=3?0.05*Math.exp(-(d-3)/10):0},
  flat:{n:LL('Sakin, yatay piyasa','Quiet, sideways market'), path:(d,r)=>r(1.1), vol:d=>-0.02},
  v:{n:LL('Önce çöküş, sonra toparlanma','Crash, then recovery'), path:(d,r)=> d<=7?-3.5+r(1.2): d<=20?1.9+r(1.1): r(1.1), vol:d=>0.06*Math.exp(-Math.abs(d-7)/6)},
  rnd:{n:LL('Rastgele (her seferinde farklı)','Random (different every time)'), path:(d,r,j)=> r(2.6)+(d===j.d?j.s:0), vol:d=>0.02}
};
// ---- GLOSS (moved verbatim from index.html v17) ----
const GLOSS=[
 ['FOB','Free On Board','Malın yükleme limanında gemiye konduğu ana kadar satıcıya ait olduğu teslim şekli. Gemiyi alıcı kiralar.','Seller delivers on board at the load port; the buyer charters the ship.'],
 ['CFR','Cost and Freight','Mal bedeli + navlun. Satıcı gemiyi kiralar; deniz riski yine yüklemede alıcıya geçer.','Goods plus freight to destination. The seller charters; risk still passes on loading.'],
 ['Baz','Basis','Fiziki fiyat ile vadeli fiyat arasındaki fark. Ekranda: fiyat eksi Euronext ön vadenin dolar karşılığı.','Physical price minus futures. On screen: price minus the Euronext front month in USD.'],
 ['Netback','Netback','Geri hesaplanan FOB: CFR satış fiyatı eksi navlun. Alış fiyatınla karşılaştırınca marjını verir.','Implied FOB: CFR sale price minus freight. Compare with your purchase price to get the margin.'],
 ['Long / Short','Long / Short','Almış olmak / satmış olmak. Mal almışsan fizikte long’sun; hedge için vadelide short açarsın.','Having bought / having sold. Owning grain makes you long physical; you hedge by going short futures.'],
 ['Hedge','Hedge','Riskten korunma: fiziki pozisyonun tersine vadeli pozisyon açıp fiyat riskini dengelemek.','Offsetting a physical position with an opposite futures position to neutralise flat price risk.'],
 ['Roll','Roll','Vadesi dolan sözleşmeyi kapatıp aynı anda bir sonraki vadeyi açmak.','Closing an expiring contract and opening the next month in one go.'],
 ['Spread','Spread','İki vade arasındaki fiyat farkı. Roll’un maliyeti ya da kazancı.','The price difference between two contract months: the cost or gain of a roll.'],
 ['Contango','Contango','İleri vadenin yakın vadeden pahalı olduğu yapı. Stok tutmayı ödüllendirir.','Deferred months above the front. The market pays for storage.'],
 ['Backwardation','Backwardation','Yakın vadenin pahalı olduğu yapı. Malı hemen satmayı ödüllendirir.','Front month above deferreds. The market pays for prompt delivery.'],
 ['Carry','Carry','Aylık taşıma farkı: ileri vadelerin ayda ne kadar pahalı ya da ucuz olduğu.','How much each further month trades above or below the previous one.'],
 ['Uzlaşma fiyatı','Settlement price','Borsanın gün sonunda ilan ettiği resmî fiyat. Teminat hesapları buna göre yapılır.','The exchange’s official end-of-day price; margin is calculated on it.'],
 ['Teminat','Margin','Borsaya yatırılan güvence: başlangıç teminatı lot başına; değişim teminatı ise her gün kâr-zarar kadar hesabına girer ya da çıkar.','Collateral at the exchange: initial margin per lot, plus daily variation margin equal to the day’s P&L.'],
 ['MtM','Mark-to-market','Pozisyonların günün piyasa fiyatıyla yeniden değerlenmesi.','Revaluing positions at today’s market prices.'],
 ['Net açık pozisyon','Net open position','Satılmamış fiziki mal + vadeli pozisyonlar (ton). Fiyat riskinin büyüklüğü.','Unsold physical plus futures and option deltas, in tonnes: the size of your price risk.'],
 ['LC','Letter of Credit','Akreditif: belgeler uygunsa alıcının bankası ödemeyi garanti eder.','The buyer’s bank guarantees payment against compliant documents.'],
 ['CAD','Cash Against Documents','Belge karşılığı ödeme: banka garantisi yok; alıcı ödeyince belgeleri alır.','The buyer pays to receive the documents; no bank guarantee.'],
 ['B/L','Bill of Lading','Konşimento: taşıma belgesi ve malın mülkiyet senedi.','Transport document and title to the goods.'],
 ['NOR','Notice of Readiness','Geminin limanda “hazırım” bildirimi. İzin verilen süre bununla başlar.','The vessel’s notice that it is ready to load or discharge; laytime starts from it.'],
 ['Laytime','Laytime','Yükleme ya da boşaltma için izin verilen süre (oyunda boşaltma için 5 gün).','Time allowed to load or discharge (5 days for discharge in the game).'],
 ['Demuraj','Demurrage','Laytime aşılınca gemi sahibine ödenen günlük ceza.','Daily penalty paid to the owner when laytime is exceeded.'],
 ['Handysize / Supramax / Panamax','Handysize / Supramax / Panamax','Gemi boyları: yaklaşık 35 bin, 63 bin ve 80 bin tona kadar. Büyük gemi ton başına ucuz taşır ama her limana giremez.','Vessel sizes up to roughly 35k, 63k and 80k t. Bigger ships are cheaper per tonne but can’t enter every port.'],
 ['DİR','Inward Processing Regime','Dahilde İşleme Rejimi: işleyip ihraç etmek şartıyla vergisiz ithalat (Türkiye).','Turkey’s duty-free import regime for wheat processed and re-exported as flour or pasta.'],
 ['Euronext / CBOT','Euronext / CBOT','Paris ve Chicago’daki buğday vadeli borsaları. Euronext €/ton, CBOT sent/bushel ile işlem görür (1 ton ≈ 36,74 bushel).','The Paris and Chicago wheat futures markets. Euronext trades in €/t, CBOT in cents/bushel (1 t ≈ 36.74 bu).'],
 ['EUR/USD','EUR/USD','Avronun dolar karşısındaki kuru. Euronext hedge’inin dolar değerini etkiler.','The euro-dollar rate; it drives the dollar value of a Euronext hedge.'],
 ['Opsiyon','Option','Belirli bir fiyattan alma (call) ya da satma (put) hakkı; zorunluluk değil. Bedeli primdir.','The right, not the obligation, to buy (call) or sell (put) at a set price, for a premium.'],
 ['Kullanım fiyatı','Strike','Opsiyon hakkının kullanılabileceği fiyat.','The price at which the option can be exercised.'],
 ['ATM','At the money','Kullanım fiyatı piyasa fiyatına en yakın opsiyon.','The strike closest to the current futures price.'],
 ['Delta (Δ)','Delta (Δ)','Vadeli fiyat 1 €/t oynayınca primin ne kadar oynadığı. Delta × lot × 50 = opsiyonun ton karşılığı.','How much the premium moves for a 1 €/t futures move. Delta × lots × 50 = tonnes equivalent.'],
 ['Theta','Theta','Opsiyonun her gün zamanla kaybettiği değer. Opsiyon alan aleyhine, satan lehine işler.','Daily time decay; it works against the buyer and for the seller.'],
 ['Vega','Vega','Oynaklık 1 puan artınca primin ne kadar arttığı.','How much the premium rises for a one-point rise in volatility.'],
 ['Zımni oynaklık','Implied volatility','Opsiyon fiyatlarının içerdiği beklenen oynaklık. Hava piyasasında ve şoklarda yükselir.','The volatility priced into options; it rises in weather markets and shocks.'],
 ['Collar','Collar','Put alıp call satarak kurulan fiyat koridoru: korunma ucuzlar, yükseliş kazancı sınırlanır.','Long put plus short call: a cheaper floor in exchange for capped upside.'],
 ['Forward','Forward','Bugünden sabitlenen ileri tarihli döviz kuru. Avro sat: avro düşerse kazanırsın.','An exchange rate fixed today for a future date. Sell EUR forward and you gain if EUR falls.'],
 ['Net avro pozisyonu','Net euro exposure','Satılmamış malın Euronext’e bağlı avro değeri artı forward işlemlerin. Kur riskinin büyüklüğü.','Euro-linked value of unsold grain plus your forwards: the size of your FX risk.'],
 ['EFP','Exchange for Physical','Fiziki karşılığı vadeli değişimi: baz üzerinden satışta alıcı fiyatı sabitlediğinde, iki tarafın vadeli pozisyonları borsa dışında aynı fiyattan takas edilir ve hedge kapanır.','When a basis buyer fixes, both sides swap futures off-exchange at the same price, closing the hedge.'],
 ['Baz üzerinden satış','Basis contract','Fiyatın “vadeli + baz” olarak belirlendiği satış. Bugün baz kilitlenir, fiyatı alıcı sonradan sabitler.','A sale priced as futures plus basis: the basis is fixed today, the buyer fixes the price later.'],
 ['Çapraz hedge','Cross hedge','Malı, kendi borsası olmayan için başka bir malın ya da piyasanın vadelisiyle hedge etmek.','Hedging goods with a different market’s futures because they have none of their own.'],
 ['Beta (hedge oranı)','Beta (hedge ratio)','Menşe fiyatının vadeli 1 $ oynadığında ortalama kaç $ oynadığı. Hedge edilecek ton = stok × beta.','How many dollars the origin price moves per 1 $ futures move. Tonnes to hedge = stock × beta.'],
 ['R²','R²','Hedge etkinliği: vadelinin, malının fiyat hareketinin ne kadarını açıkladığı. Yüksekse baz riski küçüktür.','Hedge effectiveness: the share of your grain’s price moves explained by the futures. Higher means less basis risk.'],
 ['Satıcı / alıcı notu','Seller / buyer rating','A güvenilir, C riskli. C notlu satıcı politika şokunda teslim etmeyebilir; C notlu alıcı ödemeyi geciktirebilir.','A is solid, C is risky. A C-rated seller may default after a policy shock; a C-rated buyer may pay late.']];
// ---- help (moved verbatim from index.html v17) ----
function helpHTML(){ return LANG==='en' ? `<h3>Welcome to the Grain Desk</h3>
 <p>You are the general manager of an independent grain trading house in Switzerland, with <b>USD 20m of equity</b> and a <b>USD 60m bank line</b>. The job: make money within the board’s limits without running out of cash.</p>
 <h4>How a day works</h4>
 <p>1. Futures prices tick live on screen (a session lasts about a minute and a half). Trade whenever you like.</p>
 <p>2. Buy grain from the <b>FOB offers</b>. You pay the seller on loading. Until you sell, the flat price risk is yours: hedge it by selling Euronext futures (60,000 t ≈ 1,200 lots).</p>
 <p>If this is your first time, the <b>Guide</b> walks you through step by step; when stuck, <b>Hint</b> tells you what to do given your current book (the top suggestions also sit in <b>Next moves</b> on the Overview). Every new game starts with a random scenario and objectives.</p>
 <p>3. Sell your cargo to a buyer from the <b>CFR bids</b>. The “Sell…” window shows the netback and your margin. Then lift your hedge.</p>
 <p>4. <b>End day</b> sets settlement prices, updates margin, moves ships, settles payments and sometimes brings market-moving news.</p>
 <h4>Rules</h4>
 <p>Net open position ±60,000 t, gross futures 250,000 t. Breaches go on your scorecard. Negative cash draws on the bank line at 7% a year; if the line runs out, the game ends. “Payment commitments” are unpaid grain and freight: they hit cash on loading, so count them when planning the line. Futures held to expiry are force-closed: roll them in time.</p>
 <h4>Screens</h4>
 <p><b>Overview</b> opens every session: equity, today’s P&amp;L and free liquidity, four risk gauges (net open position, gross futures, bank line, hedge ratio), the market chart and futures prices, <b>Next moves</b>, <b>Today’s best trade</b>, news, the cargo pipeline and your objectives. Green gauges are fine, amber needs watching, red is a breach. “Show” and “Open on the desk” take you straight to the right panel.</p>
 <p><b>Desk</b> is where you trade: futures, options, FX forwards, FOB offers, CFR bids, freight and your cargoes. <b>Ledger</b> shows P&amp;L per cargo, a P&amp;L bridge (where the result came from) and every closed trade. <b>Lab</b> lets you try futures, a put or a collar on the same cargo through a price shock before you risk real money.</p>
 <h4>Map</h4>
 <p>The “Map” tab shows ports, routes and your ships at sea. Click an origin, then a destination, to see freight, voyage time, chokepoints and today’s opportunities on that route.</p>
 <h4>Options and FX</h4>
 <p>Buy puts from the Euronext option chain to put a floor under your stock, or sell calls against them for a collar. A bought option risks only the premium; a sold one needs margin. Option deltas count toward your net open position. Sell EUR forwards in the FX hedge panel to cover the currency risk on dollar grain hedged on Euronext.</p>
 <h4>Tips</h4>
 <p>A trader plays basis, not flat price. Before buying, check the netback to the ports you can sell into. Check port and vessel fit, the Straits and Suez, and the buyer’s payment terms and rating. When prices spike, short futures eat cash: keep headroom on the line.</p>
 <p class="hint">All prices, freight rates and events are fictional, for training. Your progress is saved automatically; pick up where you left off each day.</p>
 <div class="mfoot"><button class="primary" data-close>Go to the desk</button></div>` : `<h3>Tahıl Masası’na hoş geldin</h3>
 <p>İsviçre’deki bağımsız bir tahıl ticaret evinin genel müdürüsün. <b>20 milyon dolar sermayen</b> ve <b>60 milyon dolarlık banka hattın</b> var. Amacın, yönetim kurulunun limitleri içinde kalıp nakitsiz kalmadan kâr etmek.</p>
 <h4>Bir gün nasıl geçer?</h4>
 <p>1. Ekranda vadeli fiyatlar canlı akar (yaklaşık bir buçuk dakikalık seans). İstediğin an işlem yapabilirsin.</p>
 <p>2. <b>FOB teklifleri</b>nden mal alırsın. Ödeme yükleme günü yapılır. Mal satılana kadar fiyat riski sendedir: Euronext’te short açarak hedge edersin (60.000 t ≈ 1.200 lot).</p>
 <p>İlk kez oynuyorsan <b>Rehber</b> seni adım adım götürür; sıkıştığında <b>İpucu</b> o anki duruma göre ne yapman gerektiğini söyler (en önemli öneriler Genel Bakış’taki <b>Sıradaki adımlar</b>da da durur). Her yeni oyun rastgele bir senaryo ve hedeflerle başlar.</p>
 <p>3. <b>CFR talepleri</b>nden bir alıcı seçip kargonu satarsın. “Sat…” penceresi netback’i ve marjını gösterir. Sonra hedge’ini kapatırsın.</p>
 <p>4. <b>Günü bitir</b>e basınca borsa uzlaşma fiyatları belirlenir, teminat hesabın güncellenir, gemiler ilerler, ödemeler yapılır ve bazen piyasayı sarsan bir haber gelir.</p>
 <h4>Kurallar</h4>
 <p>Net açık pozisyon ±60.000 ton, brüt vadeli pozisyon 250.000 ton. İhlaller karnene işlenir. Kasa eksiye düşerse banka hattını kullanırsın ve yıllık %7 faiz ödersin; hat tükenirse oyun biter. Üstteki “Ödeme taahhütleri” henüz ödenmemiş mal ve navlun bedelleridir: yükleme günü kasadan çıkar, hattını planlarken bunları da say. Vadeli sözleşmeyi son güne taşırsan zorla kapatılır: önceden roll et.</p>
 <h4>Ekranlar</h4>
 <p><b>Genel Bakış</b> her açılışta gelir: özkaynak, bugünkü kâr-zarar ve kullanılabilir nakit, dört risk göstergesi (net açık pozisyon, brüt vadeli, banka hattı, hedge oranı), piyasa grafiği ve vadeli fiyatlar, <b>Sıradaki adımlar</b>, <b>Günün fırsatı</b>, haberler, kargo akışı ve görevin. Yeşil gösterge sorun yok, turuncu dikkat, kırmızı limit aşıldı demektir. “Göster” ve “Masada aç” seni doğrudan ilgili panele götürür.</p>
 <p><b>Masa</b> işlem yaptığın yerdir: vadeli, opsiyon, kur forward’ı, FOB teklifleri, CFR talepleri, navlun ve kargoların. <b>Defter</b> her kargonun kâr-zararını, kârın nereden geldiğini gösteren köprüyü ve kapanan tüm işlemleri gösterir. <b>Laboratuvar</b>da aynı kargoyu vadeli, put ya da collar ile bir fiyat şokundan geçirip gerçek parayı riske atmadan karşılaştırırsın.</p>
 <h4>Harita</h4>
 <p>Üstteki “Harita” sekmesi limanları, rotaları ve denizdeki gemilerini gösterir. Bir menşe limanına, sonra bir varış limanına tıklayınca o rotanın navlunu, sefer süresi, geçtiği boğazlar ve bugünkü fırsatlar açılır.</p>
 <h4>Opsiyon ve kur</h4>
 <p>Euronext opsiyon zincirinden put alarak stoğuna fiyat tabanı kurabilir, call satarak collar yapabilirsin. Alınan opsiyonda kayıp primle sınırlıdır; satılan opsiyon teminat ister. Opsiyonların delta karşılığı net açık pozisyonuna eklenir. Kur hedge’i panelinden avro forward satarak, Euronext ile hedge ettiğin dolar bazlı malın kur riskini kapatırsın.</p>
 <h4>İpuçları</h4>
 <p>Tüccar fiyata değil baza oynar. Malı alırken satabileceğin limanların netback’ine bak. Liman ve gemi tipi uyumunu, Boğazlar ve Süveyş’i, alıcının ödeme şeklini ve notunu kontrol et. Fiyat sıçrayınca short vadeli pozisyonun nakit tüketir: hattında yer bırak.</p>
 <p class="hint">Bütün fiyatlar, navlunlar ve olaylar öğretim amaçlı kurgudur. İlerlemen otomatik kaydedilir; her gün kaldığın yerden devam edersin.</p>
 <div class="mfoot"><button class="primary" data-close>Masaya geç</button></div>`; }

// ---- map data (moved from map.js v17) ----
const MAP = {
 proj:{lon0:-85, lon1:146, latTop:66, latBot:-57},
 nodes:{
 NOV:[37.78,44.72], CON:[28.66,44.17], ROU:[1.1,49.44], BBL:[-62.27,-38.79],
 MER:[34.64,36.8], SAM:[36.34,41.29], DAM:[31.83,31.47], ALG:[3.06,36.78], JED:[39.17,21.48], JKT:[106.83,-6.05],
 BSE:[37.0,44.0], BSC:[33.5,43.0], BSW:[29.6,42.3], CONX:[30.0,43.6], SAMX:[36.3,41.8], BOSN:[29.2,41.3], BOS:[29.0,41.05], MAR:[28.2,40.75], DARS:[26.1,39.95],
 AEG:[25.3,38.2], AEGS:[25.6,36.8], KASOS:[26.7,35.3], KYTH:[23.0,36.0], CRETS:[25.0,34.4], MEDE:[31.5,34.0], CYS:[33.6,34.3], CYE:[35.2,35.2], PS:[32.4,31.6],
 MEDC:[18.0,35.3], SIC:[12.0,36.8], SARD:[9.5,38.1], MEDW:[5.0,37.7], ALBO:[-3.0,36.2], GIB:[-5.6,35.95], PORT:[-10.5,37.5], FIN:[-10.5,43.5], USH:[-6.0,48.4], CHAN:[-1.5,50.1], SEINE:[0.1,49.55],
 CAN:[-17.0,28.5], CVERDE:[-24.0,12.0], BRAZ:[-30.0,-8.0], RIOX:[-40.0,-28.0], BBLX:[-58.0,-40.0], SATLX:[-20.0,-38.0], CAPE:[18.5,-36.0], AGUL:[27.0,-36.0], MOZS:[38.0,-30.0], MOZ:[41.5,-20.0], MOZN:[42.5,-11.0],
 SOM:[53.0,5.0], HORN:[53.0,12.8], ADEN:[47.5,12.3], BAB:[43.35,12.55], REDS:[39.6,18.0], REDN:[35.3,26.0], SUEZS:[32.58,29.88], GS1:[33.15,28.85], GS2:[33.95,27.65], SVIC:[-9.3,36.5], JKTX:[106.5,-5.85], ARAB:[62.0,12.0], SRI:[81.0,5.0], SUNW:[100.0,-7.5], SUNDA:[105.6,-5.95], MADS:[46.0,-30.0], IOC:[80.0,-20.0]
 },
 edges:'NOV-BSE BSE-BSC BSE-SAMX BSC-BOSN BSC-SAMX BSC-CONX BSW-CONX BSW-BOSN CONX-CON SAMX-SAM BOSN-BOS BOS-MAR MAR-DARS DARS-AEG AEG-AEGS AEGS-KASOS AEGS-KYTH KASOS-CRETS KASOS-MEDE KYTH-MEDC CRETS-MEDC CRETS-MEDE MEDE-DAM MEDE-PS MEDE-CYS CYS-CYE CYE-MER MEDC-SIC SIC-SARD SARD-MEDW MEDW-ALG MEDW-ALBO ALBO-GIB GIB-SVIC SVIC-PORT CAN-SVIC PORT-FIN FIN-USH USH-CHAN CHAN-SEINE SEINE-ROU CAN-CVERDE CVERDE-BRAZ BRAZ-RIOX RIOX-BBLX BBLX-BBL BBLX-SATLX SATLX-CAPE CAPE-AGUL AGUL-MOZS MOZS-MOZ MOZ-MOZN MOZN-SOM SOM-HORN HORN-ADEN ADEN-BAB BAB-REDS REDS-JED REDS-REDN JED-REDN REDN-GS2 GS2-GS1 GS1-SUEZS SUEZS-PS ADEN-ARAB ARAB-SRI SRI-SUNW SUNW-SUNDA SUNDA-JKTX JKTX-JKT AGUL-MADS MADS-IOC IOC-SUNW',
 canal:['SUEZS','PS'],
 choke:[
  {id:'BOS', straits:true, ad:LL('Boğazlar','Turkish Straits'), at:[29.0,41.05], info:LL('İstanbul ve Çanakkale Boğazları. Karadeniz ile Akdeniz arasındaki tek geçit.','The Bosphorus and Dardanelles: the only passage between the Black Sea and the Mediterranean.')},
  {id:'SUEZ', ad:LL('Süveyş Kanalı','Suez Canal'), at:[32.5,30.6], info:LL('Akdeniz’i Kızıldeniz’e bağlar. Geçiş ücreti navluna ton başına yaklaşık 4 $ ekler.','Links the Mediterranean and the Red Sea. Transit dues add about 4 $/t to freight.')},
  {id:'GIB', ad:LL('Cebelitarık','Gibraltar'), at:[-5.6,35.95], info:LL('Akdeniz’in Atlantik’e açılan kapısı.','The Mediterranean’s gateway to the Atlantic.')},
  {id:'BAB', ad:LL('Babülmendep','Bab el-Mandeb'), at:[43.35,12.6], info:LL('Kızıldeniz’in Hint Okyanusu’na çıkışı.','The Red Sea’s exit to the Indian Ocean.')},
  {id:'CAPE', ad:LL('Ümit Burnu','Cape of Good Hope'), at:[18.6,-34.9], info:LL('Süveyş’i kullanmayan gemilerin Afrika’nın güneyinden dolaştığı rota.','The route round southern Africa for ships not using Suez.')},
  {id:'SUNDA', ad:LL('Sunda Boğazı','Sunda Strait'), at:[105.8,-6.0], info:LL('Sumatra ile Cava arasından Jakarta’ya giriş.','The approach to Jakarta between Sumatra and Java.')}
 ],
 via:[{n:LL('Boğazlar','Turkish Straits'), all:['BOS']},{n:LL('Süveyş','Suez'), all:['SUEZS','PS']},{n:LL('Cebelitarık','Gibraltar'), all:['GIB']},{n:LL('Babülmendep','Bab el-Mandeb'), all:['BAB']},{n:LL('Ümit Burnu','Cape of Good Hope'), all:['CAPE']},{n:LL('Sunda','Sunda'), all:['SUNDA']}],
 views:{ akdeniz:{n:LL('Akdeniz','Mediterranean'), box:[-9,48.5,44,29]}, karadeniz:{n:LL('Karadeniz','Black Sea'), box:[24,47.5,42,35]}, dunya:{n:LL('Dünya','World'), world:true} },
 defaultView:'akdeniz'
};

window.PRODUCTS = window.PRODUCTS || {};
window.PRODUCTS.wheat = {
  id:'wheat', order:0,
  name:LL('Buğday','Wheat'), noun:{tr:'buğday', en:'wheat', trAcc:'buğdayı'},
  BU, ORIG, DEST, DIST, INST,
  anchor:'EUR', second:'CBT',
  // Euronext is the anchor (€/t); CBOT wheat (¢/bu) = (Euronext in $ + spread cb + its own carry) / BU * 100
  price(inst, m, X, FX){ if(inst==='EUR') return X + S.carry*m; return (X*FX + S.cb + S.cbCarry*m) / BU * 100; },
  refUSD(X, FX){ return X*FX; },
  REF_USD:233,
  DYN:{vol:0.22, mean:215, mr:0.6, carryMean:1.5, carrySd:0.15, carryMax:6, cbCarryMean:1.2, cbCarrySd:0.12, cbMean:-18, cbSd:1.6},
  init:{X:212, carry:1.6, cb:-18, cbCarry:1.2, fIdx:1, histSd:3},
  b0(o, m){
    let b=ORIG[o].b0;
    if(o==='NOV' && m>=6 && m<=8) b-=3;
    if(o==='CON' && m>=6 && m<=8) b-=2;
    if(o==='BBL' && (m===11||m===0||m===1)) b-=4;
    return b;
  },
  seasonVol(m){ return [0.85,0.85,1,1.25,1.45,1.5,1.4,1.1,1,0.95,0.9,0.85][m]; },
  // unsold or unfixed physical is euro-linked: its dollar value follows Euronext × EUR/USD
  fxExpo(){ let e=0; for(const c of S.cargos) if(unpriced(c)) e+=c.qty*S.X*(c.sale?1:(ORIG[c.o].beta||1)); return e; },
  cargoSizes:[30000,50000,60000,70000], canalFee:4, LIMIT_NOP:60000, LIMIT_GROSS:250000,
  EVENTS, SCN, TUT, LESSONS, LESSON_META, GLOSS, LAB_SC, helpHTML, MAP,
  I18N:{"dFut": ["Euronext vadeli", "Euronext futures"], "hEur": ["Euronext ekmeklik buğday · €/t", "Euronext milling wheat · €/t"], "hOpt": ["Euronext opsiyon zinciri · prim €/t", "Euronext option chain · premium €/t"], "pOpt": ["Delta: vadeli fiyat 1 €/t oynadığında primin ne kadar oynadığı; aynı zamanda opsiyonun kaç ton vadeliye denk geldiği. Satırın rengi ortadaki kullanım fiyatının piyasaya en yakın (ATM) olduğunu gösterir.", "Delta: how much the premium moves for a 1 €/t futures move, and how many tonnes of futures the option is worth. The highlighted row is the strike nearest the market (ATM)."], "hCbt": ["CBOT buğday · sent/bushel", "CBOT wheat · cents/bushel"], "sEur": ["1 lot = 50 t", "1 lot = 50 t"], "sCbt": ["1 lot = 5.000 bushel ≈ 136 t", "1 lot = 5,000 bushel ≈ 136 t"]},
  TXT:{
    qualShort:LL('protein düşük','low protein'),
    qualLong:LL('proteini düşük ölçtü','found low protein'),
    fwdLesson:LL('Avro sattın: kur düşerse forward’dan kazanırsın. Euronext ile hedge edilen fiziki malın dolar değeri avroya bağlı kaldığı için, bu işlem o kur riskini kapatır. Yaklaşık tutar: satılmamış ton × Euronext fiyatı (€).','You sold euros forward: you gain if EUR falls. Physical hedged on Euronext keeps a euro-linked dollar value, so this closes that FX risk. Rough size: unsold tonnes × Euronext price (€).'),
    fxHint(){
      let phys=0; for(const c of S.cargos) if(!c.sale && c.state!=='iptal') phys+=c.qty*S.X;
      const fw=S.fwd.reduce((a,f)=>a+f.eur,0), net=phys+fw;
      return L(`Satılmamış malının avro bağlantısı ≈ ${fmtN(phys/1e6,1)} M€ · forward ${signed(fw/1e6,1)} M€ · <b>net avro pozisyonu ${signed(net/1e6,1)} M€</b>. Euronext ile hedge ettiğin dolar bazlı mal, avro düşerse dolar olarak değer kaybeder. Net sıfıra yakınsa kur riskin kapalıdır.`,
        `Euro-linked value of unsold grain ≈ ${fmtN(phys/1e6,1)} M€ · forwards ${signed(fw/1e6,1)} M€ · <b>net euro exposure ${signed(net/1e6,1)} M€</b>. Dollar-priced grain hedged on Euronext loses dollar value if EUR falls. Net close to zero means your FX risk is covered.`);
    }
  }
};
})();
