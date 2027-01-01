const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost/').pathname.slice(1)||'index.html';
 if(!['index.html','checkmate.html','app.js','i18n.js','style.css','icon.svg','manifest.webmanifest','sw.js','icon-192.png','icon-512.png','vendor/zxing.min.js'].includes(name)){res.writeHead(404).end();return;}
 const mime={'html':'text/html','js':'application/javascript','css':'text/css','svg':'image/svg+xml','json':'application/json','webmanifest':'application/json','png':'image/png'}[name.split('.').pop()];
 res.writeHead(200,{'Content-Type':mime});res.end(fs.readFileSync(path.join(root,name)));
});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/';
try{for(const [engine,type] of process.env.CM_LOCAL_CHROMIUM?[['chromium',chromium]]:[['chromium',chromium],['webkit',webkit]]){
 const browser=await type.launch({headless:true,...(process.env.CM_LOCAL_CHROMIUM?{executablePath:process.env.CM_LOCAL_CHROMIUM,args:['--no-sandbox']}:{})});try{
 for(const [width,height] of [[320,568],[390,844],[844,390],[1440,900]]){
 const c=await browser.newContext({viewport:{width,height},serviceWorkers:'block'}),p=await c.newPage();const errors=[],out=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():(out.push(r.request().url()),r.abort()));
 await p.goto(base+'#compare',{waitUntil:'load'});assert.ok(await p.locator('#comparePage').isVisible());await p.locator('#appLang').selectOption('ru');
 const set=async(i,price,qty,unit)=>{await p.locator('#comparePrice'+i).fill(price);await p.locator('#compareQty'+i).fill(qty);await p.locator('#compareUnit'+i).selectOption(unit)};
 await set(1,'245','100','g');await set(2,'270','120','g');
 assert.match(await p.locator('#compareValue2').textContent(),/225,00/);assert.match(await p.locator('#compareStatus').textContent(),/20,00.*8,2%/);
 assert.ok(await p.locator('#compareRow2').evaluate(e=>e.classList.contains('best')));assert.equal(await p.locator('.compare-row.best').count(),1);
 assert.equal(await p.locator('#compareBadge2').textContent(),'Самая выгодная цена за единицу');
 await p.locator('#appLang').selectOption('uk');assert.equal(await p.locator('#comparePage h1').textContent(),'Що вигідніше?');assert.match(await p.locator('#compareStatus').textContent(),/Дешевше на.*8,2%/);
 await p.locator('#appLang').selectOption('en');assert.equal(await p.locator('#comparePage h1').textContent(),'Which costs less?');assert.match(await p.locator('#compareValue2').textContent(),/225.00.*100 g/);assert.match(await p.locator('#compareStatus').textContent(),/Saves.*8.2%/);
 fs.mkdirSync(path.join(root,'audit-screenshots'),{recursive:true});if(width===390)await p.screenshot({path:path.join(root,'audit-screenshots',engine+'-compare-390.png'),fullPage:true});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
 await p.locator('#appLang').selectOption('ru');await set(1,'40','0,5','kg');await set(2,'90','1000','g');assert.match(await p.locator('#compareValue1').textContent(),/8,00/);assert.ok(await p.locator('#compareRow1').evaluate(e=>e.classList.contains('best')));
 await p.locator('#compareAdd').click();await set(3,'72','1000','g');assert.ok(await p.locator('#compareRow3').evaluate(e=>e.classList.contains('best')));
 await set(3,'80','1000','g');assert.equal(await p.locator('.compare-row.best').count(),2);assert.equal(await p.locator('#compareBadge1').textContent(),'Одинаково выгодно');
 await p.locator('#compareRemove').click();assert.ok(await p.locator('#compareRow3').isHidden());
 await set(1,'40','500','ml');assert.equal(await p.locator('.compare-row.best').count(),0);assert.match(await p.locator('#compareStatus').textContent(),/только вес с весом/);
 await set(2,'90','1','l');assert.match(await p.locator('#compareValue1').textContent(),/80,00/);assert.equal(await p.locator('.compare-row.best').count(),1);
 await set(2,'90','0','l');assert.equal(await p.locator('.compare-row.best').count(),0);assert.match(await p.locator('#compareStatus').textContent(),/положительными/);
 await set(2,'90','-2','l');assert.equal(await p.locator('.compare-row.best').count(),0);
 await set(1,'60','3','pc');await set(2,'45','2','pc');assert.match(await p.locator('#compareValue1').textContent(),/20,00/);await set(2,'45','2,5','pc');assert.equal(await p.locator('.compare-row.best').count(),0);
 await set(2,'0','2','pc');assert.equal(await p.locator('.compare-row.best').count(),0);
 // Discounts are independent of scanner / price sources and applied to checkout total.
 await p.locator('#compareReset').click();
 const discount=async(i,amount,type)=>{await p.locator('#compareDiscountType'+i).selectOption(type);await p.locator('#compareDiscount'+i).fill(amount)};
 await set(1,'3436','40','l');await set(2,'3636','40','l');
 await discount(1,'3','rate');await discount(2,'8','rate');
 assert.match(await p.locator('#compareTotal1').textContent(),/3[\s\u00a0]*316,00/);
 assert.match(await p.locator('#compareValue1').textContent(),/82,90/);assert.match(await p.locator('#compareValue2').textContent(),/82,90/);
 assert.equal(await p.locator('.compare-row.best').count(),2);assert.match(await p.locator('#compareSaving2').textContent(),/320,00/);
 await set(1,'100','500','g');await set(2,'90','500','g');await discount(1,'25','percent');await discount(2,'5','uah');
 assert.match(await p.locator('#compareTotal1').textContent(),/75,00/);assert.match(await p.locator('#compareValue1').textContent(),/15,00/);
 assert.match(await p.locator('#compareTotal2').textContent(),/85,00/);assert.ok(await p.locator('#compareRow1').evaluate(e=>e.classList.contains('best')));
 await p.locator('#appLang').selectOption('uk');assert.equal(await p.locator('#compareDiscount1').evaluate(e=>e.closest('label').firstChild.textContent),'Знижка (необов’язково)');
 await p.locator('#appLang').selectOption('en');assert.equal(await p.locator('#compareDiscount1').evaluate(e=>e.closest('label').firstChild.textContent),'Discount (optional)');assert.match(await p.locator('#compareValue1').textContent(),/15.00.*100 g/);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
 if(width===390||width===1440)await p.screenshot({path:path.join(root,'audit-screenshots',engine+'-discount-'+width+'.png'),fullPage:true});
 await p.locator('#appLang').selectOption('ru');for(const [amount,type] of [['-1','uah'],['100','percent'],['101','percent'],['100','uah'],['200','rate'],['abc','percent']]){
 await discount(1,amount,type);assert.equal(await p.locator('.compare-row.best').count(),0);assert.match(await p.locator('#compareStatus').textContent(),/Проверьте скидку/);
 }
 await discount(1,'0','uah');assert.match(await p.locator('#compareTotal1').textContent(),/100,00/);assert.ok(await p.locator('#compareSavingRow1').isHidden());
 await p.locator('#compareAdd').click();await set(3,'100','500','g');await discount(3,'20','percent');assert.ok(await p.locator('#compareRow3').evaluate(e=>e.classList.contains('best')));
 await p.locator('#compareRemove').click();assert.equal(await p.locator('#compareDiscount3').inputValue(),'');assert.equal(await p.locator('#compareDiscountType3').inputValue(),'uah');
 await p.locator('#compareReset').click();assert.equal(await p.locator('#comparePrice1').inputValue(),'');assert.equal(await p.locator('#compareDiscount2').inputValue(),'');assert.equal(await p.locator('#compareDiscountType2').inputValue(),'uah');assert.ok(await p.locator('#compareRow3').isHidden());
 await p.locator('[data-tab=scan]').click();assert.ok(await p.locator('#scanPage').isVisible());await p.locator('[data-tab=compare]').click();assert.ok(await p.locator('#comparePage').isVisible());
 assert.deepEqual(out,[]);assert.deepEqual(errors,[]);await c.close();console.log('PASS',engine,width,height,'comparison, unit normalization, third option, invalid and mixed, discounts, translations, no network, navigation');
 }
 }finally{await browser.close();}
 }
}finally{server.close()}})().catch(e=>{console.error(e);process.exitCode=1});
