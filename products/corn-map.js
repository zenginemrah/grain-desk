/* Grain Desk · corn map (agent D). Extends window.PRODUCTS.corn; loaded after corn.js.
 * World map from the Americas to East Asia (lon -180..180, seam in the Pacific: lanes that cross it are drawn wrapped,
 * see route() in map.js). Port keys are fixed: origins GLF PNW SAN PAR ROS ODS, destinations CHN JPN KOR MEX ESP EGY TUR.
 * Everything else is a free waypoint. Panama (PANA-PANP) and Suez (PS-SUEZS) are the canal edges; the engine's DIST canal
 * flag blocks the Suez edge when 0, and MAP.force pins the lanes whose choice the freight model fixes (South America -> Asia
 * round the Cape, US Gulf -> Asia through Panama). A route can never cross land (tests/map.js samples every lane).
 */
(function(){
const P = window.PRODUCTS.corn;
const LL = (tr,en) => ({tr,en});
const nodes = {
  // ---- ports (origins, destinations)
  GLF:[-89.3,28.95], PNW:[-123.95,46.2], SAN:[-46.2,-24.1], PAR:[-48.3,-26.0], ROS:[-60.65,-33.07], ODS:[30.85,46.35],
  CHN:[113.9,22.2], JPN:[140.7,35.9], KOR:[126.55,35.95], MEX:[-96.05,19.2], ESP:[1.3,40.9], EGY:[31.83,31.47], TUR:[34.64,36.8],
  // ---- Gulf of Mexico, Florida Straits, Caribbean, Panama
  GLFC:[-88.0,25.5], GLFW:[-92.5,23.5], VERX:[-95.3,20.0], YUC:[-86.0,21.8], FLS:[-81.0,24.1],
  CARW:[-84.0,19.5], CARN:[-80.0,15.0], PANA:[-79.85,9.7], PANP:[-79.4,8.4], PANS:[-79.9,6.8],
  CAR4:[-76.5,12.5], CAR3:[-72.5,14.0], CAR2:[-67.5,13.0], CAR1:[-62.0,11.8], MONS:[-69.5,15.5], MONA:[-67.8,18.4],
  // ---- North Atlantic
  ATL1:[-77.5,26.8], ATL2:[-62.0,32.0], ATL3:[-40.0,37.0], SVIC:[-9.3,36.5], GIB:[-5.6,35.95], ALBO:[-3.0,36.2],
  // ---- Brazil, River Plate, South Atlantic
  SANX:[-44.0,-25.5], BRZS:[-39.5,-24.0], BRZ1:[-35.0,-15.0], BRZ2:[-32.5,-4.0], BRZ3:[-38.0,1.0], BRZ4:[-47.0,4.5], GUI:[-53.0,7.8],
  AFW1:[-22.0,15.0], AFW2:[-19.0,26.0],
  RS2:[-59.25,-33.6], RS1:[-60.2,-33.2], RS0:[-58.75,-33.93], PLA1:[-58.0,-34.4], PLA2:[-56.2,-35.4], PLAX:[-54.0,-36.3], SATL:[-20.0,-34.0],
  // ---- Cape route and Indian Ocean
  CAPE:[18.5,-36.0], AGUL:[27.0,-36.0], MADS:[46.0,-30.0], IOC:[80.0,-20.0], SUNW:[100.0,-7.5], SUNDA:[105.6,-5.95], JKTX:[106.5,-5.85],
  // ---- Mediterranean, Suez, Red Sea, Arabian Sea
  BSN:[30.6,45.0], BSW:[29.6,42.3], BOSN:[29.2,41.3], BOS:[29.0,41.05], MAR:[28.2,40.75], DARS:[26.1,39.95], AEG:[25.3,38.2], AEGS:[25.6,36.8],
  KASOS:[26.7,35.3], KYTH:[23.0,36.0], CRETS:[25.0,34.4], MEDE:[31.5,34.0], CYS:[33.6,34.3], CYE:[35.2,35.2], PS:[32.4,31.6],
  MEDC:[18.0,35.3], SIC:[12.0,36.8], SARD:[9.5,38.1], MEDW:[5.0,37.7], BALS:[0.5,38.5], BALN:[1.3,40.0],
  SUEZS:[32.58,29.88], GS1:[33.15,28.85], GS2:[33.95,27.65], REDN:[35.3,26.0], REDS:[39.6,18.0], BAB:[43.35,12.55], ADEN:[47.5,12.3], ARAB:[62.0,12.0], SRI:[81.0,5.0],
  // ---- Malacca, Karimata, South China Sea
  MALW:[94.0,6.3], MALM:[99.5,4.8], MALE:[102.0,1.6], SING:[104.3,1.1], KARI:[108.0,-2.0], KARN:[107.0,1.0], SCSS:[106.5,3.0], SCS1:[108.0,6.0], SCS2:[112.0,13.0], SCS3:[114.5,19.5],
  // ---- East Asia: Luzon Strait, Taiwan, Japan, Korea
  LUZS:[121.0,20.6], TAIE:[123.5,23.5], RYU:[127.5,27.5], HKX:[115.0,21.6], TWS:[119.2,24.0], ECS:[123.0,28.0], ECS2:[125.0,32.0],
  JPSW:[131.5,30.0], JPS:[135.0,32.2], JPSE:[139.7,33.0], JPNX:[141.8,35.4], TSU:[129.0,33.8], YSS:[127.0,33.3], YS1:[125.0,34.5], YS2:[125.3,35.9],
  // ---- Pacific (northern lane from the Columbia River, southern lane from Panama; both cross the date line)
  PNWX:[-127.0,46.0], NP1:[-150.0,49.0], NP2:[-176.0,47.0], NP3:[170.0,42.0],
  CAL1:[-126.0,37.0], BAJW:[-119.5,28.0], BAJS:[-111.0,21.0], MEXS:[-100.0,14.5], CAMS:[-90.0,11.0], CAMP:[-84.0,7.5],
  PS1:[-105.0,12.0], PS2:[-140.0,16.0], PS3:[-170.0,21.0], PS4:[165.0,22.0], PS5:[148.0,23.0]
};
const edges = [
  // Gulf of Mexico and Caribbean
  'GLF-GLFC GLF-GLFW GLFC-FLS GLFC-YUC GLFW-VERX GLFW-YUC VERX-MEX YUC-CARW CARW-CARN CARN-PANA PANA-PANP',
  'PANA-CAR4 CAR4-CAR3 CAR3-CAR2 CAR2-CAR1 CAR3-MONS MONS-MONA CAR4-MONS',
  // North Atlantic and Gibraltar
  'FLS-ATL1 ATL1-ATL2 ATL2-ATL3 MONA-ATL3 ATL3-SVIC SVIC-GIB GIB-ALBO ALBO-BALS BALS-BALN BALN-ESP MEDW-BALN MEDW-ALBO',
  // Brazil, River Plate, South Atlantic, Cape
  'SAN-SANX PAR-SANX SANX-BRZS BRZS-BRZ1 BRZ1-BRZ2 BRZ2-BRZ3 BRZ3-BRZ4 BRZ4-GUI GUI-CAR1 BRZ2-AFW1 AFW1-AFW2 AFW2-SVIC',
  'ROS-RS1 RS1-RS2 RS2-RS0 RS0-PLA1 PLA1-PLA2 PLA2-PLAX PLAX-SATL PLAX-SANX SANX-SATL SATL-CAPE CAPE-AGUL AGUL-MADS MADS-IOC IOC-SUNW SUNW-SUNDA SUNDA-JKTX JKTX-KARI KARI-KARN',
  // Black Sea, Bosphorus, Mediterranean
  'ODS-BSN BSN-BSW BSW-BOSN BOSN-BOS BOS-MAR MAR-DARS DARS-AEG AEG-AEGS AEGS-KASOS AEGS-KYTH KASOS-CRETS KASOS-MEDE KYTH-MEDC CRETS-MEDC CRETS-MEDE MEDE-EGY MEDE-PS MEDE-CYS CYS-CYE CYE-TUR',
  'MEDC-SIC SIC-SARD SARD-MEDW',
  // Suez, Red Sea, Arabian Sea, Malacca
  'PS-SUEZS SUEZS-GS1 GS1-GS2 GS2-REDN REDN-REDS REDS-BAB BAB-ADEN ADEN-ARAB ARAB-SRI SRI-MALW MALW-MALM MALM-MALE MALE-SING SING-KARN SING-SCSS KARN-SCSS SCSS-SCS1 SCS1-SCS2 SCS2-SCS3',
  // South China Sea, Taiwan, East China Sea, Korea, Japan
  'SCS3-HKX HKX-CHN HKX-TWS HKX-LUZS SCS3-LUZS LUZS-TAIE TAIE-RYU RYU-ECS TWS-ECS ECS-ECS2 ECS2-YS1 YS1-YS2 YS2-KOR RYU-JPSW JPSW-JPS JPS-JPSE JPSE-JPNX JPNX-JPN JPSW-TSU TSU-YSS YSS-YS1',
  // Pacific
  'PNW-PNWX PNWX-NP1 NP1-NP2 NP2-NP3 NP3-JPNX PNWX-CAL1 CAL1-BAJW BAJW-BAJS BAJS-MEXS MEXS-CAMS CAMS-CAMP CAMP-PANS PANS-PANP',
  'PANS-PS1 PS1-PS2 PS2-PS3 PS3-PS4 PS4-PS5 PS5-JPSE PS5-LUZS'
].join(' ');
// freight model: Gulf -> Asia through Panama, South America -> Asia round the Cape (shortest-path alone could pick either)
const force = {};
for(const d of ['CHN','JPN','KOR']){ force['GLF-'+d]=['PANA','PANP']; for(const o of ['SAN','PAR','ROS']) force[o+'-'+d]=['CAPE']; }

P.MAP = {
  proj:{lon0:-180, lon1:180, latTop:66, latBot:-50}, landFull:true, force,
  nodes, edges, canal:['SUEZS','PS'],
  choke:[
    {id:'PAN', ad:LL('Panama Kanalı','Panama Canal'), at:[-79.7,9.15], info:LL('Atlantik ile Pasifik’i birbirine bağlar: ABD Körfezi’nden ve Pasifik kıyısından Asya’ya giden mısır buradan geçer. Kuraklıkta su seviyesi düşer, geçişler kısıtlanır ve beklemeler uzar. Geçiş ücreti navluna ton başına yaklaşık 4 $ ekler.','Links the Atlantic and the Pacific: US Gulf corn bound for Asia passes here. In a drought the water level falls, transits are rationed and queues grow. Transit dues add about 4 $/t to freight.')},
    {id:'SUEZ', ad:LL('Süveyş Kanalı','Suez Canal'), at:[32.5,30.6], info:LL('Akdeniz’i Kızıldeniz’e bağlar. Karadeniz’den Asya’ya giden mısırın kısa yolu. Geçiş ücreti navluna ton başına yaklaşık 4 $ ekler.','Links the Mediterranean and the Red Sea: the short way for Black Sea corn to Asia. Transit dues add about 4 $/t to freight.')},
    {id:'BAB', ad:LL('Babülmendep','Bab el-Mandeb'), at:[43.35,12.6], info:LL('Kızıldeniz’in Hint Okyanusu’na çıkışı. Husi saldırıları nedeniyle riskli: sigorta pahalı, gemilerin bir kısmı Ümit Burnu’na yönelir.','The Red Sea’s exit to the Indian Ocean. Risky since the Houthi attacks: insurance is costly and some ships go round the Cape instead.')},
    {id:'BOS', straits:true, ad:LL('Boğazlar','Turkish Straits'), at:[29.0,41.05], info:LL('İstanbul ve Çanakkale Boğazları: Karadeniz ile Akdeniz arasındaki tek geçit. Odesa mısırı buradan çıkar.','The Bosphorus and Dardanelles: the only passage between the Black Sea and the Mediterranean. Odesa corn leaves through here.')},
    {id:'GIB', ad:LL('Cebelitarık','Gibraltar'), at:[-5.6,35.95], info:LL('Akdeniz’in Atlantik’e açılan kapısı: Amerika’dan İspanya, Mısır ve Türkiye’ye giden her yük buradan geçer.','The Mediterranean’s gateway to the Atlantic: every cargo from the Americas to Spain, Egypt or Türkiye passes here.')},
    {id:'CAPE', ad:LL('Ümit Burnu','Cape of Good Hope'), at:[18.6,-34.9], info:LL('Brezilya ve Arjantin mısırı Asya’ya Afrika’nın güneyinden dolaşarak gider; Süveyş’i kullanmayan gemilerin de rotası.','Brazilian and Argentine corn reaches Asia round southern Africa; also the way for ships avoiding Suez.')},
    {id:'MALACCA', ad:LL('Malakka Boğazı','Strait of Malacca'), at:[101.0,2.9], info:LL('Hint Okyanusu ile Güney Çin Denizi arasındaki dar geçit; Süveyş’ten gelen mısırın Asya kapısı.','The narrow link between the Indian Ocean and the South China Sea; the gate to Asia for Suez-routed corn.')}
  ],
  via:[
    {n:LL('Panama','Panama'), all:['PANA','PANP']}, {n:LL('Boğazlar','Turkish Straits'), all:['BOS']}, {n:LL('Süveyş','Suez'), all:['SUEZS','PS']},
    {n:LL('Babülmendep','Bab el-Mandeb'), all:['BAB']}, {n:LL('Cebelitarık','Gibraltar'), all:['GIB']}, {n:LL('Ümit Burnu','Cape of Good Hope'), all:['CAPE']},
    {n:LL('Malakka','Malacca'), all:['MALM']}, {n:LL('Sunda','Sunda'), all:['SUNDA']}
  ],
  views:{
    dunya:{n:LL('Dünya','World'), world:true},
    amerika:{n:LL('Amerika','Americas'), box:[-135,55,-28,-42]},
    asya:{n:LL('Asya-Pasifik','Asia-Pacific'), box:[62,50,180,-12]},
    'karadeniz-akdeniz':{n:LL('Karadeniz-Akdeniz','Black Sea–Med'), box:[-11,49,43,29]}
  },
  lab:{PAR:[1,13], KOR:[-1,0], MEX:[-1,0], EGY:[-1,0], TUR:[1,-4], ESP:[-1,0]},   // label placement [side (-1 = left of the dot), dy px]: keeps close ports readable
  defaultView:'dunya'
};
})();
