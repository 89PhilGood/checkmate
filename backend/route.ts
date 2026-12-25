import { CITIES, validGTIN, parsePereplata } from "./pereplata.mjs";

export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store", "Content-Type": "application/json; charset=utf-8" };
const PAGES_ORIGIN="https://89philgood.github.io";
function reply(request: Request, data: unknown, status=200) {
 const origin=request.headers.get("Origin");
 const headers=new Headers(HEADERS);
 if(origin===PAGES_ORIGIN)headers.set("Access-Control-Allow-Origin",PAGES_ORIGIN);
 headers.set("Vary","Origin");
 return new Response(JSON.stringify(data),{status,headers});
}
export function OPTIONS(request: Request) {
 if(request.headers.get("Origin")!==PAGES_ORIGIN)return new Response(null,{status:403});
 return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":PAGES_ORIGIN,"Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Accept","Vary":"Origin","Access-Control-Max-Age":"600"}});
}

export async function GET(request: Request) {
 const url=new URL(request.url);
 const origin=request.headers.get("Origin");
 if(origin&&origin!==PAGES_ORIGIN&&origin!==url.origin)return reply(request,{error:"origin_not_allowed"},403);
 const respond=(data:unknown,status=200)=>reply(request,data,status);
 const code=String(url.searchParams.get("code")||"").trim();
 const productId=String(url.searchParams.get("id")||"").trim();
 const query=String(url.searchParams.get("q")||"").replace(/\s+/g," ").trim();
 const city=String(url.searchParams.get("city")||"kyiv");
 if(!CITIES.has(city)||[Boolean(code),Boolean(query),Boolean(productId)].filter(Boolean).length!==1||code&&!validGTIN(code)||productId&&!/^[1-9]\d{0,9}$/.test(productId)||query&&(query.length<3||query.length>160||/[\u0000-\u001f\u007f]/.test(query)))return respond({error:"invalid_request"},400);
 // Explicit, documented public read-only API. Only the caller's product identifier/name and city are sent.
 // The worker accepts no arbitrary destination, never forwards authentication headers/cookies and makes no bulk requests.
 const upstream=new URL("https://pereplata.com.ua/ai/"+(code?"ean/"+code:productId?"product/"+productId:"price/"+encodeURIComponent(query)));
 if(city!=="all")upstream.searchParams.set("city",city);
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),15000);
 try {
  const result=await fetch(upstream,{headers:{Accept:"text/plain","User-Agent":"CheckMate-by-PhilGood/0.6 (personal product lookup)"},signal:controller.signal,redirect:"error"});
  if(result.status===404)return respond({products:[],source:"Pereplata",sourceUrl:"https://pereplata.com.ua",notFound:true});
  if(result.status===429)return respond({error:"upstream_rate_limit"},429);
  if(!result.ok)return respond({error:"upstream_unavailable"},502);
  const text=await result.text();
  if(text.length>60000)return respond({error:"unexpected_response"},502);
  return respond(parsePereplata(text,{code,productId,now:new Date()}));
 }catch(error){return respond({error:"upstream_unavailable"},502);}finally{clearTimeout(timeout);}
}
