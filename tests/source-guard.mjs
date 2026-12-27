import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {validGTIN,parsePereplata,CITIES,NETWORKS} from '../backend/pereplata.mjs';
const a=fs.readFileSync('index.html','utf8'),b=fs.readFileSync('checkmate.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
assert.equal(a,b,'both entrypoints must be identical');
for(const script of ['style.css','app.js','i18n.js']){assert.ok(a.includes(script+'?v=19'));assert.ok(sw.includes(script+'?v=19'))}
assert.ok(sw.includes('checkmate-v19'));assert.ok(a.includes('id="basketPage"')&&a.includes('data-tab="basket"'));
assert.ok(validGTIN('3017620422003'));assert.ok(validGTIN('4006381333931'));assert.ok(!validGTIN('3017620422004'));assert.ok(!validGTIN('00000000'));
assert.ok(CITIES.has('kyiv')&&CITIES.has('all'));
const text='Джерело: Pereplata\nЦіни оновлено 26 грудня 2026 за Києвом. Мережі: всі.\n## Тестовий товар 100 г\nБренд: Test; штрихкод 3017620422003\n'+NETWORKS.map((name,i)=>'- '+name+': '+(10+i)+',50 ₴').join('\n')+'\nСторінка товару: https://pereplata.com.ua/product/123\n\nДешевші аналоги:\n- Товар іншого бренду 80г: 1,50 ₴ за кг, на 20 % дешевше — https://pereplata.com.ua/product/999\n- АТБ: 1,20 ₴ за кг\n## Інший товар 200 г\nБренд: Test; штрихкод 4006381333931\n- АТБ: 3 ₴\nСторінка товару: https://pereplata.com.ua/product/124';
const result=parsePereplata(text,{code:'3017620422003',now:new Date('2026-12-26T12:00:00Z')});
assert.equal(result.products.length,1);assert.equal(result.products[0].offers.length,23);assert.equal(result.products[0].offers[0].price,10.5);assert.equal(result.currency,'UAH');assert.equal(result.isToday,true);
assert.equal(parsePereplata(text,{code:'3017620422004'}).products.length,0);
assert.throws(()=>parsePereplata('not a valid quote'));
assert.equal(new Set(result.products[0].offers.map(o=>o.store)).size,23);
assert.ok(result.products[0].offers.every(o=>o.price>=10.5));
assert.equal(parsePereplata(text).products.length,2);
console.log('PASS exact GTIN, all 23 documented retailer names, post-link analog section, cache version and entrypoints.');

// Test the exact shipped OCR parser without camera, external services, or personal photos.
const app=fs.readFileSync('app.js','utf8'),slice=(a,b)=>app.slice(app.indexOf(a),app.indexOf(b));
const ctx=vm.createContext({});
vm.runInContext(slice('function n(value)','const money=')+slice('function mass(','function sourcePack(')+slice('function ocrOtherPriceLine(','function cropCanvas('),ctx);
vm.runInContext(slice('const CATALOG_NETWORKS =','function productIdentity('),ctx);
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
// Noisy curved packaging: a readable lower-case logo across distinct crops
// outranks high-confidence generic words, without inventing a size or code.
const partial=run(`assessPhotoReadings([
 {text:'(5r)\\nAIR\\nCOTTON\\n357 г',confidence:53,words:[{word:'AIR',confidence:96},{word:'COTTON',confidence:96}]},
 {text:'—\\nnovaflair\\n7 AIR',confidence:57,words:[{word:'novaflair',confidence:90},{word:'AIR',confidence:95}]},
 {text:'novaflair\\nMIST',confidence:71,words:[{word:'novaflair',confidence:86},{word:'MIST',confidence:96}]}
 ])`);
assert.equal(partial.brand,'novaflair');assert.match(partial.name,/novaflair.*AIR.*COTTON.*MIST/i);
assert.equal(partial.partial,true);assert.equal(partial.auto,true);assert.equal(partial.pack,null);assert.equal(partial.code,null);
const genericOnly=run(`assessPhotoReadings([{text:'AIR MIST COTTON',confidence:95,words:[{word:'MIST',confidence:99}]},{text:'MIST COTTON',confidence:97,words:[{word:'MIST',confidence:99}]}])`);
assert.equal(genericOnly.auto,false);assert.equal(genericOnly.name,'');
const oneLogo=run(`assessPhotoReadings([{text:'novaflair AIR',confidence:50,words:[{word:'novaflair',confidence:99}]},{text:'AIR MIST COTTON',confidence:70,words:[{word:'AIR',confidence:95}]}])`);
assert.equal(oneLogo.auto,false);
const competing=run(`assessPhotoReadings([{text:'novaflair alphabrand',confidence:51,words:[{word:'novaflair',confidence:95},{word:'alphabrand',confidence:94}]},{text:'novaflair alphabrand',confidence:53,words:[{word:'novaflair',confidence:92},{word:'alphabrand',confidence:93}]}])`);
assert.equal(competing.auto,false);assert.equal(competing.name,'');
console.log('PASS lower-case logo consensus with local word confidences, generic-only rejection, competing identities, unknown pack.');


const badRows={offers:[{store:'Other brand 900 г',price:44.33,note:'за кг, на 20 % дешевше — https://pereplata.com.ua/product/17532'},{store:'Космос',price:49.9,note:''},{store:'VARUS',price:39.9,note:'ціна Сходу'},{store:'Наш Край',price:45.9,note:'ціна Заходу'},{store:'unknown',price:1,note:''}]};
assert.equal(run('catalogRows('+JSON.stringify(badRows)+')').length,3);
assert.deepEqual(run('comparisonOffers('+JSON.stringify(badRows)+')').map(x=>x.price),[49.9]);
assert.equal(run("comparisonOffers({offers:CATALOG_NETWORKS.map(store=>({store,price:20,note:''}))})").length,23);
console.log('PASS frontend rejects alternate product/unit amounts and excludes regional quotes from current comparison.');
