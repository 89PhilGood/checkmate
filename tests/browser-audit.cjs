const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),{chromium,webkit}=require('playwright');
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
const exact={title:'Test Product 100 г',brand:'Test',barcode:code,productId:'123',link:'https://pereplata.com.ua/product/123',offers:Array.from({length:23},(_,i)=>({store:'Fixture '+(i+1),price:30+i,note:''}))};
const wrong={...exact,title:'Another Product 200 г',barcode:other,productId:'124',offers:[{store:'Wrong fixture',price:1}]};
const second={...wrong,title:'Another Product 200 г',offers:[{store:'Fixture 1',price:20,note:'Terms fixture'},{store:'Fixture 2',price:17,note:''},{store:'Fixture 24',price:1,note:''}]};
const facts={code,product_name:'Test Product',brands:'Test',quantity:'100 г',product_quantity:100,product_quantity_unit:'g',product_type:'food'};
const langs={uk:['Пропозиція стосується','Підтвердити для цього товару'],ru:['Предложение относится','Подтвердить для этого товара'],en:['Offer belongs','Confirm for this product']};
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/';let count=0;try{for(const [engine,type] of [['chromium',chromium],['webkit',webkit]]){
const browser=await type.launch({headless:true});try{
for(const [name,width,height,ua,lang] of profiles){
const c=await browser.newContext({viewport:{width,height},...(ua?{userAgent:ua}:{}),isMobile:!!ua,hasTouch:!!ua,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce'}),p=await c.newPage(),errors=[];let priceCalls=0,basketFail=false,basketConflict=false,dialogChoice='accept',dialogs=0;
try{
p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>{dialogs++;return dialogChoice==='dismiss'?d.dismiss():d.accept();});
await p.addInitScript(lang=>{if(!localStorage.getItem('checkmate.locale.v1'))localStorage.setItem('checkmate.locale.v1',lang);Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:()=>Promise.reject(new DOMException('denied','NotAllowedError'))}});window.BarcodeDetector=class{async detect(){return []}};window.Tesseract={async createWorker(){return {async setParameters(){},async recognize(){window.__recognitionStarted=true;await new Promise(r=>setTimeout(r,900));return {data:{text:'OLD PHOTO PRODUCT 200 g',confidence:99}};},async terminate(){}}}};},lang);
await p.route('**/*',async r=>{
const u=new URL(r.request().url());
if(u.pathname==='/api/live-prices'){priceCalls++;const requested=u.searchParams.get('code');if(basketFail&&requested===other)return r.fulfill({status:503,body:'unavailable'});return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{products:requested===code?[wrong,basketConflict?{...exact,title:'Test Product 200 г'}:exact]:requested===other?[second]:[],isToday:true,updated:'26 грудня 2026',city:'Київ',source:'Pereplata',currency:'UAH'}});}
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
await p.locator('#liveResults .live-offer').first().waitFor();assert.equal(await p.locator('#liveResults .live-offer').count(),23);
assert.equal(await p.locator('#liveResults').getByText('Wrong fixture',{exact:false}).count(),0);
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
await p.locator('#galleryFile').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:png});
await p.locator('#imagePreview').waitFor();
await p.waitForFunction(()=>window.__recognitionStarted===true,{},{timeout:10000});
await p.locator('[data-tab=history]').click();await p.locator('#historyList .history-item button').first().click();await p.waitForTimeout(1400);
assert.equal(await p.locator('#productName').inputValue(),'Test Product','old OCR must not overwrite history');
assert.equal(await p.locator('#imagePreview').isHidden(),true);
const geom=await p.evaluate(()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth,nav:document.querySelector('.bottom-nav').getBoundingClientRect().toJSON()}));
assert.ok(geom.scroll<=geom.width+2,JSON.stringify({name,geom}));assert.ok(geom.nav.left>=-1&&geom.nav.right<=width+1);
if(name==='14'||name==='14-landscape')await p.screenshot({path:path.join(out,name+'-'+engine+'.png')});
await p.locator('[data-tab=info]').click();assert.ok(await p.locator('#infoPage').isVisible());await p.locator('#newScan').click();assert.ok(await p.locator('#scanPage').isVisible());

/* Basket totals: exact identity, package count, comparable full totals only, persistence and failure. */
await p.locator('#resetScan').click();
await p.locator('#barcode').fill(code);await p.locator('#barcodeForm button').click();await p.locator('#liveResults .basket-add').waitFor();
await p.locator('#liveResults .basket-add').click();await p.locator('#liveResults .basket-add').click();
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
assert.equal(await completeRows.count(),2);assert.equal(await completeRows.first().getAttribute('data-cents'),'7900');assert.equal(await completeRows.nth(1).getAttribute('data-cents'),'8000');assert.equal(await completeRows.first().locator('strong').first().textContent(),'Fixture 2');assert.equal(await partialRows.count(),22);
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

assert.deepEqual(errors,[]);count++;console.log('PASS',engine,name,lang,'barcode, 23 fixture offers, identity, history, OCR cancellation, camera denial, language, layout, basket totals, missing and stale prices, persistence, one-confirm fresh scan');
}finally{await c.close();}
}
}finally{await browser.close();}
}
console.log('PASS profiles',count);
}finally{server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
