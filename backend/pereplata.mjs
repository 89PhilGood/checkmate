export const CITIES = new Set(["all","kyiv","kharkiv","odesa","dnipro","lviv","zaporizhzhia","kryvyi-rih","vinnytsia","brovary","bucha","irpin","boryspil","bila-tserkva","zhytomyr","ivano-frankivsk","lutsk","mykolaiv","poltava","rivne","sumy","ternopil","uzhhorod","kherson","khmelnytskyi","cherkasy","chernivtsi","chernihiv"]);
export const canonical = code => String(code||"").replace(/^0+/,"");
export function validGTIN(value) {
 const code=String(value||"");if(!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)||!canonical(code))return false;
 let sum=0;
 for(let i=code.length-2,j=0;i>=0;i--,j++)sum+=Number(code[i])*(j%2===0?3:1);
 return (10-sum%10)%10===Number(code.at(-1));
}
const clean=(s,n=240)=>String(s||"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,n);
export const NETWORKS = ["Auchan","Fozzy","Grono","METRO","NOVUS","Torba","ULTRAMARKET","VARUS","Ідеал","АТБ","Восторг","Екомаркет","Епіцентр","Копійка","Космос","МЕГАМАРКЕТ","Наш Край","Обжора","ОнDe","Сільпо","Таврія В","Фора","Чудо Маркет"];
const networkKey=s=>String(s||"").normalize("NFKC").toLowerCase().replace(/\s+/g," ").trim();
const networkNames=new Map(NETWORKS.map(name=>[networkKey(name),name]));
const parseNumber=s=>Number(String(s||"").replace(/[\s\u00a0\u202f]/g,"").replace(",","."));
export function priceDateInfo(text, now=new Date()) {
 const line=text.split(/\r?\n/).find(line=>line.includes("Ціни оновлено"))||"";
 const match=line.match(/Ціни оновлено\s+(.+?)\s+за Києвом/i);
 const updated=clean(match?.[1]||"",100);
 const city=clean(line.match(/Мережі:\s*([^\.]+)/)?.[1]||"",100);
 const today=new Intl.DateTimeFormat("uk-UA",{timeZone:"Europe/Kyiv",day:"numeric",month:"long"}).format(now).toLocaleLowerCase("uk-UA");
 const isToday=Boolean(updated&&updated.toLocaleLowerCase("uk-UA").startsWith(today+" "));
 return {updated,city,isToday,retrievedAt:now.toISOString()};
}
export function parsePereplata(text,{code="",productId="",now=new Date()}={}) {
 const metadata=priceDateInfo(text,now);
 if(!text.includes("Джерело: Pereplata")||!metadata.updated)throw Error("Unrecognized source response");
 const chunks=text.split(/(?:^|\n)##\s+/).slice(1);
 const products=[];
 for(const chunk of chunks) {
  const [rawTitle,...lines]=chunk.split(/\r?\n/);
  const title=clean(rawTitle).replace(/^\d+\.\s+/,"");
  const identity=lines.find(x=>x.startsWith("Бренд:"))||lines.find(x=>x.includes("штрихкод"))||"";
  const rawBarcode=identity.match(/штрихкод\s+(\d{8,14})\b/i)?.[1]||"";
  const barcode=validGTIN(rawBarcode)?rawBarcode:"";
  if(code&&(!barcode||canonical(code)!==canonical(barcode)))continue;
  const brand=clean(identity.match(/^Бренд:\s*(.*?)(?:;\s*штрихкод|\.$|$)/i)?.[1]||"",80);
  const link=lines.find(x=>x.includes("Сторінка товару"))?.match(/https:\/\/pereplata\.com\.ua\/product\/\d+\b/)?.[0];
  const id=link?.match(/\/(\d+)$/)?.[1]||"";
  if(!title||!id||productId&&id!==String(productId))continue;
  const offers=[];
  for(const row of lines) {
   if(row.includes("Сторінка товару")||/^\s*(?:Дешевші аналоги|---)/u.test(row))break;
   const m=row.match(/^\s*-\s+([^:]{1,80}):\s*([\d\s\u00a0\u202f]+(?:[.,]\d{1,2})?)\s*₴\s*(.*)$/u);
   if(!m)continue;
   const price=parseNumber(m[2]);if(!Number.isFinite(price)||price<=0||price>1_000_000)continue;
   const note=clean(m[3].replace(/^\((.*)\)$/u,"$1"),220);
   const store=networkNames.get(networkKey(m[1]));if(!store)continue;
   offers.push({store,price,note});
  }
  if(offers.length)products.push({title,brand,barcode,productId:id,link,offers:offers.sort((a,b)=>a.price-b.price)});
 }
 return {...metadata,products:products.slice(0,5),source:"Pereplata",sourceUrl:"https://pereplata.com.ua",currency:"UAH"};
}
