/* FLÁVIO TV Hybrid Engine — provider adapter registry.
 * Adapters must be explicitly registered by trusted application code.
 * No remote scripts, credential forwarding, DRM bypass, or hidden extraction.
 */
(() => {
  "use strict";
  const adapters = new Map();

  function validateMediaUrl(value) {
    let url;
    try { url = new URL(String(value || "")); } catch (_) {
      throw new Error("O adaptador não retornou uma URL válida.");
    }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      throw new Error("A fonte precisa usar HTTP/HTTPS sem credenciais embutidas.");
    }
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host === "::1" ||
        /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) ||
        /^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) {
      throw new Error("Endereços locais ou privados não são aceitos pelo adaptador.");
    }
    return url.href;
  }

  function register(id, resolver) {
    const key = String(id || "").trim();
    if (!/^[a-z0-9][a-z0-9._-]{1,63}$/i.test(key) || typeof resolver !== "function") {
      throw new TypeError("Adaptador inválido: informe um identificador e uma função resolver.");
    }
    if (adapters.has(key)) throw new Error("Já existe um adaptador registrado com esse identificador.");
    adapters.set(key, resolver);
    return () => adapters.delete(key);
  }

  async function resolveSource(source, context = {}) {
    if (!source || typeof source !== "object") throw new Error("Fonte ausente.");
    if (!source.providerId) {
      return { ...source, url: validateMediaUrl(source.url) };
    }
    const resolver = adapters.get(String(source.providerId));
    if (!resolver) throw new Error("O provedor '" + source.providerId + "' não está instalado/configurado.");
    const result = await resolver(Object.freeze({ ...source }), Object.freeze({ ...context }));
    const resolved = typeof result === "string" ? { url: result } : result;
    if (!resolved || typeof resolved !== "object") throw new Error("O adaptador não retornou uma fonte reproduzível.");
    return { ...source, ...resolved, url: validateMediaUrl(resolved.url) };
  }

  window.FlavioTVEngine = Object.freeze({
    registerAdapter: register,
    resolveSource,
    getAdapterIds: () => Array.from(adapters.keys())
  });
})();
