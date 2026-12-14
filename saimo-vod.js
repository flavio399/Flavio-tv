// Leitor sob demanda do catálogo SAIMO (filmes e séries).
// Não baixa o acervo inteiro: consulta índice, letra e episódios apenas quando pedidos.
(() => {
  "use strict";
  const BASE = "https://filmes-saimo.pages.dev/";
  const cache = new Map();
  let bases = [];

  async function getText(path) {
    if (cache.has(path)) return cache.get(path);
    const promise = fetch(BASE + path, { cache: "no-store" }).then(response => {
      if (!response.ok) throw new Error("SAIMO respondeu HTTP " + response.status + " em " + path);
      return response.text();
    }).catch(error => {
      cache.delete(path);
      throw error;
    });
    cache.set(path, promise);
    return promise;
  }

  function decodeIndex(text) {
    const counts = [];
    const foundBases = [];
    for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith("base:")) {
        const match = line.match(/^base:\s*(\d+)\s+(https?:\/\/\S+)/i);
        if (match) foundBases[Number(match[1])] = match[2].replace(/\/$/, "") + "/";
        continue;
      }
      const fields = line.split("\t");
      if (fields.length >= 3) counts.push({
        letter: fields[0].trim(),
        movies: Number(fields[1]) || 0,
        series: Number(fields[2]) || 0,
        reserved: Number(fields[3]) || 0
      });
    }
    if (!foundBases.length) {
      // Alguns espelhos publicam colunas alinhadas por espaços em vez de TAB.
      for (const raw of text.split(/\r?\n/)) {
        const match = raw.match(/^\s*(#|[A-Z])\s+(\d+)\s+(\d+)\s+(\d+)/);
        if (match) counts.push({letter:match[1],movies:Number(match[2]),series:Number(match[3]),reserved:Number(match[4])});
      }
    }
    bases = foundBases;
    return counts;
  }

  function resolveAddress(value) {
    const raw = String(value || "").trim();
    if (/^https?:\/\//i.test(raw)) return raw;
    const colon = raw.indexOf(":");
    if (colon < 1) return "";
    const index = Number(raw.slice(0, colon));
    if (!Number.isInteger(index) || !bases[index]) return "";
    const tail = raw.slice(colon + 1);
    return bases[index] + tail + (tail.includes(".") ? "" : ".mp4");
  }

  function parseMovies(text) {
    const out = [];
    for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
      const fields = raw.split("\t");
      if (fields.length < 2 || !fields[0].trim()) continue;
      const versions = {};
      for (const field of fields.slice(1)) {
        const at = field.indexOf("=");
        if (at < 1) continue;
        const label = field.slice(0, at).trim();
        const urls = field.slice(at + 1).split(",").map(resolveAddress).filter(Boolean);
        if (urls.length) versions[label] = urls;
      }
      if (Object.keys(versions).length) {
        const match = fields[0].match(/^(.*?)\s*\((\d{4})\)\s*$/);
        out.push({title:match ? match[1].trim() : fields[0].trim(), year:match ? match[2] : "", versions});
      }
    }
    return out;
  }

  function parseSeries(text) {
    const out = [];
    for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
      const fields = raw.split("\t");
      if (fields.length < 4 || !fields[0].trim()) continue;
      out.push({
        title:fields[0].trim(),
        year:fields[1].trim(),
        part:Number(fields[2]) || 0,
        episodeCount:Number(fields[3]) || 0
      });
    }
    return out;
  }

  function parseEpisodes(text, series) {
    const out = [];
    let matching = false;
    for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
      if (raw.startsWith("@")) {
        if (matching) break;
        const identity = raw.slice(1).split("\t");
        matching = identity[0] === series.title && (identity[1] || "") === (series.year || "");
        continue;
      }
      if (!matching) continue;
      const fields = raw.split("\t");
      if (fields.length < 4) continue;
      const urls = fields[3].split(",").map(resolveAddress).filter(Boolean);
      if (urls.length) out.push({
        season:Number(fields[0]) || 0,
        episode:Number(fields[1]) || 0,
        version:fields[2].trim(),
        urls
      });
    }
    return out;
  }

  async function index() {
    const text = await getText("indice.txt");
    return decodeIndex(text);
  }
  async function movies(letter) {
    if (!bases.length) await index();
    const file = letter === "#" ? "%23" : encodeURIComponent(letter);
    return parseMovies(await getText("filmes-" + file + ".txt"));
  }
  async function series(letter) {
    const file = letter === "#" ? "%23" : encodeURIComponent(letter);
    return parseSeries(await getText("series-" + file + ".txt"));
  }
  async function episodes(letter, item) {
    if (!bases.length) await index();
    const file = letter === "#" ? "%23" : encodeURIComponent(letter);
    return parseEpisodes(await getText("series-" + file + "-" + item.part + ".txt"), item);
  }


  async function allItems(isSeries) {
    const text = await getText("busca.txt");
    const out = [];
    for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
      const fields = line.split("\t");
      if (fields.length < 3 || (fields[1] === "s") !== isSeries) continue;
      const year = fields[3] || "";
      out.push({ title: fields[0], letter: fields[2], year, part: 0, episodeCount: 0 });
    }
    // Alguns índices SAIMO não incluem filmes no busca.txt.
    // Se isso ocorrer, consulta os arquivos de filmes por letra usando indice.txt.
    if (!isSeries && !out.length) {
      const counts = await index();
      const letters = counts.filter(row => row.movies > 0).map(row => row.letter);
      const catalogs = await Promise.all(letters.map(async letter => ({
        letter, items: await movies(letter)
      })));
      for (const group of catalogs) {
        for (const item of group.items) {
          out.push({ title: item.title, letter: group.letter, year: item.year || "", part: 0, episodeCount: 0 });
        }
      }
    }
    return out;
  }
  function normalizeTitle(value) {
    return String(value || "")
      .normalize("NFD").replace(/[\\u0300-\\u036f]/g, "")
      .replace(/\\s*\\(\\d{4}\\)\\s*$/, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  async function movie(item) {
    if (!bases.length) await index();
    const wanted = normalizeTitle(item.title);
    const wantedYear = String(item.year || "");
    const matches = list => list.find(x =>
      normalizeTitle(x.title) === wanted &&
      (!wantedYear || !x.year || String(x.year) === wantedYear)
    ) || list.find(x => normalizeTitle(x.title) === wanted) || null;

    // Primeiro consulta a letra informada pelo índice de busca.
    if (item.letter) {
      const found = matches(await movies(item.letter));
      if (found) return found;
    }

    // Se a letra/título do busca.txt divergir do arquivo de filmes,
    // procura no índice completo antes de informar que não há fontes.
    const counts = await index();
    const letters = counts.filter(row => row.movies > 0).map(row => row.letter);
    const catalogs = await Promise.all(letters.map(async letter => ({
      letter, items: await movies(letter)
    })));
    for (const group of catalogs) {
      const found = matches(group.items);
      if (found) return found;
    }
    return null;
  }
  async function seriesItem(item) {
    const list = await series(item.letter);
    return list.find(x => x.title === item.title && (!item.year || x.year === item.year)) || null;
  }
  window.FlavioSaimoVOD = Object.freeze({ index, movies, series, episodes, allItems, movie, seriesItem, clearCache() { cache.clear(); bases = []; } });
})();