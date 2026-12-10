const ALLOWED_ORIGIN = "https://flavio399.github.io";
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_SOURCE = "https://raw.githubusercontent.com/iptv-com/iptv/main/lists/brazil.m3u";

const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
};

function response(body, status = 200, extra = {}) {
  return new Response(body, {
    status,
    headers: { ...corsHeaders, ...extra }
  });
}

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin");

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== "GET") return response("Method not allowed", 405);
    if (origin && origin !== ALLOWED_ORIGIN) {
      return new Response("Origin not allowed", { status: 403 });
    }

    const incoming = new URL(request.url);
    const target = incoming.searchParams.get("url");
    if (!target) return response("Informe ?url=https://...", 400);

    let url;
    try {
      url = new URL(target);
    } catch {
      return response("URL inválida", 400);
    }

    // Aceita somente os dois endereços públicos conhecidos do mesmo arquivo.
    const allowedSources = new Set([
      ALLOWED_SOURCE,
      "https://github.com/iptv-com/iptv/raw/refs/heads/main/lists/brazil.m3u",
      "https://github.com/iptv-com/iptv/raw/main/lists/brazil.m3u",
      "https://raw.githubusercontent.com/iptv-com/iptv/refs/heads/main/lists/brazil.m3u"
    ]);
    if (!allowedSources.has(url.toString())) {
      return response("Fonte não autorizada", 403);
    }

    try {
      const upstream = await fetch(ALLOWED_SOURCE, {
        method: "GET",
        redirect: "error",
        headers: {
          "Accept": "application/vnd.apple.mpegurl, audio/x-mpegurl, text/plain, */*",
          "User-Agent": "FlavioTV-M3U-Importer/1.0"
        },
        signal: AbortSignal.timeout(15000)
      });

      if (!upstream.ok) return response("A fonte respondeu HTTP " + upstream.status, 502);

      const declared = Number(upstream.headers.get("Content-Length") || 0);
      if (declared > MAX_BYTES) return response("Lista maior que o limite de 10 MB", 413);

      const text = await upstream.text();
      if (new TextEncoder().encode(text).length > MAX_BYTES) {
        return response("Lista maior que o limite de 10 MB", 413);
      }
      if (!text.trimStart().replace(/^\uFEFF/, "").startsWith("#EXTM3U")) {
        return response("A resposta não parece ser uma lista M3U válida", 415);
      }

      return response(text, 200, {
        "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      });
    } catch (error) {
      return response(
        "Falha ao buscar a fonte: " +
        (error?.name === "TimeoutError" ? "tempo limite excedido" : "verifique a URL e a disponibilidade"),
        502
      );
    }
  }
};