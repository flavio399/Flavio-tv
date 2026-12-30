// Parsers puros de listas do FLÁVIO TV. Mantém o formato dos objetos já usado pelo app.
(() => {
  function safeId(value) {
    let hash = 2166136261;
    for (let i=0;i<value.length;i++) { hash ^= value.charCodeAt(i); hash = Math.imul(hash,16777619); }
    return (hash>>>0).toString(16);
  }
  function classifyEntry(name, group, url) {
    const clean = value => String(value || "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase();
    const n = clean(name), g = clean(group), u = clean(url);
    const episode = /(?:^|[\\s\\-–—:(])(?:t|s)\\d{1,2}\\s*e\\d{1,3}\\b|\\b\\d{1,2}x\\d{1,3}\\b|temporada\\s*\\d+/i.test(String(name || ""));
    let contentType = "live";
    if (episode || /\\/(?:series|serie)\\//i.test(u) || /\\b(series|serie|novelas?|doramas?|animes?)\\b/.test(g)) {
      contentType = "series";
    } else if (/\\/(?:movie|movies)\\//i.test(u) || /\\.(mp4|mkv|avi|mov|m4v)(?:[?#].*)?$/i.test(u) || /\\b(filmes?|movies?|vod|cinema|lancamentos)\\b/.test(g)) {
      contentType = "movie";
    }
    let language = "";
    if (/\\b(dub|dublado|dublada|nacional)\\b/.test(g + " " + n)) language = "dub";
    else if (/\\b(leg|legendado|legendada)\\b/.test(g + " " + n)) language = "leg";
    return { contentType, language };
  }
  function buildM3UItem(meta, url, listId, listName) {
    const { contentType, language } = classifyEntry(meta.name, meta.group, url);
    return { id:listId+"-"+safeId(url+"|"+meta.name), listId, name:meta.name, logo:meta.logo, tvgId:meta.tvgId || "", group:meta.group, contentType, language, url, sources:[{url,listId,listName}] };
  }
  async function parseM3UInChunks(text, listId, listName = "Fonte") {
    const found = [];
    let meta = null;
    let cursor = text.charCodeAt(0) === 0xFEFF ? 1 : 0;
    let processed = 0;
    while (cursor < text.length) {
      let end = text.indexOf("\n", cursor);
      if (end < 0) end = text.length;
      const line = text.slice(cursor, end).trim();
      cursor = end + 1;
      if (line) {
        if (line.startsWith("#EXTINF")) {
          const comma = line.lastIndexOf(",");
          const name = comma >= 0 ? line.slice(comma + 1).trim() : "Canal sem nome";
          const attr = key => {
            const match = line.match(new RegExp(key + '="([^"]*)"', "i"));
            return match ? match[1] : "";
          };
          meta = {name:name || "Canal sem nome", logo:attr("tvg-logo"), tvgId:attr("tvg-id"), group:attr("group-title") || "Outros"};
        } else if (!line.startsWith("#") && meta) {
          found.push(buildM3UItem(meta, line, listId, listName));
          meta = null;
        }
      }
      if (++processed % 1200 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    }
    return found;
  }
  async function parseM3UFileInChunks(file, listId, listName = "Fonte", onProgress = () => {}) {
    if (!file || typeof file.stream !== "function") {
      const text = await file.text();
      return parseM3UInChunks(text, listId, listName);
    }
    const found = [];
    const decoder = new TextDecoder("utf-8");
    const reader = file.stream().getReader();
    let buffer = "";
    let meta = null;
    let processed = 0;
    let bytesRead = 0;
    const consumeLine = raw => {
      const line = raw.trim();
      if (!line) return;
      if (line.startsWith("#EXTINF")) {
        const comma = line.lastIndexOf(",");
        const name = comma >= 0 ? line.slice(comma + 1).trim() : "Canal sem nome";
        const attr = key => {
          const match = line.match(new RegExp(key + '="([^"]*)"', "i"));
          return match ? match[1] : "";
        };
        meta = {name:name || "Canal sem nome", logo:attr("tvg-logo"), tvgId:attr("tvg-id"), group:attr("group-title") || "Outros"};
      } else if (!line.startsWith("#") && meta) {
        found.push(buildM3UItem(meta, line, listId, listName));
        meta = null;
      }
    };
    try {
      while (true) {
        const {value, done} = await reader.read();
        if (done) break;
        bytesRead += value.byteLength;
        buffer += decoder.decode(value, {stream:true});
        let newline;
        while ((newline = buffer.indexOf("\n")) >= 0) {
          let line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 1);
          if (processed === 0) line = line.replace(/^\uFEFF/, "");
          consumeLine(line);
          if (++processed % 1200 === 0) {
            onProgress(bytesRead, file.size, found.length);
            await new Promise(resolve => setTimeout(resolve, 0));
          }
        }
        onProgress(bytesRead, file.size, found.length);
      }
      buffer += decoder.decode();
      if (buffer) consumeLine(buffer.replace(/^\uFEFF/, ""));
      return found;
    } finally {
      reader.releaseLock();
    }
  }
  function parseM3U(text, listId, listName = "Fonte") {
    const lines = text.replace(/^\uFEFF/,"").split(/\r?\n/);
    const found = [];
    let meta = null;
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith("#EXTINF")) {
        const comma = line.lastIndexOf(",");
        const name = comma >= 0 ? line.slice(comma+1).trim() : "Canal sem nome";
        const attr = (key) => {
          const match = line.match(new RegExp(key + '="([^"]*)"','i'));
          return match ? match[1] : "";
        };
        meta = {name:name || "Canal sem nome", logo:attr("tvg-logo"), tvgId:attr("tvg-id"), group:attr("group-title") || "Outros"};
      } else if (!line.startsWith("#") && meta) {
        found.push(buildM3UItem(meta, line, listId, listName));
        meta = null;
      }
    }
    return found;
  }
  function parseSaimoCatalog(text, listId, listName = "Saimo TV") {
    const found = [];
    let channel = null;
    let source = null;
    const finish = () => {
      if (!channel || !channel.sources.length) return;
      channel.id = listId + "-" + safeId(channel.name + "|" + channel.group);
      channel.listId = listId;
      channel.url = channel.sources[0].url;
      const { contentType, language } = classifyEntry(channel.name, channel.group, channel.url);
      channel.contentType = contentType;
      channel.language = language;
      found.push(channel);
    };
    text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach(raw => {
      const line = raw.trim();
      if (!line || line.startsWith("#")) return;
      const colon = line.indexOf(":");
      if (colon < 1) return;
      const key = line.slice(0, colon).trim().toLowerCase();
      const value = line.slice(colon + 1).trim();
      if (key === "canal") {
        finish();
        channel = {name:value || "Canal sem nome", group:"Outros", logo:"", listId, sources:[]};
        source = null;
      } else if (channel) {
        if (key === "categoria") channel.group = value || "Outros";
        else if (key === "logo") channel.logo = value;
        else if (key === "fonte" && /^https?:\/\//i.test(value)) {
          source = {url:value,listId,listName,sourceName:"",quality:"",referer:"",userAgent:"",key:""};
          channel.sources.push(source);
        } else if (source && key === "nome") source.sourceName = value;
        else if (source && key === "qualidade") source.quality = value;
        else if (source && key === "referer") source.referer = value;
        else if (source && key === "agente") source.userAgent = value;
        else if (source && key === "chave") source.key = value;
      }
    });
    finish();
    return found;
  }
  // Remove somente as fontes vinculadas à lista indicada; preserva fontes alternativas restantes.
  function removeListSources(channels, listId) {
    return channels.map(channel => ({...channel, sources:(channel.sources || []).filter(source => String(source.listId) !== String(listId))}))
      .filter(channel => channel.sources.length)
      .map(channel => ({...channel, url:channel.sources[0].url, listId:channel.sources[0].listId}));
  }
  window.FlavioLists = Object.freeze({safeId, classifyEntry, parseM3UInChunks, parseM3UFileInChunks, parseM3U, parseSaimoCatalog, removeListSources});
})();
