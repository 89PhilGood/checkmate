import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {validGTIN,parsePereplata,CITIES,NETWORKS} from '../backend/pereplata.mjs';
const a=fs.readFileSync('index.html','utf8'),b=fs.readFileSync('checkmate.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
assert.equal(a,b,'both entrypoints must be identical');
for(const script of ['style.css','app.js','i18n.js']){assert.ok(a.includes(script+'?v=26'));assert.ok(sw.includes(script+'?v=26'))}
assert.ok(sw.includes('checkmate-v26'));assert.ok(a.includes('CHECKMATE · ВЕРСИЯ 0.26'));assert.ok(a.includes('id="basketPage"')&&a.includes('data-tab="basket"'));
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

// GS1 product identity extraction is offline; URI, serial and lot are never
// sent to the price service. Reject generic QR, bad checksums and duplicates.
const gs=vm.createContext({URL,Set});
vm.runInContext(slice('function normalizeBarcode(','let scanMetadataCode='),gs);
const scan=(value,format)=>JSON.parse(JSON.stringify(vm.runInContext('scanIdentity('+JSON.stringify(value)+','+JSON.stringify(format)+')',gs)));
const gsCode='03017620422003';
assert.equal(scan('3017620422003','ean_13').code,'3017620422003');
assert.deepEqual(scan('https://id.gs1.org/01/'+gsCode+'/10/LOT-123?17=271231','qr_code'),{code:'3017620422003',kind:'gs1',lot:'LOT-123',expiry:'31.12.27'});
assert.equal(scan('https://example.com/01/'+gsCode,'data_matrix').code,'3017620422003');
assert.deepEqual(scan(']d201'+gsCode+'1727123110LOT-123\x1d21SERIAL','data_matrix'),{code:'3017620422003',kind:'gs1',lot:'LOT-123',expiry:'31.12.27'});
assert.equal(scan('01'+gsCode+'17271231','data_matrix').expiry,'31.12.27');
assert.equal(scan(']Q301'+gsCode+'17271231','qr_code').code,'3017620422003');
assert.equal(scan('01'+gsCode+'10ABC\x1d17271231','qr_code').expiry,'31.12.27');
for(const [value,format] of [
 ['https://example.com/promo?gtin='+gsCode,'qr_code'],['https://example.com/product/'+gsCode,'qr_code'],
 ['3017620422003','qr_code'],['01'+gsCode,'qr_code'],
 ['https://example.com/01/03017620422004','qr_code'],['https://user:pass@host/01/'+gsCode,'qr_code'],
 ['https://example.com/01/'+gsCode+'?01='+gsCode,'qr_code'],
 ['https://example.com/01/'+gsCode+'/10/ABC/10/DEF','qr_code'],
 ['https://example.com/01/'+gsCode+'/10/ABC?17=271332','qr_code'],
 ['01'+gsCode+'17270231','data_matrix'],['01'+gsCode+'10ABC\x1d10DEF','data_matrix'],
 ['01'+gsCode+'99UNKNOWN','data_matrix'],['00000000000000','data_matrix'],
 ['https://example.com/01/'+gsCode+'/10/%3Cscript%3E','qr_code'],
 ['javascript:alert(1)','qr_code']])assert.equal(scan(value,format),null,value);
console.log('PASS GS1 Digital Link, element strings, exact GTIN, lot, expiry, malformed/advertising QR rejection.');


// Exact UI metadata localization, with no changes to raw quote provenance.
const i18n=fs.readFileSync('i18n.js','utf8');
const localeCtx=vm.createContext({localStorage:{getItem:()=>null,setItem:()=>{}},navigator:{language:'uk-UA'},document:{body:{},documentElement:{},createTreeWalker:()=>({nextNode:()=>false}),querySelectorAll:()=>[],getElementById:()=>({value:''})},NodeFilter:{SHOW_TEXT:4}});
vm.runInContext(i18n,localeCtx);
const evalLocale=(language,expr)=>JSON.parse(JSON.stringify(vm.runInContext('CM_I18N.change('+JSON.stringify(language)+');'+expr,localeCtx)));
const sourceDate='28 грудня о 17:22',sourceCity='місто Київ',sourceNote='ціна Сходу';
const expected={
 uk:['Дані оновлено: 28 грудня о 17:22 (Київ).','місто Київ','ціна Сходу','У кошику: 1 упаковка · додати ще','У кошику: 2 упаковки · додати ще','У кошику: 5 упаковок · додати ще'],
 ru:['Данные обновлены: 28 декабря в 17:22 (Киев).','город Киев','цена Востока','В корзине: 1 упаковка · добавить ещё','В корзине: 2 упаковки · добавить ещё','В корзине: 5 упаковок · добавить ещё'],
 en:['Data updated: 28 December at 17:22 (Kyiv).','City of Kyiv','East region price','In basket: 1 pack · add more','In basket: 2 packs · add more','In basket: 5 packs · add more']
};
for(const lang of ['uk','ru','en']){
 assert.deepEqual(evalLocale(lang,'[tr('+JSON.stringify('Данные обновлены: '+sourceDate+' (Киев).')+'),CM_I18N.sourceCity('+JSON.stringify(sourceCity)+'),CM_I18N.sourceNote('+JSON.stringify(sourceNote)+'),...([1,2,5].map(n=>tr("В корзине: "+n+" уп. · добавить ещё")))]'),expected[lang]);
 for(const value of ['неизвестный срок', '28 грудня невідомо', '31 лютого о 09:12','28 грудня о 25:99','28 грудня о 17:22, уточнити']){
  assert.equal(evalLocale(lang,'cmSourceDate('+JSON.stringify(value)+','+JSON.stringify(lang)+')'),value);
 }
 for(const value of ['невідомий район', 'місто Незнайоме', 'Kyiv (North store only)'])assert.equal(evalLocale(lang,'CM_I18N.sourceCity('+JSON.stringify(value)+')'),value);
 for(const value of ['умови невідомі','ціна Сходу (акція)', 'Terms fixture', 'ціна іншого регіону'])assert.equal(evalLocale(lang,'CM_I18N.sourceNote('+JSON.stringify(value)+')'),value);
}
assert.equal(evalLocale('en','cmSourceDate("26 грудня 2026","en")'),'26 December 2026');
assert.equal(evalLocale('ru','cmSourceDate("29 лютого 2024 об 11:08","ru")'),'29 февраля 2024 в 11:08');
assert.equal(evalLocale('en','cmSourceDate("29 лютого 2025 о 11:08","en")'),'29 лютого 2025 о 11:08');
assert.equal(evalLocale('en','CM_I18N.sourceCity("Київ")'),'Kyiv');
assert.equal(evalLocale('ru','CM_I18N.sourceCity("місто Дніпро")'),'город Днепр');
assert.equal(evalLocale('en','CM_I18N.sourceNote("ціни Заходу · Terms fixture")'),'West region prices · Terms fixture');
assert.equal(evalLocale('uk','CM_I18N.sourceNote("цена Востока")'),'ціна Сходу');
assert.equal(evalLocale('ru','CM_I18N.sourceNote("регіональна ціна")'),'региональная цена');
for(const count of [1,2,4,5,11,14,21,22,25,99]){
 const end=count%10,teens=count%100>=11&&count%100<=14,word=!teens&&end===1?'упаковка':!teens&&end>=2&&end<=4?'упаковки':'упаковок';
 assert.equal(evalLocale('ru','tr("В корзине: '+count+' уп. · добавить ещё")'),'В корзине: '+count+' '+word+' · добавить ещё');
 assert.equal(evalLocale('uk','tr("В корзине: '+count+' уп. · добавить ещё")'),'У кошику: '+count+' '+word+' · додати ще');
 assert.equal(evalLocale('en','tr("В корзине: '+count+' уп. · добавить ещё")'),'In basket: '+count+' '+(count===1?'pack':'packs')+' · add more');
}
assert.equal(sourceDate,'28 грудня о 17:22');assert.equal(sourceCity,'місто Київ');assert.equal(sourceNote,'ціна Сходу');
console.log('PASS UA/RU/EN exact source dates, known city/region captions, unknown raw fallback, pack grammar and unchanged raw metadata.');
// About reflects the exact automatic marketplace fallback and query-only provider behavior.
const aboutCopy=[{"ru":"— ежедневные цены из онлайн-каталогов магазинов Украины по EAN или названию. Если в Pereplata нет подходящих цен для сравнения, CheckMate может автоматически искать дополнительные предложения Prom.ua, Rozetka и Hotline.ua через ReefAPI и API.SH в пределах доступных бесплатных лимитов. Если основной каталог недоступен, дополнительный поиск можно запустить вручную. Изображения товаров в проектах Facts публикуются под CC BY-SA. Охват Украины неполный; Pereplata не показывает алкоголь и табак. Справочные карточки помогают определить название и EAN, но не подтверждают наличие товара в Украине. Проверяйте точную фасовку, цену, доставку и наличие у продавца.","uk":"— щоденні ціни з онлайн-каталогів магазинів України за EAN або назвою. Якщо в Pereplata немає відповідних цін для порівняння, CheckMate може автоматично шукати додаткові пропозиції Prom.ua, Rozetka та Hotline.ua через ReefAPI та API.SH у межах доступних безкоштовних лімітів. Якщо основний каталог недоступний, додатковий пошук можна запустити вручну. Зображення товарів у проєктах Facts публікуються за ліцензією CC BY-SA. Охоплення України неповне; Pereplata не показує алкоголь і тютюн. Картки з довідників допомагають визначити назву та EAN, але не підтверджують наявність товару в Україні. Перевіряйте точне фасування, ціну, доставку та наявність у продавця.","en":"— daily prices from Ukrainian stores’ online catalogues by EAN or name. If Pereplata has no suitable prices to compare, CheckMate may automatically search additional offers from Prom.ua, Rozetka and Hotline.ua through ReefAPI and API.SH, within available free search limits. If the main catalogue is unavailable, you can start the additional search manually. Product images in Facts projects are published under CC BY-SA. Coverage of Ukraine is incomplete; Pereplata excludes alcohol and tobacco. Product database records help identify a name and EAN but do not confirm availability in Ukraine. Check the exact pack, price, delivery and stock with the seller."},{"ru":"Камера, фото, OCR и сравнение обрабатываются локально; фотографии не отправляются. Для поиска товара открытые справочники получают код товара или запрос названия/бренда, а Open Prices — код товара. Pereplata получает код, ID каталога или запрос названия/бренда/фасовки и выбранный город. После распознавания фото текстовый запрос может отправляться автоматически. При дополнительном поиске Prom.ua, Rozetka и Hotline.ua сервер CheckMate передаёт запрос товара (название, бренд, фасовку или штрихкод) сервисам ReefAPI и API.SH; фото, историю и корзину целиком не передаёт. При открытии обычных поисковых ссылок запрос получает выбранный поисковик или магазин. Внешние сервисы имеют свои правила. История и корзина сохраняются на устройстве; удаляются кнопкой «Очистить» в соответствующем разделе.","uk":"Камера, фото, OCR та порівняння обробляються локально; фотографії не надсилаються. Для пошуку товару відкриті довідники отримують код товару або запит назви/бренду, а Open Prices — код товару. Pereplata отримує код, ID каталогу або запит назви/бренду/фасування та вибране місто. Після розпізнавання фото текстовий запит може надсилатися автоматично. Під час додаткового пошуку Prom.ua, Rozetka та Hotline.ua сервер CheckMate передає запит товару (назву, бренд, фасування або штрихкод) сервісам ReefAPI та API.SH; фото, історію та кошик цілком не передає. Під час відкриття звичайних пошукових посилань запит отримує вибраний пошуковик або магазин. Зовнішні сервіси мають власні правила. Історія та кошик зберігаються на пристрої; видаляються кнопкою «Очистити» у відповідному розділі.","en":"Camera access, photos, OCR and comparisons are processed locally; photos are not uploaded. For product lookup, open product databases receive a product code or name/brand query, and Open Prices receives a product code. Pereplata receives a code, catalogue ID or name/brand/pack query and the selected city. After photo recognition, the text query may be sent automatically. For additional searches of Prom.ua, Rozetka and Hotline.ua, the CheckMate server sends the product query (name, brand, pack or barcode) to ReefAPI and API.SH; it does not send the photo, full history or full basket. When you open ordinary search links, the chosen search engine or store receives the query. External services have their own policies. History and basket are stored on your device and can be deleted using “Clear” in the relevant section."},{"ru":"Сканируйте штрихкод или введите название товара. Сначала проверим каталоги сетей; если подходящих цен нет, возможен автоматический дополнительный поиск в интернет-магазинах.","uk":"Скануйте штрихкод або введіть назву товару. Спочатку перевіримо каталоги мереж; якщо відповідних цін немає, можливий автоматичний додатковий пошук в інтернет-магазинах.","en":"Scan a barcode or enter a product name. We check chain catalogues first; if there are no suitable prices, an additional online shop search may run automatically."}];
for(const part of aboutCopy){assert.ok(a.includes(part.ru),'entrypoint copy matches Russian key');for(const lang of ['uk','ru','en'])assert.equal(evalLocale(lang,'tr('+JSON.stringify(part.ru)+')'),part[lang]);}
assert.ok(app.includes(aboutCopy[2].ru),'live status under search button uses the same copy');
assert.ok(!a.includes('автоматически доступны цены лишь'));assert.ok(!a.includes('Поисковик получает выбранный запрос только'));
console.log('PASS About sources/privacy and search hint in UA/RU/EN; no provider calls.');

const hc=vm.createContext({});
vm.runInContext(slice('function n(value)','const money=')+slice('function mass(','function sourcePack(')+slice('function historyDay(','const LOCAL_PRICE_HISTORY='),hc);
const checkHistory=(body)=>JSON.parse(JSON.stringify(vm.runInContext(body,hc)));
assert.equal(checkHistory("historyDay('2026-02-30')"),null);
assert.equal(checkHistory("historyPack({quantity:'100 g',product_quantity:200,product_quantity_unit:'g'})"),null);
assert.equal(checkHistory("historyLocation({location:{id:1,osm_address_city:'Київ',osm_address_country_code:'pl'}})"),null);
const resultHistory=checkHistory(`(()=>{const code='3017620422003',pack={kind:'mass',base:100},location={id:'1',city:'Київ'},row=(date,price,discount=false,loc=location)=>({date,price,store:'Fixture',history:{code,pack,location:loc,discount}});const rows=[row('2026-12-01',100),row('2026-12-11',120),row('2026-12-21',110),row('2026-12-29',88,true),row('2026-12-29',88,true),row('2026-12-13',1,false,{id:'2',city:'Київ'}),row('2026-12-30',1),row('2026-11-29',1),row('2026-12-16',999),row('2026-12-16',1000)];return [historyGroups(rows,code,pack,'2026-12-29')[0],historyGroups(rows,code,pack,'2026-12-30')[0],historyGroups([...rows,row('2026-12-29',1,true)],code,pack,'2026-12-29')[0]]})()`);
assert.equal(resultHistory[0].comparison,20);assert.equal(resultHistory[0].median,110);assert.equal(resultHistory[0].points.length,4);assert.equal(resultHistory[0].conflicts,1);assert.equal(resultHistory[1].comparison,null);assert.equal(resultHistory[2].comparison,null);
console.log('PASS 30-day same-GTIN price history: duplicate-day, conflict, date, package, location, median and current-day assessment.');
