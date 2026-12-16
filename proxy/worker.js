const ALLOWED_ORIGIN = "https://flavio399.github.io";
const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024;
const ALLOWED_SOURCE = "https://raw.githubusercontent.com/iptv-com/iptv/main/lists/brazil.m3u";

const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range",
  "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
  "Vary": "Origin"
};

function response(body, status = 200, extra = {}) {
  return new Response(body, { status, headers: { ...corsHeaders, ...extra } });
}

function publicHost(host) {
  const value = host.toLowerCase();
  return !!value && value !== "localhost" && !value.endsWith(".localhost") &&
    !value.endsWith(".local") && !value.endsWith(".internal") &&
    !value.endsWith(".lan") && !value.includes(":") &&
    !/^\d{1,3}(\.\d{1,3}){3}$/.test(value);
}

function validateTarget(raw, env) {
  let target;
  try { target = new URL(raw); } catch { throw new Error("URL de transmissão inválida."); }
  if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) {
    throw new Error("Somente URLs HTTP/HTTPS sem credenciais são aceitas.");
  }
  const allowlist = String(env.STREAM_ALLOWED_HOSTS || "").split(",")
    .map(item => item.trim().toLowerCase()).filter(Boolean);
  if (!publicHost(target.hostname) || !allowlist.includes(target.hostname.toLowerCase())) {
    throw new Error("Domínio não autorizado. Configure STREAM_ALLOWED_HOSTS no Worker.");
  }
  return target;
}

async function fetchAllowed(target, request, env) {
  let current = target;
  for (let hop = 0; hop < 4; hop++) {
    validateTarget(current.toString(), env);
    const headers = new Headers({
      "Accept": request.headers.get("Accept") || "*/*",
      "User-Agent": "FlavioTV-Authorized-Stream/1.0"
    });
    const range = request.headers.get("Range");
    if (range) headers.set("Range", range);
    const upstream = await fetch(current.toString(), {
      method: request.method === "HEAD" ? "HEAD" : "GET",
      headers, redirect: "manual", signal: AbortSignal.timeout(20000)
    });
    if (![301, 302, 303, 307, 308].includes(upstream.status)) return { upstream, finalUrl: current };
    const location = upstream.headers.get("Location");
    if (!location) return { upstream, finalUrl: current };
    current = new URL(location, current);
  }
  throw new Error("A origem excedeu o limite de redirecionamentos.");
}

function proxyUrl(requestUrl, targetUrl) {
  const result = new URL(requestUrl);
  result.search = "";
  result.searchParams.set("stream", "1");
  result.searchParams.set("url", targetUrl.toString());
  return result.toString();
}

async function handleStream(request, incoming, env) {
  const raw = incoming.searchParams.get("url");
  if (!raw) return response("Informe ?stream=1&url=https://...", 400);
  let target;
  try { target = validateTarget(raw, env); }
  catch (error) { return response(error.message, 403); }

  try {
    const { upstream, finalUrl } = await fetchAllowed(target, request, env);
    if (!upstream.ok && upstream.status !== 206) {
      return response("A origem respondeu HTTP " + upstream.status, 502);
    }
    const contentType = upstream.headers.get("Content-Type") || "application/octet-stream";
    const playlist = /mpegurl|vnd\.apple\.mpegurl/i.test(contentType) ||
      /\.m3u8?($|[?#])/i.test(finalUrl.pathname) ||
      (contentType.startsWith("text/") && request.method !== "HEAD");
    const headers = {
      "Content-Type": contentType, "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    };
    for (const name of ["Content-Length", "Content-Range", "Accept-Ranges", "ETag", "Last-Modified"]) {
      const value = upstream.headers.get(name);
      if (value) headers[name] = value;
    }
    if (request.method === "HEAD") return response(null, upstream.status, headers);

    if (playlist) {
      const body = await upstream.text();
      if (new TextEncoder().encode(body).length > MAX_PLAYLIST_BYTES) {
        return response("Playlist excede o limite de 2 MB.", 413);
      }
      const normalized = body.replace(/^\uFEFF/, "").trimStart();
      if (!normalized.startsWith("#EXTM3U")) return response("A resposta não é uma playlist HLS válida.", 415);
      const rewritten = normalized.split(/\r?\n/).map(line => {
        const trimmed = line.trim();
        if (!trimmed) return line;
        if (trimmed.startsWith("#")) {
          return line.replace(/URI="([^"]+)"/g, (_, uri) => {
            if (/^(data:|skd:)/i.test(uri)) return 'URI="' + uri + '"';
            return 'URI="' + proxyUrl(incoming, new URL(uri, finalUrl)) + '"';
          });
        }
        return proxyUrl(incoming, new URL(trimmed, finalUrl));
      }).join("\n");
      return response(rewritten, 200, {
        ...headers, "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
        "Content-Length": String(new TextEncoder().encode(rewritten).length)
      });
    }
    return response(upstream.body, upstream.status, headers);
  } catch (error) {
    return response("Falha no proxy de transmissão: " +
      (error?.name === "TimeoutError" ? "tempo limite excedido." : error.message || "erro de rede."), 502);
  }
}

async function handleImport(incoming) {
  const raw = incoming.searchParams.get("url");
  if (!raw) return response("Informe ?url=https://...", 400);
  let url;
  try { url = new URL(raw); } catch { return response("URL inválida", 400); }
  const allowedSources = new Set([
    ALLOWED_SOURCE,
    "https://github.com/iptv-com/iptv/raw/refs/heads/main/lists/brazil.m3u",
    "https://github.com/iptv-com/iptv/raw/main/lists/brazil.m3u",
    "https://raw.githubusercontent.com/iptv-com/iptv/refs/heads/main/lists/brazil.m3u"
  ]);
  if (!allowedSources.has(url.toString())) return response("Fonte não autorizada", 403);
  try {
    const upstream = await fetch(ALLOWED_SOURCE, {
      headers: { "Accept": "application/vnd.apple.mpegurl, audio/x-mpegurl, text/plain, */*", "User-Agent": "FlavioTV-M3U-Importer/1.0" },
      redirect: "error", signal: AbortSignal.timeout(15000)
    });
    if (!upstream.ok) return response("A fonte respondeu HTTP " + upstream.status, 502);
    const declared = Number(upstream.headers.get("Content-Length") || 0);
    if (declared > MAX_IMPORT_BYTES) return response("Lista maior que o limite de 10 MB", 413);
    const text = await upstream.text();
    if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) return response("Lista maior que o limite de 10 MB", 413);
    if (!text.trimStart().replace(/^\uFEFF/, "").startsWith("#EXTM3U")) return response("A resposta não parece ser uma lista M3U válida", 415);
    return response(text, 200, {
      "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"
    });
  } catch (error) {
    return response("Falha ao buscar a fonte: " +
      (error?.name === "TimeoutError" ? "tempo limite excedido" : "verifique a URL e a disponibilidade"), 502);
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
    if (!["GET", "HEAD"].includes(request.method)) return response("Method not allowed", 405);
    if (origin && origin !== ALLOWED_ORIGIN) return new Response("Origin not allowed", { status: 403 });
    const incoming = new URL(request.url);
    if (incoming.searchParams.get("stream") === "1") return handleStream(request, incoming, env || {});
    if (request.method === "HEAD") return response("HEAD não disponível para importação.", 405);
    return handleImport(incoming);
  }
};
