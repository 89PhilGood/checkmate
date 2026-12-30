const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),{chromium,webkit}=require('playwright');
require('node:child_process').execFileSync(process.execPath,[require('node:path').join(__dirname,'package-compare-audit.cjs')],{stdio:'inherit'});
const root=process.cwd(),out=path.join(root,'audit-screenshots');fs.mkdirSync(out,{recursive:true});
const server=http.createServer((req,res)=>{
 const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/, '')||'index.html',f=path.resolve(root,rel);
 if(!f.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
 fs.readFile(f,(err,buf)=>{if(err){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'})[path.extname(f)]||'application/octet-stream'});res.end(buf);});
});
const phone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ipad='Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const profiles=[['se',375,667,phone,'ru'],['14',390,844,phone,'uk'],['17max',440,956,phone,'en'],['14-landscape',844,390,phone,'en'],['ipad',1024,768,ipad,'uk'],['desktop',1366,768,undefined,'ru']];
const code='3017620422003',other='4006381333931';
const fixtureNetworks=['Auchan','Fozzy','Grono','METRO','NOVUS','Torba','ULTRAMARKET','VARUS','Ідеал','АТБ','Восторг','Екомаркет','Епіцентр','Копійка','Космос','МЕГАМАРКЕТ','Наш Край','Обжора','ОнDe','Сільпо','Таврія В','Фора','Чудо Маркет'];
const exact={title:'Test Product 100 г',brand:'Test',barcode:code,productId:'123',link:'https://pereplata.com.ua/product/123',offers:[...fixtureNetworks.slice(0,22).map((store,i)=>({store,price:30+i,note:''})),{store:'Чудо Маркет',price:2,note:'ціна Сходу'},{store:'Alternative product 100 г',price:1,note:'за кг, на 20 % дешевше — https://pereplata.com.ua/product/999'}]};
const wrong={...exact,title:'Another Product 200 г',barcode:other,productId:'124',offers:[{store:'Wrong fixture',price:1}]};
const second={...wrong,title:'Another Product 200 г',offers:[{store:'Auchan',price:20,note:'Terms fixture'},{store:'Fozzy',price:17,note:''},{store:'Чудо Маркет',price:1,note:''}]};
const facts={code,product_name:'Test Product',brands:'Test',quantity:'100 г',product_quantity:100,product_quantity_unit:'g',product_type:'food'};
const langs={uk:['Пропозиція стосується','Підтвердити для цього товару'],ru:['Предложение относится','Подтвердить для этого товара'],en:['Offer belongs','Confirm for this product']};
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/';let count=0;try{for(const [engine,type] of [['chromium',chromium],['webkit',webkit]]){
const browser=await type.launch({headless:true});try{
if(engine==='chromium'){
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),page=await ctx.newPage();
 try{
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.fulfill({status:503,headers:{'access-control-allow-origin':'*'},body:'fixture unavailable'}));
  await page.goto(base,{waitUntil:'load'});
  const actual=await page.evaluate(async()=>{
   const canvas=document.createElement('canvas');canvas.width=900;canvas.height=800;const c=canvas.getContext('2d');c.fillStyle='#d8d4cb';c.fillRect(0,0,900,800);c.fillStyle='#16355b';c.fillRect(130,110,640,560);c.fillStyle='#ffffff';c.textAlign='center';c.font='bold 75px Arial';c.fillText('AQUARISE',450,290);c.font='48px Arial';c.fillText('Mineral Water',450,380);c.font='bold 64px Arial';c.fillText('0.7 L',450,530);
   const engine=await loadTesseract();const worker=await engine.createWorker(['eng','ukr','rus'],1,{workerPath:new URL('./vendor/worker.min.js',location.href).href,corePath:new URL('./vendor/tesseract-core-lstm.wasm.js',location.href).href,langPath:new URL('./vendor/lang',location.href).href,workerBlobURL:false});
   try{await worker.setParameters({tessedit_pageseg_mode:11});const a=await timedRecognition(worker,canvas,25000);await worker.setParameters({tessedit_pageseg_mode:6});const b=await timedRecognition(worker,enhanceCanvas(upscaleLabel(cropCanvas(canvas,.15,.14,.71,.70)),true),25000);const texts=[a,b].map(r=>({text:r.data.text,confidence:r.data.confidence}));return {texts,assessment:assessPhotoReadings(texts)};}finally{await worker.terminate();}
  });
  assert.ok(actual.texts.some(r=>/AQUARISE/i.test(r.text)),JSON.stringify(actual));
  assert.ok(actual.texts.some(r=>/0[.,]7\s*l/i.test(r.text)),JSON.stringify(actual));
  assert.ok(actual.assessment.name.includes('AQUARISE'),JSON.stringify(actual));
  assert.ok(actual.assessment.pack&&actual.assessment.pack.unit==='l'&&actual.assessment.pack.quantity===.7,JSON.stringify(actual));
  console.log('PASS real bundled Tesseract OCR, dark label, brand and decimal litres without a camera or network provider');
  const bright=await page.evaluate(async()=>{
   const canvas=document.createElement('canvas');canvas.width=900;canvas.height=800;const c=canvas.getContext('2d');c.fillStyle='#d9dfce';c.fillRect(0,0,900,800);
   c.save();c.translate(450,400);c.rotate(.045);c.fillStyle='#fffdf2';c.fillRect(-320,-280,640,560);c.fillStyle='#23492d';c.textAlign='center';c.font='bold 72px Arial';c.fillText('МАЙСТЕР',0,-120);c.font='48px Arial';c.fillText('Молоко',0,-10);c.font='bold 68px Arial';c.fillText('900 г',0,145);c.restore();
   // A small deterministic reflection on a light label, outside its critical title/weight.
   const sheen=c.createLinearGradient(0,0,900,800);sheen.addColorStop(0,'rgba(255,255,255,0)');sheen.addColorStop(.25,'rgba(255,255,255,.17)');sheen.addColorStop(.5,'rgba(255,255,255,0)');c.fillStyle=sheen;c.fillRect(0,0,900,800);
   const engine=await loadTesseract();const worker=await engine.createWorker(['eng','ukr','rus'],1,{workerPath:new URL('./vendor/worker.min.js',location.href).href,corePath:new URL('./vendor/tesseract-core-lstm.wasm.js',location.href).href,langPath:new URL('./vendor/lang',location.href).href,workerBlobURL:false});
   try{const started=performance.now();await worker.setParameters({tessedit_pageseg_mode:11});const a=await timedRecognition(worker,canvas,25000);await worker.setParameters({tessedit_pageseg_mode:6});const b=await timedRecognition(worker,enhanceCanvas(upscaleLabel(cropCanvas(canvas,.15,.14,.71,.70)),true),25000);const texts=[a,b].map(r=>({text:r.data.text,confidence:r.data.confidence}));return {texts,assessment:assessPhotoReadings(texts),elapsed:Math.round(performance.now()-started)};}finally{await worker.terminate();}
  });
  assert.ok(bright.texts.some(r=>/МАЙСТЕР/i.test(r.text)),JSON.stringify(bright));
  assert.ok(bright.assessment.name.includes('МАЙСТЕР'),JSON.stringify(bright));
  assert.ok(bright.assessment.pack&&bright.assessment.pack.unit==='g'&&bright.assessment.pack.quantity===900,JSON.stringify(bright));
  console.log('PASS real bundled Tesseract OCR, rotated light Cyrillic label, grams and reflection',JSON.stringify(bright));
  const curved=await page.evaluate(async()=>{
   const canvas=document.createElement('canvas');canvas.width=720;canvas.height=920;const c=canvas.getContext('2d');
   c.fillStyle='#b38758';c.fillRect(0,0,720,920);const g=c.createLinearGradient(230,0,490,0);g.addColorStop(0,'#678bab');g.addColorStop(.5,'#f0f4f7');g.addColorStop(1,'#6392b8');c.fillStyle=g;c.beginPath();c.roundRect(230,130,260,660,80);c.fill();
   c.fillStyle='#162e58';c.textAlign='center';c.font='italic bold 42px Georgia';c.fillText('novaflair',360,350);c.font='bold 48px Arial';c.fillText('AIR',360,440);c.fillText('MIST',360,500);c.font='32px Arial';c.fillText('COTTON',360,560);
   c.fillStyle='#a4aab1';for(let i=0;i<35;i++){c.fillRect(260+(i%7)*28,650+Math.floor(i/7)*17,14,5)}
   const engine=await loadTesseract();const worker=await engine.createWorker(['eng','ukr','rus'],1,{workerPath:new URL('./vendor/worker.min.js',location.href).href,corePath:new URL('./vendor/tesseract-core-lstm.wasm.js',location.href).href,langPath:new URL('./vendor/lang',location.href).href,workerBlobURL:false});
   try{const readings=[];for(const [source,mode] of [[upscaleLabel(cropCanvas(canvas,.31,.28,.38,.38)),11],[enhanceCanvas(upscaleLabel(cropCanvas(canvas,.30,.28,.40,.39))),6]]){await worker.setParameters({tessedit_pageseg_mode:mode});const r=await timedRecognition(worker,source,25000,true);readings.push({text:r.data.text,confidence:r.data.confidence,words:localOCRWords(r.data.tsv)});}
   return{readings,assessment:assessPhotoReadings(readings)};}finally{await worker.terminate();}
  });
  assert.ok(curved.readings.every(r=>r.words.some(w=>w.word.toLowerCase()==='novaflair'&&w.confidence>=82)),JSON.stringify(curved));
  assert.equal(curved.assessment.brand.toLowerCase(),'novaflair',JSON.stringify(curved));
  assert.equal(curved.assessment.pack,null);assert.equal(curved.assessment.code,null);
  console.log('PASS bundled OCR lower-case logo on a synthetic glossy bottle, correct brand not generic MIST',JSON.stringify(curved.assessment));


 }finally{await ctx.close()}
}
// Actual UI: a page open across Kyiv midnight must never relabel yesterday's price as today's basket snapshot.
for(const lang of ['uk','ru','en']){
 const c=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),p=await c.newPage();let marketCalls=0,requests=0,mode='fresh',now='2026-12-27T21:59:00Z';const errors=[];
 try{
 p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:new Date('2026-12-27T21:59:00Z')});
 await p.addInitScript(lang=>{if(!localStorage.getItem('checkmate.locale.v1'))localStorage.setItem('checkmate.locale.v1',lang);},lang);
 await p.route('**/*',async r=>{const u=new URL(r.request().url());if(u.pathname==='/api/live-prices'){requests++;const retrievedAt=mode==='missing'?undefined:mode==='bad'?'invalid':mode==='future'?'2027-01-01T00:00:00Z':mode==='stale'?'2026-12-27T21:59:00Z':now;return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{products:[exact],isToday:true,retrievedAt,updated:mode==='fresh'?'latest fixture':'prior fixture',city:'Київ',source:'Pereplata',currency:'UAH'}});}
 if(u.pathname==='/api/marketplace-prices'){marketCalls++;return r.fulfill({status:503,json:{error:'fixture blocked'}});}
 if(r.request().url().startsWith(base)||['blob:','data:'].includes(u.protocol))return r.continue();
 if(u.hostname==='world.openfoodfacts.org'&&u.pathname.includes('/product/'))return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{status:1,product:facts}});
 return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{items:[],hits:[],products:[]}});});
 await p.goto(base);await p.locator('#barcode').fill(code);await p.locator('#barcodeForm button').click();await p.locator('#liveResults .basket-add').waitFor();
 assert.equal(await p.evaluate(()=>basketDay()),'2026-12-27');assert.equal(await p.evaluate(()=>catalogFresh(liveData)),true);
 assert.equal(await p.locator('#liveResults .best-tag').count(),1);
 const before=await p.locator('#liveResults .live-best').innerText();assert.ok(before.includes(await p.evaluate(()=>tr('Лучшая цена каталога сегодня · без доставки'))));
 await p.clock.fastForward(120000);now='2026-12-27T22:01:00Z';assert.equal(await p.evaluate(()=>basketDay()),'2026-12-28');assert.equal(await p.evaluate(()=>catalogFresh(liveData)),false);
 await p.locator('#liveResults .stale-catalog').waitFor();assert.equal(await p.locator('#liveResults .best-tag').count(),0);
 assert.equal(await p.locator('#liveStatus').innerText(),await p.evaluate(()=>tr('Цены не подтверждены на сегодня. Показан последний снимок; обновите поиск.')));
 assert.ok((await p.locator('#liveResults .live-best').innerText()).includes(await p.evaluate(()=>tr('Лучшая цена последнего снимка · без доставки'))));
 assert.equal(await p.locator('#liveStatus').getAttribute('class'),'status warn');
 await p.locator('#liveResults .live-best').scrollIntoViewIfNeeded();if(lang==='uk')await p.screenshot({path:path.join(out,'midnight-stale-'+engine+'.png')});
 await p.locator('#liveResults .basket-add').click();await p.locator('[data-tab=basket]').click();
 assert.equal(await p.evaluate(()=>basket.items[0].snapshot),null);assert.equal(await p.locator('#basketStores .basket-store').count(),0);
 for(const next of ['stale','missing','bad','future']){mode=next;await p.locator('#refreshBasket').click();await p.waitForFunction(()=>!document.getElementById('refreshBasket').disabled);assert.equal(await p.evaluate(()=>basket.items[0].snapshot),null,next);assert.equal(await p.locator('#basketStores .basket-store').count(),0,next);}
 mode='fresh';await p.locator('#refreshBasket').click();await p.waitForFunction(()=>!document.getElementById('refreshBasket').disabled);assert.ok(await p.locator('#basketStores .basket-store').count()>0);
 assert.equal(await p.evaluate(()=>basket.items[0].snapshot.schema),3);assert.equal(await p.evaluate(()=>basket.items[0].snapshot.day),'2026-12-28');
 await p.reload();await p.locator('#basketItems .basket-item').waitFor();assert.ok(await p.locator('#basketStores .basket-store').count()>0);
 await p.evaluate(()=>{basket.items[0].snapshot.schema=2;delete basket.items[0].snapshot.retrievedAt;saveBasket()});await p.reload();await p.locator('#basketItems .basket-item').waitFor();
 assert.equal(await p.locator('#basketStores .basket-store').count(),0);assert.equal(await p.evaluate(()=>basket.items[0].count),1);assert.equal(await p.evaluate(()=>basket.items[0].snapshot),null);assert.equal(marketCalls,0);assert.deepEqual(errors,[]);
 console.log('PASS Kyiv midnight stale prices, missing/malformed/future timestamps, migration and recovery',engine,lang,requests);
 }finally{await c.close();}
}
for(const [name,width,height,ua,lang] of profiles){
const c=await browser.newContext({viewport:{width,height},...(ua?{userAgent:ua}:{}),isMobile:!!ua,hasTouch:!!ua,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce'}),p=await c.newPage(),errors=[];let priceCalls=0,marketCalls=0,basketFail=false,requestedNames=[],basketConflict=false,dialogChoice='accept',dialogs=0,pauseBasketOther=false,releaseBasketOther=null;
try{
p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>{dialogs++;return dialogChoice==='dismiss'?d.dismiss():d.accept();});
await p.addInitScript(lang=>{if(!localStorage.getItem('checkmate.locale.v1'))localStorage.setItem('checkmate.locale.v1',lang);Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:()=>Promise.reject(new DOMException('denied','NotAllowedError'))}});window.BarcodeDetector=class{async detect(){return []}};window.Tesseract={async createWorker(){return {async setParameters(){},async recognize(){window.__recognitionStarted=true;await new Promise(r=>setTimeout(r,window.__cmOCRFixture?30:900));const sample=window.__cmOCRFixture?.shift();return {data:sample||{text:'OLD PHOTO PRODUCT 200 g',confidence:99}};},async terminate(){}}}};},lang);
await p.route('**/*',async r=>{
const u=new URL(r.request().url());
if(u.protocol==='blob:'||u.protocol==='data:')return r.continue(); // Local preview bytes; not a provider request.
if(u.pathname==='/api/marketplace-prices'){marketCalls++;const q=u.searchParams.get('q')||'';if(q.toLowerCase().includes('quota fixture'))return r.fulfill({status:429,json:{error:'free_limit_reached'}});const relevant=/novaflair/i.test(q);return r.fulfill({json:{offers:relevant?[{id:'12345',market:'prom',title:'Novaflair Air Mist Cotton 185 мл',brand:'Novaflair',seller:'Fixture seller',price:350,currency:'UAH',link:'https://prom.ua/ua/p12345-fixture.html',available:true,from:false},{id:'23456',market:'rozetka',title:'Novaflair Cotton 300 мл',brand:'Novaflair',seller:'Fixture seller',price:275,currency:'UAH',link:'https://rozetka.com.ua/ua/23456/p23456/',available:false,from:false},{id:'34567',market:'hotline',title:'Novaflair Air Mist Cotton 185 мл',brand:'Novaflair',seller:'',price:320,currency:'UAH',link:'https://hotline.ua/ua/household-air-fresheners/novaflair-cotton/',available:null,from:true,offersCount:3,fetchedAt:'2026-12-26T12:00:00Z'},{id:'999',market:'prom',title:'Wrong brand Novaflair knock-off',brand:'Glade',seller:'Wrong',price:1,currency:'UAH',link:'https://prom.ua/ua/p999-wrong.html',available:true}]:[],checkedAt:'2026-12-27T05:26:58Z',cached:false,partial:false,sourceStatus:[{market:'prom',available:true,upstreamCached:false},{market:'rozetka',available:true,upstreamCached:false}]}});}
if(u.pathname==='/api/live-prices'){priceCalls++;const requested=u.searchParams.get('code'),q=u.searchParams.get('q');if(q){requestedNames.push(q);if(/novaflair/i.test(q)){const matching={title:'Novaflair Cotton Mist 200 мл',brand:'Novaflair',productId:'125',link:'https://pereplata.com.ua/product/125',offers:[{store:'Auchan',price:20}]};const unrelated={...matching,brand:'Glade',title:'Glade Cotton Mist 200 мл',productId:'126'};return r.fulfill({json:{products:u.searchParams.get('city')==='all'?[unrelated,matching]:[unrelated],isToday:true,retrievedAt:new Date().toISOString(),updated:'26 грудня 2026',city:u.searchParams.get('city')==='all'?'Україна':'Київ',source:'Pereplata',currency:'UAH'}});}}if(pauseBasketOther&&requested===other)await new Promise(resolve=>releaseBasketOther=resolve);if(basketFail&&requested===other)return r.fulfill({status:503,body:'unavailable'});return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{products:requested===code?[wrong,basketConflict?{...exact,title:'Test Product 200 г'}:exact]:requested===other?[second]:[],isToday:true,retrievedAt:new Date().toISOString(),updated:'28 грудня о 17:22',city:'місто Київ',source:'Pereplata',currency:'UAH'}});}
if(r.request().url().startsWith(base))return r.continue();
if(u.hostname==='prices.openfoodfacts.org')return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{items:[]}});
if(u.hostname==='world.openfoodfacts.org'&&u.pathname.includes('/product/'))return r.fulfill({headers:{'access-control-allow-origin':'*'},json:u.pathname.endsWith(code)?{status:1,product:basketConflict?{...facts,quantity:'200 г',product_quantity:200}:facts}:{status:0}});
return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{hits:[],products:[]}});
});
await p.goto(base,{waitUntil:'load'});
const amounts=await p.evaluate(()=>[
 ocrCandidates('1 299,00 грн'),
 ocrCandidates('₴ 2\u202f499.50\n₴499.00'),
 ocrCandidates('1\u00a0234,25 UAH'),
 ocrCandidates('1234567 грн\n99,999 грн\n12 34 грн\n500 г\n20%'),
 ocrCandidates('ціна 129,50 грн\n79,99 грн'),
 ocrCandidates('PRODUCT 200 г\n1 299,00'),
 ocrCandidates('129,90 грн/кг'),
 ocrCandidates('Економія 30,00 грн'),
 ocrCandidates('34.99 грн/100 г\n49,90'),
 ocrCandidates('1’299,50 грн'),
 ocrCandidates("1'29,50 грн"),
 ocrCandidates('Цена за 100 г 34,99 грн\nСкидка 30,00 грн'),
 ocrCandidates('Save 30.00 UAH\nOld price 50.00 UAH\nPrice 35.00 UAH')
]);
assert.deepEqual(amounts,[[1299],[2499.5,499],[1234.25],[],[129.5,79.99],[1299],[],[],[49.9],[1299.5],[],[],[35]],'OCR must preserve full amounts and exclude unit rates and savings');
assert.equal(await p.evaluate(()=>ocrPack('34.99 грн/100 г')),null,'unit-rate denominator is not package size');
await p.evaluate(()=>{document.getElementById('ocrReview').hidden=false;applyPhotoFields('TEST PRODUCT\n200 г\n1 299,50 грн');});
assert.equal(await p.locator('#shelfPrice').inputValue(),'','OCR candidates require a human selection');
assert.equal(await p.locator('#quantity').inputValue(),'200');
assert.equal(await p.locator('#priceChoices button').count(),1);
await p.locator('#priceChoices button').click();
assert.equal(await p.locator('#shelfPrice').inputValue(),'1299.5','confirmed OCR price applied to existing UI');
await p.evaluate(()=>applyPhotoFields('Економія 30,00 грн'));
assert.equal(await p.locator('#shelfPrice').inputValue(),'1299.5','OCR never overwrites confirmed or manually entered price without tap');
assert.equal(await p.locator('#priceChoices button').count(),0);
await p.locator('#resetScan').click();

await p.locator('#startCamera').click();await p.waitForFunction(()=>document.getElementById('scanStatus').className.includes('warn'));
assert.equal(await p.locator('#liveScanner').isHidden(),true);
await p.locator('#barcode').fill('3017620422004');await p.locator('#barcodeForm button').click();assert.equal(priceCalls,0);
await p.locator('#barcode').fill(code);await p.locator('#barcodeForm button').click();
await p.locator('#liveResults .live-offer').first().waitFor();assert.equal(await p.locator('#liveResults .live-offer').count(),23);assert.equal(await p.locator('#liveResults .regional-offer').count(),1);assert.equal(await p.locator('#liveResults').getByText('Alternative product 100 г',{exact:false}).count(),0);assert.ok((await p.locator('#liveResults .live-best').innerText()).includes('Auchan'));assert.equal(marketCalls,0,'complete free catalogue lookup does not consume marketplace credits');
assert.equal(await p.locator('#liveResults').getByText('Wrong fixture',{exact:false}).count(),0);
const localizedMeta={uk:['Дані оновлено: 28 грудня о 17:22 (Київ).',' · місто Київ','ціна Сходу'],ru:['Данные обновлены: 28 декабря в 17:22 (Киев).',' · город Киев','цена Востока'],en:['Data updated: 28 December at 17:22 (Kyiv).',' · City of Kyiv','East region price']};
for(const displayLang of ['uk','ru','en']){
 await p.locator('#appLang').selectOption(displayLang);
 const date=p.locator('#liveResults .source-date'),city=p.locator('#liveResults .source-city'),note=p.locator('#liveResults .regional-offer .source-note');
 assert.equal(await date.textContent(),localizedMeta[displayLang][0]);assert.equal(await city.textContent(),localizedMeta[displayLang][1]);assert.equal(await note.textContent(),localizedMeta[displayLang][2]);
 assert.equal(await date.getAttribute('title'),'28 грудня о 17:22');assert.equal(await city.getAttribute('title'),'місто Київ');assert.equal(await note.getAttribute('title'),'ціна Сходу');
 assert.equal(await p.locator('#liveResults .regional-offer strong').textContent(),'Чудо Маркет');assert.ok((await p.locator('#liveResults .live-result h4').first().textContent()).includes('Test Product 100 г'));
 if(name==='14'&&engine==='chromium')await p.locator('#liveResults').screenshot({path:path.join(out,'source-metadata-'+displayLang+'.png')});
}
await p.locator('#appLang').selectOption(lang);
assert.equal(marketCalls,0,'locale changes never trigger paid marketplace requests');

await p.waitForFunction(()=>document.getElementById('productName').value==='Test Product'&&!document.getElementById('productDetails').open);await p.locator('#productDetails summary').click();await p.locator('#productName').waitFor();
assert.equal(await p.locator('#productName').inputValue(),'Test Product');
await p.evaluate(code=>{document.getElementById('ocrReview').hidden=false;applyPhotoFields('129,90 грн/кг\nЕкономія 30,00 грн',code);},code);
assert.equal(await p.locator('#priceChoices button').count(),0);
assert.equal(await p.locator('#shelfPrice').inputValue(),'');
assert.ok(!(await p.locator('#liveResults .live-best').textContent()).match(/\d+\.\d+%/),'rate-only price cannot produce catalog savings');
await p.evaluate(code=>applyPhotoFields('34.99 грн/100 г\n49,90',code),code);
assert.equal(await p.locator('#shelfPrice').inputValue(),'','plain amount not confirmed');
assert.equal(await p.locator('#priceChoices button').count(),1);
await p.locator('#priceChoices button').click();
assert.equal(await p.locator('#shelfPrice').inputValue(),'49.9');
assert.ok((await p.locator('#liveResults .live-best').textContent()).match(/\d+\.\d+%/),'confirmed package price enables comparison');
await p.locator('#shelfPrice').fill('70');
await p.locator('.more-results summary').click();await p.locator('#offerStore').fill('Verified fixture');await p.locator('#offerPrice').fill('45');await p.locator('#offerDelivery').fill('0');await p.locator('#offerUrl').fill('https://example.com/test-product');await p.locator('#offerConfirmed').check();await p.locator('#offerForm button[type=submit]').click();
assert.notEqual((await p.locator('#bestPrice').textContent()).trim(),'—');await p.locator('#productName').fill('Different product, same size');
assert.equal((await p.locator('#bestPrice').textContent()).trim(),'—');assert.ok((await p.locator('#exactOffers').textContent()).includes(langs[lang][0]));
assert.ok(!(await p.locator('#liveResults .live-best').textContent()).match(/\d+\.\d+%/),'catalog savings not computed after name change');
await p.locator('#productName').fill('Test Product');assert.notEqual((await p.locator('#bestPrice').textContent()).trim(),'—');
await p.locator('#saveScan').click();await p.locator('[data-tab=history]').click();assert.equal(await p.locator('#historyList .history-item').count(),1);
await p.locator('#historyList .history-item button').first().click();assert.equal(await p.locator('#productName').inputValue(),'Test Product');
await p.locator('#appLang').selectOption(lang==='en'?'uk':'en');assert.equal(await p.locator('html').getAttribute('lang'),lang==='en'?'uk':'en');
await p.reload({waitUntil:'load'});assert.equal(await p.locator('#appLang').inputValue(),lang==='en'?'uk':'en');
await p.locator('#resetScan').click();
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAYElEQVR4nO3PQQ0AIBDAMMC/50MEj4ZkVbDtmVk/OzrgVQNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgPaBXKqA31N0fbGAAAAAElFTkSuQmCC','base64');
// A realistic low-confidence multi-pass result must not create a product or send a query.
let beforeOCR=priceCalls;
await p.evaluate(()=>{window.__cmOCRFixture=[{text:'Года\n357 г',confidence:43},{text:'NGI Года\n357 г',confidence:37},{text:'3 ante aa i 3 aa i',confidence:30}];});
await p.locator('#galleryFile').setInputFiles({name:'synthetic-noisy.png',mimeType:'image/png',buffer:png});
await p.waitForFunction(()=>!document.getElementById('ocrReview').hidden&&!photoBusy&&document.getElementById('previewImage').naturalWidth>0);
assert.ok((await p.locator('#scanStatus').getAttribute('class')).includes('warn'));
assert.equal(await p.locator('#productName').inputValue(),'');assert.equal(await p.locator('#quantity').inputValue(),'');assert.equal(await p.locator('#nameChoices button').count(),0);assert.equal(priceCalls,beforeOCR,'uncertain OCR cannot auto-query');
// Retrying by tapping a label is a local, reversible crop, not a new upload.
await p.evaluate(()=>{window.__cmOCRFixture=[{text:'AQUARISE Mineral Water\n0.7 L',confidence:70},{text:'AQUARISE Mineral Water\n700 ml',confidence:68},{text:'AQUARISE Mineral Water\n0.7 L',confidence:69}];});
await p.locator('#previewImage').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
if(ua)await p.locator('#previewImage').tap();else await p.locator('#previewImage').click();
try{await p.waitForFunction(()=>photoZoom&&!photoBusy,null,{timeout:12000});}catch(e){throw Error('Photo focus failed '+JSON.stringify(await p.evaluate(()=>({zoom:photoZoom,busy:photoBusy,status:document.getElementById('scanStatus').textContent,preview:document.getElementById('previewImage').getBoundingClientRect().toJSON(),natural:[document.getElementById('previewImage').naturalWidth,document.getElementById('previewImage').naturalHeight]}))),{cause:e});}
assert.equal(await p.locator('#productName').inputValue(),'');assert.ok(await p.locator('#nameChoices button').count()>0);assert.equal(priceCalls,beforeOCR,'name confirmation occurs before network lookup');
await p.evaluate(()=>{window.__cmOCRFixture=null;window.__recognitionStarted=false;});await p.locator('#resetScan').click();
// Noisy generic label, two confident logo crops; wrong brands cannot be returned as prices.
await p.evaluate(()=>{const rows=words=>['level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',...words.map(([w,c],i)=>'5\t1\t1\t1\t1\t'+(i+1)+'\t10\t10\t40\t20\t'+c+'\t'+w)].join('\n');
 window.__cmOCRFixture=[{text:'AIR\nCOTTON\n357 г',confidence:53,tsv:rows([['AIR',96],['COTTON',96]])},{text:'novaflair\nAIR',confidence:57,tsv:rows([['novaflair',90],['AIR',95]])},{text:'novaflair\nMIST',confidence:71,tsv:rows([['novaflair',86],['MIST',96]])}];
});
await p.locator('#galleryFile').setInputFiles({name:'synthetic-bottle.png',mimeType:'image/png',buffer:png});
await p.waitForFunction(()=>!photoBusy&&document.getElementById('detectedName').textContent.toLowerCase().includes('novaflair'));
assert.ok((await p.locator('#productName').inputValue()).toLowerCase().includes('novaflair'));
assert.equal(await p.locator('#quantity').inputValue(),'');
assert.ok(requestedNames.some(q=>/novaflair/i.test(q)));
assert.equal(await p.locator('#liveResults .live-candidate').count(),0,'unrelated brand from source suppressed');
assert.ok(await p.locator('#catalogFallback').isVisible());
assert.ok(await p.locator('#quickStores a').count()>=4);
await p.locator('#marketResults .market-candidate').first().waitFor();
assert.equal(await p.locator('#marketResults .market-candidate').count(),3,'only matching brand listings, not unrelated low price');
assert.match(await p.locator('#marketResults .market-candidate').first().textContent(),/185 мл/);
assert.equal(await p.locator('#marketResults .market-unavailable').count(),2,'out-of-stock and unknown-availability listings are not treated as available');
assert.equal(await p.locator('#marketResults .live-offer').count(),0,'marketplace candidates are never passed to exact local price comparison');
assert.ok(await p.locator('#marketResults a[href^="https://prom.ua/"]').count());
const hotlineCard=p.locator('#marketResults .market-candidate').filter({has:p.locator('a[href^="https://hotline.ua/"]')});
assert.equal(await hotlineCard.count(),1);
const marketLocale=await p.evaluate(()=>CM_I18N.locale());assert.equal(marketLocale,await p.locator('#appLang').inputValue(),'price locale follows the active setting');
assert.match(await hotlineCard.textContent(),new RegExp({ru:'От ',uk:'Від ',en:'From '}[marketLocale]));
assert.match(await hotlineCard.textContent(),/(?:не подтверждено|не підтверджено|not confirmed)/i);
assert.doesNotMatch(await hotlineCard.textContent(),/(?:Нет в наличии|Немає в наявності|Out of stock)/i);
assert.ok(await p.evaluate(()=>{const b=document.getElementById('brand'),prior=b.value;b.value='';try{return marketCandidate({market:'hotline',title:'LG F2Y2HS5WE',brand:'LG',price:17500,currency:'UAH',link:'https://hotline.ua/ua/cat/lg-f2y2hs5we/'},'LG F2Y2HS5WE')&&!marketCandidate({market:'prom',title:'LG F2Y2NS3WE',brand:'LG',price:15000,currency:'UAH',link:'https://prom.ua/ua/p12345-wrong/'},'LG F2Y2HS5WE')&&marketCandidate({market:'hotline',title:'Apple iPhone 15 128GB',price:23000,currency:'UAH',link:'https://hotline.ua/ua/cat/iphone-15/'},'iPhone 15')&&!marketCandidate({market:'hotline',title:'iPhone 15 Silicone Case',price:500,currency:'UAH',link:'https://hotline.ua/ua/cat/iphone-case/'},'iPhone 15')&&!marketCandidate({market:'hotline',title:'iPhone 15 Pro Max 256GB',price:35000,currency:'UAH',link:'https://hotline.ua/ua/cat/iphone-15-pro-max/'},'iPhone 15')}finally{b.value=prior}}),'exact model token and phone category reject cheaper wrong products');

const callsAfter=marketCalls;await p.locator('#marketRetry').click();await p.locator('#marketResults .market-candidate').first().waitFor();assert.equal(marketCalls,callsAfter,'cached repeat consumes zero new requests');

await p.locator('#liveResults button').first().click();
await p.waitForFunction(()=>document.querySelector('#liveResults .live-candidate')?.textContent.includes('Novaflair'));
assert.equal(await p.locator('#liveCity').inputValue(),'all');
assert.equal(await p.locator('#liveResults .live-candidate').count(),1);
assert.equal(await p.locator('#liveResults .live-offer').count(),0,'candidate requires confirmation, no wrong exact store price');
assert.equal(await p.locator('#marketPanel').isHidden(),true,'when suitable free catalogue candidate arrives, no marketplace charge');
await p.evaluate(()=>{window.__cmOCRFixture=null;window.__recognitionStarted=false;});await p.locator('#resetScan').click();


if(name==='14'&&engine==='chromium'){
 await p.locator('#productDetails').evaluate(e=>{e.open=true});await p.locator('#productName').fill('quota fixture');await p.locator('#refreshLive').click();
 await p.waitForFunction(()=>document.getElementById('marketStatus').className.includes('warn'));
 assert.match(await p.locator('#marketStatus').textContent(),/(?:ліміт|лимит|limit)/i);
 assert.ok(await p.locator('#catalogFallback').isVisible(),'free store fallback stays available when marketplace quota exhausted');
 await p.locator('#resetScan').click();
}
await p.locator('#galleryFile').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:png});
await p.locator('#imagePreview').waitFor();
await p.waitForFunction(()=>window.__recognitionStarted===true,{},{timeout:10000});
await p.locator('[data-tab=history]').click();await p.locator('#historyList .history-item button').first().click();await p.waitForTimeout(1400);
assert.equal(await p.locator('#productName').inputValue(),'Test Product','old OCR must not overwrite history');
assert.equal(await p.locator('#imagePreview').isHidden(),true);
const geom=await p.evaluate(()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth,nav:document.querySelector('.bottom-nav').getBoundingClientRect().toJSON()}));
assert.ok(geom.scroll<=geom.width+2,JSON.stringify({name,geom}));assert.ok(geom.nav.left>=-1&&geom.nav.right<=width+1);
if(name==='14'||name==='14-landscape')await p.screenshot({path:path.join(out,name+'-'+engine+'.png')});
await p.locator('[data-tab=info]').click();assert.ok(await p.locator('#infoPage').isVisible());const aboutParts=[{"ru":"— ежедневные цены из онлайн-каталогов магазинов Украины по EAN или названию. Если в Pereplata нет подходящих цен для сравнения, CheckMate может автоматически искать дополнительные предложения Prom.ua, Rozetka и Hotline.ua через ReefAPI и API.SH в пределах доступных бесплатных лимитов. Если основной каталог недоступен, дополнительный поиск можно запустить вручную. Изображения товаров в проектах Facts публикуются под CC BY-SA. Охват Украины неполный; Pereplata не показывает алкоголь и табак. Справочные карточки помогают определить название и EAN, но не подтверждают наличие товара в Украине. Проверяйте точную фасовку, цену, доставку и наличие у продавца.","uk":"— щоденні ціни з онлайн-каталогів магазинів України за EAN або назвою. Якщо в Pereplata немає відповідних цін для порівняння, CheckMate може автоматично шукати додаткові пропозиції Prom.ua, Rozetka та Hotline.ua через ReefAPI та API.SH у межах доступних безкоштовних лімітів. Якщо основний каталог недоступний, додатковий пошук можна запустити вручну. Зображення товарів у проєктах Facts публікуються за ліцензією CC BY-SA. Охоплення України неповне; Pereplata не показує алкоголь і тютюн. Картки з довідників допомагають визначити назву та EAN, але не підтверджують наявність товару в Україні. Перевіряйте точне фасування, ціну, доставку та наявність у продавця.","en":"— daily prices from Ukrainian stores’ online catalogues by EAN or name. If Pereplata has no suitable prices to compare, CheckMate may automatically search additional offers from Prom.ua, Rozetka and Hotline.ua through ReefAPI and API.SH, within available free search limits. If the main catalogue is unavailable, you can start the additional search manually. Product images in Facts projects are published under CC BY-SA. Coverage of Ukraine is incomplete; Pereplata excludes alcohol and tobacco. Product database records help identify a name and EAN but do not confirm availability in Ukraine. Check the exact pack, price, delivery and stock with the seller."},{"ru":"Камера, фото, OCR и сравнение обрабатываются локально; фотографии не отправляются. Для поиска товара открытые справочники получают код товара или запрос названия/бренда, а Open Prices — код товара. Pereplata получает код, ID каталога или запрос названия/бренда/фасовки и выбранный город. После распознавания фото текстовый запрос может отправляться автоматически. При дополнительном поиске Prom.ua, Rozetka и Hotline.ua сервер CheckMate передаёт запрос товара (название, бренд, фасовку или штрихкод) сервисам ReefAPI и API.SH; фото, историю и корзину целиком не передаёт. При открытии обычных поисковых ссылок запрос получает выбранный поисковик или магазин. Внешние сервисы имеют свои правила. История и корзина сохраняются на устройстве; удаляются кнопкой «Очистить» в соответствующем разделе.","uk":"Камера, фото, OCR та порівняння обробляються локально; фотографії не надсилаються. Для пошуку товару відкриті довідники отримують код товару або запит назви/бренду, а Open Prices — код товару. Pereplata отримує код, ID каталогу або запит назви/бренду/фасування та вибране місто. Після розпізнавання фото текстовий запит може надсилатися автоматично. Під час додаткового пошуку Prom.ua, Rozetka та Hotline.ua сервер CheckMate передає запит товару (назву, бренд, фасування або штрихкод) сервісам ReefAPI та API.SH; фото, історію та кошик цілком не передає. Під час відкриття звичайних пошукових посилань запит отримує вибраний пошуковик або магазин. Зовнішні сервіси мають власні правила. Історія та кошик зберігаються на пристрої; видаляються кнопкою «Очистити» у відповідному розділі.","en":"Camera access, photos, OCR and comparisons are processed locally; photos are not uploaded. For product lookup, open product databases receive a product code or name/brand query, and Open Prices receives a product code. Pereplata receives a code, catalogue ID or name/brand/pack query and the selected city. After photo recognition, the text query may be sent automatically. For additional searches of Prom.ua, Rozetka and Hotline.ua, the CheckMate server sends the product query (name, brand, pack or barcode) to ReefAPI and API.SH; it does not send the photo, full history or full basket. When you open ordinary search links, the chosen search engine or store receives the query. External services have their own policies. History and basket are stored on your device and can be deleted using “Clear” in the relevant section."},{"ru":"Сканируйте штрихкод или введите название товара. Сначала проверим каталоги сетей; если подходящих цен нет, возможен автоматический дополнительный поиск в интернет-магазинах.","uk":"Скануйте штрихкод або введіть назву товару. Спочатку перевіримо каталоги мереж; якщо відповідних цін немає, можливий автоматичний додатковий пошук в інтернет-магазинах.","en":"Scan a barcode or enter a product name. We check chain catalogues first; if there are no suitable prices, an additional online shop search may run automatically."}];const aboutLang=await p.evaluate(()=>CM_I18N.locale());const aboutParagraphs=await p.locator('#infoPage .help > p').allTextContents();assert.ok(aboutParagraphs[0].includes(aboutParts[0][aboutLang]),'rendered source copy '+aboutLang);assert.equal(aboutParagraphs[1].trim(),aboutParts[1][aboutLang],'rendered privacy copy '+aboutLang);await p.locator('#newScan').click();assert.ok(await p.locator('#scanPage').isVisible());

/* Basket totals: exact identity, package count, comparable full totals only, persistence and failure. */
await p.locator('#resetScan').click();
await p.locator('#barcode').fill(code);await p.locator('#barcodeForm button').click();await p.locator('#liveResults .basket-add').waitFor();
await p.locator('#liveResults .basket-add').click();
const packLabels={uk:['У кошику: 1 упаковка · додати ще','У кошику: 2 упаковки · додати ще'],ru:['В корзине: 1 упаковка · добавить ещё','В корзине: 2 упаковки · добавить ещё'],en:['In basket: 1 pack · add more','In basket: 2 packs · add more']};
const basketDisplayLang=await p.locator('#appLang').inputValue();
for(const displayLang of ['uk','ru','en']){await p.locator('#appLang').selectOption(displayLang);assert.equal(await p.locator('#liveResults .basket-add').textContent(),packLabels[displayLang][0]);}
await p.locator('#liveResults .basket-add').click();
for(const displayLang of ['uk','ru','en']){await p.locator('#appLang').selectOption(displayLang);assert.equal(await p.locator('#liveResults .basket-add').textContent(),packLabels[displayLang][1]);}
await p.locator('#appLang').selectOption(basketDisplayLang);

await p.waitForFunction(()=>document.getElementById('productName').value==='Test Product'&&!document.getElementById('productDetails').open);await p.locator('#productDetails summary').click();
await p.locator('#shelfPrice').fill('123');await p.locator('[data-tab=basket]').click();
assert.equal(await p.locator('#basketCount').textContent(),await p.evaluate(()=>tr('Позиций: 1 · Упаковок: 2')),'localized singular-safe count');
dialogChoice='dismiss';let beforeDialog=dialogs;await p.locator('#basketScan').click();assert.equal(dialogs,beforeDialog+1,'unsaved shelf price needs confirmation');
assert.equal(await p.locator('#basketPage').isVisible(),true);assert.equal(await p.locator('#shelfPrice').inputValue(),'123');assert.equal(await p.locator('#basketItems output').first().textContent(),'2');
dialogChoice='accept';await p.locator('[data-tab=scan]').click();await p.locator('#shelfPrice').fill('');
if(!await p.locator('#offerStore').isVisible())await p.locator('.more-results summary').click();await p.locator('#offerStore').fill('Unsubmitted draft store');await p.locator('[data-tab=basket]').click();
dialogChoice='dismiss';beforeDialog=dialogs;await p.locator('#basketScan').click();assert.equal(dialogs,beforeDialog+1,'partial manual offer needs confirmation');assert.equal(await p.locator('#offerStore').inputValue(),'Unsubmitted draft store');
dialogChoice='accept';await p.locator('[data-tab=scan]').click();await p.locator('#offerStore').fill('');await p.locator('[data-tab=basket]').click();
beforeDialog=dialogs;await p.locator('#basketScan').click();assert.equal(dialogs,beforeDialog,'clean exact basket item opens fresh scan without duplicate confirmation');
assert.equal(await p.locator('#scanPage').isVisible(),true);assert.equal(await p.locator('#barcode').inputValue(),'');assert.equal(await p.locator('#productName').inputValue(),'');
await p.locator('#barcode').fill(code);await p.locator('#barcodeForm button').click();await p.locator('#liveResults .basket-add').waitFor();
await p.waitForFunction(()=>document.getElementById('productName').value==='Test Product'&&!document.getElementById('productDetails').open);await p.locator('#productDetails summary').click();await p.locator('#productName').fill('Edited wrong product');assert.equal(await p.locator('#liveResults .basket-add').count(),0,'edited product cannot be added');
await p.locator('[data-tab=basket]').click();dialogChoice='dismiss';beforeDialog=dialogs;await p.locator('#basketScan').click();assert.equal(dialogs,beforeDialog+1,'edited draft asks only one confirmation');assert.equal(await p.locator('#basketPage').isVisible(),true);assert.equal(await p.locator('#productName').inputValue(),'Edited wrong product');
dialogChoice='accept';beforeDialog=dialogs;await p.locator('#basketScan').click();assert.equal(dialogs,beforeDialog+1,'accepted edited draft resets with one confirmation');assert.equal(await p.locator('#scanPage').isVisible(),true);assert.equal(await p.locator('#productName').inputValue(),'');

basketConflict=true;await p.locator('#resetScan').click();await p.locator('#barcode').fill(code);await p.locator('#barcodeForm button').click();await p.locator('#liveResults .basket-add').waitFor();await p.locator('#liveResults .basket-add').click();
await p.locator('#basketPage').waitFor();assert.equal(await p.locator('#basketItems .basket-item').count(),1);assert.equal(await p.locator('#basketItems output').first().textContent(),'2','different pack with same EAN/catalog ID must not merge');
assert.ok((await p.locator('#basketStatus').getAttribute('class')).includes('warn'));basketConflict=false;
await p.locator('#resetScan').click();await p.locator('#barcode').fill(other);await p.locator('#barcodeForm button').click();
await p.locator('#liveResults .basket-add').waitFor();await p.locator('#liveResults .basket-add').click();await p.locator('[data-tab=basket]').click();
await p.locator('#basketItems .basket-item').first().waitFor();
assert.equal(await p.locator('#basketItems .basket-item').count(),2);
assert.equal(await p.locator('#basketCount').textContent(),await p.evaluate(()=>tr('Позиций: 2 · Упаковок: 3')),'localized plural-safe count');
assert.equal(await p.evaluate(()=>basketIdentityCompatible({title:'Test Product 100 г',barcode:'3017620422003',productId:'123',quantity:100,unit:'g'},{title:'Test Product 100 г',barcode:'4006381333931',productId:'123',quantity:100,unit:'g'})),false,'different EAN cannot merge under same catalogue ID');
assert.equal(await p.locator('#basketItems output').first().textContent(),'2','duplicate increments quantity only');
const completeRows=p.locator('#basketStores .basket-store[data-complete="true"]'),partialRows=p.locator('#basketStores .basket-store[data-complete="false"]');
assert.equal(await completeRows.count(),2);assert.equal(await completeRows.first().getAttribute('data-cents'),'7900');assert.equal(await completeRows.nth(1).getAttribute('data-cents'),'8000');assert.equal(await completeRows.first().locator('strong').first().textContent(),'Fozzy');assert.equal(await partialRows.count(),21);
assert.ok((await p.locator('#basketStores .basket-store').first().getAttribute('class')).includes('best'));
assert.equal(await p.locator('#basketStores .basket-store[data-complete="false"].best').count(),0);
assert.equal(await p.locator('#basketStores .basket-store[data-complete="false"][data-cents="100"]').count(),1,'cheap partial never ranks as full basket');
await p.locator('#basketItems .basket-item').first().locator('.basket-qty button').first().click();
assert.equal(await completeRows.first().getAttribute('data-cents'),'4800');
await p.locator('#basketItems .basket-item').first().locator('.basket-qty button').nth(1).click();
await p.locator('#appLang').selectOption('en');assert.equal(await p.locator('#basketPage h1').textContent(),'Smart basket');assert.equal(await p.locator('[data-tab=basket] span').textContent(),'Basket');assert.equal(await p.locator('#basketCount').textContent(),'Items: 2 · Packs: 3');
await p.reload({waitUntil:'load'});await p.locator('#basketItems .basket-item').first().waitFor();
assert.equal(await p.locator('#basketItems .basket-item').count(),2);assert.equal(await p.locator('#basketItems output').first().textContent(),'2');assert.equal(await completeRows.first().getAttribute('data-cents'),'7900');
await p.locator('#basketCity').selectOption('lviv');assert.equal(await p.locator('#basketStores .basket-store').count(),0,'changing city invalidates all old snapshots');
await p.locator('#basketScan').click();assert.equal(await p.locator('#liveCity').inputValue(),'lviv','new basket scan uses chosen city');assert.equal(await p.locator('#barcode').inputValue(),'');await p.locator('[data-tab=basket]').click();assert.equal(await p.locator('#basketItems .basket-item').count(),2,'starting scan never clears basket');
await p.locator('#refreshBasket').click();await p.waitForFunction(()=>document.getElementById('refreshBasket').disabled===false);
assert.equal(await completeRows.count(),2);
// Quantity edits during a deferred second response must not cancel the refresh.
pauseBasketOther=true;releaseBasketOther=null;await p.locator('#refreshBasket').click();
for(let i=0;i<100&&!releaseBasketOther;i++)await new Promise(r=>setTimeout(r,30));assert.ok(releaseBasketOther,'second request is pending');
await p.locator('#basketItems .basket-item').first().locator('.basket-qty button').nth(1).click();assert.equal(await p.locator('#refreshBasket').isDisabled(),true,'quantity edit keeps refresh active');assert.equal(await p.locator('#basketItems output').first().textContent(),'3');
pauseBasketOther=false;releaseBasketOther();await p.waitForFunction(()=>document.getElementById('refreshBasket').disabled===false);assert.equal(await completeRows.count(),2,'second response still completes');
await p.locator('#basketItems .basket-item').first().locator('.basket-qty button').first().click();assert.equal(await completeRows.first().getAttribute('data-cents'),'7900');
// While a basket refresh waits for a second product, independently scanning
// the first exact product must not cancel the pending price request.
pauseBasketOther=true;releaseBasketOther=null;await p.locator('#refreshBasket').click();
for(let i=0;i<100&&!releaseBasketOther;i++)await new Promise(r=>setTimeout(r,30));assert.ok(releaseBasketOther,'second request remains pending');
await p.locator('#basketScan').click();await p.locator('#barcode').fill(code);await p.locator('#barcodeForm button').click();await p.locator('#liveResults .basket-add').waitFor();await p.locator('#liveResults .basket-add').click();
await p.locator('[data-tab=basket]').click();
assert.equal(await p.locator('#refreshBasket').isDisabled(),true,'adding exact product must keep unrelated pending refresh active');
assert.equal(await p.locator('#basketItems output').first().textContent(),'3');
pauseBasketOther=false;releaseBasketOther();await p.waitForFunction(()=>document.getElementById('refreshBasket').disabled===false);
assert.equal(await completeRows.count(),2,'second item prices complete after scan');
await p.locator('#basketItems .basket-item').first().locator('.basket-qty button').first().click();assert.equal(await completeRows.first().getAttribute('data-cents'),'7900');
// Removing a queued item while its request is pending never restores it.
pauseBasketOther=true;releaseBasketOther=null;await p.locator('#refreshBasket').click();
for(let i=0;i<100&&!releaseBasketOther;i++)await new Promise(r=>setTimeout(r,30));assert.ok(releaseBasketOther,'removal request pending');
await p.locator('#basketItems .basket-delete').last().click();assert.equal(await p.locator('#basketItems .basket-item').count(),1);
pauseBasketOther=false;releaseBasketOther();await p.waitForFunction(()=>document.getElementById('refreshBasket').disabled===false);assert.equal(await p.locator('#basketItems .basket-item').count(),1);
assert.equal(await completeRows.count(),22,'remaining item yields complete catalogue offers');
await p.locator('#basketScan').click();await p.locator('#barcode').fill(other);await p.locator('#barcodeForm button').click();await p.locator('#liveResults .basket-add').waitFor();await p.locator('#liveResults .basket-add').click();await p.locator('[data-tab=basket]').click();assert.equal(await p.locator('#basketItems .basket-item').count(),2);
basketFail=true;await p.locator('#refreshBasket').click();await p.waitForFunction(()=>document.getElementById('refreshBasket').disabled===false);
assert.equal(await completeRows.count(),0,'failed refresh may not preserve old complete totals');assert.equal(await p.locator('#basketStores .best').count(),0);assert.equal(await p.locator('#basketStores .live-best').count(),0);
basketFail=false;await p.locator('#refreshBasket').click();await p.waitForFunction(()=>document.getElementById('refreshBasket').disabled===false);assert.equal(await completeRows.count(),2);
await p.evaluate(()=>{basket.items[0].snapshot.day='2000-01-01';renderBasket()});assert.equal(await completeRows.count(),0,'stale price is excluded from complete totals');
await p.locator('#refreshBasket').click();await p.waitForFunction(()=>document.getElementById('refreshBasket').disabled===false);assert.equal(await completeRows.count(),2);
const basketGeom=await p.evaluate(()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth,buttons:Array.from(document.querySelectorAll('.basket-qty button')).map(x=>({w:x.getBoundingClientRect().width,h:x.getBoundingClientRect().height})),nav:document.querySelector('.bottom-nav').getBoundingClientRect().toJSON()}));
assert.ok(basketGeom.scroll<=basketGeom.width+2,JSON.stringify({name,basketGeom}));assert.ok(basketGeom.buttons.every(x=>x.w>=43&&x.h>=43));assert.ok(basketGeom.nav.left>=-1&&basketGeom.nav.right<=width+1);
if(name==='14'||name==='14-landscape')await p.screenshot({path:path.join(out,'basket-'+name+'-'+engine+'.png')});
await p.locator('#basketItems .basket-delete').last().click();assert.equal(await p.locator('#basketItems .basket-item').count(),1);
await p.locator('#clearBasket').click();assert.equal(await p.locator('#basketItems .basket-item').count(),0);assert.equal(await p.locator('#basketStores .basket-store').count(),0);await p.reload({waitUntil:'load'});assert.equal(await p.locator('#basketItems .basket-item').count(),0);

assert.equal(await p.evaluate(()=>basketFresh({day:basketDay(),city:'kyiv',updated:'today',offers:[]},'kyiv')),false,'legacy basket snapshot cannot retain contaminated prices');
assert.deepEqual(errors,[]);count++;console.log('PASS',engine,name,lang,'barcode, 22 exact retailers, one regional, one rejected analog, identity, history, OCR cancellation, camera denial, language, layout, basket totals, missing and stale prices, persistence, one-confirm fresh scan');
}finally{await c.close();}
}
}finally{await browser.close();}
}
console.log('PASS profiles',count);
}finally{server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

