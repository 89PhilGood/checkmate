import assert from 'node:assert/strict';
import fs from 'node:fs';
import {validGTIN,parsePereplata,CITIES} from '../backend/pereplata.mjs';
const a=fs.readFileSync('index.html','utf8'),b=fs.readFileSync('checkmate.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
assert.equal(a,b,'both entrypoints must be identical');
for(const script of ['style.css','app.js','i18n.js']){assert.ok(a.includes(script+'?v=12'));assert.ok(sw.includes(script+'?v=12'))}
assert.ok(sw.includes('checkmate-v12'));assert.ok(a.includes('id="basketPage"')&&a.includes('data-tab="basket"'));
assert.ok(validGTIN('3017620422003'));assert.ok(validGTIN('4006381333931'));assert.ok(!validGTIN('3017620422004'));assert.ok(!validGTIN('00000000'));
assert.ok(CITIES.has('kyiv')&&CITIES.has('all'));
const text='Джерело: Pereplata\nЦіни оновлено 26 грудня 2026 за Києвом. Мережі: всі.\n## Тестовий товар 100 г\nБренд: Test; штрихкод 3017620422003\nСторінка товару: https://pereplata.com.ua/product/123\n'+Array.from({length:23},(_,i)=>'- Мережа '+(i+1)+': '+(10+i)+',50 ₴').join('\n')+'\n## Інший товар 200 г\nБренд: Test; штрихкод 4006381333931\nСторінка товару: https://pereplata.com.ua/product/124\n- Мережа: 3 ₴';
const result=parsePereplata(text,{code:'3017620422003',now:new Date('2026-12-26T12:00:00Z')});
assert.equal(result.products.length,1);assert.equal(result.products[0].offers.length,23);assert.equal(result.products[0].offers[0].price,10.5);assert.equal(result.currency,'UAH');assert.equal(result.isToday,true);
assert.equal(parsePereplata(text,{code:'3017620422004'}).products.length,0);
assert.throws(()=>parsePereplata('not a valid quote'));
console.log('PASS exact GTIN, source contract, 23 synthetic networks, cache version and entrypoints.');
