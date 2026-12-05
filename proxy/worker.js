const ALLOWED_ORIGIN = "https://flavio399.github.io";
const MAX_BYTES = 10 * 1024 * 1024;
const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
};
function response(body, status=200, extra={}) {
  return new Response(body, {status, headers:{...corsHeaders,...extra}});
}
function isPublicHost(host) {
  const h=host.toLowerCase().replace(/^\[|\]$/g,"");
  if (h==="localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h==="::1" || h==="0.0.0.0") return false;
  if (/^(127\.|10\.|192\.168\.|169\.254\.)/.test(h)) return false;
  const m=h.match(/^172\.(\d+)\./); if(m && +m[1]>=16 && +m[1]<=31) return false;
  if (h==="169.254.169.254") return false;
  return true;
}
export default {
  async fetch(request) {
    const origin=request.headers.get("Origin");
    if (request.method==="OPTIONS") return new Response(null,{status:204,headers:corsHeaders});
    if (request.method!=="GET") return response("Method not allowed",405);
    if (origin && origin!==ALLOWED_ORIGIN) return new Response("Origin not allowed",{status:403});
    const incoming=new URL(request.url);
    const target=incoming.searchParams.get("url");
    if (!target) return response("Informe ?url=https://...",400);
    let url;
    try { url=new URL(target); } catch { return response("URL inválida",400); }
    if (!["http:","https:"].includes(url.protocol) || url.username || url.password || !isPublicHost(url.hostname) || !["","80","443"].includes(url.port)) {
      return response("Destino não permitido",400);
    }
    try {
      const upstream=await fetch(url.toString(),{
        method:"GET",
        redirect:"follow",
        headers:{"Accept":"application/vnd.apple.mpegurl, audio/x-mpegurl, text/plain, */*","User-Agent":"FlavioTV-M3U-Importer/1.0"},
        signal:AbortSignal.timeout(15000)
      });
      if (!upstream.ok) return response("A fonte respondeu HTTP "+upstream.status,502);
      const declared=Number(upstream.headers.get("Content-Length")||0);
      if (declared>MAX_BYTES) return response("Lista maior que o limite de 10 MB",413);
      const text=await upstream.text();
      if (new TextEncoder().encode(text).length>MAX_BYTES) return response("Lista maior que o limite de 10 MB",413);
      if (!text.trimStart().replace(/^\uFEFF/,"").startsWith("#EXTM3U")) return response("A resposta não parece ser uma lista M3U válida",415);
      return response(text,200,{"Content-Type":"application/vnd.apple.mpegurl; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    } catch (error) {
      return response("Falha ao buscar a fonte: "+(error?.name==="TimeoutError"?"tempo limite excedido":"verifique a URL e a disponibilidade"),502);
    }
  }
};