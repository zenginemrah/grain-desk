// Tahıl Masası · harita görünümü. Kıyılar elle sadeleştirilmiş, Mercator izdüşümü. Koordinatlar [boylam, enlem].
(function(){
const LLm=(tr,en)=>({tr,en});
const LAND = [
 // Batı ve Orta Avrupa, Balkanlar, Ukrayna, Rusya'nın Avrupa kısmı
 [[-5.6,36.0],[-4.4,36.7],[-1.0,37.6],[-0.3,39.5],[0.9,40.7],[2.2,41.4],[3.1,42.5],[5.4,43.3],[7.3,43.7],[8.9,44.4],[9.9,44.1],[10.3,43.5],[12.3,41.7],[14.3,40.8],[15.0,40.3],[15.7,39.6],[15.65,38.0],[16.1,38.0],[17.1,39.0],[16.6,39.8],[17.2,40.45],[18.0,40.0],[18.37,39.8],[18.5,40.15],[17.95,40.65],[16.9,41.1],[16.2,41.9],[15.0,42.0],[14.2,42.5],[13.5,43.6],[12.6,44.1],[12.3,45.4],[13.8,45.6],[13.7,44.9],[14.4,45.3],[15.2,44.1],[16.4,43.5],[18.1,42.65],[19.1,42.0],[19.45,41.3],[19.4,40.4],[20.0,39.6],[20.7,38.8],[21.7,38.25],[21.1,37.8],[21.7,36.8],[22.5,36.4],[23.1,36.45],[23.2,37.9],[24.0,37.7],[23.3,38.6],[22.9,39.4],[22.9,40.6],[23.8,40.0],[24.4,40.9],[25.9,40.85],[26.6,40.6],[26.2,40.05],[26.7,40.4],[27.0,40.6],[27.5,40.97],[28.98,41.02],[29.05,41.22],[28.1,41.6],[27.5,42.5],[27.95,43.2],[28.65,44.17],[29.6,45.2],[30.7,46.45],[31.8,46.6],[32.5,45.5],[33.5,44.6],[34.5,44.6],[35.5,45.0],[36.6,45.4],[36.8,45.1],[37.3,44.9],[37.8,44.7],[39.7,43.6],[41.6,41.6],[44.0,42.5],[47.5,43.5],[47.0,45.5],[49.0,46.6],[55.0,47.0],[60.0,55.0],[60.0,68.0],[40.0,68.0],[30.0,70.5],[25.0,71.0],[15.0,68.5],[11.0,64.0],[5.0,62.0],[5.5,58.5],[8.0,58.0],[10.5,59.3],[11.5,58.0],[12.8,56.0],[10.6,57.7],[8.6,57.1],[8.6,55.5],[8.5,53.6],[7.0,53.4],[4.8,52.9],[3.5,51.4],[1.9,51.0],[0.1,49.5],[-1.2,49.65],[-1.6,48.7],[-4.7,48.4],[-2.2,47.3],[-1.2,46.1],[-1.3,44.6],[-1.6,43.4],[-3.8,43.45],[-8.0,43.7],[-9.3,43.0],[-8.9,42.1],[-8.7,41.15],[-9.5,38.7],[-8.95,37.0],[-7.9,37.0],[-6.3,36.5]],
 // Büyük Britanya ve İrlanda
 [[-5.7,50.05],[-3.0,50.7],[1.4,51.15],[1.7,52.7],[0.3,53.5],[-0.2,54.5],[-1.6,55.6],[-2.1,57.1],[-1.8,57.6],[-3.4,58.6],[-5.0,58.6],[-6.2,57.5],[-5.6,56.3],[-4.9,55.7],[-3.2,54.9],[-3.4,54.2],[-3.0,53.4],[-4.6,53.3],[-4.1,52.3],[-5.2,51.7],[-3.2,51.4],[-4.2,51.2]],
 [[-6.0,52.2],[-6.2,53.3],[-5.9,54.6],[-7.3,55.3],[-8.5,54.9],[-10.0,54.2],[-9.9,53.5],[-10.3,51.8],[-8.5,51.6],[-6.4,52.1]],
 // Anadolu
 [[29.05,41.0],[29.1,41.22],[30.4,41.2],[31.4,41.3],[31.8,41.45],[33.3,42.0],[35.15,42.03],[36.33,41.3],[37.0,41.15],[37.9,41.0],[39.7,41.0],[40.5,41.0],[41.6,41.5],[44.8,39.7],[44.3,37.1],[42.3,37.2],[38.0,36.8],[36.6,36.2],[36.15,36.6],[35.6,36.6],[34.6,36.8],[33.9,36.3],[32.8,36.05],[32.0,36.55],[30.7,36.85],[30.4,36.2],[29.1,36.6],[28.2,36.7],[27.4,37.0],[27.25,37.85],[26.4,38.3],[27.0,38.7],[26.7,39.3],[26.1,39.5],[26.4,40.15],[26.65,40.4],[27.5,40.4],[27.97,40.35],[29.0,40.4],[29.9,40.75],[29.2,40.85]],
 // Levant ve Arap Yarımadası
 [[36.2,36.6],[35.9,35.9],[35.8,35.0],[35.5,33.9],[35.0,32.8],[34.3,31.3],[32.6,31.1],[32.55,29.95],[33.6,28.3],[34.25,27.75],[34.9,29.5],[35.7,27.6],[37.3,25.0],[38.05,24.1],[39.15,21.5],[40.9,19.1],[42.55,16.9],[43.4,13.3],[43.45,12.65],[45.0,12.8],[48.5,14.0],[49.1,14.5],[52.2,15.6],[54.0,16.9],[56.4,17.9],[59.8,22.5],[58.6,23.6],[56.4,26.2],[56.0,25.0],[55.3,25.3],[52.0,24.0],[51.6,25.3],[51.2,26.1],[50.8,24.8],[50.0,26.3],[48.0,29.4],[47.95,30.0],[44.0,33.0],[40.0,35.0],[38.0,36.5]],
 // Asya: Kafkasya, İran, Hindistan, Güneydoğu Asya, Çin, Kore, Rusya
 [[41.8,41.6],[44.8,39.7],[44.3,37.1],[42.3,37.2],[36.6,36.8],[38.5,33.0],[42.0,31.0],[46.5,29.6],[47.95,30.0],[48.8,30.0],[50.3,29.3],[50.8,28.9],[54.0,26.6],[56.3,27.2],[57.8,25.7],[62.3,25.1],[67.0,24.8],[68.9,22.4],[70.0,20.9],[72.85,19.0],[73.8,15.4],[76.25,9.95],[77.5,8.1],[78.2,8.9],[80.3,13.1],[82.3,16.6],[87.0,21.5],[88.8,21.7],[90.5,22.2],[91.8,22.3],[94.4,16.0],[96.2,16.6],[97.6,16.5],[98.5,13.0],[98.3,8.0],[100.3,5.4],[101.3,2.9],[103.85,1.3],[104.2,1.4],[103.4,4.2],[102.3,6.2],[100.3,13.5],[102.3,12.2],[104.8,8.6],[106.8,10.4],[109.2,11.8],[108.9,15.4],[108.2,16.1],[106.6,20.7],[108.4,21.6],[114.2,22.3],[117.0,23.5],[119.5,26.0],[121.9,31.0],[120.9,32.6],[119.2,34.6],[120.4,36.1],[122.6,37.4],[121.6,38.9],[124.5,39.8],[126.4,34.4],[129.3,35.2],[129.5,36.5],[130.0,42.5],[135.2,43.5],[140.5,48.5],[146.0,52.0],[146.0,68.0],[40.0,68.0],[38.5,47.0],[38.2,44.8],[40.0,43.5]],
 // Afrika
 [[32.3,31.25],[29.9,31.2],[25.2,31.6],[23.95,32.1],[20.05,32.1],[19.0,30.3],[15.6,31.6],[13.2,32.9],[11.1,33.2],[10.1,33.9],[10.8,34.7],[11.0,37.1],[10.2,36.8],[9.9,37.3],[7.8,36.9],[6.0,36.9],[5.1,36.75],[3.06,36.77],[1.0,36.5],[-0.64,35.7],[-2.2,35.1],[-5.8,35.8],[-6.8,34.0],[-7.6,33.6],[-9.6,30.4],[-13.2,27.6],[-16.9,21.5],[-17.4,14.7],[-16.8,12.4],[-13.7,9.5],[-13.2,8.5],[-11.4,6.9],[-7.5,4.4],[-4.0,5.3],[-0.2,5.55],[3.4,6.45],[6.0,4.3],[8.3,4.5],[9.7,4.05],[9.5,2.0],[9.45,0.4],[9.0,-1.0],[11.85,-4.8],[13.2,-8.8],[13.4,-12.6],[12.1,-15.2],[11.8,-17.3],[14.5,-22.95],[15.2,-26.6],[16.5,-28.6],[18.4,-33.9],[20.0,-34.8],[25.6,-34.0],[31.0,-29.85],[32.6,-25.97],[35.3,-23.8],[34.85,-19.8],[37.3,-17.8],[40.6,-15.0],[40.5,-10.5],[39.3,-6.8],[39.7,-4.05],[41.6,-1.7],[45.3,2.0],[48.5,5.5],[51.3,10.4],[51.3,11.8],[45.0,10.4],[43.15,11.6],[43.3,12.5],[42.7,13.0],[39.45,15.6],[37.2,19.6],[36.6,22.1],[35.5,23.9],[34.0,26.6],[33.8,27.25],[32.55,29.95]],
 // Adalar
 [[49.3,-12.0],[50.4,-15.3],[49.6,-18.0],[48.0,-22.5],[47.1,-24.9],[45.2,-25.5],[43.7,-23.4],[43.3,-21.3],[44.4,-17.0],[46.3,-15.7],[48.0,-14.0]],
 [[79.9,9.8],[81.8,7.5],[81.6,6.4],[80.6,5.95],[79.8,7.0]],
 [[95.3,5.6],[97.5,5.2],[100.4,2.3],[103.6,-1.0],[106.0,-3.0],[105.8,-5.9],[104.5,-5.9],[102.3,-4.0],[100.4,-1.2],[98.7,1.7],[96.0,3.9]],
 [[105.2,-6.8],[106.1,-6.0],[108.3,-6.25],[110.4,-6.9],[112.6,-6.9],[114.4,-7.7],[114.6,-8.7],[112.5,-8.4],[110.0,-8.1],[108.0,-7.8],[106.4,-7.4]],
 [[109.0,1.5],[109.6,-0.9],[110.2,-2.9],[111.8,-3.5],[114.5,-4.0],[116.3,-3.6],[116.0,-1.3],[117.6,0.8],[119.0,1.0],[118.3,5.0],[117.0,7.0],[115.3,5.3],[113.0,3.2],[111.3,2.5],[109.6,2.0]],
 [[119.4,-5.5],[118.9,-3.0],[119.8,0.2],[120.9,1.3],[124.9,1.5],[122.0,-0.9],[123.3,-0.9],[121.3,-1.9],[122.5,-4.6],[121.0,-4.0],[120.4,-5.6]],
 [[120.6,18.5],[122.3,18.5],[122.0,16.3],[121.6,14.2],[124.0,12.6],[122.0,13.6],[120.6,14.2],[119.8,16.3]],
 [[122.0,7.0],[123.5,8.6],[125.5,9.7],[126.6,7.3],[125.4,5.6],[124.0,6.4]],
 [[120.1,23.0],[121.0,25.3],[121.9,24.9],[120.9,22.0]],
 [[129.8,33.2],[131.0,31.3],[131.9,33.0],[133.0,34.1],[135.1,33.6],[136.9,34.6],[139.8,35.0],[140.9,36.9],[141.9,39.0],[141.4,41.4],[140.0,40.6],[139.0,37.9],[136.9,37.1],[135.9,35.6],[133.0,35.5],[131.0,34.3]],
 [[140.0,41.5],[141.6,42.6],[143.2,42.0],[145.5,43.3],[141.9,45.5],[140.4,43.2]],
 [[113.6,-22.0],[114.1,-26.5],[115.0,-29.5],[115.7,-32.0],[115.0,-34.3],[118.0,-35.0],[123.5,-33.9],[129.0,-31.6],[131.2,-31.5],[134.2,-32.8],[138.0,-35.0],[140.0,-37.8],[143.5,-38.8],[146.3,-39.1],[150.0,-37.5],[151.2,-33.9],[153.1,-30.4],[153.6,-28.1],[152.9,-25.3],[150.8,-22.6],[149.2,-21.1],[146.3,-19.0],[145.4,-16.2],[145.3,-14.9],[143.6,-14.0],[142.5,-10.7],[141.6,-13.3],[141.5,-17.0],[139.7,-17.6],[137.0,-15.9],[135.9,-15.2],[136.8,-12.3],[132.6,-11.5],[130.8,-12.4],[129.4,-15.0],[126.5,-14.0],[124.0,-16.4],[122.2,-18.2],[119.0,-20.0],[114.6,-21.8]],
 [[131.0,-1.4],[134.1,-0.9],[138.0,-1.6],[141.0,-2.6],[145.8,-4.9],[147.5,-6.2],[150.0,-10.3],[147.0,-10.1],[143.4,-9.0],[141.0,-9.1],[137.9,-8.4],[138.6,-6.8],[135.0,-4.4],[132.0,-2.9]],
 // Güney Amerika
 [[-77.9,7.0],[-75.5,10.6],[-71.6,12.4],[-68.0,10.5],[-64.0,10.6],[-61.5,10.2],[-60.0,8.5],[-57.1,6.0],[-54.0,5.8],[-51.6,4.2],[-50.0,1.8],[-48.4,-1.3],[-44.3,-2.5],[-41.8,-2.9],[-38.5,-3.7],[-35.2,-5.6],[-34.9,-8.0],[-37.0,-11.0],[-38.5,-13.0],[-39.0,-17.9],[-40.3,-20.3],[-41.9,-22.9],[-43.2,-22.9],[-46.3,-24.0],[-48.5,-26.0],[-48.6,-28.5],[-50.2,-30.9],[-52.1,-32.2],[-53.4,-33.7],[-54.9,-34.9],[-56.2,-34.9],[-58.4,-34.6],[-57.3,-36.0],[-56.7,-36.4],[-57.5,-38.1],[-59.0,-38.7],[-62.3,-38.8],[-62.3,-40.6],[-65.0,-40.8],[-64.9,-42.1],[-63.7,-42.8],[-65.2,-43.3],[-65.6,-45.0],[-67.6,-46.3],[-65.9,-47.8],[-68.9,-50.3],[-68.4,-52.3],[-70.0,-53.5],[-73.5,-52.5],[-74.5,-50.0],[-75.5,-46.0],[-73.8,-43.5],[-73.7,-39.5],[-73.2,-37.0],[-71.7,-33.0],[-71.4,-30.0],[-70.4,-23.6],[-70.3,-18.4],[-71.4,-17.7],[-75.2,-15.4],[-76.4,-13.4],[-77.2,-11.9],[-79.0,-8.0],[-81.2,-5.9],[-80.9,-2.2],[-80.1,0.8],[-79.0,1.6],[-77.6,3.9],[-77.4,6.6]],
 // Kuzey Amerika doğu kıyısı (kesik)
 [[-80.6,25.2],[-80.0,26.8],[-81.4,30.4],[-79.2,33.2],[-76.0,35.5],[-76.3,37.0],[-74.0,40.6],[-70.0,41.6],[-70.7,43.1],[-66.9,44.8],[-64.0,45.6],[-61.0,45.3],[-59.8,47.5],[-55.6,51.6],[-60.0,55.0],[-64.0,60.0],[-72.0,63.0],[-95.0,68.0],[-95.0,25.0]],
 // Akdeniz adaları
 [[32.3,34.75],[33.0,35.35],[34.6,35.7],[34.0,35.0],[33.0,34.6]],
 [[23.5,35.3],[24.3,35.5],[25.8,35.3],[26.3,35.1],[24.8,34.9],[23.6,35.2]],
 [[12.4,38.1],[13.4,38.2],[15.6,38.3],[15.1,37.3],[15.1,36.7],[14.3,37.0],[12.5,37.6]],
 [[8.4,39.0],[8.4,40.9],[9.2,41.25],[9.8,40.6],[9.6,39.1],[9.0,38.9]],
 [[8.6,41.4],[8.7,42.6],[9.4,43.0],[9.55,42.1],[9.2,41.4]]
];
const WATER = [
 [[47.0,45.0],[49.0,46.4],[51.3,47.0],[53.0,46.8],[53.2,45.3],[51.3,44.3],[52.7,42.6],[53.0,40.5],[52.9,39.0],[53.9,37.3],[51.0,36.7],[49.0,37.6],[49.4,40.3],[50.3,40.4],[48.5,41.8],[47.5,43.0],[47.0,44.0]],
 [[10.0,54.0],[14.0,54.0],[21.0,55.0],[21.5,57.5],[24.0,59.5],[30.0,60.0],[22.0,60.5],[21.0,64.0],[25.0,65.8],[22.0,66.0],[17.0,62.5],[18.5,59.5],[16.5,56.2],[14.0,55.4],[12.5,56.2],[10.6,57.7]],
 [[35.2,45.4],[37.5,47.1],[39.2,47.2],[38.5,46.3],[37.9,45.8],[36.8,45.3]]
];
const NODES = {
 NOV:[37.78,44.72], CON:[28.66,44.17], ROU:[1.1,49.44], BBL:[-62.27,-38.79],
 MER:[34.64,36.8], SAM:[36.34,41.29], DAM:[31.83,31.47], ALG:[3.06,36.78], JED:[39.17,21.48], JKT:[106.83,-6.05],
 BSE:[37.0,44.0], BSC:[33.5,43.0], BSW:[29.6,42.3], CONX:[30.0,43.6], SAMX:[36.3,41.8], BOSN:[29.2,41.3], BOS:[29.0,41.05], MAR:[28.2,40.75], DARS:[26.1,39.95],
 AEG:[25.3,38.2], AEGS:[25.6,36.8], KASOS:[26.7,35.3], KYTH:[23.0,36.0], CRETS:[25.0,34.4], MEDE:[31.5,34.0], CYS:[33.6,34.3], CYE:[35.2,35.2], PS:[32.4,31.6],
 MEDC:[18.0,35.3], SIC:[12.0,36.8], SARD:[9.5,38.1], MEDW:[5.0,37.7], ALBO:[-3.0,36.2], GIB:[-5.6,35.95], PORT:[-10.5,37.5], FIN:[-10.5,43.5], USH:[-6.0,48.4], CHAN:[-1.5,50.1], SEINE:[0.1,49.55],
 CAN:[-17.0,28.5], CVERDE:[-24.0,12.0], BRAZ:[-30.0,-8.0], RIOX:[-40.0,-28.0], BBLX:[-58.0,-40.0], SATLX:[-20.0,-38.0], CAPE:[18.5,-36.0], AGUL:[27.0,-36.0], MOZS:[38.0,-30.0], MOZ:[41.5,-20.0], MOZN:[42.5,-11.0],
 SOM:[53.0,5.0], HORN:[53.0,12.8], ADEN:[47.5,12.3], BAB:[43.35,12.55], REDS:[39.6,18.0], REDN:[35.3,26.0], SUEZS:[32.58,29.88], GS1:[33.15,28.85], GS2:[33.95,27.65], SVIC:[-9.3,36.5], JKTX:[106.5,-5.85], ARAB:[62.0,12.0], SRI:[81.0,5.0], SUNW:[100.0,-7.5], SUNDA:[105.6,-5.95], MADS:[46.0,-30.0], IOC:[80.0,-20.0]
};
const EDGES = 'NOV-BSE BSE-BSC BSE-SAMX BSC-BOSN BSC-SAMX BSC-CONX BSW-CONX BSW-BOSN CONX-CON SAMX-SAM BOSN-BOS BOS-MAR MAR-DARS DARS-AEG AEG-AEGS AEGS-KASOS AEGS-KYTH KASOS-CRETS KASOS-MEDE KYTH-MEDC CRETS-MEDC CRETS-MEDE MEDE-DAM MEDE-PS MEDE-CYS CYS-CYE CYE-MER MEDC-SIC SIC-SARD SARD-MEDW MEDW-ALG MEDW-ALBO ALBO-GIB GIB-SVIC SVIC-PORT CAN-SVIC PORT-FIN FIN-USH USH-CHAN CHAN-SEINE SEINE-ROU CAN-CVERDE CVERDE-BRAZ BRAZ-RIOX RIOX-BBLX BBLX-BBL BBLX-SATLX SATLX-CAPE CAPE-AGUL AGUL-MOZS MOZS-MOZ MOZ-MOZN MOZN-SOM SOM-HORN HORN-ADEN ADEN-BAB BAB-REDS REDS-JED REDS-REDN JED-REDN REDN-GS2 GS2-GS1 GS1-SUEZS SUEZS-PS ADEN-ARAB ARAB-SRI SRI-SUNW SUNW-SUNDA SUNDA-JKTX JKTX-JKT AGUL-MADS MADS-IOC IOC-SUNW'.split(' ').map(e=>e.split('-'));
const CHOKE = [
 {id:'BOS', ad:LLm('Boğazlar','Turkish Straits'), at:[29.0,41.05], info:LLm('İstanbul ve Çanakkale Boğazları. Karadeniz ile Akdeniz arasındaki tek geçit.','The Bosphorus and Dardanelles: the only passage between the Black Sea and the Mediterranean.')},
 {id:'SUEZ', ad:LLm('Süveyş Kanalı','Suez Canal'), at:[32.5,30.6], info:LLm('Akdeniz’i Kızıldeniz’e bağlar. Geçiş ücreti navluna ton başına yaklaşık 4 $ ekler.','Links the Mediterranean and the Red Sea. Transit dues add about 4 $/t to freight.')},
 {id:'GIB', ad:LLm('Cebelitarık','Gibraltar'), at:[-5.6,35.95], info:LLm('Akdeniz’in Atlantik’e açılan kapısı.','The Mediterranean’s gateway to the Atlantic.')},
 {id:'BAB', ad:LLm('Babülmendep','Bab el-Mandeb'), at:[43.35,12.6], info:LLm('Kızıldeniz’in Hint Okyanusu’na çıkışı.','The Red Sea’s exit to the Indian Ocean.')},
 {id:'CAPE', ad:LLm('Ümit Burnu','Cape of Good Hope'), at:[18.6,-34.9], info:LLm('Süveyş’i kullanmayan gemilerin Afrika’nın güneyinden dolaştığı rota.','The route round southern Africa for ships not using Suez.')},
 {id:'SUNDA', ad:LLm('Sunda Boğazı','Sunda Strait'), at:[105.8,-6.0], info:LLm('Sumatra ile Cava arasından Jakarta’ya giriş.','The approach to Jakarta between Sumatra and Java.')}
];
const MP = { lon0:-85, lon1:146 };
MP.k = 1000/((MP.lon1-MP.lon0)*Math.PI/180);
const mercY = lat => Math.log(Math.tan(Math.PI/4 + lat*Math.PI/360));
const Y0 = mercY(66);
function P(lon,lat){ return [ (lon-MP.lon0)*Math.PI/180*MP.k, (Y0-mercY(lat))*MP.k ]; }
const H = (Y0-mercY(-57))*MP.k;
const ptsAttr = poly => poly.map(([lo,la])=>P(lo,la).map(v=>v.toFixed(1)).join(',')).join(' ');
const NP = {}; for(const k in NODES) NP[k]=P(NODES[k][0],NODES[k][1]);
const ADJ = {}; for(const [a,b] of EDGES){ (ADJ[a]=ADJ[a]||[]).push(b); (ADJ[b]=ADJ[b]||[]).push(a); }
const dist2 = (a,b) => Math.hypot(NP[a][0]-NP[b][0], NP[a][1]-NP[b][1]);
function hav(a,b){ const [l1,p1]=NODES[a],[l2,p2]=NODES[b], r=Math.PI/180, d=Math.sin((p2-p1)*r/2)**2+Math.cos(p1*r)*Math.cos(p2*r)*Math.sin((l2-l1)*r/2)**2; return 2*3440*Math.asin(Math.sqrt(d)); }
const routeCache = {};
function route(o,d){
  const key=o+'-'+d; if(routeCache[key]) return routeCache[key];
  const noSuez = !DIST[o][d][1];
  const dist={}, prev={}, done=new Set(); dist[o]=0;
  while(true){
    let u=null; for(const k in dist) if(!done.has(k) && (u===null || dist[k]<dist[u])) u=k;
    if(u===null || u===d) break; done.add(u);
    for(const v of ADJ[u]||[]){ if(noSuez && ((u==='SUEZS'&&v==='PS')||(u==='PS'&&v==='SUEZS'))) continue;
      if((ORIG[v]||DEST[v]) && v!==d) continue;
      const nd=dist[u]+hav(u,v); if(dist[v]===undefined || nd<dist[v]){ dist[v]=nd; prev[v]=u; } }
  }
  const path=[d]; while(path[0]!==o){ const p=prev[path[0]]; if(!p) break; path.unshift(p); }
  const pts=path.map(k=>NP[k]); const seg=[]; let L=0;
  for(let i=1;i<pts.length;i++){ const l=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]); seg.push(l); L+=l; }
  return routeCache[key]={path, pts, seg, L, via:[]};
}
function along(r,f){
  f=Math.max(0,Math.min(1,f)); let t=f*r.L;
  for(let i=0;i<r.seg.length;i++){ if(t<=r.seg[i] || i===r.seg.length-1){ const a=r.pts[i], b=r.pts[i+1], u=r.seg[i]?Math.min(1,t/r.seg[i]):0; return {x:a[0]+(b[0]-a[0])*u, y:a[1]+(b[1]-a[1])*u, ang:Math.atan2(b[1]-a[1],b[0]-a[0])}; } t-=r.seg[i]; }
  return {x:r.pts[0][0], y:r.pts[0][1], ang:0};
}
function viaText(o,d){
  const r=route(o,d), v=[];
  if(r.path.includes('BOS')) v.push(L('Boğazlar','Turkish Straits')); if(r.path.includes('SUEZS')&&r.path.includes('PS')) v.push(L('Süveyş','Suez')); if(r.path.includes('GIB')) v.push(L('Cebelitarık','Gibraltar'));
  if(r.path.includes('BAB')) v.push(L('Babülmendep','Bab el-Mandeb')); if(r.path.includes('CAPE')) v.push(L('Ümit Burnu','Cape of Good Hope')); if(r.path.includes('SUNDA')) v.push('Sunda');
  return v;
}
const VIEWS = {
  dunya:(()=>{ return {x:0,y:0,w:1000,h:H}; })(),
  akdeniz:(()=>{ const a=P(-9,48.5), b=P(44,29); return {x:a[0],y:a[1],w:b[0]-a[0],h:b[1]-a[1]}; })(),
  karadeniz:(()=>{ const a=P(24,47.5), b=P(42,35); return {x:a[0],y:a[1],w:b[0]-a[0],h:b[1]-a[1]}; })()
};
let MV = Object.assign({}, VIEWS.akdeniz), SEL = {o:null, d:null, ship:null, choke:null}, built=false, drag=null;
const svgNS='http://www.w3.org/2000/svg';
function scale(){ return MV.w/1000; }
function shipPos(c){
  const s=c.sale; if(!s) return null;
  if(c.state==='yolda'){ const r=route(c.o,s.d), span=Math.max(1,s.arrDay-s.depDay), t=(S.day+(S.tick||0)/TICKS-s.depDay)/span, load=4/span;
    const f = t<load ? 0 : (t-load)/(1-load); const p=along(r,f); p.f=f; return p; }
  if(c.state==='bekliyor'||c.state==='stokta') return null;
  return null;
}
function buildBase(){
  const svg=document.getElementById('mapSvg');
  let h=`<defs><radialGradient id="seaG" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#0E2032"/><stop offset="1" stop-color="#08131E"/></radialGradient></defs><rect x="-200" y="-200" width="1400" height="${H+400}" fill="url(#seaG)"/>`;
  h+='<g stroke="#15283A" stroke-width="0.5" fill="none">';
  for(let lo=-75;lo<=135;lo+=15){ const a=P(lo,66), b=P(lo,-57); h+=`<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" vector-effect="non-scaling-stroke"/>`; }
  for(let la=-45;la<=60;la+=15){ const a=P(-85,la), b=P(146,la); h+=`<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" vector-effect="non-scaling-stroke"/>`; }
  h+='</g><g fill="#1A2530" stroke="#33485C" stroke-width="0.8" stroke-linejoin="round">'+LAND.map(p=>`<polygon points="${ptsAttr(p)}" vector-effect="non-scaling-stroke"/>`).join('')+'</g>';
  h+='<g fill="#0C1B2A" stroke="#33485C" stroke-width="0.8">'+WATER.map(p=>`<polygon points="${ptsAttr(p)}" vector-effect="non-scaling-stroke"/>`).join('')+'</g>';
  h+='<g id="mRoutes"></g><g id="mChoke"></g><g id="mPorts"></g><g id="mShips"></g>';
  svg.innerHTML=h; built=true;
}
function applyView(){ const svg=document.getElementById('mapSvg'); svg.setAttribute('viewBox',`${MV.x.toFixed(2)} ${MV.y.toFixed(2)} ${MV.w.toFixed(2)} ${MV.h.toFixed(2)}`); }
function routeLine(o,d,cls,w,col,dash){ const r=route(o,d); return `<polyline points="${r.pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ')}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" ${dash?`stroke-dasharray="${dash}"`:''} vector-effect="non-scaling-stroke" class="${cls}"/>`; }
function drawRoutes(){
  const s=scale(); let h='';
  for(const c of S.cargos){ if(c.sale && (c.state==='bekliyor'||c.state==='stokta'||c.state==='yolda')) h+=routeLine(c.o,c.sale.d,'',1.4,'#4C6A86','4 4'); }
  if(SEL.o){
    for(const d in DEST){ if(SEL.d && d!==SEL.d) continue;
      const r=route(SEL.o,d), on=SEL.d===d; h+=routeLine(SEL.o,d,'',on?3.2:1.6,on?'#E2A93B':'#8A6A2E');
      const m=along(r,0.55), cls=Math.min(2,ORIG[SEL.o].maxC,DEST[d].maxC), fr=freight(SEL.o,d,cls);
      const fs=11*s; h+=`<g><rect x="${(m.x-26*s).toFixed(2)}" y="${(m.y-9*s).toFixed(2)}" width="${(52*s).toFixed(2)}" height="${(16*s).toFixed(2)}" rx="${(4*s).toFixed(2)}" fill="#0E151D" stroke="#8A6A2E" stroke-width="${(0.8*s).toFixed(2)}"/><text x="${m.x.toFixed(2)}" y="${(m.y+3.5*s).toFixed(2)}" font-size="${fs.toFixed(2)}" text-anchor="middle" fill="#E2A93B" font-family="IBM Plex Mono, monospace">${fmtN(fr,1)} $</text></g>`;
    }
  }
  document.getElementById('mRoutes').innerHTML=h;
}
function drawChoke(){
  const s=scale(); let h='';
  for(const c of CHOKE){ const [x,y]=P(c.at[0],c.at[1]); const fog = c.id==='BOS' && straitsDays()>0;
    h+=`<g class="mc" data-choke="${c.id}" style="cursor:pointer"><rect x="${(x-4*s).toFixed(2)}" y="${(y-4*s).toFixed(2)}" width="${(8*s).toFixed(2)}" height="${(8*s).toFixed(2)}" transform="rotate(45 ${x.toFixed(2)} ${y.toFixed(2)})" fill="${fog?'#F0705F':'#79AEE0'}" stroke="#0E151D" stroke-width="${(1*s).toFixed(2)}"/>`+
      (MV.w<400?`<text x="${(x+7*s).toFixed(2)}" y="${(y-6*s).toFixed(2)}" font-size="${(10*s).toFixed(2)}" fill="${fog?'#F0705F':'#79AEE0'}" font-family="Inter, sans-serif">${tx(c.ad)}${fog?L(' · sis +',' · fog +')+straitsDays()+L(' gün',' d'):''}</text>`:'')+'</g>'; }
  document.getElementById('mChoke').innerHTML=h;
}
function drawPorts(){
  const s=scale(); let h='';
  const all=[...Object.keys(ORIG).map(k=>({k,t:'o'})),...Object.keys(DEST).map(k=>({k,t:'d'}))];
  for(const {k,t} of all){ const [x,y]=NP[k], info=t==='o'?ORIG[k]:DEST[k], r=(3+info.maxC*1.4)*s;
    const sel=(SEL.o===k||SEL.d===k), cong=t==='d'&&congExtra(k)>0, col=t==='o'?'#E2A93B':'#79AEE0';
    const stock=S.cargos.filter(c=>c.o===k && !c.sale && c.state!=='iptal').reduce((a,c)=>a+c.qty,0);
    h+=`<g data-port="${k}" style="cursor:pointer">`+(cong?`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${(r+5*s).toFixed(2)}" fill="none" stroke="#F0705F" stroke-width="${(1.6*s).toFixed(2)}" stroke-dasharray="${(3*s).toFixed(2)} ${(2*s).toFixed(2)}"/>`:'')+
      `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${(r+(sel?2.5*s:0)).toFixed(2)}" fill="${sel?'#F3EEE2':col}" stroke="#0E151D" stroke-width="${(1.5*s).toFixed(2)}"/>`+
      `<text x="${(x+r+4*s).toFixed(2)}" y="${(y+4*s).toFixed(2)}" font-size="${(12*s).toFixed(2)}" fill="#DCE4EC" font-weight="600" font-family="Inter, sans-serif" paint-order="stroke" stroke="#0C1722" stroke-width="${(3*s).toFixed(2)}">${nm(k)}${stock?L(` · ${fmtN(stock/1000)} bin t stok`,` · ${fmtN(stock/1000)}k t stock`):''}</text></g>`; }
  document.getElementById('mPorts').innerHTML=h;
}
function drawShips(){
  const s=scale(); let h='';
  for(const c of S.cargos){ const p=shipPos(c); if(!p || p.f<=0) continue; const sz=7*s, sel=SEL.ship===c.id;
    const a=p.ang*180/Math.PI;
    h+=`<g data-ship="${c.id}" style="cursor:pointer" transform="translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${a.toFixed(1)})"><circle r="${(sz*1.9).toFixed(2)}" fill="${sel?'rgba(243,238,226,.25)':'rgba(76,195,138,.18)'}"/><polygon points="${(sz*1.3).toFixed(2)},0 ${(-sz).toFixed(2)},${(sz*0.75).toFixed(2)} ${(-sz*0.55).toFixed(2)},0 ${(-sz).toFixed(2)},${(-sz*0.75).toFixed(2)}" fill="${sel?'#F3EEE2':'#4CC38A'}" stroke="#0E151D" stroke-width="${(0.8*s).toFixed(2)}"/></g>`; }
  for(const c of S.cargos){ if(c.state!=='bosaltmada'||!c.sale) continue; const [x,y]=NP[c.sale.d];
    h+=`<g data-ship="${c.id}" style="cursor:pointer"><rect x="${(x-9*s).toFixed(2)}" y="${(y-22*s).toFixed(2)}" width="${(18*s).toFixed(2)}" height="${(10*s).toFixed(2)}" rx="${(2*s).toFixed(2)}" fill="#E2A93B" stroke="#0E151D" stroke-width="${(0.8*s).toFixed(2)}"/></g>`; }
  document.getElementById('mShips').innerHTML=h;
}
function bestPair(o,d){ let best=null; for(const of of S.offers){ if(of.o!==o) continue; const fake={o, qty:of.qty, cls:clsOf(of.qty), loadDay:S.day+of.loadIn, buyPrice:of.price, sale:null, state:'bekliyor'};
  for(const b of S.bids){ if(b.d!==d||canSell(fake,b)) continue; const k=saleCalc(fake,b); if(!best||k.margin>best.k.margin) best={of,b,k}; } } return best; }
function card(){
  const el=document.getElementById('mapCard'); let h='';
  if(SEL.ship){ const c=S.cargos.find(x=>x.id===SEL.ship); if(c&&c.sale){ const s=c.sale, m=sp(s)-s.claim-s.freight-c.buyPrice, p=shipPos(c);
    h=`<h3>${CLS[c.cls].ad} · ${fmtN(c.qty)} t</h3><p class="hint">${nm(c.o)} → ${nm(s.d)} · ${viaText(c.o,s.d).join(', ')||L('doğrudan','direct')}</p>
     <table class="calc"><tr><td>${L('Durum','Status')}</td><td class="n">${c.state==='yolda'?L('denizde','at sea'):L('boşaltmada','discharging')}</td></tr>
     <tr><td>${L('Kalkış','Sailed')}</td><td class="n">${L('Gün','Day')} ${s.depDay+1}</td></tr><tr><td>${L('Tahmini varış','ETA')}</td><td class="n">${L('Gün','Day')} ${s.arrDay+1}${c.state==='yolda'?` (${s.arrDay-S.day} ${L('gün','d')})`:''}</td></tr>
     ${p?`<tr><td>${L('Yol','Progress')}</td><td class="n">${Math.round(p.f*100)}%</td></tr>`:''}
     <tr><td>${L('Alış FOB','Bought FOB')}</td><td class="n">${fmtN(c.buyPrice,2)} $/t</td></tr><tr><td>${L('Satış CFR','Sold CFR')}</td><td class="n">${fmtN(sp(s),2)} $/t</td></tr><tr><td>${L('Navlun','Freight')}</td><td class="n">${fmtN(s.freight,2)} $/t</td></tr>
     <tr class="total"><td>${L('Kilitli marj','Locked margin')}</td><td class="n ${sgn(m)}">${signed(m)} $/t · ${fmtM(m*c.qty)}</td></tr>
     <tr><td>${L('Ödeme','Payment')}</td><td class="n">${s.pay==='LC'?L('akreditif','letter of credit'):L('belge karşılığı','cash against documents')}${s.received?L(' · tahsil edildi',' · paid'):''}</td></tr></table>`; } }
  else if(SEL.choke){ const c=CHOKE.find(x=>x.id===SEL.choke); const fog=c.id==='BOS'&&straitsDays()>0;
    h=`<h3>${tx(c.ad)}</h3><p>${tx(c.info)}</p>${fog?`<p class="down">${L(`Şu an sis var: geçişlerde ${straitsDays()} gün ek bekleme.`,`Fog right now: ${straitsDays()} extra days for transits.`)}</p>`:''}`; }
  else if(SEL.o && SEL.d){ const o=SEL.o, d=SEL.d, [dist]=DIST[o][d], vp=voyagePlan(o,d), via=viaText(o,d), bp=bestPair(o,d);
    const rows=[1,2,3].map(c=>{ const ok=c<=ORIG[o].maxC && c<=DEST[d].maxC; return `<tr class="${ok?'':'muted'}"><td>${CLS[c].ad}</td><td class="n">${fmtN(freight(o,d,c),2)} $/t</td><td>${ok?'':L('limana sığmaz','port can’t take it')}</td></tr>`; }).join('');
    const stock=S.cargos.filter(c=>c.o===o && !c.sale && c.state!=='iptal');
    const bids=S.bids.filter(b=>b.d===d);
    h=`<h3>${nm(o)} → ${nm(d)}</h3><p class="hint">${fmtN(dist)} ${L('deniz mili','nm')} · ${L(`yaklaşık ${vp.total} gün (4 gün yükleme dahil)`,`about ${vp.total} days (incl. 4 days loading)`)}${via.length?' · '+via.join(', '):''}</p>
     <h4>${L('Navlun','Freight')}</h4><table class="calc">${rows}</table>
     ${vp.str>1?`<p class="down hint">${L(`Boğazlar’da şu an ${vp.str} gün bekleme var.`,`Currently ${vp.str} days of waiting at the Turkish Straits.`)}</p>`:''}
     <h4>${L('Bugün bu rotada','On this route today')}</h4>`+
     (bp?`<p>${L(`En iyi eşleşme: ${fmtN(bp.of.qty)} t FOB ${fmtN(bp.of.price,2)} alıp CFR ${fmtN(bidPrice(bp.b),2)}’dan satmak → navlun ${fmtN(bp.k.fr,2)}, marj`,`Best match: buy ${fmtN(bp.of.qty)} t FOB ${fmtN(bp.of.price,2)}, sell CFR ${fmtN(bidPrice(bp.b),2)} → freight ${fmtN(bp.k.fr,2)}, margin`)} <b class="${sgn(bp.k.margin)}">${signed(bp.k.margin)} $/t</b>.</p>`:`<p class="hint">${S.offers.some(x=>x.o===o)?L(`Bu menşeden teklif var ama ${nm(d)}’da uygun talep yok.`,`There are offers from this origin but no fitting bid at ${nm(d)}.`):L(`Bugün ${nm(o)}’dan teklif yok.`,`No offers from ${nm(o)} today.`)}</p>`)+
     (bids.length?`<p class="hint">${L(`${nm(d)} talepleri:`,`Bids at ${nm(d)}:`)}</p>`+bids.map(b=>{ const fit=stock.find(c=>!canSell(c,b)); const k=fit?saleCalc(fit,b):null;
        return `<div class="row" style="justify-content:space-between;margin:4px 0"><span>CFR ${fmtN(bidPrice(b),2)}${b.efp?' (EFP)':''} · ${b.pay} · ${L('alıcı','buyer')} ${b.rating}${k?` · ${L('marj','margin')} <b class="${sgn(k.margin)}">${signed(k.margin)}</b>`:''}</span><button class="sell" data-sellbid="${b.id}" ${fit?'':`disabled title="${L('Bu talebe uygun stoğun yok','No stock of yours fits this bid')}"`}>${L('Sat…','Sell…')}</button></div>`; }).join(''):'');
  }
  else if(SEL.o){ const o=SEL.o, offs=S.offers.filter(x=>x.o===o);
    h=`<h3>${nm(o)}</h3><p class="hint">${ulke(o)} · ${L('menşe limanı','origin port')} · ${L('en fazla','max')} ${CLS[ORIG[o].maxC].ad} · ${LANG==='en'?ORIG[o].kalEn:ORIG[o].kal}</p><p>${L('Navlunu görmek için bir varış limanına tıkla. Çizgilerin üstündeki rakamlar Supramax (ya da limanın alabildiği en büyük gemi) navlunudur.','Click a destination to see freight. The figures on the lines are Supramax freight (or the largest vessel the port can take).')}</p>`+
      (offs.length?`<h4>${L('Bugünkü teklifler','Today’s offers')}</h4>`+offs.map(x=>`<div class="row" style="justify-content:space-between;margin:4px 0"><span>${fmtN(x.qty)} t · FOB ${fmtN(x.price,2)} · ${x.loadIn} ${L('gün','d')} · ${L('satıcı','seller')} ${x.rating}</span><button class="buy" data-buy="${x.id}">${L('Al','Buy')}</button></div>`).join(''):`<p class="hint">${L('Bugün bu limandan teklif yok.','No offers from this port today.')}</p>`);
  }
  else if(SEL.d){ const d=SEL.d, bids=S.bids.filter(b=>b.d===d), cg=congExtra(d);
    h=`<h3>${nm(d)}</h3><p class="hint">${ulke(d)} · ${L('varış limanı','destination port')} · ${L('en fazla','max')} ${CLS[DEST[d].maxC].ad}</p>${cg?`<p class="down">${L(`Liman sıkışık: boşaltmada +${cg} gün bekleniyor.`,`Port congested: +${cg} days expected at discharge.`)}</p>`:''}<p>${L('Rota ve navlun için önce bir menşe limanı (turuncu), sonra bu limanı seç.','For route and freight, pick an origin port (amber) first, then this port.')}</p>`+
      (bids.length?`<h4>${L('Bugünkü talepler','Today’s bids')}</h4>`+bids.map(b=>`<p>CFR ${fmtN(bidPrice(b),2)}${b.efp?' (EFP)':''} · ${b.pay} · ${L('alıcı','buyer')} ${b.rating} · ${L(`${b.lastLoad-S.day} gün içinde yükleme`,`loading within ${b.lastLoad-S.day} d`)}</p>`).join(''):`<p class="hint">${L('Bugün bu limandan talep yok.','No bids at this port today.')}</p>`);
  }
  else if(window.fleetCardHTML) h=fleetCardHTML();
  else h=L(`<h3>Harita</h3><p>Turuncu noktalar menşe limanları, mavi noktalar varış limanlarıdır. Nokta büyüdükçe liman daha büyük gemi alır.</p><p>Bir menşe limanına tıkla: oradan tüm varışlara rotalar ve navlunlar çizilir. Ardından bir varış limanına tıkla: o rotanın sefer süresi, geçtiği boğazlar, gemi tiplerine göre navlunu ve bugünkü fırsatları burada görünür.</p><p>Yeşil oklar denizdeki gemilerindir; üstüne tıklayınca kargo bilgisi açılır. Mavi elmaslar boğaz ve kanallardır.</p><p class="hint">Fare tekerleğiyle yakınlaş, sürükleyerek kaydır.</p>`,
    `<h3>Map</h3><p>Amber dots are origin ports, blue dots destination ports. Bigger dots take bigger ships.</p><p>Click an origin to draw routes and freight to every destination. Then click a destination to see voyage time, chokepoints, freight by vessel size and today’s opportunities on that route.</p><p>Green arrows are your ships at sea; click one for cargo details. Blue diamonds are straits and canals.</p><p class="hint">Scroll to zoom, drag to pan.</p>`);
  el.innerHTML=h;
}
window.mapRender = function(){ if(!built) buildBase(); applyView(); drawRoutes(); drawChoke(); drawPorts(); drawShips(); card();
  document.querySelectorAll('#mapViews button').forEach(b=>b.classList.toggle('on', b.dataset.view===MV.name)); };
window.mapSelect = function(o){ SEL=Object.assign({o:null,d:null,ship:null,choke:null}, o); mapRender(); };
window.mapTick = function(){ if(built) drawShips(); };
window.mapRoute = route;
window.mapProject = P;
function setView(name){ MV=Object.assign({name}, VIEWS[name]); mapRender(); }
function svgPoint(e){ const svg=document.getElementById('mapSvg'), r=svg.getBoundingClientRect(), sc=Math.max(MV.w/r.width, MV.h/r.height), ox=(r.width*sc-MV.w)/2, oy=(r.height*sc-MV.h)/2; return [MV.x-ox+(e.clientX-r.left)*sc, MV.y-oy+(e.clientY-r.top)*sc, sc]; }
document.addEventListener('DOMContentLoaded', ()=>{});
window.mapInit = function(){
  const svg=document.getElementById('mapSvg');
  svg.addEventListener('wheel', e=>{ e.preventDefault(); const [px,py]=svgPoint(e), f=e.deltaY>0?1.2:1/1.2, nw=Math.min(1000,Math.max(60,MV.w*f)), nh=nw*MV.h/MV.w;
    MV={x:px-(px-MV.x)*nw/MV.w, y:py-(py-MV.y)*nh/MV.h, w:nw, h:nh}; mapRender(); }, {passive:false});
  svg.addEventListener('pointerdown', e=>{ drag={x:e.clientX, y:e.clientY, mv:Object.assign({},MV), moved:false}; });
  window.addEventListener('pointermove', e=>{ if(!drag) return; const r=svg.getBoundingClientRect(), sc=Math.max(MV.w/r.width, MV.h/r.height), dx=(e.clientX-drag.x)*sc, dy=(e.clientY-drag.y)*sc;
    if(Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)>4) drag.moved=true; if(drag.moved){ MV=Object.assign({}, drag.mv, {x:drag.mv.x-dx, y:drag.mv.y-dy}); applyView(); } });
  window.addEventListener('pointerup', e=>{ if(drag && drag.moved){ drag=null; mapRender(); return; } drag=null; });
  svg.addEventListener('click', e=>{
    if(drag && drag.moved) return;
    const g=e.target.closest('[data-port],[data-ship],[data-choke]');
    if(!g){ SEL={o:null,d:null,ship:null,choke:null}; mapRender(); return; }
    if(g.dataset.ship){ SEL={o:null,d:null,ship:+g.dataset.ship,choke:null}; }
    else if(g.dataset.choke){ SEL={o:null,d:null,ship:null,choke:g.dataset.choke}; }
    else { const k=g.dataset.port; SEL.ship=null; SEL.choke=null;
      if(ORIG[k]){ if(SEL.o===k){ SEL.o=null; SEL.d=null; } else { SEL.o=k; SEL.d=null; } }
      else { SEL.d = SEL.d===k ? null : k; } }
    mapRender();
  });
  document.getElementById('mapViews').addEventListener('click', e=>{ const b=e.target.closest('button'); if(b&&b.dataset.view) setView(b.dataset.view); });
  MV.name='akdeniz';
};
})();
