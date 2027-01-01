'use strict';
const $=id=>document.getElementById(id);
if(navigator.standalone===true||matchMedia('(display-mode: standalone)').matches)document.documentElement.classList.add('cm-standalone');
const ids=['barcode','productName','brand','packLabel','quantity','unit','shelfPrice','category','liveCity'];
const KEY='checkmate.draft.v1', HISTORY='checkmate.history.v1';
let state={product:null,code:'',catalogId:'',identityOnly:false,metadataExcluded:false,observations:[],offers:[],observationStatus:'',lookupStatus:'',lookupKind:'neutral'};
let activePhotoFile=null,photoRotation=0,photoZoom=false,photoFocus={x:.5,y:.53},photoSuggestions=[],extraPhotoSuggestions=[],activeWorker=null;
let factsAbort=null,lastFactsSearch=0,factsAutoKey='',factsInputKey='',factsRecognizedExcluded=false;
let liveData=null,liveAbort=null,liveStatus='',liveKind='neutral',lookupAbort=null,priceAbort=null,stream=null,cameraTimer=null,cameraToken=0,photoUrl=null,photoToken=0,ocrPromise=null,photoBusy=false;
function el(tag,cls,text,raw=false){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)uiText(n, text, raw);return n;}
function setStatus(id,text,kind='neutral'){const n=$(id);uiText(n, text);n.className='status '+kind;n.hidden=false;}
function safeUrl(value){try{let u=new URL(String(value));return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:null;}catch(_){return null;}}
function sourceLink(text,url,cls=''){const a=el('a',cls,text);const u=safeUrl(url);if(u){a.href=u;a.target='_blank';a.rel='noopener noreferrer';}return a;}
function readStorage(key,fallback){try{return JSON.parse(localStorage.getItem(key)||'null')??fallback;}catch(_){return fallback;}}
function writeStorage(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch(_){return false;}}
function val(id){return $(id).value.trim();}
function n(value){let s=String(value??'').trim();if(!s)return null;s=s.replace(/[\u00a0\s]/g,'').replace(',','.');if(!/^\d+(?:\.\d+)?$/.test(s))return null;let v=Number(s);return Number.isFinite(v)&&v>=0&&v<1e9?v:null;}
const money=v=>v===null||!Number.isFinite(v)?'—':new Intl.NumberFormat(CM_I18N.numberLocale(),{minimumFractionDigits:2,maximumFractionDigits:2}).format(v)+' ₴';
const dateFmt=value=>{let s=String(value??'');if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(8,10)+'.'+s.slice(5,7)+'.'+s.slice(0,4);return 'дата не указана';};
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
function mass(quantity,unit){const q=n(quantity);if(q===null||q<=0)return null;if(unit==='g')return {kind:'mass',base:q,divider:100,label:'100 г'};if(unit==='kg')return {kind:'mass',base:q*1000,divider:100,label:'100 г'};if(unit==='ml')return {kind:'volume',base:q,divider:1000,label:'л'};if(unit==='l')return {kind:'volume',base:q*1000,divider:1000,label:'л'};if(unit==='pc')return {kind:'count',base:q,divider:1,label:'шт.'};return null;}
function unitPrice(price,quantity,unit){const m=mass(quantity,unit);return m&&price!==null&&Number.isFinite(price)?{v:price*m.divider/m.base,label:m.label,kind:m.kind}:null;}
function normalizeBarcode(raw){let s=String(raw||'').replace(/[\s-]/g,'');if(!/^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(s)||!s.replace(/^0+/,''))return null;let sum=0;for(let i=s.length-2,j=0;i>=0;i--,j++)sum+=Number(s[i])*(j%2===0?3:1);return (10-sum%10)%10===Number(s.at(-1))?s:null;}
// The scan is a product identity, never a link to open. Only an explicitly
// structured GS1 GTIN can turn a QR/Data Matrix into an ordinary lookup.
function productGTIN(value){
 if(!/^\d{14}$/.test(value)||!normalizeBarcode(value))return null;
 for(const size of [8,12,13,14])if(/^0*$/.test(value.slice(0,14-size)))return value.slice(-size);
 return null;
}
function gs1Date(value){
 if(!/^\d{6}$/.test(value))return '';
 const yy=Number(value.slice(0,2)),mm=Number(value.slice(2,4)),dd=Number(value.slice(4,6));
 if(mm<1||mm>12||dd>new Date(Date.UTC(2000+yy,mm,0)).getUTCDate())return '';
 if(dd===0)return value.slice(2,4)+'.'+value.slice(0,2);
 return value.slice(4,6)+'.'+value.slice(2,4)+'.'+value.slice(0,2);
}
function gs1Variable(value){return typeof value==='string'&&/^[A-Za-z0-9!"%&'()*+,.\-\/:;=?_]{1,20}$/.test(value);}
function scanIdentity(raw,format){
 if(typeof raw!=='string'||raw.length>2048)return null;
 const text=raw.trim(),twoD=['qr_code','data_matrix'].includes(format),gs1Prefix=/^\](?:d2|Q3|Q4|C1)/.test(text);
 if(!twoD&&!gs1Prefix){const code=normalizeBarcode(text);return code?{code,kind:'linear',lot:'',expiry:''}:null;}
 let code,lot='',expiry='';
 if(twoD&&/^https?:\/\//i.test(text)){
  // GS1 Digital Link: root primary key /01/<GTIN-14>, optional standard
  // qualifiers. Do not navigate, fetch, disclose serials or trust URL text.
  let url;try{url=new URL(text);}catch(_){return null;}
  if(!/^https?:$/.test(url.protocol)||url.username||url.password||!url.hostname||/[\\\r\n\t]/.test(text))return null;
  const parts=url.pathname.split('/');if(parts[0]!==''||parts[1]!=='01'||parts.length<3)return null;
  if(parts.at(-1)==='')parts.pop();
  if(parts.length%2!==1)return null;
  code=productGTIN(parts[2]);if(!code)return null;
  const seen=new Set(['01']);let lastQualifier=-1;const qualifiers=['22','10','21'];
  for(let i=3;i<parts.length;i+=2){
   const ai=parts[i],rank=qualifiers.indexOf(ai);let value;try{value=decodeURIComponent(parts[i+1]);}catch(_){return null;}
   if(rank<0||rank<=lastQualifier||seen.has(ai)||!gs1Variable(value))return null;
   lastQualifier=rank;seen.add(ai);if(ai==='10')lot=value;
  }
  for(const [ai,value] of url.searchParams){
   if(!/^\d{2,4}$/.test(ai))continue; // non-GS1 website parameters are ignored
   if(seen.has(ai)||qualifiers.includes(ai)||ai==='01')return null;
   seen.add(ai);
   if(ai==='17'){expiry=gs1Date(value);if(!expiry)return null;}
  }
 }else{
  // ZXing and native scanners may omit the symbology identifier; Data
  // Matrix has an explicit AI structure and QR must carry a GS1 indication.
  let value=text.replace(/^\](?:d2|Q3|Q4|C1)/,'');
  const marked=gs1Prefix||value.includes('\x1d');
  if(format==='qr_code'&&!marked)return null;
  if(format!=='data_matrix'&&!marked)return null;
  value=value.replace(/^\x1d/,'');
  if(!/^01\d{14}/.test(value))return null;
  code=productGTIN(value.slice(2,16));if(!code)return null;
  value=value.slice(16);const seen=new Set(['01']);
  // Fixed, common retail date/weight AIs and variable batch/serial fields.
  // An unknown, duplicate or malformed field invalidates the scan instead
  // of guessing where a variable-length value ends.
  while(value){
   let ai=value.slice(0,2),size=0,variable=false;
   if(['11','12','13','15','16','17'].includes(ai))size=6;
   else if(['10','21','22'].includes(ai))variable=true;
   else if(/^3(?:10|11|12|13|14|15|16|20|21|22|23|24|25|26)\d/.test(value)){ai=value.slice(0,4);size=6;}
   else return null;
   if(seen.has(ai))return null;seen.add(ai);value=value.slice(ai.length);
   let field;
   if(variable){const end=value.indexOf('\x1d');field=end<0?value:value.slice(0,end);value=end<0?'':value.slice(end+1);if(!gs1Variable(field)||end>=0&&!value)return null;}
   else{field=value.slice(0,size);if(field.length!==size||!/^\d+$/.test(field))return null;value=value.slice(size);if(value[0]==='\x1d'){value=value.slice(1);if(!value)return null;}}
   if(ai==='10')lot=field;
   if(ai==='17'){expiry=gs1Date(field);if(!expiry)return null;}
  }
 }
 return code?{code,kind:'gs1',lot,expiry}:null;
}
let scanMetadataCode='';
function showScanMetadata(result){
 const box=$('scanMetadata');scanMetadataCode=result?.code||'';
 box.replaceChildren();
 if(result?.kind!=='gs1'){box.hidden=true;return;}
 box.append(el('strong','','Товарный код GS1'));
 if(result.lot)box.append(el('div','','Партия: '+result.lot));
 if(result.expiry)box.append(el('div','','Годен до: '+result.expiry));
 box.append(el('small','subnote','Данные считаны с упаковки. Сверьте их на этикетке.'));
 box.hidden=false;
}
function sameCode(a,b){if(!a||!b)return false;return String(a).replace(/^0+/,'')===String(b).replace(/^0+/,'');}
function parsePack(text){const s=String(text||'').replace(/,/g,'.').toLowerCase();const u='(kg|кг|ml|мл|g|gr|гр|г|l|л|pcs|pc|шт\\.?)';const boundary='(?![\\p{L}])';const number='(\\d+(?:\\.\\d+)?)';const multi=s.match(new RegExp(number+'\\s*(?:шт\\.?\\s*)?[xх×*]\\s*'+number+'\\s*'+u+boundary,'iu'));const reverse=s.match(new RegExp(number+'\\s*'+u+boundary+'\\s*[xх×*]\\s*'+number,'iu'));const single=s.match(new RegExp(number+'\\s*'+u+boundary,'iu'));let raw,magnitude,unitText,label;if(multi){raw=Number(multi[1])*Number(multi[2]);unitText=multi[3];label=multi[0];}else if(reverse){raw=Number(reverse[1])*Number(reverse[3]);unitText=reverse[2];label=reverse[0];}else if(single){raw=Number(single[1]);unitText=single[2];label=single[0];}const unit=/^(kg|кг)$/.test(unitText)?'kg':/^(ml|мл)$/.test(unitText)?'ml':/^(l|л)$/.test(unitText)?'l':/^(g|gr|гр|г)$/.test(unitText)?'g':/^(pc|pcs|шт\.?)/.test(unitText)?'pc':null;return raw>0&&unit&&raw<1000000?{quantity:raw,unit,label}:null;}
function sourcePack(title){
 const t=String(title||'');const explicit=t.match(/\((\s*\d+(?:[.,]\d+)?\s*(?:кг|г|мл|л|шт\.?))\)$/i);
 if(explicit){const m=parsePack(explicit[1]);if(m)return {label:explicit[1],...m};}
 const multi=t.match(/\d+\s*(?:шт\.?\s*)?[xх×*]\s*\d+(?:[.,]\d+)?\s*(?:кг|г|мл|л)/i);
 if(multi){const cleaned=multi[0].replace(/шт\.?/i,'');const m=parsePack(cleaned);if(m)return {label:multi[0],...m};}
 const ending=t.match(/\d+(?:[.,]\d+)?\s*(?:кг|г|мл|л|шт\.?)\s*$/i);
 if(ending){const m=parsePack(ending[0]);if(m)return {label:ending[0],...m};}return parsePack(t);
}
function current(){return Object.fromEntries(ids.map(k=>[k,$(k).value]));}
function saveDraft(){writeStorage(KEY,{fields:current(),state:{...state,observations:[],observationStatus:'',lookupStatus:state.product?state.lookupStatus:''}});}
function setFields(f){showScanMetadata(null);for(const id of ids)if(f&&typeof f[id]==='string')$(id).value=f[id];}
function markProductEdited(){if(state.product){const initial=state.product;const name=val('productName'),br=val('brand'),m=mass(val('quantity'),val('unit'));const p=mass(initial.quantity,initial.unit);if(name!==initial.name||br!==initial.brand||(m&&p&&(m.base!==p.base||m.kind!==p.kind))){uiText($('identityBadge'), 'ПРОВЕРЬТЕ');setStatus('lookupStatus','Вы отредактировали данные. Подтвердите соответствие упаковке перед сравнением.','warn');}}}
function searchQuery(){const name=val('productName'),brand=val('brand');return [brand&&!name.toLowerCase().includes(brand.toLowerCase())?brand:'',name,val('packLabel')].filter(Boolean).join(' ')||val('barcode');}
function google(q){return 'https://www.google.com/search?q='+encodeURIComponent(q);}
function renderLinks(){const q=searchQuery(),code=normalizeBarcode(val('barcode'));const list=$('searchLinks');list.replaceChildren();if(state.metadataExcluded||factsRecognizedExcluded||excludedByPriceSource(q)){list.append(el('p','subnote','Название можно проверить в международном справочнике. Для этой категории источник цен не поддерживается.'));$('analogLink').removeAttribute('href');$('analogLink').classList.add('disabled');$('analogLink').setAttribute('aria-disabled','true');return;}if(!q){list.append(el('p','subnote','Введите название или штрихкод, чтобы подготовить поиск.'));}else{
 const items=[['Все магазины Украины',google(q+' купить Украина цена'),'по названию'],['Prom.ua',google('site:prom.ua '+q),'поиск Google'],['Rozetka',google('site:rozetka.com.ua '+q),'поиск Google'],['Hotline',google('site:hotline.ua '+q),'поиск Google'],['Epicentr',google('site:epicentrk.ua '+q),'поиск Google']];
 if(code)items.splice(1,0,['По штрихкоду',google('"'+code+'" Украина цена'),'точный код']);
 for(const [a,b,c] of items){const link=sourceLink(a,b,'store-link');link.append(el('span','',c));list.append(link);}
 }
 let cat=val('category');if(cat){$('analogLink').href=google(cat+' купить цена Украина');$('analogLink').classList.remove('disabled');$('analogLink').removeAttribute('aria-disabled');}else{$('analogLink').removeAttribute('href');$('analogLink').classList.add('disabled');$('analogLink').setAttribute('aria-disabled','true');}
}
function setProduct(p,src){
 let brand=String(p.brands||'').split(',')[0].trim().slice(0,80),name=String(p.product_name_uk||p.product_name||p.product_name_ru||p.product_name_en||'').trim().slice(0,180);let pack=String(p.quantity||'').slice(0,60),measure=parsePack(pack);
 const pq=n(p.product_quantity),pu=p.product_quantity_unit;if(pq&&pu&&['g','kg','ml','l','pc'].includes(pu))measure={quantity:pq,unit:pu};
 const type=p.product_type||'food',domain=type==='beauty'?'world.openbeautyfacts.org':type==='product'?'world.openproductsfacts.org':type==='petfood'?'world.openpetfoodfacts.org':'world.openfoodfacts.org';
 const product={name,brand,pack,quantity:measure?String(measure.quantity):'',unit:measure?.unit||'g',type,image:safeUrl(p.image_front_small_url||p.image_url),source:src||'https://'+domain+'/product/'+encodeURIComponent(p.code||state.code),category:String(p.categories||'').split(',').pop().trim()};
 state.product=product;
 if(name)$('productName').value=name;if(brand)$('brand').value=brand;if(pack)$('packLabel').value=pack;
 if(measure){$('quantity').value=measure.quantity;$('unit').value=measure.unit;}
 if(product.category&&!val('category'))$('category').value=product.category;
 $('offerUnit').value=$('unit').value;
 renderProduct();
}
function renderProduct(){const p=state.product;$('productCard').hidden=!p;uiText($('identityBadge'), p?(state.identityOnly?'ИЗ СПРАВОЧНИКА':state.catalogId?'ПО КАТАЛОГУ':'ПО ШТРИХКОДУ'):'ПРОВЕРЬТЕ');if(!p)return;uiText($('foundName'), [p.brand,p.name].filter(Boolean).join(' · ')||'Данные товара');uiText($('foundDetail'), [p.pack,state.code,state.catalogId?'ID каталога '+state.catalogId:''].filter(Boolean).join(' · '));const image=$('productImage');image.hidden=!p.image;$('productPlaceholder').hidden=!!p.image;image.removeAttribute('src');if(p.image){image.src=p.image;uiAttr(image,'alt','Фото товара из справочника');image.onerror=()=>{image.hidden=true;$('productPlaceholder').hidden=false;};}
 $('productSource').href=safeUrl(p.source)||'https://world.openfoodfacts.org/';uiText($('productSource'), p.source?.includes('pereplata.com.ua')?'Источник · Pereplata':'Источник · Open Facts');markProductEdited();
}
function clearForNewCode(newCode){if((state.code&&state.code!==newCode)||state.catalogId){resetLive();state.product=null;state.offers=[];state.observations=[];state.observationStatus='';state.lookupStatus='';for(const k of ['productName','brand','packLabel','quantity','shelfPrice','category'])$(k).value='';$('unit').value='g';renderProduct();renderOffers();}}
async function fetchJson(url,signal){if(signal?.aborted)throw new DOMException('Aborted','AbortError');const controller=new AbortController(),abort=()=>controller.abort();if(signal)signal.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,15000);try{const res=await fetch(url,{signal:controller.signal,credentials:'omit',cache:'no-cache',headers:{Accept:'application/json'}});if(!res.ok)throw Error('HTTP '+res.status);return await res.json();}finally{clearTimeout(timer);if(signal)signal.removeEventListener('abort',abort);}}
const invalidBarcodeStatus="Проверьте штрихкод: нужен корректный EAN-8, UPC-A, EAN-13 или GTIN-14.";
const unconfirmedPhotoStatus='Товар ещё не подтверждён. Проверьте название и фасовку.';
async function lookup(raw){let code=normalizeBarcode(raw);if(!sameCode(code,scanMetadataCode))showScanMetadata(null);if(!code){setStatus('lookupStatus',invalidBarcodeStatus,'warn');uiText($('identityBadge'), 'ПРОВЕРЬТЕ');return;}
 if(lookupAbort)lookupAbort.abort();if(priceAbort)priceAbort.abort();lookupAbort=new AbortController();const sig=lookupAbort.signal;clearForNewCode(code);state.code=code;state.catalogId='';state.identityOnly=false;state.metadataExcluded=false;$('barcode').value=code;uiText($('identityBadge'), 'ПОИСК…');setStatus('lookupStatus','Ищем по штрихкоду в открытых справочниках…');renderLinks();
 const priceTask=refreshPrices(code);const liveTask=refreshLive(code);
 try{const fields='code,product_name,product_name_uk,product_name_ru,product_name_en,brands,quantity,product_quantity,product_quantity_unit,product_type,categories,image_front_small_url';let url='https://world.openfoodfacts.org/api/v2/product/'+code+'?fields='+encodeURIComponent(fields)+'&product_type=all&lc=uk&app_name=CheckMateByPhilGood';const data=await fetchJson(url,sig);if(sig.aborted)return;
 if(data.status===1&&data.product&&sameCode(data.product.code||data.code,code)){setProduct(data.product);state.lookupStatus='Товар найден по коду. Сверьте точное название, фасовку и цену на полке.';state.lookupKind='good';}
 else{await priceTask;if(sig.aborted)return;if(!state.product){await liveTask;if(sig.aborted)return;}if(!state.product){const reference=state.observations.find(o=>o.product)?.product;if(reference){setProduct(reference, 'https://prices.openfoodfacts.org/api/v1/prices?product_code='+code+'&currency=UAH');state.lookupStatus='Товар найден в датированных наблюдениях Open Prices. Сверьте фасовку.';state.lookupKind='good';}else{state.product=null;renderProduct();state.lookupStatus='Точного товара в открытом справочнике нет. Уточните название и фасовку вручную — это не означает, что товара нет в магазинах.';state.lookupKind='warn';}}}
 }catch(e){if(sig.aborted)return;await priceTask;if(sig.aborted)return;let reference=state.observations.find(o=>o.product)?.product;if(reference){setProduct(reference,'https://prices.openfoodfacts.org/api/v1/prices?product_code='+code+'&currency=UAH');state.lookupStatus='Данные из наблюдения Open Prices; основной справочник временно недоступен.';state.lookupKind='warn';}else{await liveTask;if(sig.aborted)return;if(!state.product){state.lookupStatus='Справочник недоступен. Можно ввести данные вручную и открыть поиск в магазинах.';state.lookupKind='warn';}}}
 if(sig.aborted)return;setStatus('lookupStatus',state.lookupStatus,state.lookupKind);uiText($('identityBadge'), state.product?'ПО ШТРИХКОДУ':'ПРОВЕРЬТЕ');renderAll();saveDraft();if(state.product)$('productDetails').open=false;
}
// Historical price observations are not current offers. Keep one store location,
// exact GTIN and declared package; conflicting days cannot support a verdict.
function historyDay(value){const s=String(value||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const t=Date.parse(s+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?t/86400000:null;}
function historyToday(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const part=k=>parts.find(p=>p.type===k)?.value;return [part('year'),part('month'),part('day')].join('-');}
function historyPack(p){if(!p)return null;const parsed=parsePack(p.quantity),explicit=mass(p.product_quantity,p.product_quantity_unit),byLabel=parsed&&mass(parsed.quantity,parsed.unit);if(explicit&&byLabel&&(explicit.kind!==byLabel.kind||Math.abs(explicit.base-byLabel.base)>0.00001))return null;return explicit||byLabel||null;}
function historyLocation(o){const loc=o.location||{},id=String(loc.id??o.location_id??'');if(!/^[1-9]\d{0,11}$/.test(id)||(o.location_id!=null&&String(o.location_id)!==id)||String(loc.osm_address_country_code||'').toUpperCase()!=='UA'||!String(loc.osm_address_city||'').trim())return null;return {id,city:String(loc.osm_address_city).slice(0,80),address:[loc.osm_address_road,loc.osm_address_house_number].filter(Boolean).join(' ').slice(0,150)};}
function historyGroups(observations,code,pack,asOf){
 const end=historyDay(asOf),groups=new Map();if(end===null||!normalizeBarcode(code)||!pack)return [];
 for(const o of observations){
  const h=o.history,d=historyDay(o.date);if(!h||!h.location||!sameCode(h.code,code)||d===null||d>end||d<end-29||!h.pack||h.pack.kind!==pack.kind||Math.abs(h.pack.base-pack.base)>0.00001||!Number.isFinite(o.price)||o.price<=0||typeof h.discount!=='boolean')continue;
  const key=(h.origin||'open')+'|'+h.location.id+'|'+h.location.city;let group=groups.get(key);
  if(!group){group={key,location:h.location,store:o.store,origin:h.origin||'open',dates:new Map()};groups.set(key,group);}
  if(!group.dates.has(o.date))group.dates.set(o.date,new Map());group.dates.get(o.date).set(o.price+'|'+h.discount,{date:o.date,price:o.price,discount:h.discount});
 }
 return [...groups.values()].map(g=>{const points=[...g.dates.entries()].filter(([,v])=>v.size===1).map(([,v])=>[...v.values()][0]).sort((a,b)=>a.date.localeCompare(b.date));
  const conflicts=g.dates.size-points.length,latest=points[points.length-1],prior=points.filter(p=>!p.discount&&latest&&p.date<latest.date).map(p=>p.price).sort((a,b)=>a-b);
  const mid=Math.floor(prior.length/2),median=prior.length>=3?(prior.length%2?prior[mid]:(prior[mid-1]+prior[mid])/2):null;
  // Do not substitute a stale reading for a conflicted current day.
  const comparison=latest?.date===asOf&&(latest.discount||g.origin==='catalog')&&median!==null&&g.dates.get(asOf)?.size===1?Math.round((median-latest.price)/median*1000)/10:null;
  return {...g,points,conflicts,priorCount:prior.length,median,latest,comparison};
 }).filter(g=>g.points.length>0).sort((a,b)=>b.points.length-a.points.length||a.key.localeCompare(b.key));
}
const LOCAL_PRICE_HISTORY='checkmate.price-history.v1';
function localCatalogHistory(code,pack){
 const day=historyToday(),end=historyDay(day);let saved=readStorage(LOCAL_PRICE_HISTORY,[]);if(!Array.isArray(saved))saved=[];
 saved=saved.filter(o=>o&&o.history?.origin==='catalog'&&historyDay(o.date)!==null&&historyDay(o.date)>=end-29&&historyDay(o.date)<=end&&Number.isFinite(o.price)&&o.price>0);
 const data=liveData,city=val('liveCity');
 // Never save stale, national/region-wide, name-only or different-pack quotes.
 if(data?.requestedCode&&sameCode(data.requestedCode,code)&&data.requestedCity===city&&city!=='all'&&catalogFresh(data)&&data.currency==='UAH'){
  for(const prod of data.products||[]){const ident=basketIdentity(prod),m=ident&&mass(ident.quantity,ident.unit);if(!ident?.barcode||!sameCode(ident.barcode,code)||!m||m.kind!==pack.kind||Math.abs(m.base-pack.base)>0.00001)continue;
   const snap=basketSnapshot(data,prod,city);if(!snap)continue;
   for(const o of snap.offers){const loc={id:o.key,city,address:'Pereplata'},price=o.cents/100,key=code+'|'+m.kind+'|'+m.base+'|'+city+'|'+o.key+'|'+day+'|'+price;
    if(!saved.some(r=>r.key===key))saved.push({key,date:day,price,store:o.store,history:{origin:'catalog',code,pack:m,location:loc,discount:false}});
   }
  }
 }
 // Local only, bounded retention. Different readings on the same day remain
 // separate so historyGroups can reject a conflicting day rather than guess.
 saved=saved.slice(-2000);writeStorage(LOCAL_PRICE_HISTORY,saved);return saved;
}
let historySelected='',historyRenderedDay='';
function renderPriceHistory(){
 historyRenderedDay=historyToday();
 const root=$('priceHistoryBody'),select=$('priceHistoryLocation');root.replaceChildren();select.replaceChildren();
 const p=state.product,code=normalizeBarcode(val('barcode')),pack=mass(val('quantity'),val('unit')),reference=p&&mass(p.quantity,p.unit);
 const eligible=code&&sameCode(code,state.code)&&p&&!state.metadataExcluded&&confirmedProductUnedited()&&val('packLabel')===String(p.pack||'')&&pack&&reference&&pack.kind===reference.kind&&Math.abs(pack.base-reference.base)<0.00001;
 const groups=eligible?historyGroups([...state.observations,...localCatalogHistory(code,pack)],code,pack,historyToday()):[];
 select.hidden=groups.length===0;
 if(!groups.length){root.append(el('p','subnote','Недостаточно данных для истории точной упаковки и магазина.'));return;}
 for(const g of groups){const option=el('option','',[g.store,g.origin==='catalog'?(Array.from($('liveCity').options).find(o=>o.value===g.location.city)?.textContent||g.location.city):g.location.city,g.location.address||('#'+g.location.id)].filter(Boolean).join(' · '),true);option.value=g.key;select.append(option);}
 select.value=groups.some(g=>g.key===historySelected)?historySelected:groups[0].key;historySelected=select.value;
 const g=groups.find(g=>g.key===select.value),points=g.points,max=Math.max(...points.map(p=>p.price));
 root.append(el('p','subnote',g.origin==='catalog'?'Личная история цен онлайн-каталога Pereplata (только на этом устройстве).':'Наблюдения Open Prices · выбранный магазин.'));
 if(g.conflicts)root.append(el('p','subnote','Дни с противоречивыми ценами исключены.'));
 const bars=el('div','history-bars');for(const point of points){const row=el('div','history-row'),date=el('span','history-date',dateFmt(point.date),true),track=el('span','history-track'),bar=el('span','history-fill'+(point.discount?' promo':'')),amount=el('span','history-value',money(point.price),true);bar.style.width=(point.price/max*100)+'%';track.append(bar);if(point.discount)amount.append(el('small','','Акция'));row.append(date,track,amount);bars.append(row);}root.append(bars);
 if(g.median!==null){const baseline=el('p','history-baseline');baseline.append(el('span','',g.origin==='catalog'?'Медиана предыдущих цен каталога':'Медиана обычных цен'),el('strong','',money(g.median),true));root.append(baseline,el('p','subnote',g.priorCount+' '+tr(g.origin==='catalog'?'дней с ценой каталога':'дней с обычной ценой'),true));}
 if(g.comparison!==null){const text=g.origin==='catalog'?(g.comparison>0?'Цена каталога ниже прошлых наблюдений':g.comparison<0?'Цена каталога выше прошлых наблюдений':'Цена каталога совпадает с прошлыми наблюдениями'):g.comparison>0?'Наблюдаемая акция ниже обычной цены':g.comparison<0?'Наблюдаемая акция выше обычной цены':'Наблюдаемая акция совпадает с обычной ценой';const badge=el('div','status '+(g.comparison>0?'good':'warn'));badge.append(el('span','',text),el('strong','history-percent',Math.abs(g.comparison).toLocaleString(CM_I18N.numberLocale())+'%',true));root.append(badge);}
 else root.append(el('p','subnote',g.origin==='catalog'?'Для сравнения нужны сегодняшняя цена и минимум три предыдущих дня.':g.latest?.date!==historyToday()?'Нет однозначной свежей цены: оценка акции недоступна.':'Недостаточно обычных цен или сегодня нет наблюдаемой акции.'));
}
function sanitizeObservation(o,code){if(!sameCode(o?.product_code,code)||o.currency!=='UAH'||(o.location?.osm_address_country_code&&String(o.location.osm_address_country_code).toUpperCase()!=='UA')||n(o.price)===null||n(o.price)<=0||!o.date||o.duplicate_of)return null;const loc=o.location||{},p=o.product;return {history:{code:normalizeBarcode(o.product_code),location:historyLocation(o),pack:!o.price_per&&p&&(!p.code||sameCode(p.code,code))?historyPack(p):null,discount:o.price_is_discounted},id:o.id,store:String(loc.osm_brand||loc.osm_name||'Магазин не указан').slice(0,100),city:String(loc.osm_address_city||'').slice(0,80),price:n(o.price),date:o.date,discount:!!o.price_is_discounted,product:p?{code:p.code||code,product_name:p.product_name,brands:p.brands,quantity:p.quantity,product_quantity:p.product_quantity,product_quantity_unit:p.product_quantity_unit,image_url:p.image_url,product_type:p.source==='obf'?'beauty':p.source==='opf'?'product':'food'}:null};}
async function refreshPrices(raw=val('barcode')){const code=normalizeBarcode(raw);if(priceAbort)priceAbort.abort();state.observations=[];if(!code){state.observationStatus='Нужен корректный штрихкод для Open Prices.';renderObservations();return;}
 priceAbort=new AbortController();const sig=priceAbort.signal;state.observationStatus='Проверяем наблюдения в гривнах…';renderObservations();
 try{const data=await fetchJson('https://prices.openfoodfacts.org/api/v1/prices?currency=UAH&product_code='+code+'&order_by=-date&size=40',sig);if(sig.aborted)return;
 const obs=(Array.isArray(data.items)?data.items:[]).map(o=>sanitizeObservation(o,code)).filter(Boolean).sort((a,b)=>String(b.date).localeCompare(String(a.date)));state.observations=obs;state.observationStatus=obs.length?'Найдено '+obs.length+' датированных наблюдений. Наличие и текущие цены нужно проверять.':'В Open Prices нет наблюдений этого товара в гривнах. Проверьте цены в магазинах по ссылкам.';
 }catch(e){if(sig.aborted)return;state.observationStatus='Open Prices временно недоступен. Проверьте магазины вручную.';}
 renderObservations();
}
function renderObservations(){renderPriceHistory();const list=$('observedPrices');list.replaceChildren();setStatus('observedStatus',state.observationStatus||'Нужен штрихкод для проверки Open Prices.',state.observations.length?'good':'neutral');for(const o of state.observations){
 const card=el('article','offer'),desc=el('div');desc.append(el('strong','',o.store,true));desc.append(el('small','',[o.city,dateFmt(o.date),'наблюдение'+(o.discount?' · акция':'')].filter(Boolean).join(' · ')));const price=el('div','offer-price',money(o.price));const pack=o.product?parsePack(o.product.quantity):null;const q=o.product?.product_quantity||pack?.quantity;const unit=o.product?.product_quantity_unit||pack?.unit;const u=unitPrice(o.price,q,unit);if(u)price.append(el('small','',money(u.v)+' / '+u.label));card.append(desc,price);const actions=el('div','offer-actions');if(Number.isInteger(Number(o.id)))actions.append(sourceLink('Запись Open Prices','https://prices.openfoodfacts.org/api/v1/prices/'+Number(o.id)));card.append(actions);list.append(card);
 }}
function renderShelf(){const p=n(val('shelfPrice')),unit=unitPrice(p,val('quantity'),val('unit'));uiText($('shelfUnitPrice'), unit?money(unit.v)+' / '+unit.label:'—');}
function readOfferInputs(){return {store:val('offerStore'),kind:val('offerKind'),name:val('offerName'),price:n(val('offerPrice')),delivery:n(val('offerDelivery')),quantity:n(val('offerQuantity')),unit:val('offerUnit'),url:safeUrl(val('offerUrl'))};}
function offerIdentity(){const p=mass(val('quantity'),val('unit')),norm=x=>String(x||'').trim().toLowerCase().replace(/\s+/g,' ');return JSON.stringify([normalizeBarcode(val('barcode'))||'',state.catalogId||'',norm(val('productName')),norm(val('brand')),norm(val('packLabel')),p?.kind||'',p?.base||0]);}
function offerMatchesIdentity(o){return typeof o.identity==='string'&&o.identity===offerIdentity();}
function confirmedProductUnedited(){const p=state.product;if(!p)return false;return val('productName')===String(p.name||'')&&val('brand')===String(p.brand||'');}
function offerComparable(o){const a=mass(val('quantity'),val('unit')),b=mass(o.quantity,o.unit);return a&&b&&a.kind===b.kind&&Math.abs(a.base-b.base)<0.00001;}
function fullCost(o){return o.delivery===null?null:o.price+o.delivery;}
function renderOffers(){const exact=$('exactOffers'),analog=$('analogOffers');exact.replaceChildren();analog.replaceChildren();const sorted=state.offers.slice().sort((a,b)=>(fullCost(a)??Infinity)-(fullCost(b)??Infinity));const exactCount=sorted.filter(o=>o.kind==='exact').length,analogCount=sorted.length-exactCount;
 exact.append(el('h4','','Тот же товар · '+exactCount));if(!exactCount)exact.append(el('p','subnote','Проверенных предложений нет.'));
 analog.append(el('h4','','Аналоги / другие упаковки · '+analogCount));if(!analogCount)analog.append(el('p','subnote','Аналоги ещё не добавлены.'));
 for(const o of sorted){const isExact=o.kind==='exact',target=isExact?exact:analog,card=el('article','offer'),desc=el('div');desc.append(el('strong','',o.store,true));desc.append(el('small','',[o.name,Number(o.quantity)>0?String(o.quantity)+' '+({g:'г',kg:'кг',ml:'мл',l:'л',pc:'шт.'}[o.unit]||o.unit):'',dateFmt(o.date)].filter(Boolean).join(' · ')));if(isExact&&!offerComparable(o))desc.append(el('small','','Фасовка сейчас отличается; исключено из итогового расчёта.'));else if(isExact&&!offerMatchesIdentity(o))desc.append(el('small','','Предложение относится к другой или неподтверждённой карточке. Проверьте источник заново.'));const v=fullCost(o),price=el('div','offer-price',money(o.price));price.append(el('small','',v===null?'доставка не указана':'+ доставка '+money(o.delivery)+' = '+money(v)));const u=unitPrice(v===null?o.price:v,o.quantity,o.unit);if(u)price.append(el('small','',money(u.v)+' / '+u.label+(v===null?' без доставки':'')));card.append(desc,price);
 const actions=el('div','offer-actions');actions.append(sourceLink('Проверенный источник',o.url));if(isExact&&offerComparable(o)&&!offerMatchesIdentity(o)){const verify=el('button','','Подтвердить для этого товара');verify.type='button';verify.onclick=()=>{if(!confirm(tr('Вы проверили источник и подтверждаете именно текущий товар, фасовку, цену и доставку?')))return;o.identity=offerIdentity();o.name=[val('brand'),val('productName')].filter(Boolean).join(' ')||val('barcode');o.date=today();renderOffers();saveDraft();};actions.append(verify);}const del=el('button','','Удалить');del.type='button';del.addEventListener('click',()=>{state.offers=state.offers.filter(x=>x.id!==o.id);renderOffers();saveDraft();});actions.append(del);card.append(actions);target.append(card);}
 const candidates=sorted.filter(o=>o.kind==='exact'&&offerComparable(o)&&offerMatchesIdentity(o)&&fullCost(o)!==null&&o.date===today());const best=candidates[0];uiText($('bestPrice'), best?money(fullCost(best)):'—');const shelf=n(val('shelfPrice'));
 if(best&&shelf!==null&&shelf>0){const delta=shelf-fullCost(best),pct=delta/shelf*100;uiText($('savings'), delta>0?'На '+money(delta)+' дешевле ('+pct.toFixed(1)+'%) в '+best.store+'.':delta<0?'На полке выгоднее на '+money(-delta)+' ('+(-pct).toFixed(1)+'%).':'Цена с доставкой равна цене на полке.');}
 else if(best)uiText($('savings'), 'Магазин: '+best.store+'. Введите цену на полке для расчёта разницы.');
 else uiText($('savings'), 'Нужна проверенная сегодня цена того же товара и известная доставка. Наблюдения и аналоги не смешиваем.');
}
function renderAll(){renderShelf();renderLinks();renderOffers();renderObservations();renderLive();renderMarketplace();}
function normalizeQuery(t){return String(t||'').replace(/\bshower\s+gel\b/gi,'гель для душу').replace(/\b(?:dishwashing liquid|dish soap|washing-up liquid)\b/gi,'засіб для миття посуду').replace(/\bsoap\b/gi,'мило').replace(/мыло/gi,'мило').replace(/розовый|розовое/gi,'рожевий').replace(/pink grapefruit/gi,'рожевий грейпфрут').replace(/\bgrapefruit\b/gi,'грейпфрут').replace(/\bliquid\b/gi,'рідке').replace(/жидкое|жидкий/gi,'рідке').replace(/\b(?:cookie|biscuits?)\b/gi,'печиво').replace(/\b(?:coffee)\b/gi,'кава').replace(/\b(?:still water|non-carbonated water)\b/gi,'вода негазована').replace(/\b(?:sparkling water|carbonated water)\b/gi,'вода газована').replace(/\blemon\b/gi,'лимон').replace(/томатный/gi,'томатний').replace(/негазированная/gi,'негазована').replace(/газированная/gi,'газована').replace(/\bmilk\b/gi,'молоко').replace(/\bshampoo\b/gi,'шампунь').replace(/\btoothpaste\b/gi,'зубна паста').replace(/\bjuice\b|\bсок\b/gi,'сік').replace(/\bwater\b|\bвода\b/gi,'вода').replace(/\bdrink\b|напиток/gi,'напій').replace(/\borange\b|апельсиновый/gi,'апельсин').replace(/(\d)\s*pcs?\b/gi,'$1 шт').replace(/(\d)\s*ml\b/gi,'$1 мл').replace(/(\d)\s*l\b/gi,'$1 л').replace(/[|_~©®™]+/g,' ').replace(/\s+/g,' ').trim();}
function liveQuery(){const name=val('productName'),brand=val('brand'),pack=val('packLabel');return normalizeQuery([brand&&!name.toLowerCase().includes(brand.toLowerCase())?brand:'',name,pack&&!name.toLowerCase().includes(pack.toLowerCase())?pack:''].filter(Boolean).join(' ')).slice(0,160);}
function categoryHint(query,pack){const q=query.toLowerCase();if(/(?:air\s+(?:mist|freshener|cotton|linen)|освіжувач|освежитель)/iu.test(q)&&!/освіжувач повітря/iu.test(q))return 'освіжувач повітря';const p=mass(pack?.quantity,pack?.unit);if(/\b(?:fairy|pur)\b/i.test(q)&&p?.kind==='volume'&&!/посуд|dishwash/i.test(q))return 'засіб для миття посуду';if(/\b(?:oreo|belvita)\b/i.test(q)&&!/(печиво|cookie|biscuit)/i.test(q))return 'печиво';if(/\b(?:head\s*&?\s*shoulders)\b/i.test(q)&&!/(шампунь|shampoo)/i.test(q))return 'шампунь';if(/\b(?:colgate|sensodyne)\b/i.test(q)&&p?.kind==='volume'&&!/(зубна паста|toothpaste)/i.test(q))return 'зубна паста';return '';}
function photoQueryOptions(query){
 const p=requestedPack(query);const rough=query.replace(/\d+(?:[.,]\d+)?\s*(?:(?:шт\.?\s*)?[xх×*]\s*\d+(?:[.,]\d+)?\s*)?(?:kg|кг|ml|мл|gr|гр|g|г|l|л|pcs|pc|шт\.?)(?![\p{L}])/giu,' ').replace(/[()]/g,' ').trim().replace(/\s+/g,' ');
 const core=val('brand'),nameOptions=photoSuggestions.filter(x=>x!==val('productName')).map(x=>normalizeQuery(x));const hint=categoryHint(query,p);const simpler=query.replace(/(?:^|\s)(?:original|classic|оригінал|оригинал)(?=\s|$)/gi,' ').replace(/\s+/g,' ').trim();
 const options=[query,core&&p?core+' '+p.label:'',core,hint?hint+' '+simpler:'',simpler,...nameOptions.slice(0,1),rough];
 const out=[];for(const option of options){const q=String(option||'').trim();if(q.length>=3&&!out.some(x=>x.toLowerCase()===q.toLowerCase()))out.push(q);}
 return out.slice(0,3);
}
function requestedPack(query=''){const from=mass(val('quantity'),val('unit'));if(from)return {quantity:n(val('quantity')),unit:val('unit'),label:val('packLabel')||val('quantity')+' '+({g:'г',kg:'кг',ml:'мл',l:'л',pc:'шт'}[val('unit')]||'')};return parsePack(query||liveQuery());}
// Exact retailer names from Pereplata's published list, not names of alternative products.
const CATALOG_NETWORKS = ["Auchan","Fozzy","Grono","METRO","NOVUS","Torba","ULTRAMARKET","VARUS","Ідеал","АТБ","Восторг","Екомаркет","Епіцентр","Копійка","Космос","МЕГАМАРКЕТ","Наш Край","Обжора","ОнDe","Сільпо","Таврія В","Фора","Чудо Маркет"];
const catalogNetworkKey=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const catalogNetworkNames=new Map(CATALOG_NETWORKS.map(name=>[catalogNetworkKey(name),name]));
function catalogRegional(note){return /(?:ціна|ціни|цена|цены)\s+(?:Сходу|Заходу|Півдня|Півночі|Центру|Востока|Запада|Юга|Севера|Центра|регіону|региона)|(?:регіональна|региональная)\s+(?:ціна|цена)/iu.test(String(note||''));}
function catalogRows(prod){
 const map=new Map(),conflict=new Set();
 for(const o of Array.isArray(prod?.offers)?prod.offers:[]){
  if(typeof o.store!=='string'||typeof o.price!=='number'||!Number.isFinite(o.price)||o.price<=0||o.price>1000000)continue;
  const key=catalogNetworkKey(o.store),name=catalogNetworkNames.get(key);
  if(!name)continue;
  const note=String(o.note||'');
  // Cross-product links in notes are alternative-unit prices, not shelf offers.
  if(/https:\/\/pereplata\.com\.ua\/product\//i.test(note)&&/(?:за\s+кг|дешевше|дешевле)/iu.test(note))continue;
  if(map.has(key)&&map.get(key).price!==o.price){conflict.add(key);continue;}
  const previous=map.get(key);map.set(key,{store:name,price:o.price,note:previous?Array.from(new Set([previous.note,note].filter(Boolean))).join(' · '):note});
 }
 return Array.from(map.entries()).filter(([key])=>!conflict.has(key)).map(([,o])=>o).sort((a,b)=>a.price-b.price);
}
function comparisonOffers(prod){return catalogRows(prod).filter(o=>!catalogRegional(o.note));}
function productIdentity(prod){return prod.productId?'id:'+prod.productId:prod.barcode?'ean:'+String(prod.barcode).replace(/^0+/,''):'';}
function sameProduct(a,b){return !!(a.productId&&b.productId&&a.productId===b.productId)||sameCode(a.barcode,b.barcode);}

const liveEndpoint=location.hostname.toLowerCase()==='89philgood.github.io'?'https://checkmate-philgood.twingrape34.chatgpt.site/api/live-prices':'/api/live-prices';
const marketEndpoint=location.hostname.toLowerCase()==='89philgood.github.io'?'https://checkmate-philgood.twingrape34.chatgpt.site/api/marketplace-prices':'/api/marketplace-prices';
let marketAbort=null,marketData=null,marketStatus='',marketKind='neutral',marketName='',marketGeneration=0;
const marketMemo=new Map();
function resetMarketplace(){marketGeneration++;if(marketAbort)marketAbort.abort();marketAbort=null;marketData=null;marketName='';marketStatus='';marketKind='neutral';renderMarketplace();}
function safeMarketLink(row){const href=safeUrl(row.link);if(!href)return null;try{const u=new URL(href),host=u.hostname.toLowerCase(),root=row.market==='prom'?'prom.ua':row.market==='rozetka'?'rozetka.com.ua':row.market==='hotline'?'hotline.ua':'';return root&&u.protocol==='https:'&&(host===root||host.endsWith('.'+root))?href:null;}catch{return null;}}
function marketCandidate(row,query){
 const href=safeMarketLink(row),price=n(row.price),name=String(row.title||'');
 if(!href||!price||price<=0||row.currency!=='UAH'||!name||!['prom','rozetka','hotline'].includes(row.market))return false;
 const brand=val('brand'),actual=String(row.brand||'');
 if(brand&&(actual?brandMatch(brand,actual)!==true:!foldBrand(name).includes(foldBrand(brand))))return false;
 // Model identifiers must match exactly; a cheaper similar model is not the requested item.
 const codes=catalogTokens(query).filter(t=>t.length>=5&&/\d/.test(t)&&/[a-z]/i.test(t));
 const actualTokens=catalogTokens(name);if(codes.some(code=>!actualTokens.includes(code)))return false;
 // A phone query must not turn a protective case or a different generation into a cheap phone.
 const qPhone=String(query).toLowerCase().match(/\biphone\s*(\d{1,2})(?:\s*(pro\s*max|pro|plus|mini|air|e))?\b/);
 const accessory=/\b(case|cover|glass|protector|magcase|bumper|magsafe|film|screen protector|charger|cable)\b|чехол|чохол|чехлы|скло|стекло|плівк|пленк|кабель|зарядн/i;
 if(qPhone&&!accessory.test(query)){
  if(accessory.test(name))return false;
  const item=String(name).toLowerCase().match(/\biphone\s*(\d{1,2})(?:\s*(pro\s*max|pro|plus|mini|air|e))?\b/);
  if(!item||item[1]!==qPhone[1]||(item[2]||'').replace(/\s+/g,'')!==(qPhone[2]||'').replace(/\s+/g,''))return false;
 }

 if(titleScore(name,query)<1)return false;
 const descriptors=catalogTokens(query).filter(t=>!brand||!catalogTokens(brand).includes(t));
 return !brand||!descriptors.length||titleScore(name,descriptors.join(' '))>=1;
}
function updateMarketSummary(){if(marketData&&Array.isArray(marketData.offers)&&marketData.offers.some(row=>marketCandidate(row,marketName))&&liveData&&!liveData.products.length){liveStatus='В супермаркетах точного совпадения нет. Ниже найдены предложения интернет-магазинов.';liveKind='neutral';renderLive();}}
function renderMarketplace(){
 const panel=$('marketPanel');if(!panel)return;panel.hidden=!marketStatus;
 if(panel.hidden)return;setStatus('marketStatus',marketStatus,marketKind);
 $('marketHeading').textContent=tr('Дополнительные цены в интернете');
 $('marketRetry').disabled=!!marketAbort;
 const box=$('marketResults');box.replaceChildren();
 if(!marketData)return;
 const meta=el('p','subnote',marketData.cached?'Результат из недавнего кэша.':'Цены получены от маркетплейсов.');
 const observed=Date.parse(marketData.checkedAt);if(Number.isFinite(observed))meta.append(document.createTextNode(' · '+new Date(observed).toLocaleString(CM_I18N.numberLocale(),{dateStyle:'short',timeStyle:'short'})));
 if(marketData.sourceStatus?.some(x=>x.upstreamCached))meta.append(document.createTextNode(' · '+tr('Часть данных из кэша источника')));
 if(marketData.partial)meta.append(document.createTextNode(' · '+tr('Доступен не весь поиск')));
 box.append(meta);
 const wanted=(()=>{const p=requestedPack(marketName);return mass(p?.quantity,p?.unit);})();
 const rank=row=>{const p=sourcePack(row.title),m=mass(p?.quantity,p?.unit);return !wanted||!m?1:m.kind===wanted.kind&&Math.abs(m.base-wanted.base)<.001?2:0};
 const ranked=(marketData.offers||[]).filter(row=>marketCandidate(row,marketName)).sort((a,b)=>rank(b)-rank(a)||Number(b.available===true)-Number(a.available===true)||titleScore(b.title,marketName)-titleScore(a.title,marketName));
 const rows=ranked.slice(0,12);
 // Keep at least one eligible candidate from each source visible, even if others have many stock-confirmed rows.
 for(const source of ['prom','rozetka','hotline'])if(!rows.some(x=>x.market===source)){
  const candidate=ranked.find(x=>x.market===source);
  if(candidate){const replace=(()=>{for(let i=rows.length-1;i>=0;i--)if(rows.filter(y=>y.market===rows[i].market).length>1)return i;return -1})()
   if(rows.length<12)rows.push(candidate);else if(replace>=0)rows[replace]=candidate;}
 }
 rows.sort((a,b)=>ranked.indexOf(a)-ranked.indexOf(b));
 if(!rows.length){box.append(el('p','subnote','Подходящих вариантов не найдено. Уточните название или проверьте ссылки ниже.'));return;}
 for(const row of rows){
  const card=el('article','live-result market-candidate');card.append(el('h4','',row.title,true));
  const info=el('div','market-row'),seller=el('div','');seller.append(el('strong','',row.market==='prom'?'Prom.ua':row.market==='hotline'?'Hotline.ua':'Rozetka',true));if(row.seller)seller.append(el('small','',row.seller,true));
  const price=el('div','market-price'+(row.available===true?'':' market-unavailable'));price.append(el('strong','', (row.from?tr('От')+' ':'')+money(row.price),true));price.append(el('small','',row.available===true?'В наличии у продавца':row.available===false?'Нет в наличии':'Наличие у продавца не подтверждено'));
  info.append(seller,price);card.append(info);
  const tag=rank(row)===2?'Фасовка совпадает · проверьте бренд и вариант':rank(row)===0?'Другая фасовка · не тот же товар':'Проверьте фасовку и вариант';
  card.append(el('div','candidate-match '+(rank(row)===0?'different':''),tag));
  if(row.market==='hotline'){card.append(el('p','subnote','Минимальная цена сравнения магазинов. Наличие и доставка не подтверждены.'));if(Number.isInteger(row.offersCount)&&row.offersCount>0)card.append(el('p','subnote',tr('Предложений:').trim()+' '+row.offersCount,true));}
  else if(row.from)card.append(el('p','subnote','Цена «от», зависит от условий продавца.'));
  if(row.condition&&row.condition!=='new'){const condition=row.condition==='used'?'Б/у':row.condition==='refurbished'?'Восстановленный товар':row.condition;card.append(el('p','subnote',tr('Состояние:').trim()+' '+tr(condition),true));}
  const fetched=Date.parse(row.fetchedAt);if(Number.isFinite(fetched))card.append(el('p','subnote',tr('Данные источника:').trim()+' '+new Date(fetched).toLocaleString(CM_I18N.numberLocale(),{dateStyle:'short',timeStyle:'short'}),true));
  card.append(sourceLink(row.market==='hotline'?'Сравнить предложения магазинов':'Открыть предложение продавца',safeMarketLink(row),'inline-link'));box.append(card);
 }
}
async function refreshMarketplace(raw,force=false){
 const query=normalizeQuery(raw).trim().slice(0,160);if(query.length<3||state.metadataExcluded||factsRecognizedExcluded||excludedByPriceSource(query)){resetMarketplace();return;}
 const cacheKey=query.toLowerCase().replace(/\s+/g,' '),cached=marketMemo.get(cacheKey);
 if(!force&&marketName===query&&marketAbort)return;
 if(marketAbort)marketAbort.abort();marketAbort=null;const generation=++marketGeneration;marketName=query;marketData=null;
 if(cached&&Date.now()-cached.savedAt<15*60*1000){marketData={...cached.data,cached:true};marketStatus='Предложения маркетплейсов · проверьте точную упаковку';marketKind='neutral';updateMarketSummary();renderMarketplace();return;}
 marketAbort=new AbortController();const sig=marketAbort.signal;marketStatus='Ищем дополнительные цены в интернете…';marketKind='neutral';renderMarketplace();
 try{
  const data=await fetchJson(marketEndpoint+'?'+new URLSearchParams({q:query}),sig);
  if(sig.aborted||generation!==marketGeneration)return;
  if(!Array.isArray(data.offers))throw Error('Invalid marketplace reply');
  marketData=data;marketMemo.set(cacheKey,{data,savedAt:Date.now()});while(marketMemo.size>12)marketMemo.delete(marketMemo.keys().next().value);
  marketStatus='Предложения маркетплейсов · проверьте точную упаковку';marketKind='neutral';
 }catch(e){if(sig.aborted||generation!==marketGeneration)return;marketKind='warn';marketStatus=String(e.message||'').includes('429')?'Бесплатный лимит поиска достигнут. Платные запросы не выполняются. Пользуйтесь бесплатным поиском ниже.':'Маркетплейсы временно недоступны. Используйте поиск по магазинам ниже.';}
 finally{if(generation===marketGeneration){marketAbort=null;updateMarketSummary();renderMarketplace();}}
}
function maybeMarketplace(code,id,query){
 const available=liveData?.products||[],p=requestedPack(query),wanted=mass(p?.quantity,p?.unit);
 const good=available.some(row=>comparisonOffers(row).length&&(liveData.exact||strongCandidate(row,wanted,query)));
 if(good){resetMarketplace();return;}
 const name=query||liveQuery()||code||'';if(name.length>=3&&!state.metadataExcluded&&!excludedByPriceSource(name)){if(!liveData){marketName=name;marketStatus='Основной каталог недоступен. Дополнительный поиск можно запустить вручную.';marketKind='warn';renderMarketplace();}else refreshMarketplace(name).catch(()=>{});}
}

function resetLive(){resetMarketplace();if(liveAbort)liveAbort.abort();liveAbort=null;liveData=null;liveStatus='';liveKind='neutral';if($('queryEditor'))$('queryEditor').hidden=true;if(factsAbort)factsAbort.abort();factsAbort=null;factsAutoKey='';factsInputKey='';factsRecognizedExcluded=false;if($('factsType'))$('factsType').value='auto';if($('factsQuery'))$('factsQuery').value='';if($('factsResults'))$('factsResults').replaceChildren();if($('factsStatus'))uiText($('factsStatus'), '');if($('catalogFallback'))$('catalogFallback').hidden=true;}
async function refreshLive(raw=val('barcode'),forceName=false,queryOverride=null,explicitId=null){
 resetMarketplace();if(liveAbort)liveAbort.abort();liveAbort=null;
 if(state.metadataExcluded&&!forceName){liveData=null;liveStatus='Название подтверждено в справочнике. Pereplata не предоставляет цены для этой категории.';liveKind='neutral';renderLive();return;}if(!forceName&&state.identityOnly){state.identityOnly=false;renderProduct();saveDraft();}const id=forceName?'':String(explicitId||state.catalogId||'');const code=forceName||id?null:normalizeBarcode(raw),query=code||id?'':queryOverride!==null?normalizeQuery(queryOverride):liveQuery();if(!code&&!id&&query){$('queryEditor').hidden=false;$('queryInput').value=val('productName')||query;uiText($('queryHint'), 'Поиск: '+query+' · сверяйте точную упаковку.');}else $('queryEditor').hidden=true;
 if(!code&&!id&&query.length<3){liveData=null;liveStatus='Укажите штрихкод или название (минимум 3 символа).';liveKind='warn';renderLive();return;}
 if(liveAbort)liveAbort.abort();liveAbort=new AbortController();const sig=liveAbort.signal;liveData=null;liveStatus='Запрашиваем текущие цены в украинских сетях…';liveKind='neutral';renderLive();
 try{
 const params=new URLSearchParams({city:val('liveCity')||'kyiv',...(code?{code}:id?{id}:{q:query})});
 let rateLimited=false;let data=await fetchJson(liveEndpoint+'?'+params.toString(),sig);if(sig.aborted)return;const rp=requestedPack(query);const wanted=mass(rp?.quantity,rp?.unit);let rows=Array.isArray(data.products)?data.products.slice():[];
 if(!code&&!id&&!rows.some(p=>strongCandidate(p,wanted,query))){for(const q of photoQueryOptions(query).slice(1,3)){params.set('q',q);try{const next=await fetchJson(liveEndpoint+'?'+params.toString(),sig);if(sig.aborted)return;if(Array.isArray(next.products)&&next.products.length){if(!rows.length)data=next;for(const item of next.products)if(!rows.some(x=>sameProduct(x,item)))rows.push(item);}if(rows.some(p=>strongCandidate(p,wanted,query)))break;}catch(e){if(sig.aborted)return;if(String(e.message||e).includes('429')){rateLimited=true;break;}}}}
 if(sig.aborted)return;
 const matches=code?rows.filter(x=>sameCode(x.barcode,code)):id?rows.filter(x=>String(x.productId)===id):rows.filter(x=>packRank(x,wanted)>=0).sort((a,b)=>packRank(b,wanted)-packRank(a,wanted)||titleScore(b.title,query)-titleScore(a.title,query)).slice(0,8);
 liveData={...data,products:matches,exact:!!(code||id),requestedCode:code,requestedId:id,requestedQuery:query,requestedCity:params.get('city')};
 if(!matches.length||!matches.some(x=>comparisonOffers(x).length)){if(!code&&!id)uiText($('queryHint'), 'Уточните название. Если остался один читаемый бренд, попробуйте его или штрихкод.');liveStatus=code||id?'В источнике нет проверенных цен для этого товара. Это не означает, что товара нет.':'Точного совпадения в каталоге цен нет. Проверьте справочник и поиск в других магазинах ниже.';liveKind='warn';}
 else {if(!code&&!id)uiText($('queryHint'), 'Запрос: '+query+' · название предварительное, подтвердите товар.');liveStatus=id?(catalogFresh(data)?'Товар подтверждён по ID каталога. Цены обновлены сегодня.':'Товар подтверждён по ID каталога. Проверьте дату.'):code?(catalogFresh(data)?'Совпадение EAN, цены каталога обновлены сегодня.':'Совпадение EAN, проверьте дату обновления каталога.'):'Возможные совпадения по названию; подтвердите свою упаковку, чтобы сравнить цены.';liveKind=(code||id)&&catalogFresh(data)?'good':'neutral';if(rateLimited)liveStatus+=' Дополнительный поиск ограничен источником; попробуйте позже.';
 if(code&&!state.product&&sameCode(val('barcode'),code)){const product=matches[0];const pack=sourcePack(product.title);setProduct({code,product_name:product.title,brands:product.brand,quantity:pack?.label||'',product_quantity:pack?.quantity,product_quantity_unit:pack?.unit,product_type:'product'},product.link);state.lookupStatus='Точный товар найден по EAN в Pereplata. Сверьте фасовку.';state.lookupKind='good';setStatus('lookupStatus',state.lookupStatus,state.lookupKind);renderLinks();saveDraft();}}
 }catch(e){if(sig.aborted)return;liveStatus=String(e.message||e).includes('429')?'Источник ограничил число запросов. Подождите и повторите позже.':'Источник ежедневных цен временно недоступен. Можно проверить магазины вручную.';liveKind='warn';}
 renderLive();renderPriceHistory();if(!code&&!id&&query&&!$('catalogFallback').hidden)maybeAutoFacts(query);maybeMarketplace(code,id,query);
}
async function selectCatalogProduct(prod,keepShelf){const id=String(prod.productId||'');if(!/^[1-9]\d{0,9}$/.test(id))return;showScanMetadata(null);const shelf=keepShelf?val('shelfPrice'):'';if(lookupAbort)lookupAbort.abort();if(priceAbort)priceAbort.abort();resetLive();state.code='';state.catalogId=id;state.identityOnly=false;state.metadataExcluded=false;state.observations=[];state.offers=[];state.observationStatus='';$('barcode').value='';const p=sourcePack(prod.title);setProduct({product_name:prod.title,brands:prod.brand,quantity:p?.label||'',product_quantity:p?.quantity,product_quantity_unit:p?.unit,product_type:'product'},prod.link);$('shelfPrice').value=shelf;state.lookupStatus='Вы подтвердили название и упаковку по каталогу. EAN у источника не указан.';state.lookupKind='good';setStatus('lookupStatus',state.lookupStatus,state.lookupKind);$('productDetails').open=false;renderAll();saveDraft();await refreshLive('',false,null,id);revealResults();}
function editDistance(a,b){let row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next;}return row[b.length];}
function foldBrand(value){const map={а:'a',б:'b',в:'v',г:'h',ґ:'g',д:'d',е:'e',ё:'e',є:'ye',ж:'zh',з:'z',и:'y',і:'i',ї:'i',й:'i',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'kh',ц:'ts',ч:'ch',ш:'sh',щ:'shch',ъ:'',ь:'',ю:'yu',я:'ya'};return String(value||'').normalize('NFKC').toLowerCase().replace(/[а-яёєїіґ]/g,x=>map[x]||x).replace(/[^a-z0-9]/g,'');}
function brandMatch(expected,actual){if(!expected||!actual)return null;const a=foldBrand(expected),b=foldBrand(actual);return !!a&&!!b&&(a===b||(Math.min(a.length,b.length)>=4&&(a.startsWith(b)||b.startsWith(a)))||(Math.min(a.length,b.length)>=6&&editDistance(a,b)<=2));}
function catalogTokens(value){return normalizeQuery(value).toLowerCase().replace(/№\s*|\bn\.\s*/g,' n ').match(/[\p{L}\p{N}]+/gu)||[];}
function titleScore(title,query){const words=catalogTokens(title),tokens=catalogTokens(query);let score=0;for(const t of new Set(tokens)){if(t.length===1&&!/\d/.test(t))continue;if(words.includes(t))score+=/\d/.test(t)||t==='aa'||t==='aaa'?4:2;else if(t.length>=5&&words.some(w=>Math.abs(w.length-t.length)<=2&&editDistance(foldBrand(w),foldBrand(t))<=Math.min(2,Math.floor(t.length/4))))score+=.7;}return score;}
function packRank(prod,wanted){const expected=val('brand'),actual=String(prod.brand||'');if(expected&&brandMatch(expected,actual)!==true&&!foldBrand(prod.title).includes(foldBrand(expected)))return -1;const p=sourcePack(prod.title),m=mass(p?.quantity,p?.unit);return !wanted||!m?1:m.kind===wanted.kind&&Math.abs(m.base-wanted.base)<.001?2:0;}
function strongCandidate(prod,wanted,query){const rank=packRank(prod,wanted);return (wanted?rank===2:rank>0)&&titleScore(prod.title,query)>=2;}
function revealResults(){if(document.visibilityState!=='hidden'&&!$('scanPage').hidden)$('results').scrollIntoView({behavior:'smooth',block:'start'});}
function revealPhotoResults(){if(!val('shelfPrice')&&!$('ocrReview').hidden&&$('priceChoices').querySelector('button')){$('priceChoices').scrollIntoView({behavior:'smooth',block:'center'});return;}revealResults();}
// Keep the provider's original wording available as a tooltip; localization
// affects only visible labels, never snapshots, price or regional comparison.
function catalogUpdatedLabel(tag,value){const raw=String(value??''),node=el(tag,'source-date','Данные обновлены: '+raw+' (Киев).');node.title=raw;return node;}
function catalogCityLabel(value){const raw=String(value??''),node=el('span','source-city',' · '+CM_I18N.sourceCity(raw),true);node.title=raw;return node;}
function catalogNoteLabel(value){const raw=String(value??''),node=el('small','source-note',CM_I18N.sourceNote(raw),true);node.title=raw;return node;}
function renderLive(){
 const box=$('liveResults');box.replaceChildren();const stale=!!liveData?.products?.some(p=>comparisonOffers(p).length)&&!catalogFresh(liveData);setStatus('liveStatus',stale?'Цены не подтверждены на сегодня. Показан последний снимок; обновите поиск.':liveStatus||'Сканируйте штрихкод или введите название товара. Сначала проверим каталоги сетей; если подходящих цен нет, возможен автоматический дополнительный поиск в интернет-магазинах.',stale?'warn':liveKind);
 if(!liveData||!Array.isArray(liveData.products)){renderFallback();return;}renderFallback();
 if(liveData.exact&&!liveData.products.length){const b=el('button','button small','Искать по названию без штрихкода');b.type='button';b.onclick=()=>{if(!val('productName')){$('productDetails').open=true;$('productName').scrollIntoView({block:'center'});$('productName').focus();return;}refreshLive('',true);};box.append(b);}
 if(!liveData.products.length&&liveData.requestedCity!=='all'&&(liveData.requestedCode||liveData.requestedId||liveData.requestedQuery)){const b=el('button','button small','Искать по всей Украине');b.type='button';b.onclick=()=>{$('liveCity').value='all';saveDraft();refreshLive(liveData?.requestedCode||val('barcode'),!liveData?.exact,liveData?.requestedQuery||null,liveData?.requestedId||null);};box.append(b);}
 const meta=el('div','subnote');if(liveData.products.length){if(liveData.updated)meta.append(catalogUpdatedLabel('strong',liveData.updated));if(liveData.city)meta.append(catalogCityLabel(liveData.city));}else{const city=$('liveCity');const label=city.options[city.selectedIndex]?.textContent;if(label)meta.append(uiTextNode('Выбранная область поиска: '+label+'. '));}meta.append(uiTextNode(' Источник: '));meta.append(sourceLink('Pereplata','https://pereplata.com.ua'));box.append(meta);
 let otherShown=false;for(const prod of liveData.products){if(!liveData.exact&&packRank(prod,(()=>{const p=requestedPack(liveData.requestedQuery);return mass(p?.quantity,p?.unit);})())<=0&&!otherShown){box.append(el('h4','other-heading','Другие товары или упаковки'));otherShown=true;}
 const allOffers=catalogRows(prod),offers=comparisonOffers(prod),regional=allOffers.filter(o=>catalogRegional(o.note));
 if(!allOffers.length){if(liveData.exact){const msg=el('p','status warn','Нет подтверждённых цен именно этой упаковки в сетях каталога.');box.append(msg);}continue;}const card=el('article','live-result'+(stale?' stale-catalog':''));card.append(el('h4','',prod.title,true));card.append(el('div','code',(prod.barcode?'EAN '+prod.barcode:'ID каталога '+prod.productId+' · без EAN')+' · '+allOffers.length+' сетей'));
 if(!liveData.exact){
 card.classList.add('live-candidate');const rank=packRank(prod,(()=>{const p=requestedPack(liveData.requestedQuery);return mass(p?.quantity,p?.unit);})());card.append(el('div','candidate-match '+(rank<=0?'different':''),rank===2?'Фасовка совпадает · проверьте бренд и вариант':rank===0?'Другая фасовка · не тот же товар':rank<0?'Другой бренд · не тот же товар':'Проверьте фасовку и вариант'));const b=el('button','button lime',rank<=0?'Выбрать другой товар':'Подтверждаю: это мой товар');b.type='button';b.onclick=()=>{if(rank<=0&&!confirm(tr('Бренд или фасовка отличаются от распознанных. Вы подтверждаете, что на фото именно эта упаковка?')))return;const shelfBefore=rank>0?val('shelfPrice'):'';if(!prod.barcode){selectCatalogProduct(prod,rank>0);return;}$('barcode').value=prod.barcode;const task=lookup(prod.barcode),request=lookupAbort;task.then(()=>{if(!request||request.signal.aborted||request!==lookupAbort||!sameCode(val('barcode'),prod.barcode))return;if(shelfBefore)$('shelfPrice').value=shelfBefore;renderAll();saveDraft();revealResults();});};card.append(b,sourceLink('Открыть товар в Pereplata',prod.link,'inline-link'));box.append(card);continue;}
 const p=sourcePack(prod.title),currentPack=mass(val('quantity'),val('unit')),source=mass(p?.quantity,p?.unit),samePack=!!currentPack&&!!source&&currentPack.kind===source.kind&&Math.abs(currentPack.base-source.base)<0.00001;
 if(source&&currentPack&&!samePack)card.append(el('p','subnote mismatch','Введённая фасовка отличается от фасовки источника. Итоговую экономию не считаем.'));
 card.append(el('p','subnote','Цены онлайн-каталогов сетей; в конкретном магазине могут отличаться.'));
 if(offers.length){const best=offers[0],bestBox=el('div','live-best');bestBox.append(el('div','',catalogFresh(liveData)?'Лучшая цена каталога сегодня · без доставки':'Лучшая цена последнего снимка · без доставки'));bestBox.append(el('strong','',money(best.price)));
 const shelf=n(val('shelfPrice')),delta=shelf===null?null:shelf-best.price;
 let details=best.store+' · доставка не включена';
 if(catalogFresh(liveData)&&samePack&&confirmedProductUnedited()&&shelf!==null&&shelf>0){details+=' · '+(delta>0?'дешевле полки на '+money(delta)+' ('+(delta/shelf*100).toFixed(1)+'%)':delta<0?'полка дешевле на '+money(-delta)+' ('+(-delta/shelf*100).toFixed(1)+'%)':'равна цене полки')+'.';}
 bestBox.append(el('div','',details));if(shelf===null){const b=el('button','button small','Указать цену на полке');b.type='button';b.onclick=()=>{$('shelfPrice').scrollIntoView({block:'center',behavior:'smooth'});$('shelfPrice').focus({preventScroll:true});};bestBox.append(b);}card.append(bestBox);
 for(const [i,offer] of offers.entries()){const row=el('div','live-offer'),copy=el('div');copy.append(el('strong','',String(i+1).padStart(2,'0')+' · '+offer.store,true));if(i===0&&!stale)copy.append(el('span','best-tag','Лучшая цена'));if(offer.note)copy.append(catalogNoteLabel(offer.note));const amount=el('div','price-main',money(offer.price));const unit=p?unitPrice(offer.price,p.quantity,p.unit):null;if(unit)amount.append(el('small','',money(unit.v)+' / '+unit.label));row.append(copy,amount);card.append(row);}}
 if(regional.length){card.append(el('p','subnote mismatch','Региональные цены · не участвуют в расчётах:'));for(const offer of regional){const row=el('div','live-offer regional-offer'),copy=el('div');copy.append(el('strong','',offer.store,true),catalogNoteLabel(offer.note));row.append(copy,el('div','price-main',money(offer.price)));card.append(row);}}
 const eligible=basketEligible(prod,liveData,samePack);if(eligible){const data=liveData,existing=basket.items.find(x=>basketMatch(x,eligible)),add=el('button','button lime basket-add',existing?'В корзине: '+existing.count+' уп. · добавить ещё':'Добавить в корзину');add.type='button';add.onclick=()=>{if(data!==liveData)return;if(addBasket(prod,data,samePack)){const current=basket.items.find(x=>basketMatch(x,eligible));uiText(add,'В корзине: '+current.count+' уп. · добавить ещё');}};card.append(add);}card.append(sourceLink('Источник и график цен товара',prod.link,'inline-link'));box.append(card);
 }
}

const FACTS={
 food:{name:'Open Food Facts',host:'world.openfoodfacts.org',type:'food'},
 beauty:{name:'Open Beauty Facts',host:'world.openbeautyfacts.org',type:'beauty'},
 product:{name:'Open Products Facts',host:'world.openproductsfacts.org',type:'product'},
 petfood:{name:'Open Pet Food Facts',host:'world.openpetfoodfacts.org',type:'petfood'}
};
function inferFactsType(raw){
 const q=normalizeQuery(raw).toLowerCase();
 if(/(?:корм|кот[а-яіїє]*|кош[а-яіїє]*|собак[а-яіїє]*|cat food|dog food|pet food|whiskas|pedigree|purina|royal canin)/iu.test(q))return 'petfood';
 if(/(?:шампунь|мило|зубна паста|гель для душу|гель для душа|космет|крем|дезодорант|shampoo|soap|toothpaste|shower gel|nivea|duru|dove|colgate|sensodyne|palmolive)/iu.test(q))return 'beauty';
 if(/(?:air\s+(?:mist|freshener|cotton|linen)|освіжувач|освежитель|аерозоль|батарей|ламп[а-яіїє]*|ми[тл][тя][а-яіїє]* посуд|миюч[а-яіїє]*|побутов[а-яіїє]*|стиральн|пральн|порошок|детергент|ноутбук|телефон|принтер|канцеляр|battery|batteries|light bulb|\bled\b|detergent|dishwashing|duracell|energizer|philips|fairy|ariel|samsung|bic)/iu.test(q))return 'product';
 return 'food';
}
function decodeEntities(s){return String(s||'').replace(/&(?:quot|apos|amp|lt|gt|deg|nbsp);|&#\d{1,6};|&#x[0-9a-f]{1,5};/gi,m=>{const map={'&quot;':'"','&apos;':"'",'&amp;':'&','&lt;':'<','&gt;':'>','&deg;':'°','&nbsp;':' '};if(map[m.toLowerCase()])return map[m.toLowerCase()];const n=m[2]?.toLowerCase()==='x'?parseInt(m.slice(3,-1),16):parseInt(m.slice(2,-1),10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):m;}).trim();}
function excludedByPriceSource(name,category=''){const q=String(name||'')+' '+String(category||'');return /(?:\bwhisk(?:y|ey)\b|\bvodka\b|\bscotch\b|\bbrandy\b|\bgin\b|\brum\b|\balcoholic beverages\b|\bliqueur\b|\btobacco\b|\bcigarettes?\b|віскі|виски|горілка|водка|коньяк|тютюн|табак|сигарет|лікер)/iu.test(q)&&!/(?:shampoo|soap|shower gel|eau de toilette|perfume|шампунь|мило|парфум)/iu.test(q);}
function factsBrand(q){const brand=val('brand')||photoFields(q).brand||String(q).split(/\s+/)[0];return brand.trim();}
function chosenFactsType(query){const v=val('factsType');return v==='auto'?inferFactsType(query):Object.prototype.hasOwnProperty.call(FACTS,v)?v:'food';}
function syncFactsQuery(query,force=false){const type=chosenFactsType(query);const key=query+'|'+type;if(force||key!==factsInputKey){factsInputKey=key;$('factsQuery').value=type==='food'?query:factsBrand(query);}
 uiText($('factsHint'), (val('factsType')==='auto'?'Автоматически: ':'Выбран: ')+FACTS[type].name+(type==='food'?' · поиск по названию':' · поиск по бренду')+'. Это справочник, не цены.');}
function renderFallback(){const box=$('catalogFallback'),query=searchQuery();if(!query){box.hidden=true;return;}
 const needs=state.identityOnly||state.metadataExcluded||!liveData||!liveData.products?.some(p=>comparisonOffers(p).length)||(!liveData.exact&&!liveData.products.some(prod=>{const p=requestedPack(liveData.requestedQuery);return strongCandidate(prod,mass(p?.quantity,p?.unit),liveData.requestedQuery||query);}));
 box.hidden=!needs;if(!needs)return;const links=$('quickStores');links.replaceChildren();syncFactsQuery((!$('queryEditor').hidden?val('queryInput'):'')||val('productName')||query);
 const excluded=state.metadataExcluded||factsRecognizedExcluded||excludedByPriceSource(query);
 uiText($('coverageNotice'), excluded?'Pereplata не предоставляет цены для этой категории. Справочную карточку и EAN можно определить отдельно. Отсутствие цены не означает отсутствие товара.':'Pereplata охватывает часть каталогов супермаркетов, не все магазины. Алкоголь и табак источник цен не показывает. Отсутствие совпадения не означает, что товара нет.');
 if(!excluded){for(const [title,url] of [['Проверить в магазинах Украины',google(query+' ціна Україна')],['Rozetka','https://rozetka.com.ua/ua/search/?text='+encodeURIComponent(query)],['Prom.ua','https://prom.ua/ua/search?search_term='+encodeURIComponent(query)],['Hotline',google('site:hotline.ua '+query)],['Epicentr',google('site:epicentrk.ua '+query)]]){const a=sourceLink(title,url,'store-link');a.append(el('span','','Поиск, без проверенной цены'));links.append(a);}}
 $('factsSearch').disabled=!/[\p{L}]{2,}/u.test(query);
}
function maybeAutoFacts(query){if(!query||!/[\p{L}]{3,}/u.test(query)||state.identityOnly)return;const key=query.toLowerCase().trim();if(factsAutoKey===key||Date.now()-lastFactsSearch<8000)return;factsAutoKey=key;syncFactsQuery(query);searchFactsByName(true).catch(()=>{});}
function chooseMetadata(row,type){
 showScanMetadata(null);const info=FACTS[type],shelf=val('shelfPrice');if(lookupAbort)lookupAbort.abort();if(priceAbort)priceAbort.abort();resetLive();state.code=normalizeBarcode(row.code)||'';state.catalogId='';state.identityOnly=true;state.metadataExcluded=type==='food'&&excludedByPriceSource(row.product_name,row.categories||'');state.observations=[];state.offers=[];state.observationStatus='';$('barcode').value=state.code;
 const p=parsePack(row.quantity||row.product_name);setProduct({code:state.code,product_name:row.product_name,brands:row.brand,quantity:row.quantity||p?.label||'',product_quantity:p?.quantity,product_quantity_unit:p?.unit,product_type:type,image_front_small_url:row.image_front_small_url},'https://'+info.host+'/product/'+encodeURIComponent(state.code));$('shelfPrice').value=shelf;
 state.lookupStatus='Вы подтвердили карточку '+info.name+'. Название и EAN относятся к справочнику, не к наличию в Украине.';state.lookupKind='good';setStatus('lookupStatus',state.lookupStatus,state.lookupKind);liveStatus=state.metadataExcluded?'Карточка распознана. Проверенных цен по этой категории в Pereplata нет.':'Карточка распознана. Для актуальных цен нажмите «Сравнить цены».';liveKind='neutral';$('productDetails').open=false;renderAll();saveDraft();revealResults();
}
async function searchFactsByName(auto=false){
 const q=val('factsQuery').trim(),original=val('productName')||searchQuery();const type=chosenFactsType(original);const info=FACTS[type],status=$('factsStatus'),box=$('factsResults');if(q.length<2)return;
 if(Date.now()-lastFactsSearch<8000){if(!auto)uiText(status, 'Подождите несколько секунд перед следующим запросом.');return;}lastFactsSearch=Date.now();if(factsAbort)factsAbort.abort();factsAbort=new AbortController();const sig=factsAbort.signal;box.replaceChildren();uiText(status, 'Ищем карточки: '+info.name+'…');try{
 const query=q.replace(/[^\p{L}\p{N}\s.,&-]/gu,' ').replace(/\s+/g,' ').trim().slice(0,100);let params,url;
 if(type==='food'){params=new URLSearchParams({q:query,langs:'uk,ru,en',page:'1',page_size:'12',fields:'code,product_name,brands,quantity,image_front_small_url'});url='https://search.openfoodfacts.org/search?'+params;}
 else{const tag=query.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'');params=new URLSearchParams({brands_tags:tag,page_size:'24',fields:'code,product_name,brands,quantity,image_front_small_url,product_type',product_type:type});url='https://'+info.host+'/api/v2/search?'+params;}
 const data=await fetchJson(url,sig);if(sig.aborted)return;const requested=requestedPack(original),wanted=mass(requested?.quantity,requested?.unit);
 const raw=type==='food'?(Array.isArray(data.hits)?data.hits:[]):(Array.isArray(data.products)?data.products:[]);
 const rows=raw.filter(x=>normalizeBarcode(x.code)&&typeof x.product_name==='string'&&x.product_name.trim()).map(x=>{const title=decodeEntities(x.product_name),p=parsePack(decodeEntities(x.quantity))||parsePack(title),quantity=p?.label||'';return {...x,product_name:title,quantity,title:title+' '+quantity,brand:Array.isArray(x.brands)?x.brands.map(b=>String(b).replace(/^xx:/,'')).join(' '):String(x.brands||'')};}).sort((a,b)=>packRank(b,wanted)-packRank(a,wanted)||titleScore(b.title,original)-titleScore(a.title,original)).slice(0,8);
 factsRecognizedExcluded=type==='food'&&rows.length>0&&rows.every(row=>excludedByPriceSource(row.product_name));renderFallback();renderLinks();
 uiText(status, rows.length?info.name+' · международный справочник. Это название, фасовка и EAN, не цены и не наличие в Украине. Выберите только точную упаковку.':'В '+info.name+' нет подходящих карточек. Это не означает, что товара не существует. Попробуйте другой справочник, бренд или штрихкод.');
 for(const row of rows){const card=el('article','live-result live-candidate');const p=parsePack(row.quantity||row.product_name);card.append(el('h4','',row.product_name,true),el('div','code',[row.quantity||p?.label||'Фасовка не указана','EAN '+row.code].filter(Boolean).join(' · ')));const rank=packRank(row,wanted);if(rank===0)card.append(el('div','candidate-match different','Другая фасовка · не подтверждайте как свой товар'));else if(rank===2)card.append(el('div','candidate-match','Фасовка совпадает · проверьте вариант'));if(row.image_front_small_url&&safeUrl(row.image_front_small_url)?.startsWith('https://images.openfoodfacts.org/')){const img=el('img','facts-thumb');img.src=row.image_front_small_url;img.alt='Фото из открытого справочника';img.loading='lazy';card.prepend(img);}const b=el('button','button small','Подтвердить карточку товара');b.type='button';b.onclick=()=>{if(rank<=0&&!confirm(tr('Фасовка или бренд отличаются от запрошенных. Подтверждаете именно эту карточку?')))return;chooseMetadata(row,type);};card.append(b,sourceLink('Карточка '+info.name,'https://'+info.host+'/product/'+encodeURIComponent(row.code),'inline-link'));box.append(card);}
 }catch(e){if(!sig.aborted)uiText(status, info.name+' временно недоступен. Можно сменить справочник или повторить позже.');}
}
$('factsType').onchange=()=>{if(factsAbort)factsAbort.abort();factsAbort=null;factsAutoKey='';factsRecognizedExcluded=false;$('factsResults').replaceChildren();syncFactsQuery(val('productName')||searchQuery(),true);uiText($('factsStatus'), 'Нажмите «Найти», чтобы проверить выбранный справочник.');};
$('factsSearch').onclick=()=>searchFactsByName(false);
function stopPhotoWork(){photoToken++;photoBusy=false;if(activeWorker){activeWorker.terminate().catch(()=>{});activeWorker=null;}$('rotatePhoto').disabled=false;$('zoomPhoto').disabled=false;}
function stopCamera(){cameraToken++;if(cameraTimer){clearInterval(cameraTimer);cameraTimer=null;}if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}$('video').srcObject=null;$('liveScanner').hidden=true;}
let reader=null,linearReader=null;
const scanFormats=['ean_8','ean_13','upc_a','upc_e','itf','code_128','qr_code','data_matrix'];
function getReader(linear=false){if(!window.ZXing)return null;if(linear){if(!linearReader){const hints=new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS,[ZXing.BarcodeFormat.EAN_8,ZXing.BarcodeFormat.EAN_13,ZXing.BarcodeFormat.UPC_A,ZXing.BarcodeFormat.UPC_E,ZXing.BarcodeFormat.ITF,ZXing.BarcodeFormat.CODE_128]]]);linearReader=new ZXing.BrowserMultiFormatReader(hints);}return linearReader;}if(!reader)reader=new ZXing.BrowserMultiFormatReader();return reader;}
function readFrame(video,max=1600){const c=document.createElement('canvas');const w=video.videoWidth||video.naturalWidth||video.width,h=video.videoHeight||video.naturalHeight||video.height;if(!w||!h)return null;const ratio=Math.min(1,max/Math.max(w,h));c.width=Math.round(w*ratio);c.height=Math.round(h*ratio);c.getContext('2d').drawImage(video,0,0,c.width,c.height);return c;}
async function barcodeFrame(c){if(!c)return null;
 if(window.BarcodeDetector){try{
  const supported=typeof BarcodeDetector.getSupportedFormats==='function'?await BarcodeDetector.getSupportedFormats():scanFormats;
  const formats=scanFormats.filter(x=>supported.includes(x));
  if(formats.length){const detector=new BarcodeDetector({formats}),results=await detector.detect(c);
   const matches=results.map(r=>scanIdentity(r.rawValue,r.format)).filter(Boolean);
   if(matches.length){if(matches.some(x=>!sameCode(x.code,matches[0].code)))return null;return matches.find(x=>x.kind==='gs1')||matches[0];}}
 }catch(_){}}
 const dec=getReader();if(!dec)return null;try{
  const src=new Image();src.src=c.toDataURL('image/png');await src.decode();const result=await dec.decodeFromImageElement(src);
  const format=ZXing.BarcodeFormat[result.getBarcodeFormat()]?.toLowerCase();
  if(!scanFormats.includes(format))return null;
  const parsed=scanIdentity(result.getText(),format);if(parsed)return parsed;
  // An unrelated QR next to an EAN must not block ordinary barcode lookup.
  if(format==='qr_code'||format==='data_matrix'){const linear=await getReader(true).decodeFromImageElement(src);return scanIdentity(linear.getText(),ZXing.BarcodeFormat[linear.getBarcodeFormat()]?.toLowerCase());}
  return null;
 }catch(_){return null;}
}
async function startCamera(){if(photoBusy){stopPhotoWork();if(lookupAbort)lookupAbort.abort();if(priceAbort)priceAbort.abort();resetLive();}stopCamera();showScanMetadata(null);const token=++cameraToken;if(!navigator.mediaDevices?.getUserMedia){setStatus('scanStatus','Живой сканер недоступен. Сделайте фото штрихкода.','warn');$('cameraFile').click();return;}try{
 const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});if(token!==cameraToken){s.getTracks().forEach(t=>t.stop());return;}stream=s;$('liveScanner').hidden=false;$('video').srcObject=s;await $('video').play();if(token!==cameraToken)return;setStatus('scanStatus','Наведите камеру на штрихкод, товарный QR или DataMatrix. Можно снять фото ценника.','good');let busy=false;cameraTimer=setInterval(async()=>{if(busy||token!==cameraToken)return;busy=true;try{const result=await barcodeFrame(readFrame($('video')));if(result&&token===cameraToken){stopCamera();showScanMetadata(result);setStatus('scanStatus','Штрихкод распознан: '+result.code,'good');lookup(result.code).then(revealResults);}}finally{busy=false;}},500);
 }catch(e){if(token!==cameraToken)return;stopCamera();setStatus('scanStatus','Нет доступа к живой камере. Разрешите её в Safari или снимите фото через кнопку «Фото товара / цены».','warn');}
}
async function timedRecognition(worker,canvas,ms,wordData=false){let timer;try{return await Promise.race([worker.recognize(canvas,{},wordData?{tsv:true}:undefined),new Promise((_,reject)=>{timer=setTimeout(()=>{worker._cmTimedOut=true;worker.terminate().catch(()=>{});reject(Error('OCR timeout'));},ms);})]);}finally{clearTimeout(timer);}}
function loadTesseract(){if(window.Tesseract)return Promise.resolve(window.Tesseract);if(ocrPromise)return ocrPromise;ocrPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='./vendor/tesseract.min.js';s.onload=()=>resolve(window.Tesseract);s.onerror=()=>{ocrPromise=null;reject(Error('OCR недоступен'));};document.head.append(s);});return ocrPromise;}
function ocrOtherPriceLine(line){
 const discount=/(?:^|[^\p{L}])(?:економі[яїю]|экономи[яию]|знижк[аиуою]|скидк[аиуой]|discount|saving(?:s)?|save|стара\s+ціна|старая\s+цена|old\s+price|regular\s+price)(?!\p{L})/iu;
 const rate=/(?:\/|\\|(?:^|[^\p{L}])(?:за|per)\s+)\s*(?:\d+(?:[.,]\d+)?\s*)?(?:кг|г|гр|мл|л|шт|кілограм(?:а|ів)?|килограмм(?:а|ов)?|грам(?:м|а|ів)?|літр(?:а|ів)?|литр(?:а|ов)?|kg|g|ml|l|pcs?|pieces?|grams?|kilograms?|litres?|liters?)(?![\p{L}\p{N}])/iu;
 return discount.test(line)||rate.test(line)||/(?:^|\s)[-−]\s*\d/.test(line);
}
function ocrPack(text){
 const candidates=[];for(const line of String(text||'').split(/\r?\n/)){
  if(ocrOtherPriceLine(line)||/(?:nutrition|ingredients|per serving|serving size|склад|состав|харчов|порц|вироблено|изготовлено|год(?:а|ов)?|рік|дата|batch|серія|калор|ккал|kcal|energy|білк|белк|protein|fat|жир|carb|вуглевод|углевод|sugar|цукор|сахар|salt|сіль|соль|адрес|телефон)/iu.test(line))continue;
  const pack=parsePack(line);if(!pack)continue;
  if(pack.unit==='g'&&pack.quantity>=1900&&pack.quantity<=2100&&/^\d{4}\s*(?:г|гр)\.?$/iu.test(line.trim()))continue;
  const m=mass(pack.quantity,pack.unit);if(!m||m.base>50000)continue;
  if(!candidates.some(p=>{const a=mass(p.quantity,p.unit);return a.kind===m.kind&&a.base===m.base;}))candidates.push(pack);
 }
 return candidates.length===1?candidates[0]:null;
}
function ocrCandidates(text){
 const explicit=new Set(),plain=new Set();
 // Parse the full monetary token, including Unicode thousands separators.
 // Unit prices, discounts and old prices are not package prices.
 const grouping=String.raw`[ \t\u00a0\u202f'\u2018\u2019\u02bc]`;
 const amount=String.raw`\d(?:[\d \t\u00a0\u202f'\u2018\u2019\u02bc]*\d)?(?:[.,]\d+)?`;
 const currency=String.raw`(?:₴|грн\.?|uah)(?![\p{L}\p{N}])`;
 const boundary=String.raw`(?:^|[^\p{L}\p{N}.,'\u2018\u2019\u02bc+\-−])`;
 const gap=String.raw`[ \t\u00a0\u202f]*`;
 const suffix=new RegExp(boundary+'('+amount+')'+gap+currency,'giu');
 const prefix=new RegExp(boundary+'(?:₴|грн\\.?|uah)(?![\\p{L}])'+gap+'('+amount+')(?![\\p{L}\\p{N}.,\'\\u2018\\u2019\\u02bc])','giu');
 const validAmount=raw=>{
  const value=raw.trim(),format=new RegExp('^(?:\\d{1,6}|\\d{1,3}(?:'+grouping+'\\d{3}){1,2})(?:[.,]\\d{2})?$');
  if(!format.test(value))return null;
  const x=n(value.replace(/['\u2018\u2019\u02bc]/g,''));return x!==null&&x>0&&x<1000000?x:null;
 };
 for(const line of String(text).split(/\r?\n/)){
  // A line with conflicting price context is intentionally not guessed.
  if(ocrOtherPriceLine(line))continue;
  for(const pattern of [suffix,prefix])for(const m of line.matchAll(pattern)){const x=validAmount(m[1]);if(x!==null)explicit.add(x);}
  if(!parsePack(line)&&!/%|https?:|barcode|штрихкод|\d{4}-\d/i.test(line)){
   const m=line.match(new RegExp('^\\s*(?:ціна|цена|price)?\\s*('+amount+')\\s*$','iu'));
   if(m&&/[.,]\d{2}$/.test(m[1])){const x=validAmount(m[1]);if(x!==null)plain.add(x);}
  }
 }
 return [...(explicit.size?explicit:plain)].slice(0,10);
}
function ocrCode(text){for(const match of String(text).matchAll(/(?:\d[ \t-]*){8,14}/g)){let v=normalizeBarcode(match[0]);if(v)return v;}return null;}
const genericWord=/^(air|mist|cotton|linen|spray|freshener|aerosol|freshness|scent|fragrance|odor|odour|clean|breeze|освіжувач|освежитель|повітря|воздуха|аерозоль|аромат|бавовна|хлопок|soap|milk|shampoo|toothpaste|pink|grapefruit|liquid|water|juice|drink|gel|cream|fresh|natural|organic|original|classic|premium|quality|product|men|women|new|deep|shower|zero|light|max|ultra|freshness|dental|care|sensitive|original|double|distilled|blended|scotch|whisky|whiskey|мило|мыло|молоко|рідке|жидкое|вода|сік|сок|напій|напиток|грейпфрут|шампунь|гель|крем|олія|масло|соняшникова|подсолнечное|рафінована|рафинированное|газована|газированная|сильногазована|негазована|натуральна|освіжаючий|освіжаюча|ціна|цена|price|новинка|натуральний|натуральный)$/iu;
const shortGlue=/^(of|the|and|in|with|for|de|la|le|by|на|для|з|із|с|та|и|і|без)$/iu;
function cleanPhotoLine(raw){return String(raw||'').replace(/[^\p{L}\p{N}\s&+\-.,×*]/gu,' ').replace(/\s+/g,' ').trim();}
function tokenInfo(word){
 const letters=word.replace(/[^\p{L}]/gu,'');const mixed=/[A-Za-z]/.test(letters)&&/[А-Яа-яЁёІіЇїЄєҐґ]/.test(letters);
 const upper=letters===letters.toUpperCase()&&letters!==letters.toLowerCase(),title=/^\p{Lu}\p{Ll}+/u.test(letters),generic=genericWord.test(word);
 return {word,letters,upper,title,generic,mixed,strong:!mixed&&!generic&&letters.length>=4&&(upper||title),score:(upper?9:title?4:0)+Math.min(letters.length,12)*1.25-(mixed?10:0)-(generic?12:0)};
}
function photoFields(text){
 const lines=String(text||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),pack=ocrPack(text);
 const productLines=lines.filter(x=>!ocrOtherPriceLine(x)&&x.length<=110&&/[\p{L}]{2,}/u.test(x)&&!/(https?:|@|www\.|телефон|адрес|тел\.|склад|состав|ingredients|виробник|производитель|manufacturer|країна|термін|термин|expiry|дійсн|valid until|дата|штрихкод|barcode|серія|партія|batch|номер|контакт|телефон|price|ціна|цена|грн|uah|₴|калор|nutrition|вироблено|made in)/iu.test(x)&&!/^\d+\s*[.,]?\d*\s*[\p{L}.]{0,4}$/u.test(x)).map(cleanPhotoLine).filter(x=>x.length>=3);
 const unique=[];for(const line of productLines){if(!unique.some(x=>x.toLowerCase()===line.toLowerCase()))unique.push(line);}
 const selected=unique.slice(0,6);const tokenRows=selected.map(line=>({line,tokens:(line.match(/[\p{L}\p{N}][\p{L}\p{N}&-]*/gu)||[]).map(tokenInfo)}));
 const candidates=tokenRows.flatMap((row,i)=>row.tokens.filter(t=>t.strong).map((t,j)=>({...t,score:t.score+(row.tokens.length===1?4:0)+(row.tokens.every(x=>x.upper)?2:0)+(i===0&&j===0?5:0)-i*2.1-j*.8}))).sort((a,b)=>b.score-a.score);
 const core=candidates[0]?.word||'';
 const coreInfo=candidates[0];const brand=core;
 const cleanRows=tokenRows.map(row=>row.tokens.filter(t=>t.letters.length>=4||t.generic||t.upper&&t.letters.length>=3||/^(?:AA|AAA|AAAA|USB|LED|XL|XS|HD|SD)$/i.test(t.word)||shortGlue.test(t.word)||(/[\p{L}]/u.test(t.word)&&/\d/.test(t.word)&&t.word.length>=2)).map(t=>t.word).join(' ')).filter(Boolean);
 const artifactCount=tokenRows.flatMap(x=>x.tokens).filter(t=>(t.letters.length===0&&!parsePack(t.word))||(t.letters.length<=3&&!t.upper&&!t.generic&&!shortGlue.test(t.word)&&!/[\d]/.test(t.word))).length;
 const useful=tokenRows.flatMap(x=>x.tokens).filter(t=>t.generic&&t.letters.length>=3).map(t=>t.word);
 const noncore=candidates.filter(t=>t.word.toLowerCase()!==core.toLowerCase());
 // When there is one markedly stronger proper-name token amid noise, don't append uncertain fragments to it.
 const coreDominant=!!coreInfo&&artifactCount>0&&!useful.length;
 let cleaned=cleanRows.join(' ').replace(/\s+/g,' ').trim();
 if(core&&cleaned&&!cleaned.toLowerCase().includes(core.toLowerCase()))cleaned=core+' '+cleaned;
 let name=coreDominant?core:cleaned.slice(0,120);
 if(!name&&core)name=core;
 const ordered=[name,core,...(coreDominant?[cleaned]:[]),...cleanRows.filter(x=>x.length>=4&&x!==name&&x!==core).map(x=>[core&&!x.toLowerCase().includes(core.toLowerCase())?core:'',x].filter(Boolean).join(' ')),...(coreDominant?[]:noncore.map(t=>t.word)),cleaned];
 const suggestions=[];for(const x of ordered){const q=String(x||'').trim().slice(0,120);if(q.length>=3&&!suggestions.some(y=>y.toLowerCase()===q.toLowerCase()))suggestions.push(q);}
 return {name,brand,core,pack,prices:ocrCandidates(text),code:ocrCode(text),suggestions:suggestions.slice(0,6),quality:(coreInfo?.score||0)+Math.min(useful.length,4)*5-artifactCount*3};
}
function textScore(text,confidence=0){const f=photoFields(text);return Math.max(0,Number(confidence)||0)*1.35+Math.max(-15,Math.min(30,f.quality))+(f.pack?4:0);}
function photoIdentityKey(s){return String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');}
const photoDescriptorWord=/^(air|mist|cotton|linen|spray|freshener|aerosol|water|milk|juice|shampoo|soap|cream|gel|coffee|tea|detergent|lemon|orange|grapefruit|ваніль|лимон|молоко|вода|сік|мило|шампунь|крем|гель|освіжувач|повітря|бавовна)$/iu;
function localOCRWords(tsv){
 return String(tsv||'').split(/\r?\n/).filter(x=>x.startsWith('5\t')).map(x=>{const f=x.split('\t');return {word:cleanPhotoLine(f.slice(11).join('\t')),confidence:Number(f[10])};}).filter(x=>x.word&&Number.isFinite(x.confidence));
}
function wordConsensus(readings){
 const votes=new Map(),descriptors=new Map();
 for(const [i,r] of readings.entries())for(const {word,confidence} of r.words||[]){
  if(!/^\p{L}{3,24}$/u.test(word)||confidence<82)continue;
  const t=tokenInfo(word),key=photoIdentityKey(word);
  if(t.mixed)continue;
  const target=photoDescriptorWord.test(word)?descriptors:(!t.generic&&t.letters.length>=5?votes:null);if(!target)continue;
  const row=target.get(key)||{word,passes:new Set(),max:0,total:0};
  if(!row.passes.has(i)){row.passes.add(i);row.total+=confidence;}
  if(confidence>row.max){row.max=confidence;row.word=word;}target.set(key,row);
 }
 const candidates=[...votes.values()].filter(r=>r.passes.size>=2&&r.max>=87&&r.total/r.passes.size>=84).sort((a,b)=>b.passes.size-a.passes.size||b.max-a.max);
 // Ambiguous competing identities require manual selection, not an automatic price request.
 if(!candidates.length||candidates[1]&&candidates[1].passes.size===candidates[0].passes.size&&candidates[0].max-candidates[1].max<8)return null;
 const brand=candidates[0].word,details=[...descriptors.values()].filter(r=>r.passes.size>=2||r.max>=95).map(r=>r.word).slice(0,4);
 // The search is only by likely brand/visible category, never a confirmed identity or package.
 const name=[brand,...details].join(' ');
 return {brand,name,suggestions:[name,brand].filter((x,i,a)=>a.indexOf(x)===i)};
}
function assessPhotoReadings(readings){
 const rows=readings.filter(r=>r&&String(r.text||'').trim()).map(r=>({...r,confidence:Number(r.confidence)||0,fields:photoFields(r.text)}));
 if(!rows.length)return {text:'',name:'',brand:'',pack:null,code:null,prices:[],suggestions:[],auto:false,credible:false};
 const ranked=rows.slice().sort((a,b)=>textScore(b.text,b.confidence)-textScore(a.text,a.confidence));const best=ranked[0],f=best.fields,key=photoIdentityKey(f.core||f.brand);
 const wordRecovery=wordConsensus(rows);
 const votes=key?rows.filter(r=>r.confidence>=55&&photoIdentityKey(r.fields.core||r.fields.brand)===key).length:0;
 const words=(f.name.match(/[\p{L}]{3,}/gu)||[]);const credible=!!key&&key.length>=4&&best.confidence>=65&&(words.length>=2||votes>=2)&&f.quality>=10;
 const auto=credible&&votes>=2&&best.confidence>=82&&words.length>=2&&!genericWord.test(f.core||f.brand);
 // A small number from a noisy pass must not silently supply a different pack.
 const packs=rows.filter(r=>r.confidence>=60&&r.fields.pack).map(r=>r.fields.pack);const matchPack=(a,b)=>{const x=mass(a.quantity,a.unit),y=mass(b.quantity,b.unit);return x&&y&&x.kind===y.kind&&x.base===y.base;};
 const consensusPack=packs.length>=2&&packs.every(p=>matchPack(p,packs[0]))?packs[0]:null;
 const pack=credible?(consensusPack||(packs.length===1&&best.confidence>=90&&f.pack&&matchPack(f.pack,packs[0])?f.pack:null)):null;
 const codes=rows.filter(r=>r.confidence>=70&&r.fields.code).map(r=>r.fields.code);const code=codes.length>=2&&codes.every(c=>sameCode(c,codes[0]))?codes[0]:null;
 const suggestions=credible?[f.name,...f.suggestions.filter(x=>photoIdentityKey(x).includes(key))].filter((x,i,a)=>x&&a.indexOf(x)===i).slice(0,3):[];
 const prices=[...new Set(rows.filter(r=>r.confidence>=60).flatMap(r=>r.fields.prices))].slice(0,10);
 if(!auto&&wordRecovery)return {text:[...new Set(rows.filter(r=>(r.words||[]).some(w=>photoIdentityKey(w.word)===photoIdentityKey(wordRecovery.brand))).map(r=>r.text).concat(best.text))].join('\n\n'),name:wordRecovery.name,brand:wordRecovery.brand,pack:null,code,prices,suggestions:wordRecovery.suggestions,auto:true,credible:true,partial:true};
 return {text:best.text,name:credible?f.name:'',brand:credible?f.brand:'',pack,code,prices,suggestions,auto,credible};
}
function cropCanvas(source,left,top,width,height){const c=document.createElement('canvas');c.width=Math.max(1,Math.round(source.width*width));c.height=Math.max(1,Math.round(source.height*height));c.getContext('2d').drawImage(source,Math.round(source.width*left),Math.round(source.height*top),c.width,c.height,0,0,c.width,c.height);return c;}
function enhanceCanvas(source,invert=false){const c=document.createElement('canvas');c.width=source.width;c.height=source.height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,0);const im=ctx.getImageData(0,0,c.width,c.height),a=im.data,counts=new Uint32Array(256);for(let i=0;i<a.length;i+=4){const gray=Math.round(.299*a[i]+.587*a[i+1]+.114*a[i+2]);counts[gray]++;a[i]=gray;}let lo=0,hi=255,n=a.length/4,sum=0;for(;lo<255;lo++){sum+=counts[lo];if(sum>=n*.07)break;}sum=0;for(;hi>0;hi--){sum+=counts[hi];if(sum>=n*.04)break;}const span=Math.max(35,hi-lo);for(let i=0;i<a.length;i+=4){const v=Math.max(0,Math.min(255,(a[i]-lo)*255/span));a[i]=a[i+1]=a[i+2]=invert?255-v:v;}ctx.putImageData(im,0,0);return c;}
function upscaleLabel(source){const c=document.createElement('canvas'),ratio=Math.min(2.5,Math.max(1,1400/Math.max(source.width,source.height)));c.width=Math.round(source.width*ratio);c.height=Math.round(source.height*ratio);const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(source,0,0,c.width,c.height);return c;}
function transformPhoto(img){let source=readFrame(img,2600);if(!source)return null;if(photoRotation){const c=document.createElement('canvas'),quarter=photoRotation%180!==0;c.width=quarter?source.height:source.width;c.height=quarter?source.width:source.height;const ctx=c.getContext('2d');ctx.translate(c.width/2,c.height/2);ctx.rotate(photoRotation*Math.PI/180);ctx.drawImage(source,-source.width/2,-source.height/2);source=c;}return photoZoom?cropCanvas(source,Math.max(0,Math.min(.48,photoFocus.x-.26)),Math.max(0,Math.min(.40,photoFocus.y-.30)),.52,.60):source;}
async function decodePhoto(file,url){let im=new Image();im.src=url;try{await im.decode();return im;}catch(e){if(typeof createImageBitmap==='function'){try{const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;c.getContext('2d').drawImage(bitmap,0,0);bitmap.close();c.naturalWidth=c.width;c.naturalHeight=c.height;return c;}catch(_){}}throw e;}}
function applyPhotoFields(text,knownCode=null,assessment=null){
 const f=assessment||photoFields(text),list=$('priceChoices');list.replaceChildren();photoSuggestions=knownCode?[]:[...new Set([...(f.suggestions||[]),...(assessment?[]:extraPhotoSuggestions)])].slice(0,6);const names=$('nameChoices');names.replaceChildren();if(photoSuggestions.length){names.append(el('span','subnote','Выберите название или уточните его в поле поиска'));for(const name of photoSuggestions.slice(0,4)){const b=el('button',name===f.name?'selected':'',name,true);b.type='button';b.onclick=()=>{$('productName').value=name;if(assessment){$('brand').value=f.brand||'';if(f.pack){$('packLabel').value=f.pack.label;$('quantity').value=f.pack.quantity;$('unit').value=f.pack.unit;}}uiText($('detectedName'), name, true);names.querySelectorAll('button').forEach(x=>x.classList.toggle('selected',x===b));renderAll();saveDraft();refreshLive('',true,name).then(revealResults);};names.append(b);}}
 uiText($('detectedName'), f.name||'Название не прочитано',!!f.name);uiText($('detectedPack'), f.pack?'Фасовка: '+f.pack.label:'Фасовка не распознана');
 if(f.pack&&!knownCode&&(!assessment||assessment.auto)){$('packLabel').value=f.pack.label;$('quantity').value=f.pack.quantity;$('unit').value=f.pack.unit;}
 if(!knownCode&&f.name&&(!assessment||assessment.auto)){$('productName').value=f.name;if(f.brand)$('brand').value=f.brand;}
 if(f.prices.length){list.append(el('span','subnote','Проверьте цену упаковки и нажмите для подтверждения'));for(const price of f.prices){const button=el('button','',money(price));button.type='button';button.onclick=()=>{$('shelfPrice').value=String(price);list.querySelectorAll('button').forEach(b=>b.classList.toggle('selected',b===button));renderAll();saveDraft();};list.append(button);}}else{list.append(el('span','subnote','Цена упаковки не распознана. Введите её вручную.'));}
 renderAll();saveDraft();return f;
}
function clearScanForPhoto(){showScanMetadata(null);photoSuggestions=[];extraPhotoSuggestions=[];if(lookupAbort)lookupAbort.abort();if(priceAbort)priceAbort.abort();resetLive();state={product:null,code:'',catalogId:'',identityOnly:false,metadataExcluded:false,observations:[],offers:[],observationStatus:'',lookupStatus:'',lookupKind:'neutral'};for(const k of ids.filter(k=>k!=='liveCity'))$(k).value=k==='unit'?'g':'';renderProduct();setStatus('lookupStatus',unconfirmedPhotoStatus,'neutral');renderAll();saveDraft();$('productDetails').open=true;}
async function recognizePhoto(file,retry=false){if(!file)return;if(!retry){activePhotoFile=file;photoRotation=0;photoZoom=false;photoFocus={x:.5,y:.53};uiText($('zoomPhoto'), '⌖ Крупнее этикетка');}if(activeWorker){activeWorker.terminate().catch(()=>{});activeWorker=null;}stopCamera();clearScanForPhoto();const token=++photoToken;photoBusy=true;if(photoUrl)URL.revokeObjectURL(photoUrl);photoUrl=URL.createObjectURL(file);$('previewImage').src=photoUrl;$('imagePreview').hidden=false;$('photoTools').hidden=false;$('rotatePhoto').disabled=true;$('zoomPhoto').disabled=true;$('ocrReview').hidden=true;setStatus('scanStatus','Открываем фото и проверяем штрихкод…');try{const img=await decodePhoto(file,photoUrl);if(token!==photoToken)return;const canvas=transformPhoto(img);if(!canvas)throw Error('image');/* The decoded canvas also works when WebKit cannot render the original blob/HEIC URL. */const previewFrame=readFrame(canvas,1500);if(previewFrame)$('previewImage').src=previewFrame.toDataURL('image/jpeg',.86);const result=await barcodeFrame(readFrame(canvas,1500));const code=result?.code||null;let codeTask=null;if(token!==photoToken)return;if(code){showScanMetadata(result);setStatus('scanStatus','Штрихкод распознан. Ищем товар, а текст ценника проверяем отдельно.','good');codeTask=lookup(code);}
 else setStatus('scanStatus','Штрихкод не найден. Распознаём текст (первый запуск может занять время)…');
 let worker;try{const engine=await loadTesseract();if(token!==photoToken)return;worker=await engine.createWorker(['eng','ukr','rus'],1,{workerPath:new URL('./vendor/worker.min.js',location.href).href,corePath:new URL('./vendor/tesseract-core-lstm.wasm.js',location.href).href,langPath:new URL('./vendor/lang',location.href).href,workerBlobURL:false,logger:m=>{if(token!==photoToken)return;if(m.status==='recognizing text')setStatus('scanStatus','Распознаём текст: '+Math.round(m.progress*100)+'%');}});if(token!==photoToken)return;activeWorker=worker;const ocrStart=performance.now(),readings=[];
 const run=async(source,mode,timeout)=>{if(worker._cmTimedOut||token!==photoToken)return;await worker.setParameters({tessedit_pageseg_mode:mode});const r=await timedRecognition(worker,source,timeout,true).catch(()=>null);if(r&&token===photoToken)readings.push({text:String(r.data.text||'').trim().slice(0,2500),confidence:Number(r.data.confidence)||0,words:localOCRWords(r.data.tsv)});};
 await run(Math.max(canvas.width,canvas.height)<950?upscaleLabel(canvas):readFrame(canvas,2200),11,18000);if(token!==photoToken)return;
 if(!code&&performance.now()-ocrStart<18000){setStatus('scanStatus','Уточняем мелкий текст этикетки, повышаем контраст…');const region=photoZoom?canvas:cropCanvas(canvas,.19,.14,.62,.72);await run(enhanceCanvas(upscaleLabel(region)),6,12000);if(token!==photoToken)return;}
 let assess=assessPhotoReadings(readings);
 if(!code&&!worker._cmTimedOut&&performance.now()-ocrStart<26000&&(!assess.auto||!assess.pack)){setStatus('scanStatus','Проверяем тёмную или бликующую этикетку…');const region=photoZoom?canvas:cropCanvas(canvas,.28,.25,.61,.59);await run(enhanceCanvas(upscaleLabel(region),true),11,10000);if(token!==photoToken)return;assess=assessPhotoReadings(readings);}
 // Additional compact product-label crops recover individually legible logos on curved/noisy packages.
 if(!code&&!worker._cmTimedOut&&performance.now()-ocrStart<27000&&!assess.auto&&readings.some(r=>r.words?.length)){
  setStatus('scanStatus','Уточняем название на этикетке…');
  const region=photoZoom?canvas:cropCanvas(canvas,.34,.20,.28,.45);await run(upscaleLabel(region),11,8000);if(token!==photoToken)return;
  assess=assessPhotoReadings(readings);
  if(!assess.auto&&!worker._cmTimedOut&&performance.now()-ocrStart<30000){await run(upscaleLabel(photoZoom?canvas:cropCanvas(canvas,.30,.15,.39,.43)),6,7000);if(token!==photoToken)return;assess=assessPhotoReadings(readings);}
 }
 // The price-only crop cannot introduce an OCR name, code or package.
 if(!worker._cmTimedOut&&performance.now()-ocrStart<30000&&!assess.prices.length&&canvas.height>=240){const crop=cropCanvas(canvas,0,.60,1,.40);await worker.setParameters({tessedit_pageseg_mode:6});const part=await timedRecognition(worker,upscaleLabel(crop),7000).catch(()=>null);if(token!==photoToken)return;if(part&&Number(part.data.confidence)>=60)assess.prices=ocrCandidates(String(part.data.text||''));}
 const text=assess.text;$('ocrText').value=text;$('ocrReview').hidden=!text;if(text){const f=applyPhotoFields(text,code||assess.code,assess);const fromText=!code&&f.code;if(fromText){setStatus('scanStatus','Найден корректный код в тексте. Сверьте упаковку.','good');await lookup(fromText);if(token===photoToken){if(!state.product&&f.name){$('productName').value=f.name;if(f.brand)$('brand').value=f.brand;if(f.pack){$('packLabel').value=f.pack.label;$('quantity').value=f.pack.quantity;$('unit').value=f.pack.unit;}renderAll();saveDraft();}revealPhotoResults();}}else if(code){await codeTask;if(token!==photoToken)return;if(!state.product&&f.name){$('productName').value=f.name;if(f.brand)$('brand').value=f.brand;if(f.pack){$('packLabel').value=f.pack.label;$('quantity').value=f.pack.quantity;$('unit').value=f.pack.unit;}renderAll();saveDraft();setStatus('scanStatus','Код распознан, но точного товара в справочниках нет. Можно проверить по названию с фото.','warn');}else setStatus('scanStatus','Код и текст распознаны. Проверьте цену на полке.','good');revealPhotoResults();}else if(f.auto&&f.name.length>=3){setStatus('scanStatus',f.partial?'Бренд и часть названия прочитаны. Подтвердите точную упаковку.':'Название выделено с фото. Подтвердите точное название и фасовку.','neutral');await refreshLive('',true);if(token===photoToken)revealPhotoResults();}else if(f.credible&&f.name){setStatus('scanStatus','Подтвердите один из вариантов названия, прежде чем искать товар.','warn');}else setStatus('scanStatus','Не удалось надёжно прочитать этикетку. Нажмите на название на фото, чтобы приблизить его, или введите название вручную.','warn');}else{setStatus('scanStatus',code?'Товар ищем по штрихкоду; текст не прочитан.':'Текст не распознан. Увеличьте этикетку, уберите блики и держите название ровно. Можно ввести название вручную.','warn');}

 }catch(e){if(token===photoToken)setStatus('scanStatus',code?'Штрихкод прочитан. OCR временно недоступен — введите цену вручную.':'OCR временно недоступен. Используйте штрихкод или введите название и цену.','warn');}finally{if(worker)await worker.terminate().catch(()=>{});if(activeWorker===worker)activeWorker=null;}
 }catch(e){if(token===photoToken)setStatus('scanStatus','Не удалось открыть формат фото на этом устройстве. В iPhone: Настройки → Камера → Форматы → Наиболее совместимый (JPEG), либо сделайте снимок камерой приложения.','warn');}finally{if(token===photoToken){photoBusy=false;$('rotatePhoto').disabled=false;$('zoomPhoto').disabled=false;}}
}

/* Smart basket. Local identities + same-city, current-day catalogue snapshots only. */
const BASKET='checkmate.basket.v1',BASKET_LIMIT=20,BASKET_QTY_LIMIT=99;
function validBasketCity(city){return Array.from($('basketCity').options).some(o=>o.value===city);}
function basketDay(date=new Date()){try{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);const day=['year','month','day'].map(k=>p.find(x=>x.type===k)?.value).join('-');return /^\d{4}-\d{2}-\d{2}$/.test(day)?day:'';}catch{return '';}}
function catalogFresh(data){const day=basketDay(),ts=typeof data?.retrievedAt==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(data.retrievedAt)?Date.parse(data.retrievedAt):NaN;return !!day&&data?.isToday===true&&typeof data.updated==='string'&&!!data.updated&&Number.isFinite(ts)&&ts<=Date.now()+900000&&basketDay(new Date(ts))===day;}
function basketKey(item){return item.barcode?'ean:'+String(item.barcode).replace(/^0+/,''):'id:'+item.productId;}
function basketMatch(a,b){return !!(a.productId&&b.productId&&a.productId===b.productId)||sameCode(a.barcode,b.barcode);}
function basketIdentity(prod){
 const barcode=normalizeBarcode(prod.barcode)||'',productId=/^[1-9]\d{0,9}$/.test(String(prod.productId||''))?String(prod.productId):'',title=String(prod.title||'').trim().slice(0,240),p=sourcePack(title),measure=mass(p?.quantity,p?.unit);
 if((!barcode&&!productId)||!title||!measure)return null;
 return {barcode,productId,title,pack:p.label,quantity:p.quantity,unit:p.unit};
}
function basketIdentityCompatible(a,b){return !(a.barcode&&b.barcode&&!sameCode(a.barcode,b.barcode))&&!(a.productId&&b.productId&&a.productId!==b.productId)&&basketPackMatch(a,b)&&a.title.normalize('NFKC').toLowerCase()===b.title.normalize('NFKC').toLowerCase();}
function basketPackMatch(a,b){const x=mass(a.quantity,a.unit),y=mass(b.quantity,b.unit);return !!x&&!!y&&x.kind===y.kind&&Math.abs(x.base-y.base)<.00001;}
function basketSnapshot(data,prod,city){
 const day=basketDay();if(!day||data.currency!=='UAH'||!catalogFresh(data))return null;
 const map=new Map(),conflict=new Set();
 for(const o of comparisonOffers(prod)){
  if(typeof o.store!=='string'||typeof o.price!=='number'||!Number.isFinite(o.price)||o.price<=0||o.price>10000000)continue;
  const name=o.store.trim().slice(0,80),key=name.normalize('NFKC').toLowerCase().replace(/\s+/g,' '),cents=Math.round(o.price*100);
  if(!key||Math.abs(cents-o.price*100)>0.001)continue;
  if(map.has(key)&&map.get(key).cents!==cents){conflict.add(key);continue;}
  const note=String(o.note||'').slice(0,240);
  if(map.has(key)){const previous=map.get(key);previous.note=Array.from(new Set([previous.note,note].filter(Boolean))).join(' · ').slice(0,240);}
  else map.set(key,{key,store:name,cents,note});
 }
 return {schema:3,day,city,retrievedAt:data.retrievedAt,updated:String(data.updated).slice(0,120),offers:Array.from(map.values()).filter(o=>!conflict.has(o.key))};
}
function basketFresh(snapshot,city){return !!snapshot&&snapshot.schema===3&&!!basketDay()&&snapshot.day===basketDay()&&snapshot.city===city&&catalogFresh({...snapshot,isToday:true})&&Array.isArray(snapshot.offers);}
function loadBasket(){
 const saved=readStorage(BASKET,null),city=validBasketCity(saved?.city)?saved.city:'kyiv',items=[];
 for(const item of Array.isArray(saved?.items)?saved.items.slice(0,BASKET_LIMIT):[]){
  const id=basketIdentity(item);if(!id||!Number.isInteger(item.count)||item.count<1||item.count>BASKET_QTY_LIMIT||items.some(x=>basketMatch(x,id)))continue;
  const snapshot=basketFresh(item.snapshot,city)?{...item.snapshot,offers:item.snapshot.offers.filter(o=>typeof o.key==='string'&&typeof o.store==='string'&&catalogNetworkNames.has(catalogNetworkKey(o.store))&&!catalogRegional(o.note)&&Number.isSafeInteger(o.cents)&&o.cents>0&&o.cents<=1e9)}:null;
  items.push({...id,count:item.count,snapshot});
 }
 return {city,items};
}
let basket=loadBasket(),basketController=null,basketMessage='',basketMessageKind='neutral',lastBasketDay=basketDay();
function saveBasket(){if(!writeStorage(BASKET,basket)){basketMessage='Не удалось сохранить корзину: локальная память недоступна.';basketMessageKind='warn';return false;}return true;}
function abortBasket(){if(basketController)basketController.abort();basketController=null;}
function basketEligible(prod,data,samePack){
 const id=basketIdentity(prod);if(!id||!data.exact||!comparisonOffers(prod).length||!samePack||!state.product||state.identityOnly||state.metadataExcluded||!confirmedProductUnedited()||val('packLabel')!==String(state.product.pack||''))return null;
 if(data.requestedId){if(id.productId!==data.requestedId||state.catalogId!==id.productId)return null;}
 else if(!id.barcode||!sameCode(data.requestedCode,id.barcode)||!sameCode(state.code,id.barcode)||!sameCode(normalizeBarcode(val('barcode')),id.barcode))return null;
 return id;
}
function addBasket(prod,data,samePack){
 const id=basketEligible(prod,data,samePack);if(!id)return false;
 const matching=basket.items.filter(x=>basketMatch(x,id)),item=matching[0];if(matching.length>1||(item&&!basketIdentityCompatible(item,id))){basketMessage='Товар в корзине имеет другую упаковку или идентификатор. Удалите старую позицию и проверьте товар заново.';basketMessageKind='warn';switchTab('basket');return false;}if(!item&&basket.items.length>=BASKET_LIMIT){basketMessage='В корзине не более 20 разных товаров.';basketMessageKind='warn';switchTab('basket');return false;}
 if(item&&item.count>=BASKET_QTY_LIMIT){basketMessage='Допустимо до 99 упаковок одного товара.';basketMessageKind='warn';switchTab('basket');return false;}
 // An independent verified scan must not cancel the queued price refresh.
 if(!basket.items.length){abortBasket();if(validBasketCity(data.requestedCity))basket.city=data.requestedCity;}
 const snapshot=data.requestedCity===basket.city?basketSnapshot(data,prod,basket.city):null;
 if(item){item.count++;if(!item.barcode)item.barcode=id.barcode;if(!item.productId)item.productId=id.productId;if(snapshot)item.snapshot=snapshot;}else basket.items.push({...id,count:1,snapshot});
 basketMessage=data.requestedCity===basket.city?'Товар добавлен.':'Товар добавлен. Обновите цены для города корзины.';basketMessageKind='good';saveBasket();renderBasket();return true;
}
function basketTotals(items,city){
 const stores=new Map(),dates=new Set();for(const item of items){
  const snapshot=item.snapshot;if(!basketFresh(snapshot,city))continue;dates.add(snapshot.updated);
  for(const offer of snapshot.offers){if(!Number.isSafeInteger(offer.cents)||offer.cents<=0||!catalogNetworkNames.has(catalogNetworkKey(offer.store))||catalogRegional(offer.note))continue;
   if(!stores.has(offer.key))stores.set(offer.key,{store:offer.store,lines:new Map(),cents:0});
   const row=stores.get(offer.key),key=basketKey(item);if(row.lines.has(key))continue;
   row.lines.set(key,offer);row.cents+=offer.cents*item.count;
  }
 }
 const rows=Array.from(stores.values());for(const row of rows){row.complete=row.lines.size===items.length;row.missing=items.filter(i=>!row.lines.has(basketKey(i)));}
 rows.sort((a,b)=>Number(b.complete)-Number(a.complete)||(a.complete&&b.complete&&dates.size===1?a.cents-b.cents:b.lines.size-a.lines.size)||a.store.localeCompare(b.store));
 const complete=rows.filter(r=>r.complete);return {rows,complete,dates:Array.from(dates)};
}
function renderBasket(){
 const items=basket.items,list=$('basketItems'),results=$('basketStores');list.replaceChildren();results.replaceChildren();
 $('basketCity').value=basket.city;$('clearBasket').disabled=!items.length;$('refreshBasket').disabled=!items.length||!!basketController;
 uiText($('basketCount'),'Позиций: '+items.length+' · Упаковок: '+items.reduce((s,x)=>s+x.count,0));
 if(!items.length)list.append(el('p','status neutral','Корзина пуста. Добавьте товар из точных результатов каталога.'));
 for(const item of items){
  const row=el('article','basket-item'),copy=el('div');copy.append(el('strong','',item.title,true));copy.append(el('small','',item.pack||'—',true));
  copy.append(basketFresh(item.snapshot,basket.city)?catalogUpdatedLabel('small',item.snapshot.updated):el('small','','Нет актуальных цен. Обновите корзину.'));
  const qty=el('div','basket-qty'),minus=el('button','button small','−'),plus=el('button','button small','+'),num=el('output','',String(item.count),true),remove=el('button','button small basket-delete','Удалить');
  minus.type=plus.type=remove.type='button';uiAttr(minus,'aria-label','Уменьшить количество');uiAttr(plus,'aria-label','Увеличить количество');minus.disabled=item.count<=1;plus.disabled=item.count>=BASKET_QTY_LIMIT;
  function mutate(delta){item.count+=delta;if(!basketController)basketMessage='';saveBasket();renderBasket();renderLive();}
  minus.onclick=()=>mutate(-1);plus.onclick=()=>mutate(1);remove.onclick=()=>{basket.items=basket.items.filter(x=>x!==item);if(!basketController)basketMessage='';if(!basket.items.length){abortBasket();basketMessage='';}saveBasket();renderBasket();renderLive();};
  qty.append(minus,num,plus,remove);row.append(copy,qty);list.append(row);
 }
 const {rows,complete,dates}=basketTotals(items,basket.city);
 const status=$('basketStatus');uiText(status,basketMessage||(!items.length?'Добавьте продукты для сравнения.':!rows.length?'Нет актуальных цен. Обновите корзину.':!complete.length?'Нет сети с ценами на все товары. Показаны только частичные суммы.':dates.length>1?'Снимки каталога различаются. Суммы без рейтинга.':complete.length+' сетей с ценами на все товары.'));status.className='status '+(basketMessage?basketMessageKind:complete.length?'good':'neutral');
 if(complete.length>1&&dates.length===1&&complete[complete.length-1].cents>complete[0].cents){const summary=el('div','live-best');summary.append(el('div','','Расчётная разница полных корзин по каталогу'),el('strong','',money((complete[complete.length-1].cents-complete[0].cents)/100)));results.append(summary);}
 for(const row of rows){
  const best=row.complete&&complete.length>1&&dates.length===1&&row.cents===complete[0].cents;
  const card=el('article','basket-store'+(best?' best':''));card.dataset.complete=String(row.complete);card.dataset.cents=String(row.cents);
  const head=el('div','basket-store-head'),copy=el('div');copy.append(el('strong','',row.store,true));copy.append(el('small','',row.complete?(best?'Лучшая полная корзина':'Полная корзина'):'Частичная сумма · '+row.lines.size+' из '+items.length+' товаров'));
  head.append(copy,el('strong','price-main',money(row.cents/100)));card.append(head);
  if(row.missing.length){const missing=el('p','subnote','Нет актуальных цен:');missing.append(document.createTextNode(' '+row.missing.map(x=>x.title).join('; ')));card.append(missing);}
  const detail=el('details','basket-detail'),label=el('summary','','Цены и условия по товарам'),ul=el('ul');
  for(const item of items){const o=row.lines.get(basketKey(item));if(!o)continue;const li=el('li','',item.title+' × '+item.count+' — '+money(o.cents*item.count/100),true);if(o.note)li.append(catalogNoteLabel(o.note));li.append(catalogUpdatedLabel('small',item.snapshot.updated));ul.append(li);}
  detail.append(label,ul);card.append(detail);results.append(card);
 }
}
async function refreshBasket(){
 if(!basket.items.length||basketController)return;
 const c=new AbortController(),city=basket.city;basketController=c;basketMessage='Обновляем цены корзины…';basketMessageKind='neutral';renderBasket();
 const queued=basket.items.slice();let failed=0,limited=false;
 // Explicit refresh invalidates prior results: a failed request cannot leave a silently reused price.
 for(const item of queued)item.snapshot=null;
 saveBasket();renderBasket();
 for(const item of queued){
  if(c.signal.aborted)break;if(!basket.items.includes(item))continue;
  try{
   const params=new URLSearchParams({city,...(item.barcode?{code:item.barcode}:{id:item.productId})});const data=await fetchJson(liveEndpoint+'?'+params.toString(),c.signal);if(c.signal.aborted)break;if(!basket.items.includes(item))continue;
   const rows=Array.isArray(data.products)?data.products:[],prod=rows.find(p=>item.barcode?sameCode(p.barcode,item.barcode):String(p.productId)===item.productId),id=prod&&basketIdentity(prod);
   // A changed source identity or package is not the same basket item; do not substitute.
   if(id&&basketIdentityCompatible(item,id))item.snapshot=basketSnapshot(data,prod,city);
   if(!item.snapshot||!item.snapshot.offers.length)failed++;
  }catch(e){if(c.signal.aborted)break;if(!basket.items.includes(item))continue;failed++;if(String(e.message||'').includes('429')){limited=true;break;}}
  if(!c.signal.aborted){saveBasket();renderBasket();}
 }
 if(c.signal.aborted||basketController!==c)return;
 basketController=null;const incomplete=basket.items.some(item=>!basketFresh(item.snapshot,city)||!item.snapshot.offers.length);basketMessage=limited?'Источник ограничил запросы. Повторите позже.':incomplete?'Некоторые цены недоступны. Частичные суммы не участвуют в выборе лучшей корзины.':'Цены корзины обновлены.';basketMessageKind=limited||incomplete?'warn':'good';saveBasket();renderBasket();
}
$('basketScan').onclick=()=>resetScanDraft(true);
$('clearBasket').onclick=()=>{if(!basket.items.length||!confirm(tr('Удалить все товары из корзины?')))return;abortBasket();basket.items=[];basketMessage='';saveBasket();renderBasket();renderLive();};
$('basketCity').onchange=()=>{abortBasket();basket.city=val('basketCity');for(const item of basket.items)item.snapshot=null;basketMessage='Город выбран. Обновите цены корзины.';basketMessageKind='neutral';saveBasket();renderBasket();};
$('refreshBasket').onclick=refreshBasket;
function checkBasketDay(){const day=basketDay();if(day!==lastBasketDay){lastBasketDay=day;basketMessage='';if(liveData)renderLive();if(!$('basketPage').hidden)renderBasket();}}
document.addEventListener('visibilitychange',checkBasketDay);setInterval(checkBasketDay,60000);

let deferredScanRefresh=false;
function resumeStoredScan(){if(state.code&&!state.identityOnly&&!state.metadataExcluded)refreshLive(state.code);else if(state.catalogId)refreshLive('',false,null,state.catalogId);}
function switchTab(tab){if(!['scan','compare','basket','history','info'].includes(tab))tab='scan';stopCamera();for(const t of ['scan','compare','basket','history','info'])$(t+'Page').hidden=t!==tab;document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x.dataset.tab===tab));if(tab==='history')renderHistory();if(tab==='compare')renderPackageCompare();if(tab==='basket'){renderBasket();}else if(tab==='scan'){renderLive();if(deferredScanRefresh){deferredScanRefresh=false;resumeStoredScan();}}if(location.hash!=='#'+tab)history.replaceState(null,'','#'+tab);window.scrollTo({top:0,behavior:'instant'});}
function renderHistory(){const items=readStorage(HISTORY,[]),list=$('historyList');list.replaceChildren();if(!items.length)list.append(el('p','status neutral','Здесь будут сохранённые проверки, когда вы добавите первую.'));for(const item of items){const row=el('article','history-item'),copy=el('div');copy.append(el('strong','',item.title,true));copy.append(el('small','',[dateFmt(item.date),item.fields.packLabel,item.fields.shelfPrice?money(n(item.fields.shelfPrice)):''].filter(Boolean).join(' · ')));const actions=el('div','history-actions');const open=el('button','button small','Открыть');open.onclick=()=>{$('removePhoto').click();if(lookupAbort)lookupAbort.abort();if(priceAbort)priceAbort.abort();resetLive();setFields(item.fields);state={...item.state,observations:[],observationStatus:''};if(state.identityOnly)liveStatus=state.metadataExcluded?'Карточка распознана. Проверенных цен по этой категории в Pereplata нет.':'Карточка распознана. Для актуальных цен нажмите «Сравнить цены».';renderProduct();setStatus('lookupStatus',state.lookupStatus||'Проверка из истории. Обновите цены перед покупкой.',state.lookupKind||'neutral');renderAll();switchTab('scan');saveDraft();if(state.code&&!state.identityOnly&&!state.metadataExcluded){refreshPrices(state.code);refreshLive(state.code);}else if(state.catalogId)refreshLive('',false,null,state.catalogId);};const del=el('button','button small','×');uiAttr(del,'aria-label','Удалить проверку');del.onclick=()=>{writeStorage(HISTORY,items.filter(x=>x.id!==item.id));renderHistory();};actions.append(open,del);row.append(copy,actions);list.append(row);}}
$('startCamera').onclick=startCamera;$('stopCamera').onclick=stopCamera;
$('takePhoto').onclick=()=>{$('cameraFile').click();};$('uploadPhoto').onclick=()=>{$('galleryFile').click();};
for(const id of ['cameraFile','galleryFile'])$(id).onchange=e=>{const f=e.target.files?.[0];e.target.value='';if(f)recognizePhoto(f);};
$('captureFrame').onclick=()=>{const c=readFrame($('video'));if(c)c.toBlob(blob=>{if(blob)recognizePhoto(blob);},'image/jpeg',.88);};
function focusPhotoAt(img,clientX,clientY){
 if(!activePhotoFile||photoBusy||photoZoom)return false;const r=img.getBoundingClientRect();if(!img.naturalWidth||!img.naturalHeight)return false;
 const k=Math.min(r.width/img.naturalWidth,r.height/img.naturalHeight),w=img.naturalWidth*k,h=img.naturalHeight*k;
 const x=(clientX-r.left-(r.width-w)/2)/w,y=(clientY-r.top-(r.height-h)/2)/h;if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1)return false;
 photoFocus={x,y};photoZoom=true;uiText($('zoomPhoto'),'⌖ Весь кадр');recognizePhoto(activePhotoFile,true);return true;
}
const photoPreview=$('previewImage');let photoTouchOrigin=null;
photoPreview.addEventListener('touchstart',e=>{const t=e.touches[0];photoTouchOrigin=e.touches.length===1&&t?{x:t.clientX,y:t.clientY}:null;},{passive:true});
photoPreview.addEventListener('touchcancel',()=>{photoTouchOrigin=null;},{passive:true});
photoPreview.addEventListener('touchend',e=>{const t=e.changedTouches[0],origin=photoTouchOrigin;photoTouchOrigin=null;if(origin&&t&&Math.hypot(t.clientX-origin.x,t.clientY-origin.y)<=12&&focusPhotoAt(photoPreview,t.clientX,t.clientY))e.preventDefault();},{passive:false});
photoPreview.addEventListener('click',e=>focusPhotoAt(photoPreview,e.clientX,e.clientY));
$('rotatePhoto').onclick=()=>{if(activePhotoFile){photoRotation=(photoRotation+90)%360;photoFocus={x:.5,y:.53};recognizePhoto(activePhotoFile,true);}};$('zoomPhoto').onclick=()=>{if(activePhotoFile){photoZoom=!photoZoom;uiText($('zoomPhoto'), photoZoom?'⌖ Весь кадр':'⌖ Крупнее этикетка');recognizePhoto(activePhotoFile,true);}};$('removePhoto').onclick=()=>{showScanMetadata(null);const pending=photoBusy;stopPhotoWork();if(pending){if(lookupAbort)lookupAbort.abort();if(priceAbort)priceAbort.abort();resetLive();state.observations=[];state.observationStatus='';renderAll();}photoSuggestions=[];extraPhotoSuggestions=[];activePhotoFile=null;photoRotation=0;photoZoom=false;$('photoTools').hidden=true;uiText($('zoomPhoto'), '⌖ Крупнее этикетка');if(photoUrl)URL.revokeObjectURL(photoUrl);photoUrl=null;$('previewImage').removeAttribute('src');$('imagePreview').hidden=true;$('ocrReview').hidden=true;$('ocrText').value='';setStatus('scanStatus','Фото удалено.');};
$('useOcr').onclick=async()=>{showScanMetadata(null);const text=$('ocrText').value.trim();if(!text)return;const f=applyPhotoFields(text);if(f.code)await lookup(f.code);else if(f.name.length>=3){$('barcode').value='';state.code='';state.product=null;renderProduct();setStatus('lookupStatus',unconfirmedPhotoStatus,'neutral');setStatus('scanStatus','Название выделено с фото. Подтвердите точное название и фасовку.','neutral');await refreshLive('',true);}else {setStatus('scanStatus','Не удалось выделить название товара. Введите его вручную.','warn');return;}revealPhotoResults();};
$('barcodeForm').onsubmit=e=>{e.preventDefault();stopPhotoWork();lookup(val('barcode')).then(revealResults);};
$('barcode').oninput=()=>{showScanMetadata(null);if($('lookupStatus').textContent===tr(invalidBarcodeStatus)||(!val('barcode')&&$('lookupStatus').textContent===tr('Новый штрихкод. Нажмите «Найти», чтобы выполнить поиск.')))setStatus('lookupStatus',val('barcode')?'Новый штрихкод. Нажмите «Найти», чтобы выполнить поиск.':'Нет штрихкода? Укажите название и фасовку вручную.','neutral');resetMarketplace();if(photoBusy){stopPhotoWork();if(lookupAbort)lookupAbort.abort();if(priceAbort)priceAbort.abort();resetLive();setStatus('scanStatus','Распознавание остановлено. Продолжите ввод вручную.','neutral');}if(state.catalogId||state.code&&!sameCode(normalizeBarcode(val('barcode')),state.code)){if(lookupAbort)lookupAbort.abort();if(priceAbort)priceAbort.abort();resetLive();state.product=null;state.code='';state.catalogId='';state.identityOnly=false;state.metadataExcluded=false;state.observations=[];state.offers=[];state.lookupStatus='';state.observationStatus='';for(const k of ['productName','brand','packLabel','quantity','shelfPrice','category'])$(k).value='';$('unit').value='g';renderProduct();photoToken++;setStatus('lookupStatus',val('barcode')?'Новый штрихкод. Нажмите «Найти», чтобы выполнить поиск.':'Нет штрихкода? Укажите название и фасовку вручную.','neutral');renderAll();saveDraft();}};
for(const id of ids.filter(k=>k!=='barcode'))$(id).addEventListener('input',()=>{if(['productName','brand','packLabel','quantity','unit'].includes(id))resetMarketplace();if(photoBusy&&['productName','brand','packLabel','quantity','unit'].includes(id)){stopPhotoWork();if(lookupAbort)lookupAbort.abort();if(priceAbort)priceAbort.abort();resetLive();setStatus('scanStatus','Распознавание остановлено. Продолжите ввод вручную.','neutral');}if(!normalizeBarcode(val('barcode'))&&['productName','brand','packLabel'].includes(id)){if(state.identityOnly){state.identityOnly=false;state.metadataExcluded=false;}if(state.catalogId){state.catalogId='';state.product=null;state.offers=[];renderProduct();}resetLive();if(id==='productName')photoSuggestions=[];}markProductEdited();renderAll();saveDraft();});
$('showResults').onclick=()=>{if(!searchQuery()){setStatus('lookupStatus','Укажите название или штрихкод перед поиском.','warn');$('productName').focus();return;}renderAll();$('results').scrollIntoView({behavior:'smooth',block:'start'});if(!state.metadataExcluded&&normalizeBarcode(val('barcode'))&&!state.observations.length&&!state.observationStatus)refreshPrices();if(!liveData)refreshLive();saveDraft();};
$('queryEditor').onsubmit=e=>{e.preventDefault();const q=val('queryInput');if(q.length<3){if(liveAbort)liveAbort.abort();setStatus('liveStatus','Введите хотя бы три символа названия.','warn');return;}stopPhotoWork();const confirmed=!!(state.product||state.code||state.catalogId);if(lookupAbort)lookupAbort.abort();if(priceAbort)priceAbort.abort();resetLive();$('barcode').value='';state.code='';state.catalogId='';state.identityOnly=false;state.metadataExcluded=false;state.product=null;state.observations=[];state.observationStatus='';state.lookupStatus='';if(confirmed&&q!==val('productName')){for(const k of ['packLabel','quantity','shelfPrice','category'])$(k).value='';$('unit').value='g';}$('productName').value=q;$('brand').value='';photoSuggestions=[];renderProduct();setStatus('lookupStatus','Уточните название и фасовку вручную.','neutral');renderAll();saveDraft();refreshLive('',true,q);};
$('marketRetry').onclick=()=>{if(marketName)refreshMarketplace(marketName,true);};$('priceHistoryLocation').onchange=()=>{historySelected=$('priceHistoryLocation').value;renderPriceHistory();};document.addEventListener('visibilitychange',()=>{if(!document.hidden)renderPriceHistory();});setInterval(()=>{if(historyRenderedDay!==historyToday())renderPriceHistory();},60000);
$('refreshPrices').onclick=()=>{if(state.metadataExcluded){setStatus('observedStatus','Для этой карточки показана только справочная информация.','neutral');return;}refreshPrices();};$('refreshLive').onclick=()=>refreshLive();$('liveCity').addEventListener('change',()=>{resetLive();refreshLive();});
$('offerKind').onchange=()=>{if(val('offerKind')==='analog')$('offerName').focus();};
$('offerForm').onsubmit=e=>{e.preventDefault();const o=readOfferInputs(),shelf=mass(val('quantity'),val('unit'));if(!o.store||!o.url||o.price===null||o.price<=0||!$('offerConfirmed').checked){setStatus('offerStatus','Укажите магазин, корректную цену, ссылку и подтвердите проверку.','warn');return;}if(val('offerDelivery')&&o.delivery===null){setStatus('offerStatus','Введите корректную стоимость доставки или оставьте поле пустым.','warn');return;}
 if(o.kind==='exact'){if(!shelf){setStatus('offerStatus','Укажите количество товара и единицу в блоке выше.','warn');return;}if(o.quantity===null&&!val('offerQuantity')){o.quantity=n(val('quantity'));o.unit=val('unit');}if(!offerComparable(o)){setStatus('offerStatus','Для точного совпадения должна быть та же фасовка. Иначе выберите «Аналог / другая упаковка».','warn');return;}o.name=o.name||[val('brand'),val('productName')].filter(Boolean).join(' ');}
 else if(!o.name||!o.quantity||!mass(o.quantity,o.unit)){setStatus('offerStatus','Укажите точное название и количество аналога.','warn');return;}
 state.offers.push({...o,identity:offerIdentity(),date:today(),id:Date.now().toString(36)+Math.random().toString(36).slice(2,7)});$('offerForm').reset();$('offerUnit').value=val('unit');renderOffers();saveDraft();setStatus('offerStatus','Предложение добавлено.','good');
};
$('saveScan').onclick=()=>{const title=searchQuery();if(!title){setStatus('lookupStatus','Укажите товар перед сохранением.','warn');return;}const items=readStorage(HISTORY,[]);items.unshift({id:Date.now().toString(36),title,fields:current(),date:today(),state:{...state,observations:[],observationStatus:''}});if(writeStorage(HISTORY,items.slice(0,60))){uiText($('saveScan'), 'Сохранено ✓');setTimeout(()=>uiText($('saveScan'), 'Сохранить проверку'),1800);}else setStatus('lookupStatus','Не удалось сохранить проверку: локальная память недоступна.','warn');};
$('clearHistory').onclick=()=>{if(confirm(tr('Удалить всю историю проверок с этого устройства?'))){writeStorage(HISTORY,[]);renderHistory();}};
$('newScan').onclick=()=>switchTab('scan');
function hasExtraDraft(){return !!(activePhotoFile||photoUrl||photoBusy||activeWorker||stream||val('ocrText')||photoSuggestions.length||extraPhotoSuggestions.length||val('shelfPrice')||state.offers.length||['offerStore','offerName','offerPrice','offerDelivery','offerQuantity','offerUrl'].some(k=>val(k))||val('offerKind')!=='exact'||val('offerUnit')!==val('unit')||$('offerConfirmed').checked);}
function hasScanDraft(){return hasExtraDraft()||!!state.product||ids.some(k=>k!=='unit'&&k!=='liveCity'&&!!val(k));}
function basketContainsCleanDraft(){
 if(hasExtraDraft()||!state.product||!liveData?.exact||val('category')!==String(state.product.category||'')||val('quantity')!==String(state.product.quantity||'')||val('unit')!==String(state.product.unit||''))return false;
 const currentPack=mass(val('quantity'),val('unit'));
 return (liveData.products||[]).some(prod=>{const p=basketIdentity(prod),source=mass(p?.quantity,p?.unit),samePack=!!currentPack&&!!source&&currentPack.kind===source.kind&&Math.abs(currentPack.base-source.base)<.00001;const id=basketEligible(prod,liveData,samePack);return id&&basket.items.some(item=>basketMatch(item,id)&&basketIdentityCompatible(item,id));});
}
function resetScanDraft(fromBasket=false){
 if(hasScanDraft()&&!(fromBasket&&basketContainsCleanDraft())&&!confirm(tr('Начать новую проверку? Несохранённый черновик будет очищен.')))return false;
 stopCamera();if(lookupAbort)lookupAbort.abort();if(priceAbort)priceAbort.abort();resetLive();$('removePhoto').click();state={product:null,code:'',catalogId:'',identityOnly:false,metadataExcluded:false,observations:[],offers:[],observationStatus:'',lookupStatus:'',lookupKind:'neutral'};for(const k of ids)$(k).value=k==='unit'?'g':k==='liveCity'?(fromBasket?basket.city:'kyiv'):'';$('offerForm').reset();$('offerUnit').value='g';renderProduct();setStatus('lookupStatus','Нет штрихкода? Укажите название и фасовку вручную.');setStatus('scanStatus','Фото остаётся на устройстве. Поиск отправляет только выделенное название или код товара.');$('offerStatus').hidden=true;renderAll();saveDraft();switchTab('scan');return true;
}
$('resetScan').onclick=()=>resetScanDraft();
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));window.addEventListener('hashchange',()=>switchTab(location.hash.slice(1)));document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCamera();});
const draft=readStorage(KEY,null);if(draft&&draft.fields&&draft.state){setFields(draft.fields);state={...state,...draft.state,observations:[],observationStatus:''};renderProduct();if(state.lookupStatus)setStatus('lookupStatus',state.lookupStatus,state.lookupKind);if(state.identityOnly)liveStatus=state.metadataExcluded?'Карточка распознана. Проверенных цен по этой категории в Pereplata нет.':'Карточка распознана. Для актуальных цен нажмите «Сравнить цены».';}
$('offerUnit').value=val('unit');renderAll();switchTab(location.hash.slice(1)||'scan');
if(location.hash==='#compare')deferredScanRefresh=true;else resumeStoredScan();
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1'))navigator.serviceWorker.register('./sw.js').catch(()=>{});

$('appLang').addEventListener('change',()=>{CM_I18N.change($('appLang').value);renderAll();renderPackageCompare();if(!$('historyPage').hidden)renderHistory();if(!$('basketPage').hidden)renderBasket();});

// Package calculator is entirely local and independent of scan, saved history,
// shopping basket, price provider requests and account state.
function packageComparison(rows){
 let invalidDiscount=false;
 const parsed=rows.map(row=>{
  const p=n(row.price),q=n(row.quantity),m=mass(row.quantity,row.unit);
  if(p===null||p<=0||!m||!q||(row.unit==='pc'&&!Number.isSafeInteger(q)))return null;
  const kind=row.discountType||'uah', entered=String(row.discount??'').trim();
  const d=entered?n(entered):0;
  if(d===null||!['uah','percent','rate'].includes(kind)||kind==='percent'&&d>=100){invalidDiscount=true;return null;}
  const gross=Math.round((p+Number.EPSILON)*100);
  // Fixed amount is for the whole purchase; rate is per kg, litre or piece.
  const amount=kind==='percent'?gross*d/100:kind==='rate'?d*(m.kind==='count'?m.base:m.base/1000)*100:d*100;
  const discountCents=Math.round(amount+Number.EPSILON),totalCents=gross-discountCents;
  if(!Number.isSafeInteger(discountCents)||discountCents<0||totalCents<=0){if(d>0)invalidDiscount=true;return null;}
  const raw=totalCents/100*m.divider/m.base;
  if(!Number.isFinite(raw)||raw<=0||raw>=1e9)return null;
  const cents=Math.round((raw+Number.EPSILON)*100);
  return cents>0?{kind:m.kind,label:m.label,cents,totalCents,discountCents}:null;
 });
 if(invalidDiscount)return {parsed,status:'discount'};
 if(parsed.some(r=>!r))return {parsed,status:'invalid'};
 if(parsed.some(r=>r.kind!==parsed[0].kind))return {parsed,status:'mixed'};
 const sorted=parsed.map(r=>r.cents).sort((a,b)=>a-b),best=sorted[0];
 return {parsed,status:'ok',best,next:sorted.find(c=>c>best)??null,winners:parsed.filter(r=>r.cents===best).length};
}
function packagePercent(v){return new Intl.NumberFormat(CM_I18N.numberLocale(),{maximumFractionDigits:1}).format(v);}
function renderPackageCompare(){
 const count=$('compareRow3').hidden?2:3,rows=[];
 for(let i=1;i<=count;i++)rows.push({price:val('comparePrice'+i),quantity:val('compareQty'+i),unit:val('compareUnit'+i),discount:val('compareDiscount'+i),discountType:val('compareDiscountType'+i)});
 const result=packageComparison(rows);
 for(let i=1;i<=3;i++){
  const row=$('compareRow'+i),value=$('compareValue'+i),badge=$('compareBadge'+i),r=result.parsed[i-1];
  row.classList.remove('best');badge.hidden=true;uiText(value,r?money(r.cents/100)+' / '+tr(r.label):'—',true);
  uiText($('compareTotal'+i),r?money(r.totalCents/100):'—',true);
  $('compareSavingRow'+i).hidden=!(r&&r.discountCents>0);uiText($('compareSaving'+i),r?money(r.discountCents/100):'—',true);
  if(result.status!=='ok'||!r)continue;
  badge.hidden=false;
  if(r.cents===result.best){row.classList.add('best');uiText(badge,result.winners>1?'Одинаково выгодно':'Самая выгодная цена за единицу');}
  else uiText(badge,'Дороже на '+money((r.cents-result.best)/100)+' / '+tr(r.label)+' ('+packagePercent((r.cents-result.best)/result.best*100)+'%)');
 }
 if(result.status==='discount'){
  setStatus('compareStatus','Проверьте скидку: она не может быть отрицательной, 100% или делать итоговую цену нулевой.','warn');
 }else if(result.status==='invalid'){
  const blank=rows.every(r=>!r.price&&!r.quantity);
  setStatus('compareStatus',blank?'Введите цену и количество для двух вариантов.':'Заполните цену и количество каждого варианта положительными числами; штуки — целые.',blank?'neutral':'warn');
 }else if(result.status==='mixed')setStatus('compareStatus','Сравнивайте только вес с весом, объём с объёмом или штуки со штуками.','warn');
 else if(result.next===null)setStatus('compareStatus','Одинаковая цена за единицу.','good');
 else setStatus('compareStatus','Дешевле на '+money((result.next-result.best)/100)+' / '+tr(result.parsed[0].label)+' ('+packagePercent((result.next-result.best)/result.next*100)+'%) относительно следующей цены.','good');
}
function clearPackageRow(i){$('comparePrice'+i).value='';$('compareQty'+i).value='';$('compareUnit'+i).value='g';$('compareDiscount'+i).value='';$('compareDiscountType'+i).value='uah';}
function setPackageThird(visible){$('compareRow3').hidden=!visible;$('compareAdd').hidden=visible;$('compareRemove').hidden=!visible;if(!visible)clearPackageRow(3);renderPackageCompare();}
for(let i=1;i<=3;i++){for(const k of ['comparePrice','compareQty','compareUnit','compareDiscount','compareDiscountType'])$(k+i).addEventListener(k==='compareUnit'||k==='compareDiscountType'?'change':'input',renderPackageCompare);}
$('compareAdd').onclick=()=>{setPackageThird(true);$('comparePrice3').focus();};
$('compareRemove').onclick=()=>{setPackageThird(false);$('compareAdd').focus();};
$('compareReset').onclick=()=>{for(let i=1;i<=3;i++)clearPackageRow(i);setPackageThird(false);};
renderPackageCompare();
