import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {validGTIN,parsePereplata,CITIES} from '../backend/pereplata.mjs';
const a=fs.readFileSync('index.html','utf8'),b=fs.readFileSync('checkmate.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
assert.equal(a,b,'both entrypoints must be identical');
for(const script of ['style.css','app.js','i18n.js']){assert.ok(a.includes(script+'?v=14'));assert.ok(sw.includes(script+'?v=14'))}
assert.ok(sw.includes('checkmate-v14'));assert.ok(a.includes('id="basketPage"')&&a.includes('data-tab="basket"'));
assert.ok(validGTIN('3017620422003'));assert.ok(validGTIN('4006381333931'));assert.ok(!validGTIN('3017620422004'));assert.ok(!validGTIN('00000000'));
assert.ok(CITIES.has('kyiv')&&CITIES.has('all'));
const text='Джерело: Pereplata\nЦіни оновлено 26 грудня 2026 за Києвом. Мережі: всі.\n## Тестовий товар 100 г\nБренд: Test; штрихкод 3017620422003\nСторінка товару: https://pereplata.com.ua/product/123\n'+Array.from({length:23},(_,i)=>'- Мережа '+(i+1)+': '+(10+i)+',50 ₴').join('\n')+'\n## Інший товар 200 г\nБренд: Test; штрихкод 4006381333931\nСторінка товару: https://pereplata.com.ua/product/124\n- Мережа: 3 ₴';
const result=parsePereplata(text,{code:'3017620422003',now:new Date('2026-12-26T12:00:00Z')});
assert.equal(result.products.length,1);assert.equal(result.products[0].offers.length,23);assert.equal(result.products[0].offers[0].price,10.5);assert.equal(result.currency,'UAH');assert.equal(result.isToday,true);
assert.equal(parsePereplata(text,{code:'3017620422004'}).products.length,0);
assert.throws(()=>parsePereplata('not a valid quote'));
console.log('PASS exact GTIN, source contract, 23 synthetic networks, cache version and entrypoints.');

// Test the exact shipped OCR parser without camera, external services, or personal photos.
const app=fs.readFileSync('app.js','utf8'),slice=(a,b)=>app.slice(app.indexOf(a),app.indexOf(b));
const ctx=vm.createContext({});
vm.runInContext(slice('function n(value)','const money=')+slice('function mass(','function sourcePack(')+slice('function ocrOtherPriceLine(','function cropCanvas('),ctx);
const run=(x)=>JSON.parse(JSON.stringify(vm.runInContext(x,ctx)));
assert.equal(run(`ocrPack('34.99 грн/100 г')`),null);
assert.equal(run(`ocrPack('2025 г')`),null);
assert.equal(run(`ocrPack('100 г\\n200 г')`),null);
assert.equal(run(`ocrPack('0,7 L (л)').unit`),'l');
const low=run(`assessPhotoReadings([{text:'Года\\n357 г',confidence:43},{text:'NGI Года\\n357 г',confidence:37},{text:'3 ante aa i 3 aa i',confidence:30}])`);
assert.equal(low.name,'');assert.equal(low.pack,null);assert.equal(low.auto,false);assert.deepEqual(low.suggestions,[]);
const good=run(`assessPhotoReadings([{text:'AQUARISE\\nMineral Water\\n0,7 L',confidence:93},{text:'AQUARISE Mineral Water\\n700 ml',confidence:84}])`);
assert.equal(good.auto,true);assert.match(good.name,/AQUARISE/i);assert.equal(good.pack.unit,'l');assert.equal(good.pack.quantity,.7);
const conflict=run(`assessPhotoReadings([{text:'AQUARISE Mineral Water\\n0,7 L',confidence:93},{text:'AQUARISE Mineral Water\\n357 g',confidence:87}])`);
assert.equal(conflict.pack,null);
const medium=run(`assessPhotoReadings([{text:'AQUARISE Mineral Water\\n0,7 L',confidence:70}])`);
assert.equal(medium.credible,true);assert.equal(medium.auto,false);assert.equal(medium.pack,null);
console.log('PASS OCR confidence, cross-pass package consensus, decimal litres, ambiguous and noisy labels.');
