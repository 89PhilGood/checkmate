const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),{chromium,webkit}=require('playwright');
const root=process.cwd();fs.mkdirSync(path.join(root,'audit-screenshots'),{recursive:true});const server=http.createServer((req,res)=>{
 const rel=new URL(req.url,'http://localhost').pathname.replace(/^\/+/, '')||'index.html',f=path.resolve(root,rel);
 if(!f.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
 fs.readFile(f,(err,buf)=>{if(err){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'})[path.extname(f)]||'application/octet-stream'});res.end(buf);});
});
const dmRows=fs.readFileSync(path.join(root,'tests/fixtures/gs1-datamatrix.txt'),'utf8').trim().split('\n');
const gtin='3017620422003',full='0'+gtin,digital='https://id.gs1.org/01/'+full+'/10/LOT-42?17=271231',raw='01'+full+'1727123110LOT-42';
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/';
try{for(const [name,engine] of process.env.CM_CHROMIUM_ONLY?[['chromium',chromium]]:[['chromium',chromium],['webkit',webkit]]){
 const browser=await engine.launch({headless:true,...(name==='chromium'&&process.env.CM_CHROMIUM_PATH?{executablePath:process.env.CM_CHROMIUM_PATH}: {})});
 try{const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),requests=[];
 await page.route('**/*',r=>{const url=r.request().url();if(url.startsWith(base))return r.continue();requests.push(url);return r.fulfill({status:503,headers:{'access-control-allow-origin':'*'},body:'fixture unavailable'});});
 await page.goto(base,{waitUntil:'load'});
 const decoded=await page.evaluate(async({digital,raw,full,gtin,dmRows})=>{
  Object.defineProperty(window,'BarcodeDetector',{value:undefined,writable:true,configurable:true});
  function draw(text,kind){
   const writer=kind==='qr'?new ZXing.QRCodeWriter():new ZXing.DataMatrixWriter();
   const matrix=writer.encode(text,kind==='qr'?ZXing.BarcodeFormat.QR_CODE:ZXing.BarcodeFormat.DATA_MATRIX,300,300,new Map());
   const c=document.createElement('canvas');c.width=matrix.getWidth()+40;c.height=matrix.getHeight()+40;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.fillStyle='black';
   for(let y=0;y<matrix.getHeight();y++)for(let i=0;i<matrix.getWidth();i++)if(matrix.get(i,y))x.fillRect(i+20,y+20,1,1);return c;
  }
  // Independent, literal EAN bit patterns, not a native-detector stub.
  function ean(){
   const L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'],G=L.map(x=>x.split('').reverse().map(b=>b==='1'?'0':'1').join('')),R=L.map(x=>x.replace(/./g,b=>b==='1'?'0':'1')),parity=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'][Number(gtin[0])];
   const bits='101'+gtin.slice(1,7).split('').map((x,i)=>(parity[i]==='L'?L:G)[Number(x)]).join('')+'01010'+gtin.slice(7).split('').map(x=>R[Number(x)]).join('')+'101';
   const c=document.createElement('canvas');c.width=460;c.height=180;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.fillStyle='black';for(let i=0;i<bits.length;i++)if(bits[i]==='1')x.fillRect(40+i*4,20,4,140);return c;
  }
  const qr=draw(digital,'qr'),dm=document.createElement('canvas');dm.width=dmRows[0].length*6+40;dm.height=dmRows.length*6+40;const d=dm.getContext('2d');d.fillStyle='white';d.fillRect(0,0,dm.width,dm.height);d.fillStyle='black';dmRows.forEach((row,y)=>[...row].forEach((bit,x)=>{if(bit==='1')d.fillRect(20+6*x,20+6*y,6,6);}));
  return {qr:await barcodeFrame(qr),dm:await barcodeFrame(dm),ad:await barcodeFrame(draw('https://example.com/promotion?gtin='+full,'qr')),numeric:await barcodeFrame(draw(gtin,'qr')),ean:await barcodeFrame(ean()),png:qr.toDataURL('image/png')};
 },{digital,raw,full,gtin,dmRows});
 for(const k of ['qr','dm'])assert.deepEqual(decoded[k],{code:gtin,kind:'gs1',lot:'LOT-42',expiry:'31.12.27'},name+' '+k);
 assert.equal(decoded.ad,null);assert.equal(decoded.numeric,null);assert.equal(decoded.ean.code,gtin);
 const native=await page.evaluate(async({digital,raw,gtin})=>{
  let formats;
  window.BarcodeDetector=class{static async getSupportedFormats(){return ['qr_code','ean_13','data_matrix'];}constructor(opts){formats=opts.formats;}async detect(){return [{format:'qr_code',rawValue:'https://example.com/promo'},{format:'data_matrix',rawValue:raw},{format:'ean_13',rawValue:gtin}];}};
  const result=await barcodeFrame(document.createElement('canvas'));
  window.BarcodeDetector=class{static async getSupportedFormats(){return ['qr_code'];}async detect(){return [{format:'qr_code',rawValue:digital},{format:'qr_code',rawValue:'https://id.gs1.org/01/04006381333931'}];}};
  const conflict=await barcodeFrame(document.createElement('canvas'));
  window.BarcodeDetector=undefined;return {result,conflict,formats};
 },{digital,raw,gtin});
 assert.equal(native.result.code,gtin);assert.equal(native.result.kind,'gs1');assert.equal(native.conflict,null);assert.deepEqual(native.formats,['ean_13','qr_code','data_matrix']);
 // Recognize the exact image through the actual gallery event; OCR is
 // deliberately unavailable in this barcode fixture to test the fallback.
 await page.evaluate(()=>{loadTesseract=()=>Promise.reject(Error('fixture OCR unavailable'));});
 await page.locator('#galleryFile').setInputFiles({name:'gs1-fixture.png',mimeType:'image/png',buffer:Buffer.from(decoded.png.split(',')[1],'base64')});
 await page.waitForFunction(code=>document.querySelector('#barcode').value===code,gtin);
 assert.equal(await page.locator('#scanMetadata').isVisible(),true);
 await page.locator('#appLang').selectOption('en');assert.match(await page.locator('#scanMetadata').innerText(),/Batch: LOT-42/);
 assert.match(await page.locator('#scanMetadata').innerText(),/Expiry: 31\.12\.27/);
 await page.screenshot({path:'audit-screenshots/gs1-'+name+'.png',fullPage:true});
 await page.locator('#barcode').fill('4006381333931');assert.equal(await page.locator('#scanMetadata').isVisible(),false);
 assert.ok(requests.some(x=>x.includes(gtin)),JSON.stringify(requests));
 assert.ok(!requests.some(x=>/LOT-42|271231|id\.gs1\.org|example\.com\/promotion/.test(x)),JSON.stringify(requests));
 console.log('PASS '+name+' genuine QR, DataMatrix and EAN bitmap decode, native supported formats, conflict rejection, gallery, locale, privacy, metadata reset');
 }finally{await browser.close();}
}}finally{server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
