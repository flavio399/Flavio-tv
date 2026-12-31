(async () => {
  // Remove qualquer menu remoto residual antes de inicializar a interface.
  document.querySelectorAll(".tv-select-overlay").forEach(overlay => overlay.remove());
  const DEFAULT_LIST = "https://github.com/iptv-com/iptv/raw/refs/heads/main/lists/brazil.m3u";
  const $ = (id) => document.getElementById(id);
  // Atalhos globais: permanecem visíveis em todas as abas, não apenas na página inicial.
  const globalHomeShortcuts = document.querySelector("#home-view .home-shortcuts");
  if (globalHomeShortcuts && globalHomeShortcuts.parentElement !== document.body) {
    document.body.append(globalHomeShortcuts);
    globalHomeShortcuts.classList.add("global-shortcuts");
  }

  // Menu da tela inicial: listener delegado registrado imediatamente,
  // para funcionar mesmo se alguma inicialização posterior falhar.
  document.addEventListener("click", event => {
    const toggle = event.target.closest("#home-menu-toggle");
    if (!toggle) return;
    event.preventDefault();
    const menu = document.getElementById("home-menu-drawer");
    if (!menu) return;
    menu.hidden = !menu.hidden;
    toggle.setAttribute("aria-expanded", String(!menu.hidden));
    toggle.setAttribute("aria-label", menu.hidden ? "Abrir menu" : "Fechar menu");
  }, true);

  // Navegação principal registrada imediatamente, antes da inicialização assíncrona.
  // Evita que uma falha tardia ao carregar listas/catálogos deixe as abas sem clique.
  document.addEventListener("click", event => {
    const button = event.target.closest(".home-see-all[data-view], .main-nav [data-view], .home-menu-drawer [data-view], .home-shortcuts [data-view]");
    if (!button) return;
    const view = button.dataset.view;
    if (!["home","live","events","radio","my-list","library-movies","library-series","favorites","settings","movies","series","play-extra","services","megaflix"].includes(view)) return;
    event.preventDefault();
    try {
      setView(view);
      window.scrollTo({top:0,behavior:"auto"});
    } catch (error) {
      console.error("Falha ao trocar de aba:", error);
    }
  }, true);

  const els = {
    dialog:$("list-dialog"), form:$("list-form"), name:$("list-name"), url:$("list-url"), file:$("list-file"), proxy:$("proxy-url"),
    error:$("form-error"), channels:$("channels"), lists:$("lists"), search:$("search"), category:$("category"),
    listFilter:$("list-filter"), count:$("channel-count"), player:$("player"), empty:$("player-empty"),
    title:$("now-title"), status:$("player-status"), message:$("player-message")
  };
  const chooseListFile = $("choose-list-file");
  const selectedListFile = $("selected-list-file");
  const rawListText = $("list-raw-text");
  let nativeSelectedFile = null;
  rawListText?.addEventListener("input", () => {
    const text = rawListText.value.trim();
    nativeSelectedFile = text ? new File([text], "lista-colada.m3u", { type: "text/plain" }) : null;
    if (els.file) els.file.value = "";
    if (selectedListFile) selectedListFile.textContent = text
      ? "Texto M3U pronto para importar (" + text.length + " caracteres)"
      : "Nenhum arquivo selecionado.";
  });
  chooseListFile?.addEventListener("click", async () => {
    const capacitor = window.Capacitor;
    let picker = null;
    if (capacitor?.isNativePlatform?.()) {
      // Plugins personalizados no Capacitor 6 devem ser registrados no proxy JS.
      // A propriedade Capacitor.Plugins é legada e não registra plugins novos.
      picker = typeof capacitor.registerPlugin === "function"
        ? capacitor.registerPlugin("NativeFilePicker")
        : capacitor?.Plugins?.NativeFilePicker;
    }
    if (capacitor?.isNativePlatform?.() && picker?.open) {
      chooseListFile.disabled = true;
      if (selectedListFile) selectedListFile.textContent = "Abrindo arquivos do aparelho...";
      try {
        const picked = await picker.open();
        if (picked?.base64 && picked?.name) {
          const binary = atob(picked.base64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          nativeSelectedFile = new File([bytes], picked.name, { type: picked.mimeType || "text/plain" });
          if (rawListText) rawListText.value = "";
          if (selectedListFile) selectedListFile.textContent = picked.name;
        }
      } catch (error) {
        if (selectedListFile) selectedListFile.textContent = "Falha ao abrir arquivos: " + (error.message || "tente novamente.");
      } finally { chooseListFile.disabled = false; }
      return;
    }
    els.file?.click();
  });
  els.file?.addEventListener("change", () => {
    nativeSelectedFile = null;
    if (rawListText) rawListText.value = "";
    if (selectedListFile) selectedListFile.textContent = els.file.files?.[0]?.name || "Nenhum arquivo selecionado.";
  });
  // Prévia da lista selecionada: analisa e permite testar itens sem gravar/importar nada.
  const importPreview = $("import-preview");
  const importPreviewItems = $("import-preview-items");
  const importPreviewVideo = $("import-preview-video");
  const importPreviewStatus = $("import-preview-status");
  const importPreviewCount = $("import-preview-count");
  let importPreviewHls = null;
  let importPreviewData = [];
  function stopImportPreview() {
    if (importPreviewHls) { importPreviewHls.destroy(); importPreviewHls = null; }
    if (importPreviewVideo) { importPreviewVideo.pause(); importPreviewVideo.removeAttribute("src"); importPreviewVideo.load(); }
  }
  function playImportPreview(item) {
    stopImportPreview();
    if (!item?.url) return;
    importPreviewStatus.textContent = "Testando: " + item.name;
    const url = item.url;
    if (/\.m3u8($|[?#])/i.test(url) && window.Hls?.isSupported()) {
      importPreviewHls = new Hls({enableWorker:true});
      importPreviewHls.loadSource(url);
      importPreviewHls.attachMedia(importPreviewVideo);
      importPreviewHls.on(Hls.Events.ERROR, (_event, data) => {
        if (data?.fatal) importPreviewStatus.textContent = "Não foi possível reproduzir esta fonte (HLS/CORS/restrição do servidor).";
      });
    } else {
      importPreviewVideo.src = url;
    }
    importPreviewVideo.play().then(() => { importPreviewStatus.textContent = "Reproduzindo prévia: " + item.name; })
      .catch(() => { importPreviewStatus.textContent = "A fonte foi selecionada. Pressione ▶ no vídeo; o servidor pode restringir a reprodução."; });
  }
  function renderImportPreview(parsed) {
    importPreviewData = (parsed || []).filter(item => item && /^https?:\/\//i.test(item.url || ""));
    importPreviewCount.textContent = importPreviewData.length + " itens";
    importPreviewItems.replaceChildren();
    if (!importPreviewData.length) {
      importPreviewStatus.textContent = "Nenhum endereço de mídia HTTP/HTTPS reconhecido para pré-visualizar.";
      importPreview.hidden = false;
      return;
    }
    const fragment = document.createDocumentFragment();
    importPreviewData.slice(0, 500).forEach((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "import-preview-item";
      button.textContent = (index + 1) + ". " + (item.name || "Item sem nome");
      button.addEventListener("click", () => playImportPreview(item));
      fragment.append(button);
    });
    importPreviewItems.append(fragment);
    importPreviewStatus.textContent = importPreviewData.length > 500
      ? "Mostrando os primeiros 500 itens. A lista original permanece intacta."
      : "Escolha um item para testar. Nada foi importado ainda.";
    importPreview.hidden = false;
  }
  async function analyzeImportPreview() {
    try {
      const file = nativeSelectedFile || els.file.files?.[0];
      const pasted = rawListText?.value?.trim() || "";
      const sourceUrl = els.url.value.trim();
      let body = "";
      if (file && file.size > 20 * 1024 * 1024) {
        importPreview.hidden = false;
        importPreviewStatus.textContent = "Arquivo grande detectado (" + (file.size / 1024 / 1024).toFixed(1) + " MB). Para evitar travamento, a prévia é dispensada: importe o arquivo diretamente pelo botão Importar lista.";
        importPreviewCount.textContent = "Prévia dispensada";
        importPreviewItems.replaceChildren();
        return;
      }
      if (file) body = await file.text();
      else if (pasted) body = pasted;
      else if (sourceUrl) {
        importPreviewStatus.textContent = "Lendo endereço para pré-visualização...";
        body = await fetchText(sourceUrl, 30000, (els.proxy.value || localStorage.getItem("flavio-tv-proxy") || "").trim());
      } else {
        importPreview.hidden = true;
        return;
      }
      const listName = els.name.value.trim() || file?.name || "Prévia da lista";
      const parsed = $("list-format").value === "saimo"
        ? parseSaimoCatalog(body, "preview-only", listName)
        : await parseM3UInChunks(body, "preview-only", listName);
      renderImportPreview(parsed);
    } catch (error) {
      importPreview.hidden = false;
      importPreviewStatus.textContent = "Não foi possível analisar a prévia: " + (error.message || "erro de leitura/CORS").toString();
    }
  }
  const previewButton = document.createElement("button");
  previewButton.type = "button";
  previewButton.className = "button button-outline";
  previewButton.id = "analyze-import-preview";
  previewButton.textContent = "▶ Analisar e visualizar antes de importar";
  $("list-raw-text")?.parentElement?.insertBefore(previewButton, $("list-raw-text"));
  previewButton.addEventListener("click", analyzeImportPreview);
  els.file?.addEventListener("change", analyzeImportPreview);
  rawListText?.addEventListener("change", analyzeImportPreview);
  $("list-format")?.addEventListener("change", () => { if (!importPreview.hidden) analyzeImportPreview(); });
  $("list-dialog")?.addEventListener("close", stopImportPreview);
  // No aplicativo instalado em telas pequenas, o player acompanha a rolagem
  // e fica no início do catálogo. No computador/TV e no navegador comum, mantém o layout.
  const playerActions = document.querySelector("#live-view .player-actions");
  const playerWrap = $("player-wrap");
  const playerSection = document.querySelector("#live-view .player-section");
  const channelsSection = document.querySelector("#live-view .channels-section");
  const mobileAppMode = window.FlavioPlatform
    ? window.FlavioPlatform.isMobileAppMode()
    : Boolean(
        window.Capacitor?.isNativePlatform?.() ||
        window.navigator.standalone === true ||
        window.matchMedia("(display-mode: standalone)").matches ||
        /; wv\)/i.test(navigator.userAgent) ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
      );
  const mobileAppViewport = window.matchMedia("(max-width: 760px)");
  const landscapeMobileViewport = window.matchMedia("(orientation: landscape) and (max-height: 600px) and (pointer: coarse)");
  const stickyHeader = document.querySelector(".topbar");
  const liveView = $("live-view");
  const channelsGrid = $("channels");
  const updateStickyHeaderHeight = () => {
    if (!stickyHeader) return;
    document.documentElement.style.setProperty("--mobile-sticky-header-height", Math.ceil(stickyHeader.getBoundingClientRect().height) + "px");
  };
  const syncLivePlayerVisibility = () => {
    document.body.classList.toggle("mobile-live-player-visible", Boolean(mobileAppMode && mobileAppViewport.matches && liveView && !liveView.hidden));
  };
  const placeLivePlayer = () => {
    updateStickyHeaderHeight();
    if (!playerWrap || !playerActions || !channelsSection || !playerSection) return;
    document.body.classList.remove("mobile-app-player-sticky","mobile-app-player-landscape");
    if (mobileAppMode && landscapeMobileViewport.matches) {
      // Landscape: keep video at the top of the left pane; catalog stays in the right pane.
      if (playerWrap.parentElement !== playerSection || playerSection.firstElementChild !== playerWrap) {
        playerSection.insertBefore(playerWrap, playerSection.firstChild);
      }
      document.body.classList.add("mobile-app-player-landscape");
    } else if (mobileAppMode && mobileAppViewport.matches) {
      // No celular, manter o player na seção de reprodução, logo após os controles.
      if (playerWrap.parentElement !== playerSection || playerWrap.previousElementSibling !== playerActions) {
        playerActions.insertAdjacentElement("afterend", playerWrap);
      }
      playerWrap.hidden = false;
      playerWrap.style.setProperty("display","block","important");
      playerWrap.style.setProperty("visibility","visible","important");
      playerWrap.style.setProperty("width","100%","important");
      playerWrap.style.setProperty("height","auto","important");
      playerWrap.style.setProperty("min-height","220px","important");
      playerWrap.style.setProperty("aspect-ratio","16 / 9","important");
      playerWrap.style.setProperty("max-height","none","important");
    } else {
      if (playerWrap.parentElement !== playerActions.parentElement || playerWrap.previousElementSibling !== playerActions) playerActions.insertAdjacentElement("afterend", playerWrap);
    }
    syncLivePlayerVisibility();
  };
  placeLivePlayer();
  mobileAppViewport.addEventListener("change", placeLivePlayer);
  landscapeMobileViewport.addEventListener("change", placeLivePlayer);
  window.addEventListener("resize", placeLivePlayer);
  if (liveView && "MutationObserver" in window) new MutationObserver(syncLivePlayerVisibility).observe(liveView,{attributes:true,attributeFilter:["hidden"]});
  document.querySelectorAll(".nav-tab").forEach(tab=>tab.addEventListener("click",()=>requestAnimationFrame(syncLivePlayerVisibility)));
  let lists = [];
  const storedActiveListIds = load("flavio-tv-active-list-ids", null);
  let activeListIds = new Set(Array.isArray(storedActiveListIds)
    ? storedActiveListIds.map(String)
    : lists.filter(list => list.active !== false).map(list => String(list.id)));
  let knownListIds = new Set(lists.map(list => String(list.id)));
  const openChannelDB = (...args) => window.FlavioStorage
    ? window.FlavioStorage.openChannelDB(...args)
    : Promise.reject(new Error("Camada de armazenamento não carregada"));
  const readStoredChannels = (...args) => window.FlavioStorage
    ? window.FlavioStorage.readStoredChannels(...args)
    : Promise.reject(new Error("Camada de armazenamento não carregada"));
  const writeStoredChannels = (...args) => window.FlavioStorage
    ? window.FlavioStorage.writeStoredChannels(...args)
    : Promise.reject(new Error("Camada de armazenamento não carregada"));
  const readStoredValue = (...args) => window.FlavioStorage
    ? window.FlavioStorage.readStoredValue(...args)
    : Promise.reject(new Error("Camada de armazenamento não carregada"));
  const writeStoredValue = (...args) => window.FlavioStorage
    ? window.FlavioStorage.writeStoredValue(...args)
    : Promise.reject(new Error("Camada de armazenamento não carregada"));
  // Migra os metadados das listas para IndexedDB sem apagar a cópia antiga antes da confirmação.
  const comTempoLimite = (promise, ms = 8000) => Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("tempo limite")), ms))
  ]);
  try {
    const storedLists = await comTempoLimite(readStoredValue("lists"));
    if (Array.isArray(storedLists) && storedLists.length) {
      lists = storedLists;
    } else if (Array.isArray(storedLists)) {
      // Banco vazio não apaga a reserva: ela pode ser a única cópia
      // se o navegador limpou o IndexedDB.
      lists = load("flavio-tv-lists-backup", load("flavio-tv-lists", []));
      if (lists.length) await writeStoredValue("lists", lists);
    } else {
      lists = load("flavio-tv-lists", []);
      if (lists.length) {
        await writeStoredValue("lists", lists);
        localStorage.removeItem("flavio-tv-lists");
      }
    }
  } catch (error) {
    lists = load("flavio-tv-lists", []);
    console.warn("FLÁVIO TV: metadados das listas continuam na cópia local até o IndexedDB ficar disponível.", error);
  }
  if (!Array.isArray(storedActiveListIds)) {
    activeListIds = new Set(lists.filter(list => list.active !== false).map(list => String(list.id)));
  }
  knownListIds = new Set(lists.map(list => String(list.id)));
  let channels;
  try { channels = await comTempoLimite(readStoredChannels(), 12000); } catch (_) { channels = null; }
  // Migra o catálogo legado para IndexedDB e só remove a cópia antiga
  // depois de confirmar que o catálogo está gravado no banco novo.
  const legacyChannels = load("flavio-tv-channels", null);
  if (!Array.isArray(channels) || channels.length === 0) {
    if (Array.isArray(legacyChannels) && legacyChannels.length) {
      channels = legacyChannels;
      try {
        await writeStoredChannels(channels);
        localStorage.removeItem("flavio-tv-channels");
      } catch (error) {
        console.warn("FLÁVIO TV: migração do catálogo legado adiada; a cópia original foi preservada.", error);
      }
    } else if (!Array.isArray(channels)) {
      channels = [];
    }
  } else if (Array.isArray(legacyChannels)) {
    // O IndexedDB já contém o catálogo atual; a cópia localStorage é redundante
    // e pode consumir a cota de 5 MiB do Web Storage.
    localStorage.removeItem("flavio-tv-channels");
  }
  let quarantinedChannels = load("flavio-tv-quarantine", []);
  let favorites = new Set(load("flavio-tv-favorites", []));
  let myListChannelIds = new Set((load("flavio-tv-my-list-ids", []) || []).map(String));
  let myListContentKeys = new Set((load("flavio-tv-my-list-content-keys", []) || []).map(String));
  const normalizeMyListTitle = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").trim();
  const importedSeriesKey = series => "imported-series:" + normalizeMyListTitle(series.name) + "|" + (series.language || "");
  const saimoContentKey = (kind,item) => "saimo:" + kind + ":" + String(item.letter || "") + ":" + normalizeMyListTitle(item.title);
  function toggleMyListContent(key) {
    const selected = myListContentKeys.has(key);
    if (selected) myListContentKeys.delete(key); else myListContentKeys.add(key);
    try { localStorage.setItem("flavio-tv-my-list-content-keys", JSON.stringify([...myListContentKeys])); }
    catch (_) { if (!selected) myListContentKeys.delete(key); els.message.textContent = "Não foi possível salvar Minha Lista: espaço local insuficiente."; }
    render();
  }
  function makeMyListContentButton(key,title) {
    const selected = myListContentKeys.has(key);
    const button = document.createElement("button");
    button.type = "button"; button.className = "button button-outline my-list-toggle" + (selected ? " active" : "");
    button.textContent = selected ? "✓ Minha lista" : "＋ Minha lista";
    button.title = selected ? "Retirar da Minha Lista" : "Adicionar à Minha Lista";
    button.setAttribute("aria-label", button.title + ": " + title);
    button.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); toggleMyListContent(key); });
    return button;
  }
  let catalogSort = load("flavio-tv-catalog-sort", "newest");
  const sortControl = $("catalog-sort");
  if (sortControl) { sortControl.value = catalogSort; sortControl.addEventListener("change",()=>{catalogSort=sortControl.value;save();render({deferSecondary:true});}); }
  let channelOrder = load("flavio-tv-channel-order", []);
  let playCounts = load("flavio-tv-play-counts", {});
  let categoryNames = load("flavio-tv-category-names", {});
  let adultPasswordHash = load("flavio-tv-adult-password-hash", "");
  let adultUnlocked = false;
  let hls = null;
  let dash = null;
  let mpegtsPlayer = null;
  let currentChannelId = null;
  let navigationChannels = [];
  let activeView = "home";
  let currentSourceIndex = 0;
  // Player flutuante: mantém o vídeo acessível enquanto a grade de canais é percorrida.
  const playerPlaceholder = document.createElement("div");
  playerPlaceholder.id = "player-wrap-placeholder";
  if (playerWrap?.parentElement) playerWrap.parentElement.insertBefore(playerPlaceholder, playerWrap);
  const floatingReturn = document.createElement("button");
  floatingReturn.type = "button";
  floatingReturn.id = "floating-player-return";
  floatingReturn.className = "floating-player-return";
  floatingReturn.textContent = "↶";
  floatingReturn.setAttribute("aria-label", "Voltar ao player em tamanho normal");
  playerWrap?.append(floatingReturn);
  function updateFloatingPlayer() {
    // O preview permanece fixo na coluna esquerda; não é retirado do layout ao rolar os canais.
    if (!playerWrap || !playerPlaceholder) return;
    if (playerWrap.classList.contains("is-floating")) {
      playerWrap.classList.remove("is-floating");
      playerPlaceholder.parentElement?.insertBefore(playerWrap, playerPlaceholder.nextSibling);
    }
  }
  window.addEventListener("scroll", updateFloatingPlayer, { passive: true });
  window.addEventListener("resize", updateFloatingPlayer);
  // Monitora a rolagem interna da grade, que não dispara o evento window.scroll.
  els.channels?.addEventListener("scroll", updateFloatingPlayer, { passive: true });
  floatingReturn.addEventListener("click", () => {
    playerPlaceholder.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  let playbackAttempt = 0;
  let playbackFallbackTriggered = false;
  let playbackTimer = null;
  let playbackTotalTimer = null;
  let playbackSession = 0;
  let playbackStallTimer = null;
  let playbackStallAttempts = 0;
  let favoriteOnly = false;
  let channelMode = "all";
  let saimoMovieItems = [];
  let saimoSeriesItems = [];
  let saimoVodLoading = { movie: false, series: false };
  let saimoVodTried = { movie: false, series: false };
  let miniGuideOpen = false;
  const miniGuide = $("mini-channel-guide");
  const miniGuideList = $("mini-guide-list");
  const miniGuideSearch = $("mini-guide-search");
  function renderMiniGuide() {
    if (!miniGuideList) return;
    const term = (miniGuideSearch?.value || "").trim().toLocaleLowerCase("pt-BR");
    const available = channels.filter(channel => !isAdultChannel(channel) &&
      (!term || ((channel.name || "") + " " + (channel.group || "")).toLocaleLowerCase("pt-BR").includes(term)));
    miniGuideList.replaceChildren();
    if (!available.length) {
      const empty = document.createElement("p");
      empty.className = "mini-guide-empty";
      empty.textContent = channels.length ? "Nenhum canal encontrado." : "Adicione uma lista M3U para ver os canais.";
      miniGuideList.append(empty);
    } else {
      available.slice(0, 250).forEach(channel => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "mini-guide-item" + (channel.id === currentChannelId ? " active" : "");
        item.setAttribute("aria-label", "Assistir " + channel.name);
        if (channel.logo) {
          const logo = document.createElement("img");
          logo.src = channel.logo; logo.alt = ""; logo.loading = "lazy"; logo.decoding = "async";
          logo.onerror = () => logo.remove();
          item.append(logo);
        } else {
          const logo = document.createElement("span");
          logo.className = "mini-guide-placeholder"; logo.textContent = "▶"; item.append(logo);
        }
        const info = document.createElement("span"); info.className = "mini-guide-info";
        const name = document.createElement("strong"); name.textContent = channel.name;
        const group = document.createElement("small"); group.textContent = categoryNames[channel.group] || channel.group || "TV";
        info.append(name, group);
        const state = document.createElement("span"); state.className = "mini-guide-state";
        state.textContent = channel.id === currentChannelId ? "ASSISTINDO" : "▶";
        item.append(info, state);
        item.addEventListener("click", () => {
          if (channel.id !== currentChannelId) playChannel(channel);
          closeMiniGuide();
        });
        miniGuideList.append(item);
      });
    }
    const active = channels.find(channel => channel.id === currentChannelId);
    const current = $("mini-guide-current");
    if (current) current.textContent = active ? "Assistindo: " + active.name : "Escolha um canal";
  }
  function openMiniGuide() {
    if (!miniGuide) return;
    miniGuide.hidden = false; miniGuideOpen = true;
    $("mini-guide-toggle")?.setAttribute("aria-expanded", "true");
    $("fs-list")?.setAttribute("aria-expanded", "true");
    renderMiniGuide();
  }
  function closeMiniGuide() {
    if (!miniGuide) return;
    miniGuide.hidden = true; miniGuideOpen = false;
    $("mini-guide-toggle")?.setAttribute("aria-expanded", "false");
    $("fs-list")?.setAttribute("aria-expanded", "false");
  }
  function toggleMiniGuide() { miniGuideOpen ? closeMiniGuide() : openMiniGuide(); }

  function load(key, fallback) { return window.FlavioStorage ? window.FlavioStorage.loadJSON(key, fallback) : fallback; }
  function save() {
    const currentIds = new Set(lists.map(list => String(list.id)));
    currentIds.forEach(id => { if (!knownListIds.has(id)) activeListIds.add(id); });
    activeListIds = new Set([...activeListIds].filter(id => currentIds.has(id)));
    knownListIds = currentIds;
    lists.forEach(list => { list.active = activeListIds.has(String(list.id)); });
    try { localStorage.setItem("flavio-tv-lists-backup", JSON.stringify(lists)); } catch (_) {}
    const gravacao = Promise.all([
      writeStoredValue("lists", lists),
      writeStoredChannels(channels)
    ]);
    gravacao.catch(error => {
      console.error("FLÁVIO TV: falha ao salvar a lista neste aparelho", error);
      if (els.message) els.message.textContent =
        "Não consegui salvar a lista neste aparelho. Confira o espaço livre e evite aba anônima ou limpar os dados do navegador.";
    });
    localStorage.setItem("flavio-tv-active-list-ids", JSON.stringify([...activeListIds]));
    localStorage.setItem("flavio-tv-quarantine", JSON.stringify(quarantinedChannels));
    localStorage.setItem("flavio-tv-favorites", JSON.stringify([...favorites]));
    localStorage.setItem("flavio-tv-catalog-sort", JSON.stringify(catalogSort));
    localStorage.setItem("flavio-tv-channel-order", JSON.stringify(channelOrder));
    localStorage.setItem("flavio-tv-play-counts", JSON.stringify(playCounts));
    localStorage.setItem("flavio-tv-category-names", JSON.stringify(categoryNames));
    localStorage.setItem("flavio-tv-adult-password-hash", JSON.stringify(adultPasswordHash));
    return gravacao;
  }
  const safeId = value => window.FlavioLists.safeId(value);
  async function parseM3UInChunks(text, listId, listName = "Fonte") {
    return window.FlavioLists.parseM3UInChunks(text, listId, listName);
  }
  function parseM3U(text, listId, listName = "Fonte") {
    return window.FlavioLists.parseM3U(text, listId, listName);
  }


  // Completa automaticamente logos ausentes usando o catálogo público iptv-org.
  // Prioriza tvg-id; usa correspondência exata de nome apenas para canais brasileiros.
  let channelLogosLookupStarted = false;
  function normalizeLogoName(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g, " ").trim();
  }
  async function enrichMissingChannelLogos() {
    if (channelLogosLookupStarted || !channels.some(channel => !channel.logo && (channel.contentType || "live") === "live")) return;
    channelLogosLookupStarted = true;
    try {
      const [channelsResponse, logosResponse] = await Promise.all([
        fetch("https://iptv-org.github.io/api/channels.json"),
        fetch("https://iptv-org.github.io/api/logos.json")
      ]);
      if (!channelsResponse.ok || !logosResponse.ok) throw new Error("Catálogo de logos indisponível");
      const [directory, logoRows] = await Promise.all([channelsResponse.json(), logosResponse.json()]);
      const logosById = new Map();
      logoRows.filter(item => item && item.channel && item.url && /^https:\/\//i.test(item.url))
        .sort((a,b) => Number(!!b.in_use)-Number(!!a.in_use) || (b.width||0)-(a.width||0))
        .forEach(item => { if (!logosById.has(item.channel)) logosById.set(item.channel, item.url); });
      const byName = new Map();
      directory.filter(item => item && item.country === "BR").forEach(item => {
        const logo = logosById.get(item.id);
        if (!logo) return;
        [item.name, ...(Array.isArray(item.alt_names) ? item.alt_names : [])].forEach(name => {
          const key = normalizeLogoName(name);
          if (key && !byName.has(key)) byName.set(key, logo);
        });
      });
      let changed = 0;
      channels.forEach(channel => {
        if (channel.logo || (channel.contentType || "live") !== "live") return;
        const tvgId = String(channel.tvgId || "").split("@")[0].trim();
        const matched = (tvgId && logosById.get(tvgId)) || byName.get(normalizeLogoName(channel.name));
        if (matched) { channel.logo = matched; changed++; }
      });
      if (changed) { save(); render(); }
      console.info("FLÁVIO TV: logos automáticos encontrados:", changed);
    } catch (error) {
      console.warn("FLÁVIO TV: não foi possível completar todos os logos:", error);
    }
  }

  // Importação opcional de playlists públicas M3U. Mantém as listas pessoais intactas.
  const publicPlaylistSources = {
    "public-iptv-world": {name:"TV ao Vivo — Mundo (iptv-org)",url:"https://iptv-org.github.io/iptv/index.m3u"},
    "public-iptv-br": {name:"TV ao Vivo — Brasil (iptv-org)",url:"https://iptv-org.github.io/iptv/countries/br.m3u"},
    "public-iptv-df": {name:"TV ao Vivo — Distrito Federal (iptv-org)",url:"https://iptv-org.github.io/iptv/subdivisions/br-df.m3u"},
    "public-iptv-brbsb": {name:"TV ao Vivo — Brasília (iptv-org)",url:"https://iptv-org.github.io/iptv/cities/brbsb.m3u"},
    "public-curated-br": {name:"TV aberta Brasil — verificação diária",url:"https://raw.githubusercontent.com/SamuelSantos-R/cattv-playlist/main/playlist/br.m3u"}
  };
  const publicPlaylistStatus = $("public-playlist-status");
  document.querySelectorAll("[data-public-playlist]").forEach(button => {
    button.addEventListener("click", async () => {
      const id = button.dataset.publicPlaylist;
      const source = publicPlaylistSources[id];
      if (!source) return;
      const existingPublicList = lists.find(list => String(list.id) === String(id));
      if (existingPublicList && id !== "public-iptv-world") {
        if (publicPlaylistStatus) publicPlaylistStatus.textContent = "Esta lista já está adicionada. Encontre-a em Minhas listas.";
        return;
      }
      const original = button.textContent;
      button.disabled = true;
      button.textContent = "Carregando...";
      if (publicPlaylistStatus) publicPlaylistStatus.textContent = "Baixando e analisando " + source.name + "...";
      try {
        const body = await fetchText(source.url, 60000);
        const parsed = await parseM3UInChunks(body, id, source.name);
        if (!parsed.length) throw new Error("A fonte não retornou canais M3U reconhecíveis.");
        if (existingPublicList) {
          channels = window.FlavioLists.removeListSources(channels, id);
          mergeChannels(parsed);
          existingPublicList.count = parsed.length;
          existingPublicList.updatedAt = new Date().toISOString();
        } else {
          lists.push({id,name:source.name,source:source.url,count:parsed.length,format:"m3u",publicSource:true});
          mergeChannels(parsed);
        }
        await save();
        render();
        if (publicPlaylistStatus) publicPlaylistStatus.textContent = (existingPublicList ? "Atualização concluída: " : "Importação concluída: ") + parsed.length + " canais processados de " + source.name + ". Os canais podem ficar indisponíveis conforme a emissora.";
        button.textContent = "✓ " + (existingPublicList ? "Atualizada" : "Adicionada") + " (" + parsed.length + ")";
        button.disabled = false;
      } catch (error) {
        if (publicPlaylistStatus) publicPlaylistStatus.textContent = "Não foi possível importar " + source.name + ": " + (error.message || "erro de conexão");
        button.disabled = false;
        button.textContent = original;
      }
    });
  });

  function parseSaimoCatalog(text, listId, listName = "Saimo TV") {
    return window.FlavioLists.parseSaimoCatalog(text, listId, listName);
  }

  channels = channels.map(channel => {
    const linkedList = lists.find(item => String(item.id) === String(channel.listId) || (channel.listIds || []).some(id => String(id) === String(item.id)));
    const listMeta = ((linkedList?.name || "") + " " + (linkedList?.source || "") + " " + (channel.group || "")).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR");
    const looksLikeEpisode = /^(.*?)\s*[-–—:]\s*(?:T|S)\d{1,2}\s*E\d{1,3}\b/i.test(String(channel.name || "").trim());
    const sourceUrl = String(channel.url || channel.sources?.[0]?.url || "").toLocaleLowerCase("pt-BR");
    const inferredType = looksLikeEpisode || /serie|series|temporada|episodio/.test(listMeta) || /\/series?\//.test(sourceUrl) ? "series"
      : /filme|movies?|vod|lancamentos/.test(listMeta) || /\/movies?\//.test(sourceUrl) || /\.(mp4|mkv|avi|mov)(\?|#|$)/.test(sourceUrl) ? "movie" : "live";
    const inferredLanguage = /\b(dub|dublado|dublada)\b/.test(listMeta) ? "dub" : /\b(leg|legendado|legendada)\b/.test(listMeta) ? "leg" : "";
    const contentType = channel.contentType === "live" && looksLikeEpisode ? "series" : (channel.contentType || linkedList?.contentType || inferredType);
    const language = channel.language || inferredLanguage;
    const sources = Array.isArray(channel.sources) && channel.sources.length
      ? channel.sources.map(source => {
          const matchedList = lists.find(item => String(item.id) === String(source.listId || channel.listId) || (source.listName && item.name === source.listName));
          return {...source, listId: source.listId || matchedList?.id || channel.listId || "", listName: source.listName || matchedList?.name || "Fonte"};
        })
      : [{url:channel.url,listId:channel.listId || "",listName:lists.find(item=>String(item.id)===String(channel.listId))?.name || "Fonte"}];
    const listIds = [...new Set([...(channel.listIds || []), channel.listId, ...sources.map(source => source.listId)].filter(Boolean).map(String))];
    return {...channel, contentType, language:language || linkedList?.language || inferredLanguage, listIds, sources};
  });
  // Recupera associações perdidas quando a mesma URL M3U foi adicionada com nomes diferentes.
  lists.forEach(list => {
    if (!/^https?:\/\//i.test(list.source || "")) return;
    lists.filter(other => other.id !== list.id && other.source === list.source).forEach(other => {
      channels.forEach(channel => {
        const source = (channel.sources || []).find(item => item.listId === other.id);
        if (source && !channel.sources.some(item => item.listId === list.id)) {
          channel.sources.push({...source, listId:list.id, listName:list.name});
        }
      });
    });
  });
  save();
  function isAdultChannel(channel) {
    const adultPattern = /adult|adulto|18\+|xxx|er[oó]tic|porn/i;
    // O nome da lista não define conteúdo adulto: só vale a marcação explícita feita na importação
    // ou termos adultos no próprio nome/categoria do canal.
    const linkedIds = new Set(lists.filter(list => list.adult === true).map(list => String(list.id)));
    return adultPattern.test((channel.name || "") + " " + (channel.group || "")) ||
      (channel.sources || []).some(source => linkedIds.has(String(source.listId || ""))) ||
      linkedIds.has(String(channel.listId || ""));
  }
  async function hashAdultPassword(value) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return btoa(String.fromCharCode(...new Uint8Array(digest)));
  }
  async function openAdultSection() {
    const overlay = $("adult-auth-overlay");
    const title = $("adult-auth-title");
    const help = $("adult-auth-help");
    const firstInput = $("adult-auth-password");
    const confirmWrap = $("adult-auth-confirm-wrap");
    const confirmInput = $("adult-auth-confirm");
    const error = $("adult-auth-error");
    const ok = $("adult-auth-confirm-button");
    const cancel = $("adult-auth-cancel-button");
    const creating = !adultPasswordHash;
    title.textContent = creating ? "Criar senha ADULTO" : "Acessar seção ADULTO";
    help.textContent = creating ? "Crie uma senha com pelo menos 4 caracteres." : "Digite sua senha para liberar os canais.";
    confirmWrap.hidden = !creating;
    firstInput.value = "";
    confirmInput.value = "";
    error.textContent = "";
    overlay.hidden = false;
    const accepted = await new Promise(resolve => {
      const finish = value => {
        overlay.hidden = true;
        ok.removeEventListener("click", submit);
        cancel.removeEventListener("click", cancelAction);
        firstInput.removeEventListener("keydown", onEnter);
        confirmInput.removeEventListener("keydown", onEnter);
        resolve(value);
      };
      const cancelAction = () => finish(null);
      const onEnter = event => { if (event.key === "Enter") { event.preventDefault(); submit(); } };
      const submit = async () => {
        const first = firstInput.value;
        if (first.length < 4) { error.textContent = "A senha precisa ter pelo menos 4 caracteres."; firstInput.focus(); return; }
        if (creating && confirmInput.value !== first) { error.textContent = "As senhas não conferem. Digite novamente."; confirmInput.focus(); return; }
        if (!creating && await hashAdultPassword(first) !== adultPasswordHash) { error.textContent = "Senha incorreta. Tente novamente."; firstInput.value = ""; firstInput.focus(); return; }
        if (creating) { adultPasswordHash = await hashAdultPassword(first); save(); }
        finish(true);
      };
      ok.addEventListener("click", submit);
      cancel.addEventListener("click", cancelAction);
      firstInput.addEventListener("keydown", onEnter);
      confirmInput.addEventListener("keydown", onEnter);
      setTimeout(() => firstInput.focus(), 80);
    });
    if (!accepted) return;
    adultUnlocked = true;
    els.search.value = "";
    els.category.value = "";
    els.listFilter.value = "";
    render();
  }
  function channelKey(channel) {
    const clean = value => (value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLocaleLowerCase("pt-BR");
    const type = clean(channel.contentType || "live");
    const language = type === "movie" || type === "series" ? clean(channel.language || "") : "";
    return clean(channel.name) + "|" + clean(channel.group || "Outros") + "|" + type + "|" + language;
  }
  function mergeChannels(parsed) {
    const channelIndex = new Map(channels.map(channel => [channelKey(channel), channel]));
    parsed.forEach(incoming => {
      const key = channelKey(incoming);
      const existing = channelIndex.get(key);
      if (!existing) {
        incoming.listIds = [...new Set([...(incoming.listIds || []), incoming.listId].filter(Boolean).map(String))];
        channels.push(incoming);
        channelIndex.set(key, incoming);
        return;
      }
      if (!existing.contentType && incoming.contentType) existing.contentType = incoming.contentType;
      if (!existing.language && incoming.language) existing.language = incoming.language;
      existing.sources = existing.sources || [{url:existing.url,listId:existing.listId,listName:lists.find(item=>String(item.id)===String(existing.listId))?.name || "Fonte"}];
      existing.listIds = [...new Set([...(existing.listIds || []), existing.listId, incoming.listId, ...(incoming.listIds || [])].filter(Boolean).map(String))];
      (incoming.sources || []).forEach(source => {
        const sourceListId = source.listId == null ? incoming.listId : source.listId;
        const normalizedSource = {...source, listId:sourceListId, listName:source.listName || lists.find(item=>String(item.id)===String(sourceListId))?.name || "Fonte"};
        if (!existing.sources.some(item=>item.url===normalizedSource.url && String(item.listId||"")===String(normalizedSource.listId||""))) existing.sources.push(normalizedSource);
      });
      if (!existing.logo && incoming.logo) existing.logo = incoming.logo;
    });
  }
  function openDialog() {
    els.error.textContent = "";
    els.form.reset();
    delete els.form.dataset.updatingListId;
    els.name.readOnly = false;
    const heading = els.dialog.querySelector(".eyebrow");
    const title = els.dialog.querySelector("h2");
    if (heading) heading.textContent = "NOVA FONTE";
    if (title) title.textContent = "Adicionar lista M3U";
    const submit = els.form.querySelector('button[type="submit"]');
    if (submit) submit.textContent = "Importar lista";
    els.proxy.value = localStorage.getItem("flavio-tv-proxy") || "";
    els.dialog.showModal();
    requestAnimationFrame(() => { if (document.documentElement.classList.contains("flavio-tv-mode")) els.name.focus(); });
  }
  // Importador de catálogo XML do Brazuca Play.
  // Mantém o catálogo separado das listas reproduzíveis: chresolver1 é um identificador
  // interno do Kodi, não uma URL de mídia e não deve ser enviado ao player HTML5.
  const brazucaXmlButton = $("brazuca-xml-import");
  if (brazucaXmlButton) {
    brazucaXmlButton.addEventListener("click", async () => {
      const input = $("brazuca-xml-url");
      const status = $("brazuca-xml-status");
      const rawUrl = (input?.value || "").trim();
      if (!rawUrl) { status.textContent = "Informe o endereço do catálogo XML."; return; }
      let catalogUrl;
      try {
        catalogUrl = new URL(rawUrl);
        if (!/^https?:$/.test(catalogUrl.protocol) || catalogUrl.username || catalogUrl.password ||
            ["localhost", "127.0.0.1", "::1"].includes(catalogUrl.hostname)) throw new Error();
      } catch (_) { status.textContent = "Endereço inválido. Use uma URL HTTP ou HTTPS pública."; return; }
      brazucaXmlButton.disabled = true;
      const originalText = brazucaXmlButton.textContent;
      brazucaXmlButton.textContent = "Analisando catálogo...";
      status.textContent = "Lendo itens, categorias, logotipos e tipos de link...";
      try {
        const body = await fetchText(catalogUrl.href, 30000, "https://yellow-band-f965.flaviolcm1.workers.dev/");
        const doc = new DOMParser().parseFromString(body, "application/xml");
        if (doc.querySelector("parsererror")) throw new Error("O endereço não retornou XML válido.");
        const textOf = (node, selectors) => {
          for (const selector of selectors) {
            const found = node.querySelector(selector);
            if (found?.textContent?.trim()) return found.textContent.trim();
          }
          return "";
        };
        const clean = value => (value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
        const mediaPattern = /\.(?:m3u8?|mpd|mp4|webm|ts)(?:$|[?#])/i;
        const items = [];
        let currentCategory = "Sem categoria";
        const nodes = [...doc.querySelectorAll("item")];
        for (const node of nodes) {
          const title = clean(textOf(node, ["title", "name"])) || "Item sem título";
          const link = clean(textOf(node, ["link", "url", "externallink"]));
          const logo = clean(textOf(node, ["thumbnail", "logo", "tvg-logo"]));
          if (/^here$/i.test(link) || !link) {
            currentCategory = title.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim() || "Sem categoria";
            continue;
          }
          let kind = "não identificado";
          if (/^chresolver\d*=/i.test(link)) kind = "resolvedor Kodi";
          else if (mediaPattern.test(link)) kind = "mídia direta";
          else if (/^https?:\/\//i.test(link)) kind = "link externo";
          items.push({
            id: "brazuca-" + safeId(link + "|" + title),
            name: title.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim() || title,
            category: currentCategory,
            logo,
            source: link,
            sourceType: kind,
            playable: kind === "mídia direta"
          });
        }
        if (!items.length) throw new Error("O XML foi lido, mas não contém itens <item> reconhecíveis.");
        const summary = {
          source: catalogUrl.href,
          importedAt: new Date().toISOString(),
          total: items.length,
          direct: items.filter(item => item.playable).length,
          kodi: items.filter(item => item.sourceType === "resolvedor Kodi").length,
          external: items.filter(item => item.sourceType === "link externo").length,
          items
        };
        localStorage.setItem("flavio-tv-brazuca-catalog", JSON.stringify(summary));
        renderBrazucaCatalog();
        const categoryCount = new Set(items.map(item => item.category)).size;
        status.textContent = "Catálogo analisado: " + items.length + " itens em " + categoryCount +
          " categorias. " + summary.direct + " links diretos compatíveis; " + summary.kodi +
          " identificadores internos do Kodi; " + summary.external +          " links externos. O catálogo foi salvo separadamente; nenhum canal ou lista existente foi alterado.";      } catch (error) {        status.textContent = "Não foi possível analisar o catálogo: " + (error.message || "erro de conexão/CORS");      } finally {
        brazucaXmlButton.disabled = false;
        brazucaXmlButton.textContent = originalText;
      }
    });
  }

  // Navegador local do catálogo Brazuca: exibe metadados sem tentar executar IDs Kodi.
  const brazucaBrowser = $("brazuca-catalog-browser");
  const brazucaGrid = $("brazuca-catalog-grid");
  const brazucaSearch = $("brazuca-catalog-search");
  const brazucaCategory = $("brazuca-catalog-category");
  const brazucaType = $("brazuca-catalog-type");
  let brazucaDetailDialog = null;
  function isBrazucaHttpUrl(value) {
    try { const parsed = new URL(value); return parsed.protocol === "http:" || parsed.protocol === "https:"; }
    catch (_) { return false; }
  }
  function ensureBrazucaDetailDialog() {
    if (brazucaDetailDialog) return brazucaDetailDialog;
    brazucaDetailDialog = document.createElement("dialog");
    brazucaDetailDialog.className = "catalog-detail-dialog";
    brazucaDetailDialog.innerHTML = '<div class="catalog-detail-content"><button type="button" class="button button-outline detail-close">← Fechar detalhes</button><div class="brazuca-detail-body"></div></div>';
    document.body.append(brazucaDetailDialog);
    brazucaDetailDialog.querySelector("button").addEventListener("click", () => brazucaDetailDialog.close());
    return brazucaDetailDialog;
  }
  function openBrazucaDetails(item) {
    const dialog = ensureBrazucaDetailDialog();
    const body = dialog.querySelector(".brazuca-detail-body");
    body.replaceChildren();
    const heading = document.createElement("h2"); heading.textContent = item.name || "Item sem título";
    const category = document.createElement("p"); category.textContent = "Categoria: " + (item.category || "Sem categoria");
    const kind = document.createElement("p"); kind.textContent = "Tipo de fonte: " + (item.sourceType || "não identificado");
    const isExternalWebLink = item.sourceType === "link externo" && isBrazucaHttpUrl(item.source || "");
    const note = document.createElement("p");
    note.className = "catalog-source-notice " + (item.playable || isExternalWebLink ? "is-ready" : "is-unavailable");
    note.textContent = item.playable ? "Fonte de mídia direta identificada. O FLÁVIO TV tentará reproduzir no player interno." :
      isExternalWebLink ? "Este item abre uma página ou serviço externo. A reprodução será feita fora do player do FLÁVIO TV, conforme as opções oferecidas pelo serviço." :
      item.sourceType === "resolvedor Kodi" ? "Este catálogo fornece um identificador interno do Kodi, não um endereço de vídeo. É necessário um complemento Kodi compatível para resolver a fonte." :
      "Não foi identificada uma fonte de mídia direta nem um endereço externo compatível.";
    body.append(heading, category, kind, note);
    if (isBrazucaHttpUrl(item.logo || "")) {
      const image = document.createElement("img"); image.src = item.logo; image.alt = "Logotipo de " + (item.name || "canal"); image.className = "detail-poster"; image.loading = "lazy"; image.decoding = "async"; body.append(image);
    }
    if (isBrazucaHttpUrl(item.source || "")) {
      const copy = document.createElement("button"); copy.type = "button"; copy.className = "button button-outline"; copy.textContent = "Copiar endereço da fonte";
      copy.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(item.source); copy.textContent = "Endereço copiado"; }
        catch (_) { copy.textContent = "Não foi possível copiar neste navegador"; }
      });
      body.append(copy);
    }
    if (item.playable && isBrazucaHttpUrl(item.source || "")) {
      const play = document.createElement("button"); play.type = "button"; play.className = "button button-primary"; play.textContent = "▶ Reproduzir no FLÁVIO TV";
      play.addEventListener("click", () => {
        dialog.close();
        const channel = {id:item.id, name:item.name || "Conteúdo Brazuca", group:item.category || "Brazuca Play", logo:item.logo || "", url:item.source, sources:[{url:item.source,listName:"Brazuca Play"}]};
        setView("live");
        playChannel(channel, 0, false, [], false);
      });
      body.append(play);
    } else if (isExternalWebLink) {
      const external = document.createElement("a");
      external.className = "button button-primary";
      external.textContent = "↗ Abrir serviço externo";
      external.href = item.source;
      external.target = "_blank";
      external.rel = "noopener noreferrer";
      body.append(external);
    }
    dialog.showModal();
  }
  function renderBrazucaCatalog() {
    if (!brazucaBrowser || !brazucaGrid) return;
    let catalog;
    try { catalog = JSON.parse(localStorage.getItem("flavio-tv-brazuca-catalog") || "null"); } catch (_) {}
    if (!catalog?.items?.length) { brazucaBrowser.hidden = true; return; }
    brazucaBrowser.hidden = false;
    const categories = [...new Set(catalog.items.map(item => item.category || "Sem categoria"))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
    const selected = brazucaCategory.value;
    brazucaCategory.replaceChildren(new Option("Todas as categorias",""));
    categories.forEach(category => brazucaCategory.add(new Option(category,category)));
    brazucaCategory.value = categories.includes(selected) ? selected : "";
    const term = (brazucaSearch.value || "").trim().toLocaleLowerCase("pt-BR");
    const type = brazucaType?.value || "";
    const visible = catalog.items.filter(item =>
      (!brazucaCategory.value || item.category === brazucaCategory.value) &&
      (!type || (type === "direct" ? item.playable :
        type === "kodi" ? item.sourceType === "resolvedor Kodi" :
        type === "external" ? item.sourceType === "link externo" :
        type === "other" ? !["mídia direta","resolvedor Kodi","link externo"].includes(item.sourceType) : true)) &&
      (!term || (item.name + " " + item.category + " " + item.sourceType).toLocaleLowerCase("pt-BR").includes(term))
    );
    $("brazuca-catalog-count").textContent = visible.length + " de " + catalog.items.length + " itens";
    brazucaGrid.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement("p"); empty.className = "empty-state"; empty.textContent = "Nenhum canal encontrado."; brazucaGrid.append(empty); return;
    }
    const fragment = document.createDocumentFragment();
    visible.forEach(item => {
      const card = document.createElement("article"); card.className = "brazuca-catalog-card";
      if (item.logo && /^https?:\/\//i.test(item.logo)) {
        const img = document.createElement("img"); img.className = "brazuca-catalog-logo"; img.src = item.logo; img.alt = ""; img.loading = "lazy"; img.decoding = "async"; img.referrerPolicy = "no-referrer";
        img.onerror = () => { img.hidden = true; }; card.append(img);
      } else {
        const logo = document.createElement("div"); logo.className = "brazuca-catalog-logo brazuca-catalog-placeholder"; logo.textContent = "TV"; card.append(logo);
      }
      const info = document.createElement("div"); info.className = "brazuca-catalog-info";
      const name = document.createElement("strong"); name.textContent = item.name; name.title = item.name;
      const category = document.createElement("span"); category.textContent = item.category || "Sem categoria";
      const quality = (item.name.match(/\b(FHD|FULL HD|HD|SD|4K)\b/i) || [])[0];
      const status = document.createElement("small"); status.textContent = item.playable ? "Link direto compatível" : item.sourceType === "resolvedor Kodi" ? "Identificador Kodi · requer fonte compatível" : "Fonte ainda não compatível";
      info.append(name,category,status); if (quality) { const tag=document.createElement("em"); tag.textContent=quality.toUpperCase(); info.append(tag); }
      card.append(info);
      const actions = document.createElement("div"); actions.className = "brazuca-card-actions";
      const details = document.createElement("button"); details.type = "button"; details.className = "button button-outline brazuca-open-channel"; details.textContent = "Ver detalhes";
      details.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); openBrazucaDetails(item); });
      actions.append(details);
      if (item.playable && isBrazucaHttpUrl(item.source || "")) {
        const play = document.createElement("button"); play.type = "button"; play.className = "button button-primary brazuca-open-channel"; play.textContent = "▶ Reproduzir";
        play.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); openBrazucaDetails(item); });
        actions.append(play);
      } else if (item.sourceType === "link externo" && isBrazucaHttpUrl(item.source || "")) {
        const external = document.createElement("button"); external.type = "button"; external.className = "button button-outline brazuca-open-channel"; external.textContent = "↗ Abrir externo";
        external.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); openBrazucaDetails(item); });
        actions.append(external);
      }
      card.append(actions);
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", "Abrir detalhes de " + (item.name || "conteúdo"));
      card.addEventListener("click", event => {
        if (event.target.closest("button")) return;
        openBrazucaDetails(item);
      });
      card.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openBrazucaDetails(item);
        }
      });
      fragment.append(card);
    });
    brazucaGrid.append(fragment);
  }
  brazucaSearch?.addEventListener("input", renderBrazucaCatalog);
  brazucaCategory?.addEventListener("change", renderBrazucaCatalog);
  brazucaType?.addEventListener("change", renderBrazucaCatalog);
  renderBrazucaCatalog();
  const playExtraImportButton = $("play-extra-import");
  if (playExtraImportButton) {
    playExtraImportButton.addEventListener("click", () => {
      openDialog();
      $("list-name").value = "Brazuca Play";
      $("list-format").value = "m3u";
      $("list-destination").value = "tv";
      $("list-url").focus();
      const status = $("play-extra-status");
      if (status) status.textContent = "Informe a URL M3U ou selecione um arquivo autorizado no importador.";
    });
  }
  els.proxy.addEventListener("change",()=>localStorage.setItem("flavio-tv-proxy",els.proxy.value.trim()));
  ["add-list-top","add-list-hero","add-list-bottom"].forEach(id => $(id).addEventListener("click",openDialog));
  $("load-brazil").addEventListener("click", async () => {
    if (lists.some(list => list.id === "default-brazil")) { alert("A lista Brasil já foi adicionada. Você pode removê-la em Minhas listas."); return; }
    const button=$("load-brazil"); button.disabled=true; button.textContent="Carregando...";
    try {
      const text=await fetchText(DEFAULT_LIST);
      const parsed=parseM3U(text,"default-brazil","Brasil (lista pública)");
      if(!parsed.length) throw new Error("A fonte não retornou canais em formato M3U.");
      lists.push({id:"default-brazil",name:"Brasil (lista pública)",source:DEFAULT_LIST,count:parsed.length});
      mergeChannels(parsed); save(); render(); button.textContent="Lista Brasil carregada";
    } catch(error) { alert("Não foi possível carregar a lista Brasil: "+error.message+"\
Você pode tentar importar o arquivo M3U manualmente."); button.disabled=false; button.textContent="Carregar lista Brasil"; }
  });
  ["close-dialog","cancel-dialog"].forEach(id => $(id).addEventListener("click",()=>els.dialog.close()));
  els.form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (els.form.dataset.importing === "true") return;
    els.error.textContent = "";
    const submitButton = els.form.querySelector('button[type="submit"]');
    const originalButtonText = submitButton ? submitButton.textContent : "Importar lista";
    const setProgress = message => { els.error.textContent = message; };
    const file = nativeSelectedFile || els.file.files[0];
    const url = els.url.value.trim();
    const name = els.name.value.trim();
    const proxyUrl = (els.proxy.value || localStorage.getItem("flavio-tv-proxy") || "").trim();
    const destination = $("list-destination").value;
    const adult = destination === "adult";
    const contentType = destination === "movie" || destination === "series" ? destination : "live";
    const updatingListId = els.form.dataset.updatingListId || "";
    const language = contentType === "live" ? "" : $("list-language").value;
    if (!file && !url) { els.error.textContent="Informe uma URL, selecione um arquivo ou cole o conteúdo M3U/TXT."; return; }
    if (updatingListId && !confirm("Substituir somente o conteúdo da lista \"" + name + "\"? As outras listas e seus favoritos serão mantidos.")) return;
    if (!file && proxyUrl) {
      try {
        const workerUrl = new URL(proxyUrl);
        if (workerUrl.protocol !== "https:" || !workerUrl.hostname.endsWith(".workers.dev")) throw new Error();
      } catch (_) {
        els.error.textContent="O endereço do Worker deve ser uma URL HTTPS válida terminada em .workers.dev.";
        return;
      }
    }
    els.form.dataset.importing = "true";
    if (submitButton) { submitButton.disabled = true; submitButton.textContent = "Aguarde..."; }
    try {
      const format = $("list-format").value;
      setProgress(file ? "Lendo arquivo selecionado..." : "Conectando ao endereço do catálogo...");
      if (file && file.size > 250 * 1024 * 1024) throw new Error("Este arquivo ultrapassa 250 MB. Para preservar a estabilidade do navegador, divida-o em partes menores.");
      const id = updatingListId || "list-"+Date.now();
      let parsed;
      if (file && format !== "saimo") {
        setProgress("Importando M3U grande em fluxo, sem carregar o arquivo inteiro na memória...");
        parsed = await window.FlavioLists.parseM3UFileInChunks(file, id, name, (read, total, count) => {
          const percent = total ? Math.min(100, Math.round(read / total * 100)) : 0;
          setProgress("Lendo arquivo M3U: " + percent + "% • " + count.toLocaleString("pt-BR") + " canais identificados...");
        });
      } else {
        const text = file ? await file.text() : await fetchText(url, 30000, proxyUrl);
        setProgress("Lendo catálogo em blocos...");
        parsed = format === "saimo" ? parseSaimoCatalog(text,id,name) : await parseM3UInChunks(text,id,name);
      }
      if (format === "saimo" && !file && /catalogo\.txt(?:[?#]|$)/i.test(url)) {
        const extrasUrl = url.replace(/catalogo\.txt(?=[?#]|$)/i,"canais.txt");
        setProgress("Catálogo recebido. Verificando canais adicionais...");
        try {
          const extrasText = await fetchText(extrasUrl, 12000);
          const extras = parseM3U(extrasText,id,name);
          const normalize = value => (value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+HD$/i,"").trim().toLocaleLowerCase("pt-BR");
          extras.forEach(extra => {
            const match = parsed.find(channel => normalize(channel.name) === normalize(extra.name));
            if (match) { extra.group = match.group; if (!extra.logo) extra.logo = match.logo; }
          });
          parsed = parsed.concat(extras);
        } catch (_) { /* canais.txt é opcional; o catálogo principal continua válido */ }
      }
      if (!parsed.length) throw new Error(format === "saimo"
        ? "O endereço respondeu, mas não encontrei canais no catálogo. Confira se é o catalogo.txt correto."
        : "Não encontrei canais no arquivo. Verifique se é uma lista M3U válida.");
      setProgress("Organizando " + parsed.length + " canais...");
      await new Promise(resolve => setTimeout(resolve, 0));
      parsed = parsed.map(channel => ({...channel, contentType, language}));
      if (updatingListId) {
        const targetList = lists.find(item => String(item.id) === String(updatingListId));
        if (!targetList) throw new Error("A lista selecionada não foi encontrada. Feche e tente novamente.");
        channels = window.FlavioLists.removeListSources(channels, targetList.id);
        parsed = parsed.map(channel => ({...channel, contentType, language}));
        mergeChannels(parsed);
        targetList.name = name;
        targetList.source = file ? file.name : url;
        targetList.count = parsed.length;
        targetList.adult = adult;
        targetList.format = format;
        targetList.contentType = contentType;
        targetList.language = language;
        targetList.updatedAt = new Date().toISOString();
      } else {
        lists.push({id,name,source:file ? file.name : url,count:parsed.length,adult,format,contentType,language});
        mergeChannels(parsed);
      }
      setProgress("Gravando catálogo no armazenamento do aparelho...");
      await save();
      render();
      setProgress("Importação concluída: " + parsed.length + " canais adicionados.");
      els.dialog.close();
    } catch (error) {
      els.error.textContent = error.name === "AbortError"
        ? "O servidor demorou demais para responder. Confira o endereço e tente novamente."
        : (error.message || "Não foi possível importar a lista.");
    } finally {
      delete els.form.dataset.importing;
      delete els.form.dataset.updatingListId;
      $("list-name").readOnly = false;
      $("list-dialog").querySelector(".eyebrow").textContent = "NOVA FONTE";
      $("list-dialog").querySelector("h2").textContent = "Adicionar lista M3U";
      if (submitButton) { submitButton.disabled = false; submitButton.textContent = originalButtonText; }
    }
  });
  async function fetchText(url, timeoutMs = 30000, proxyOverride = "") {
    const proxy = (proxyOverride || els.proxy.value || localStorage.getItem("flavio-tv-proxy") || "").trim();
    if (!proxyOverride) localStorage.setItem("flavio-tv-proxy", proxy);
    const requestUrl = proxy ? proxy.replace(/\/$/,"") + "?url=" + encodeURIComponent(url) : url;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      // GET simples: evita preflight e cabeçalhos Accept que alguns Workers rejeitam (HTTP 415).
      response = await fetch(requestUrl, {method:"GET", signal:controller.signal, cache:"no-store"});
    } catch (error) {
      if (error.name === "AbortError") throw error;
      if (!proxy) throw new Error("O servidor bloqueou a importação pelo navegador (CORS). Configure seu Worker CORS próprio e tente novamente.");
      throw new Error("Não foi possível acessar o Worker. Confira o endereço e se ele está publicado.");
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) {
      let detail = "";
      try { detail = (await response.text()).trim().slice(0, 240); } catch (_) {}
      const safeDetail = detail.replace(/[\r\n]+/g, " ").replace(/https?:\/\/\S+/gi, "[endereço ocultado]");
      throw new Error("Worker respondeu HTTP " + response.status + (safeDetail ? ": " + safeDetail : ". Verifique a resposta do servidor de origem e os redirecionamentos permitidos."));
    }
    return response.text();
  }
  function renderLiveDashboard() {
    const root = $("live-dashboard");
    if (!root) return;
    const makeCard = (channel, label) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "live-dashboard-channel";
      const name = document.createElement("strong"); name.textContent = channel.name || "Canal";
      const meta = document.createElement("span"); meta.textContent = label || categoryNames[channel.group] || channel.group || "TV ao vivo";
      button.append(name, meta);
      button.addEventListener("click", () => playChannel(channel));
      return button;
    };
    const safeChannels = channels.filter(channel => !isAdultChannel(channel));
    const favoriteChannels = safeChannels.filter(channel => favorites.has(channel.id)).slice(0, 4);
    const recentChannels = safeChannels.filter(channel => (playCounts[channel.id] || 0) > 0)
      .sort((a,b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0)).slice(0, 4);
    const selected = safeChannels.find(channel => String(channel.id) === String(currentChannelId));
    const info = $("dashboard-current");
    if (info) {
      info.replaceChildren();
      const title = document.createElement("strong");
      const detail = document.createElement("span");
      if (selected) {
        title.textContent = selected.name;
        detail.textContent = [categoryNames[selected.group] || selected.group || "Categoria não informada", (selected.sources?.length || 1) + " fonte(s)"].join(" • ");
      } else {
        title.textContent = "Nenhum canal selecionado";
        detail.textContent = "Escolha um canal na grade para ver os detalhes aqui.";
      }
      info.append(title, detail);
    }
    const fill = (id, items, label) => {
      const target = $(id); if (!target) return;
      target.replaceChildren();
      if (items.length) items.forEach(channel => target.append(makeCard(channel, label(channel))));
      else { const empty = document.createElement("p"); empty.className = "live-dashboard-empty"; empty.textContent = id === "dashboard-favorites" ? "Seus canais favoritos aparecerão aqui." : "Os canais assistidos aparecerão aqui."; target.append(empty); }
    };
    fill("dashboard-favorites", favoriteChannels, () => "★ Favorito");
    fill("dashboard-recent", recentChannels, channel => (playCounts[channel.id] || 0) + " reprodução(ões)");
  }
  function updatePlayerWelcome(items) {
    if (!els.empty) return;
    const mode = channelMode === "movie" ? "movie" : channelMode === "series" ? "series" : channelMode === "radio" ? "radio" : "live";
    if (mode === "radio") {
      const gallery = document.createElement("div");
      gallery.className = "radio-promo-gallery";
      gallery.setAttribute("aria-label", "Rádios do Brasil e do Mundo");
      const brazil = document.createElement("img");
      brazil.className = "radio-promo-slide radio-promo-brazil";
      brazil.src = "assets/radios-brasil.svg";
      brazil.alt = "Rádios do Brasil — estações AM, FM e Web";
      const world = document.createElement("img");
      world.className = "radio-promo-slide radio-promo-world";
      world.src = "assets/radios-mundo.svg";
      world.alt = "Rádios do Mundo — estações internacionais AM, FM e Web";
      gallery.append(brazil, world);
      els.empty.replaceChildren(gallery);
      els.empty.setAttribute("aria-label", "Rádios do Brasil e do Mundo");
      return;
    }
    if (mode === "live") {
      // Mantém a arte FLÁVIO TV definida no HTML como tela de espera do player.
      // Não substituir por banners externos ao atualizar a tela inicial.
      els.empty.setAttribute("aria-label", "FLÁVIO TV — Canais ao Vivo");
      return;
    }
    const title = mode === "movie" ? "Escolha seu filme" : "Escolha sua série";
    const subtitle = mode === "movie" ? "Seu próximo filme começa aqui" : "Escolha uma série para assistir";
    const heading = document.createElement("strong");
    heading.className = "player-welcome-title";
    heading.textContent = title;
    const caption = document.createElement("p");
    caption.className = "player-welcome-caption";
    caption.textContent = subtitle;
    const grid = document.createElement("div");
    grid.className = "player-welcome-artwork is-library";
    const candidates = (items || []).filter(item => item.posterUrl || item.logo).slice(0, 8);
    candidates.forEach(item => {
      const image = document.createElement("img");
      image.src = item.posterUrl || item.logo;
      image.alt = "";
      image.loading = "lazy"; image.decoding = "async";
      image.onerror = () => image.remove();
      grid.append(image);
    });
    if (!candidates.length) {
      const fallback = document.createElement("div");
      fallback.className = "player-welcome-fallback";
      fallback.textContent = mode === "movie" ? "FILMES" : "SÉRIES";
      grid.append(fallback);
    }
    els.empty.replaceChildren(grid, heading, caption);
    els.empty.setAttribute("aria-label", title);
  }


  async function loadSaimoVOD(kind, force = false) {
    if (!window.FlavioSaimoVOD || saimoVodLoading[kind] || (saimoVodTried[kind] && !force)) return;
    saimoVodTried[kind] = true;
    saimoVodLoading[kind] = true;
    try {
      const items = await Promise.race([
        window.FlavioSaimoVOD.allItems(kind === "series"),
        new Promise((_, reject) => setTimeout(() => reject(new Error("tempo limite")), 15000))
      ]);
      if (kind === "series") saimoSeriesItems = items;
      else saimoMovieItems = items;
    } catch (error) {
      console.warn("Catálogo SAIMO indisponível:", error);
      els.status.textContent = "Não foi possível carregar o catálogo SAIMO.";
      els.message.textContent = error?.message || "Verifique sua conexão.";
    } finally {
      saimoVodLoading[kind] = false;
      render();
      if (activeView === "home") {
        renderHomeLocalCatalog(kind);
        // Reaproveita a identificação de capas já usada no catálogo: associa
        // cada título SAIMO à sua capa antes de atualizar a vitrine inicial.
        enrichSaimoPosters((kind === "movie" ? saimoMovieItems : saimoSeriesItems).slice(0, 18), kind)
          .then(() => { if (activeView === "home") renderHomeLocalCatalog(kind); })
          .catch(error => console.warn("Não foi possível completar as capas da página inicial:", error));
        if (kind === "series" && window.FlavioSaimoVOD) {
          saimoSeriesItems.slice(0, 6).forEach(item => {
            window.FlavioSaimoVOD.seriesItem(item)
              .then(series => series && window.FlavioSaimoVOD.episodes(item.letter, series))
              .catch(() => {});
          });
        }
      }
    }
  }

  function renderVodFeaturedShelf(items, kind) {
    // Sem prateleira de destaques: a lista vem direto abaixo do player.
    $("vod-featured-shelf")?.remove();
    return;
    if (!document.body.classList.contains("library-view-active")) {
      $("vod-featured-shelf")?.remove();
      return;
    }
    const playerWrap = $("player-wrap");
    if (!playerWrap) return;
    let shelf = $("vod-featured-shelf");
    if (!shelf) {
      shelf = document.createElement("section");
      shelf.id = "vod-featured-shelf";
      shelf.className = "vod-featured-shelf";
      shelf.innerHTML = '<div class="vod-featured-heading"><h3></h3><span>Ver todos ↓</span></div><div id="vod-featured-cards" class="vod-featured-cards"></div>';
    }
    playerWrap.insertAdjacentElement("afterend", shelf);
    const heading = shelf.querySelector("h3");
    if (heading) heading.textContent = kind === "series" ? "Séries importadas" : "Filmes importados";
    const target = $("vod-featured-cards");
    if (!target) return;
    target.replaceChildren();
    (items || []).slice(0, 8).forEach(item => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "vod-featured-card";
      card.title = item.title;
      const poster = document.createElement("img");
      poster.alt = "Capa de " + item.title;
      poster.loading = "lazy";
      poster.decoding = "async";
      poster.src = item.posterUrl || "";
      poster.onerror = () => { poster.removeAttribute("src"); poster.classList.add("poster-missing"); };
      const caption = document.createElement("span");
      caption.textContent = item.title + (item.year ? " (" + item.year + ")" : "");
      card.append(poster, caption);
      card.addEventListener("click", () => kind === "series" ? openSaimoSeries(item) : openSaimoMovie(item));
      target.append(card);
    });
    if (!(items || []).length) {
      const empty = document.createElement("p");
      empty.className = "muted small";
      empty.textContent = "As capas dos filmes importados aparecerão aqui.";
      target.append(empty);
    }
  }

  function saimoTitleCard(item, kind) {
    const card = document.createElement("div");
    card.className = "channel-card saimo-vod-card";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "channel-play-button";
    let art;
    if (item.posterUrl) {
      art = document.createElement("img");
      art.className = "channel-logo library-poster";
      art.src = item.posterUrl;
      art.alt = "Capa de " + item.title;
      art.loading = "lazy";
      art.decoding = "async";
      art.onerror = () => {
        const fallback = document.createElement("div");
        fallback.className = "channel-logo channel-placeholder";
        fallback.textContent = kind === "movie" ? "🎬" : "▣";
        art.replaceWith(fallback);
      };
    } else {
      art = document.createElement("div");
      art.className = "channel-logo channel-placeholder";
      art.textContent = kind === "movie" ? "🎬" : "▣";
    }
    card.dataset.saimoTitle = item.title;
    card.dataset.saimoKind = kind;
    const info = document.createElement("div");
    info.className = "channel-info";
    const title = document.createElement("div");
    title.className = "channel-name";
    title.textContent = item.title + (item.year ? " (" + item.year + ")" : "");
    const meta = document.createElement("div");
    meta.className = "channel-meta";
    meta.textContent = kind === "movie" ? "Filme • SAIMO" : "Série • SAIMO";
    info.append(title, meta);
    button.append(art, info);
    button.addEventListener("click", () => kind === "movie" ? openSaimoMovie(item) : openSaimoSeries(item));
    const actions=document.createElement("div");actions.className="channel-card-actions";actions.append(makeMyListContentButton(saimoContentKey(kind,item),item.title));
    card.append(button,actions);
    return card;
  }

  // Capas: TMDB quando há chave/token salvo; sem chave, fontes públicas
  // sem cadastro (Cinemeta, TVMaze para séries e iTunes para filmes).
  const posterAttempted = new Set();
  const normalizePosterTitle = value => String(value || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  async function fetchPosterForTitle(title, kind, year, key) {
    const cleanTitle = posterSearchName(title) || title;
    const wanted = normalizePosterTitle(cleanTitle);
    const rawYear = String(year || "").match(/(?:19|20)\d{2}/)?.[0] || "";
    // Anos futuros absurdos do catálogo (2099, 2050...) não servem para casar capa.
    const wantedYear = rawYear && Number(rawYear) <= new Date().getFullYear() + 1 ? rawYear : "";
    const pick = (results, getName, getYear, getPoster) => {
      const withPoster = (results || []).filter(item => getPoster(item));
      return withPoster.find(item => normalizePosterTitle(getName(item)) === wanted &&
          (!wantedYear || String(getYear(item) || "").includes(wantedYear))) ||
        withPoster.find(item => normalizePosterTitle(getName(item)) === wanted) ||
        withPoster[0] || null;
    };
    if (key) {
      try {
        const isToken = key.split(".").length === 3;
        const endpoint = "https://api.themoviedb.org/3/search/" + (kind === "movie" ? "movie" : "tv") +
          "?language=pt-BR&include_adult=false&query=" + encodeURIComponent(cleanTitle) +
          (isToken ? "" : "&api_key=" + encodeURIComponent(key));
        const response = await fetch(endpoint, isToken
          ? { headers: { Authorization: "Bearer " + key, accept: "application/json" } }
          : { headers: { accept: "application/json" } });
        if (response.ok) {
          const data = await response.json();
          const match = pick(data.results, item => item.title || item.name,
            item => item.release_date || item.first_air_date, item => item.poster_path);
          if (match) return tmdbImage(match.poster_path);
        }
      } catch (error) { console.warn("Falha ao buscar capa no TMDB:", title, error); }
    }
    // Fontes públicas em paralelo: a capa aparece sem esperar uma por uma.
    const fromCinemeta = (async () => {
      try {
        const endpoint = "https://v3-cinemeta.strem.io/catalog/" + kind + "/top/search=" +
          encodeURIComponent(cleanTitle) + ".json";
        const response = await fetch(endpoint);
        if (!response.ok) return "";
        const data = await response.json();
        const match = pick(data.metas, item => item.name, item => item.releaseInfo, item => item.poster);
        return match?.poster || "";
      } catch (error) { console.warn("Falha ao buscar capa no Cinemeta:", title, error); return ""; }
    })();
    const fromItunes = (async () => {
      try {
        // Títulos vêm em português: a loja BR da Apple acerta onde as
        // fontes em inglês falham.
        const params = kind === "series"
          ? "&country=BR&media=tvShow&entity=tvSeason&attribute=showTerm&limit=5"
          : "&country=BR&media=movie&entity=movie&limit=5";
        const response = await fetch("https://itunes.apple.com/search?term=" +
          encodeURIComponent(cleanTitle) + params);
        if (!response.ok) return "";
        const data = await response.json();
        const match = kind === "series"
          ? pick(data.results, item => item.artistName || item.collectionName,
              item => item.releaseDate, item => item.artworkUrl100)
          : pick(data.results, item => item.trackName, item => item.releaseDate, item => item.artworkUrl100);
        return match ? match.artworkUrl100.replace(/100x100bb\.jpg$/, "600x900bb.jpg") : "";
      } catch (error) { console.warn("Falha ao buscar capa no iTunes:", title, error); return ""; }
    })();
    const fromTvmaze = kind !== "series" ? Promise.resolve("") : (async () => {
      try {
        const response = await fetch("https://api.tvmaze.com/search/shows?q=" + encodeURIComponent(cleanTitle));
        if (!response.ok) return "";
        const data = await response.json();
        const match = pick(data.map(entry => entry.show), show => show?.name,
          show => show?.premiered, show => show?.image?.original || show?.image?.medium);
        return match ? (match.image.original || match.image.medium) : "";
      } catch (error) { console.warn("Falha ao buscar capa no TVMaze:", title, error); return ""; }
    })();
    const [cinemetaPoster, itunesPoster, tvmazePoster] =
      await Promise.all([fromCinemeta, fromItunes, fromTvmaze]);
    const publicPoster = cinemetaPoster || itunesPoster || tvmazePoster;
    if (publicPoster) return publicPoster;
    for (const lang of ["pt", "en"]) {
      try {
        // Título exato primeiro: o título em português costuma redirecionar
        // para o artigo com o título original (ex.: Round 6 -> Squid Game).
        const exact = await fetch("https://" + lang + ".wikipedia.org/w/api.php?action=query" +
          "&titles=" + encodeURIComponent(cleanTitle) +
          "&redirects=1&prop=pageimages&piprop=original|thumbnail&pithumbsize=600&format=json&origin=*");
        if (exact.ok) {
          const exactData = await exact.json();
          const exactPage = Object.values(exactData.query?.pages || {})
            .find(page => page.original?.source || page.thumbnail?.source);
          if (exactPage) return exactPage.original?.source || exactPage.thumbnail.source;
        }
        const endpoint = "https://" + lang + ".wikipedia.org/w/api.php?action=query&generator=search" +
          "&gsrsearch=" + encodeURIComponent(cleanTitle + (kind === "series" ? " série" : " filme")) +
          "&gsrnamespace=0&gsrlimit=5&prop=pageimages&piprop=original|thumbnail&pithumbsize=600" +
          "&format=json&origin=*";
        const response = await fetch(endpoint);
        if (!response.ok) continue;
        const data = await response.json();
        const pages = Object.values(data.query?.pages || {})
          .sort((a, b) => (a.index || 99) - (b.index || 99));
        const match = pick(pages,
          page => String(page.title || "").replace(/\s*\([^)]*\)\s*$/, ""),
          () => "", page => page.original?.source || page.thumbnail?.source);
        const matchName = normalizePosterTitle(String(match?.title || "").replace(/\s*\([^)]*\)\s*$/, ""));
        if (match && (matchName === wanted || matchName.startsWith(wanted) || wanted.startsWith(matchName))) {
          return match.original?.source || match.thumbnail.source;
        }
      } catch (error) { console.warn("Falha ao buscar capa na Wikipédia:", title, error); }
    }
    return "";
  }

  async function enrichSaimoPosters(items, kind) {
    if (!items?.length || (kind !== "movie" && kind !== "series")) return;
    const key = (tmdbKey?.value || localStorage.getItem("flavio-tv-tmdb-key") || "").trim();
    const prioritized = [...new Set([...items.slice(0, 8), ...items])];
    const candidates = prioritized.filter(item => !item.posterUrl &&
      !posterAttempted.has(kind + "|" + item.title.toLocaleLowerCase("pt-BR"))).slice(0, 80);
    let cursor = 0;
    // Quatro consultas simultâneas aceleram a primeira carga sem disparar dezenas de pedidos de uma vez.
    await Promise.all(Array.from({length:4}, async () => {
      while (cursor < candidates.length) {
        const item = candidates[cursor++];
        const cacheKey = "saimo-v2|" + kind + "|" + item.title.toLocaleLowerCase("pt-BR");
        let poster = libraryPosterCache[cacheKey] || "";
        if (!poster) {
          posterAttempted.add(kind + "|" + item.title.toLocaleLowerCase("pt-BR"));
          poster = await fetchPosterForTitle(item.title, kind, item.year, key);
          if (poster) {
            libraryPosterCache[cacheKey] = poster;
            try { localStorage.setItem("flavio-tv-library-poster-cache", JSON.stringify(libraryPosterCache)); } catch (_) {}
          } else {
            delete libraryPosterCache[cacheKey];
          }
        }
        if (!poster) continue;
        item.posterUrl = poster;
        const featuredPoster = [...document.querySelectorAll("#vod-featured-cards .vod-featured-card")].find(node => node.title === item.title)?.querySelector("img");
        if (featuredPoster) {
          featuredPoster.classList.remove("poster-missing");
          featuredPoster.onerror = () => featuredPoster.classList.add("poster-missing");
          featuredPoster.src = poster;
        }
        const card = [...document.querySelectorAll("#channels .saimo-vod-card, #vod-featured-cards .saimo-vod-card")].find(node =>
          node.dataset.saimoTitle === item.title && node.dataset.saimoKind === kind);
        const oldArt = card?.querySelector(".channel-logo");
        if (oldArt) {
          const image = document.createElement("img");
          image.className = "channel-logo library-poster";
          image.alt = "Capa de " + item.title;
          image.loading = "lazy";
          image.decoding = "async";
          image.dataset.retryCount = "0";
          image.onerror = () => {
            const retries = Number(image.dataset.retryCount || 0);
            if (retries < 1) {
              image.dataset.retryCount = String(retries + 1);
              setTimeout(() => { image.src = poster + (poster.includes("?") ? "&" : "?") + "retry=" + Date.now(); }, 700);
            } else image.replaceWith(oldArt);
          };
          image.src = poster;
          oldArt.replaceWith(image);
        }
      }
    }));
  }
  function focusMainPlayer() {
    // Executa depois que a aba e o player terminarem de mudar de posição.
    const move = () => {
      const target = $("player-wrap");
      if (!target || $("live-view")?.hidden) return;
      const rect = target.getBoundingClientRect();
      const top = Math.max(0, window.scrollY + rect.top - 14);
      window.scrollTo({ top, behavior: "smooth" });
      // Se a página estiver dentro de um painel rolável, move também esse painel.
      let parent = target.parentElement;
      while (parent && parent !== document.body) {
        const style = getComputedStyle(parent);
        if (/(auto|scroll)/.test(style.overflowY) && parent.scrollHeight > parent.clientHeight + 4) {
          const parentRect = parent.getBoundingClientRect();
          const childRect = target.getBoundingClientRect();
          parent.scrollTo({ top: parent.scrollTop + childRect.top - parentRect.top - 12, behavior: "smooth" });
        }
        parent = parent.parentElement;
      }
    };
    requestAnimationFrame(() => requestAnimationFrame(move));
    setTimeout(move, 350);
  }

  async function openSaimoMovie(item) {
    const dialog = $("catalog-detail-dialog"), body = $("catalog-detail-body");
    if (!dialog || !body) return;
    body.replaceChildren();
    const heading = document.createElement("h2");
    heading.textContent = item.title + (item.year ? " (" + item.year + ")" : "");
    const status = document.createElement("p");
    status.className = "detail-muted";
    status.textContent = "Carregando fontes do filme...";
    body.append(heading, blocoSinopse(item, "movie"), status);
    dialog.showModal();
    try {
      const movie = await window.FlavioSaimoVOD.movie(item);
      if (!movie) throw new Error("Nenhuma fonte encontrada para este filme.");
      const versions = Object.entries(movie.versions || {}).filter(([, urls]) => Array.isArray(urls) && urls.length);
      if (!versions.length) throw new Error("Nenhuma fonte disponível para este filme.");
      // Prioriza a versão dublada; se não existir, utiliza a primeira versão disponível.
      const selected = versions.find(([version]) => /dub|dublado|portugu[eê]s|pt[- ]?br/i.test(version)) || versions[0];
      const [version, urls] = selected;
      const channel = {
        id: "saimo-movie-" + item.letter + "-" + item.title + "-" + version,
        name: item.title,
        group: "Filmes",
        contentType: "movie",
        language: /leg/i.test(version) ? "leg" : "dub",
        sources: urls.map(url => ({ url, sourceName: "SAIMO " + version }))
      };
      status.textContent = "Versão " + (/leg/i.test(version) ? "legendada" : "dublada") + " pronta.";
      const play = document.createElement("button");
      play.type = "button";
      play.className = "button button-primary";
      play.textContent = "▶ Assistir filme";
      play.addEventListener("click", () => {
        setView("library-movies");
        dialog.close();
        playChannel(channel);
        focusMainPlayer();
      });
      body.append(play);
    } catch (error) {
      status.textContent = error.message || "Falha ao carregar o filme.";
    }
  }

  async function openSaimoSeries(item) {
    const dialog = $("catalog-detail-dialog"), body = $("catalog-detail-body");
    if (!dialog || !body) return;
    body.replaceChildren();
    const heading = document.createElement("h2");
    heading.textContent = item.title + (item.year ? " (" + item.year + ")" : "");
    const status = document.createElement("p");
    status.className = "detail-muted";
    status.textContent = "Carregando episódios...";
    body.append(heading, blocoSinopse(item, "series"), status);
    if (dialog.open) dialog.close();
    dialog.showModal();
    loadSaimoVOD("series", true);
    try {
      const comLimite = promise => Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error("Demorou demais para carregar os episódios. Toque de novo para tentar.")), 15000))
      ]);
      const series = await comLimite(window.FlavioSaimoVOD.seriesItem(item));
      if (!series) throw new Error("Dados da série não encontrados.");
      const episodes = await comLimite(window.FlavioSaimoVOD.episodes(item.letter, series));
      if (!episodes.length) throw new Error("Nenhum episódio encontrado para esta série.");
      body.replaceChildren(heading, blocoSinopse(item, "series"));
      const seasons = [...new Set(episodes.map(ep => ep.season))].sort((a,b)=>a-b);
      const select = document.createElement("select");
      select.setAttribute("aria-label", "Escolher temporada");
      seasons.forEach(n => select.add(new Option(n ? "Temporada " + n : "Especiais", String(n))));
      const list = document.createElement("div");
      list.className = "episode-list";
      const draw = () => {
        list.replaceChildren();
        episodes.filter(ep => ep.season === Number(select.value)).forEach(ep => {
          const row = document.createElement("article");
          row.className = "episode-row";
          const label = document.createElement("strong");
          label.textContent = "T" + String(ep.season).padStart(2,"0") + "E" + String(ep.episode).padStart(2,"0") + " • " + ep.version;
          const play = document.createElement("button");
          play.type = "button";
          play.className = "button button-primary";
          play.textContent = "▶ Assistir";
          play.addEventListener("click", () => {
            dialog.close();
            const channel = {
              id: "saimo-series-" + item.letter + "-" + item.title + "-" + ep.season + "-" + ep.episode + "-" + ep.version,
              name: item.title + " - T" + String(ep.season).padStart(2,"0") + "E" + String(ep.episode).padStart(2,"0"),
              group: "Séries",
              contentType: "series",
              language: /leg/i.test(ep.version) ? "leg" : "dub",
              sources: ep.urls.map(url => ({ url, sourceName: "SAIMO " + ep.version }))
            };
            setView("library-series");
            playChannel(channel);
            focusMainPlayer();
          });
          row.append(label, play);
          list.append(row);
        });
      };
      if (seasons.length) { body.append(select, list); select.addEventListener("change", draw); draw(); }
      else status.textContent = "Nenhum episódio encontrado.";
    } catch (error) {
      status.textContent = error.message || "Falha ao carregar episódios.";
    }
  }


  function renderCatalogPromoBanners(items, mode) {
    const host = $("catalog-promo-banners");
    if (!host) return;
    // Sem "Destaques de filmes/séries": a lista vem direto abaixo do player.
    host.replaceChildren();
    host.hidden = true;
    return;
    host.replaceChildren();
    const enabled = mode === "movie" || mode === "series";
    host.hidden = !enabled;
    if (!enabled) return;
    const title = document.createElement("h2");
    title.className = "catalog-promo-title";
    title.textContent = mode === "movie" ? "Destaques de filmes" : "Destaques de séries";
    const grid = document.createElement("div");
    grid.className = "catalog-promo-grid";
    const seen = new Set();
    const candidates = [];
    const validArt = value => typeof value === "string" && /^https?:\/\//i.test(value.trim());
    for (const item of (items || [])) {
      const name = item.title || item.name || item.nome || "";
      const key = mode === "movie" ? normalizeHomeMovieKey(name) : normalizeHomeTitle(name);
      if (key && seen.has(key)) continue;
      const cached = libraryPosterCache[(mode === "movie" ? "movie|" : "series|") + posterSearchName(name).toLocaleLowerCase("pt-BR")]
        || libraryPosterCache["saimo-v2|" + mode + "|" + String(name).toLocaleLowerCase("pt-BR")] || "";
      // Prioriza pôsteres de filme/série; logo de canal fica como último recurso.
      const poster = [item.posterUrl, item.capa, item.image, item.poster, cached].find(validArt) || "";
      const logo = validArt(item.logo) ? item.logo : "";
      const art = poster || logo;
      if (!art) continue;
      if (key) seen.add(key);
      candidates.push({art, name, content:item, hasPoster:Boolean(poster)});
    }
    candidates.sort((a,b) => Number(b.hasPoster) - Number(a.hasPoster));
    const selected = candidates.slice(0, 6);
    if (!selected.length) {
      const empty = document.createElement("p");
      empty.className = "catalog-promo-empty";
      empty.textContent = mode === "movie" ? "Nenhum filme com capa disponível nesta lista." : "Nenhuma série com capa disponível nesta lista.";
      host.append(title, empty);
      return;
    }
    selected.forEach(item => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "catalog-promo-card";
      card.setAttribute("aria-label", (mode === "movie" ? "Abrir filme " : "Abrir série ") + (item.name || "selecionado"));
      card.title = "Abrir " + (item.name || (mode === "movie" ? "filme" : "série"));
      card.addEventListener("click", () => {
        if (mode === "movie") {
          if (item.content.letter) openSaimoMovie(item.content);
          else openImportedMoviePreview(item.content);
        } else {
          if (item.content.letter) openSaimoSeries(item.content);
          else openImportedSeriesDetails(item.content);
        }
      });
      const image = document.createElement("img");
      image.src = item.art;
      image.alt = item.name ? "Capa de " + item.name : "";
      image.loading = "lazy";
      image.decoding = "async";
      image.onerror = () => card.remove();
      card.append(image);
      if (item.name) {
        const caption = document.createElement("span");
        caption.textContent = item.name;
        card.append(caption);
      }
      grid.append(card);
    });
    host.append(title, grid);
  }
  let channelRenderToken = 0;
  const catalogoPronto = {};
  function applyHomePostersToLibrary(items, type) {
    if (type !== "movie" && type !== "series" || !Array.isArray(items) || !items.length) return;
    const byTitle = new Map();
    try {
      const saved = JSON.parse(localStorage.getItem("flavio-tv-home-" + type) || "[]");
      (Array.isArray(saved) ? saved : []).forEach(item => {
        const poster = item?.posterUrl || item?.capa || item?.logo || item?.image || "";
        const title = item?.title || item?.name || item?.nome || "";
        if (!/^https?:\/\//i.test(poster) || !title) return;
        const key = normalizeHomeTitle(title);
        if (key && !byTitle.has(key)) byTitle.set(key, poster);
      });
    } catch (_) {}
    for (const channel of items) {
      if (channel.posterUrl) continue;
      let title = channel.name || channel.title || "";
      if (type === "series") {
        const parsed = parseImportedEpisode(channel);
        if (parsed?.seriesName) title = parsed.seriesName;
      }
      const normalized = normalizeHomeTitle(title);
      const homePoster = normalized ? byTitle.get(normalized) : "";
      if (homePoster) {
        channel.posterUrl = homePoster;
        continue;
      }
      // Também reaproveita resultados TMDB já armazenados para o catálogo.
      const searchName = posterSearchName(title).toLocaleLowerCase("pt-BR");
      const cachedPoster = searchName ? libraryPosterCache[type + "|" + searchName] : "";
      if (cachedPoster && /^https?:\/\//i.test(cachedPoster)) channel.posterUrl = cachedPoster;
    }
  }

  function render(options = {}) {
    const term = els.search.value.trim().toLocaleLowerCase("pt-BR");
    const category = els.category.value;
    const selectedListIds = [...els.listFilter.selectedOptions].map(option => String(option.value)).filter(Boolean)
      .filter(id => id !== "__saimo__" || channelMode === "movie" || channelMode === "series");
    const saimoSelected = selectedListIds.includes("__saimo__");
    const selectedM3UIds = selectedListIds.filter(id => id !== "__saimo__");
    const selectedLists = lists.filter(list => selectedM3UIds.includes(String(list.id)));

    const belongsToActiveLists = channel => {
      const linkedIds = [...new Set([
        ...(channel.listIds || []), channel.listId,
        ...(channel.sources || []).map(source => source.listId)
      ].filter(Boolean).map(String))];
      return !linkedIds.length || linkedIds.some(id => activeListIds.has(id));
    };
    const belongsToSelectedList = channel => {
      // Sem seleção explícita, mostra todas as listas.
      if (!selectedListIds.length) return true;
      if (!selectedM3UIds.length) return false;
      const linkedIds = [...new Set([...(channel.listIds || []), channel.listId, ...(channel.sources || []).map(source => source.listId)].filter(Boolean).map(String))];
      // Com uma ou mais listas selecionadas, só exibe itens comprovadamente ligados a elas.
      // Não deixa canais sem identificação de origem reaparecerem no resultado.
      if (linkedIds.some(id => selectedM3UIds.includes(id))) return true;
      return (channel.sources || []).some(source => selectedLists.some(list => source.listName && source.listName === list.name));
    };
    const radioPattern = /radio|rádio|\bfm\b|\bam\b/i;
    const eventPattern = /evento|eventos|esporte|esportes|sport|sports|\bppv\b|pay.?per.?view|futebol/i;
    const languageFilter = $("language-filter")?.value || "";
    let visible = channels.filter(c => {
      if (adultUnlocked ? !isAdultChannel(c) : isAdultChannel(c)) return false;
      const searchable = (c.name || "") + " " + (c.group || "");
      const isLive = !c.contentType || c.contentType === "live";
      const typeMatch = channelMode === "movie" ? c.contentType === "movie"
        : channelMode === "series" ? c.contentType === "series"
        : channelMode === "live" || channelMode === "radio" || channelMode === "events" ? isLive : true;
      const modeMatch = channelMode === "radio" ? radioPattern.test(searchable)
        : channelMode === "events" ? eventPattern.test(searchable) : true;
      return typeMatch && modeMatch && (!languageFilter || c.language === languageFilter) &&
        (!term || c.name.toLocaleLowerCase("pt-BR").includes(term)) &&
        (!favoriteOnly || favorites.has(c.id)) && (!category || c.group === category) &&
        (channelMode !== "my-list" || myListChannelIds.has(String(c.id))) &&
        belongsToActiveLists(c) && belongsToSelectedList(c);
    });
    const byName = (a,b) => (a.name || a.title || "").localeCompare(b.name || b.title || "", "pt-BR", {sensitivity:"base"});
    const catalogYear = item => {
      const readYear = value => {
        const match = String(value ?? "").match(/(?:^|\D)((?:19|20)\d{2})(?:\D|$)/);
        const year = match ? Number(match[1]) : 0;
        // Títulos com ano futuro absurdo (2099, 2050) vão para o fim da
        // ordenação "mais recentes", não para o topo sem capa.
        return year > new Date().getFullYear() + 1 ? 0 : year;
      };
      const direct = readYear(item.releaseYear ?? item.year ?? item.releaseDate ?? item.firstAirDate ?? item.release_date);
      if (direct) return direct;
      const episodeYears = (item.episodes || []).map(episode =>
        readYear(episode.channel?.releaseYear ?? episode.channel?.year ?? episode.channel?.releaseDate ?? episode.channel?.name)
      );
      return Math.max(0, ...episodeYears, readYear(item.name || item.title));
    };
    const newestFirst = (a,b) => catalogYear(b) - catalogYear(a) || byName(a,b);
    if (catalogSort === "newest" && (channelMode === "movie" || channelMode === "series")) {
      visible.sort(newestFirst);
    } else if (catalogSort === "az") visible.sort(byName);
    else if (catalogSort === "za") visible.sort((a,b)=>byName(b,a));
    else if (catalogSort === "favorites") visible.sort((a,b)=>Number(favorites.has(b.id))-Number(favorites.has(a.id)) || byName(a,b));
    else if (catalogSort === "category") visible.sort((a,b)=>(a.group||"").localeCompare(b.group||"", "pt-BR") || byName(a,b));
    else if (catalogSort === "popular") visible.sort((a,b)=>(playCounts[b.id]||0)-(playCounts[a.id]||0) || byName(a,b));
    else if (catalogSort === "custom") {
      const positions = new Map(channelOrder.map((id,index)=>[String(id),index]));
      visible.sort((a,b)=>(positions.get(String(a.id)) ?? Number.MAX_SAFE_INTEGER)-(positions.get(String(b.id)) ?? Number.MAX_SAFE_INTEGER) || byName(a,b));
    }
    // Prioriza emissoras de TV aberta conhecidas no topo do Ao Vivo.
    // Só reorganiza canais existentes na lista selecionada; não cria URLs nem canais.
    if (channelMode === "live") {
      const openTvPriority = [
        /^(?:tv\s*)?globo(?:\s+(?:s[aã]o\s+paulo|rio|sp|rj|minas|mg|bras[ií]lia|df|nordeste|bahia|recife|sul|paran[aá]|norte))?$/,
        /^(?:tv\s*)?sbt(?:\s+.+)?$/,
        /^(?:record(?:\s+tv)?|tv\s+record)(?:\s+.+)?$/,
        /^(?:band|tv\s+band|bandeirantes)(?:\s+.+)?$/,
        /^(?:rede\s*tv!?|redetv!?)(?:\s+.+)?$/,
        /^(?:tv\s+brasil|brasil\s+tv)$/,
        /^(?:tv\s+cultura|cultura)$/,
        /^(?:tv\s+gazeta|gazeta)$/,
        /^(?:tv\s+aparecida|aparecida)$/,
        /^(?:can[cç][aã]o\s+nova|tv\s+can[cç][aã]o\s+nova)$/
      ];
      const priorityOf = channel => {
        const name = String(channel.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
        const index = openTvPriority.findIndex(pattern => pattern.test(name));
        return index < 0 ? openTvPriority.length : index;
      };
      // Ativos primeiro; depois não verificados; por último somente 404/410.
      // Dentro de cada grupo, mantém as emissoras principais no topo.
      visible = visible.map((channel, index) => ({
        channel, index, priority:priorityOf(channel),
        availability:channel.availability === "active" ? 0 : channel.availability === "inactive" ? 2 : 1
      }))
        .sort((a,b) => a.availability - b.availability || a.priority - b.priority || a.index - b.index)
        .map(item => item.channel);
    }
    // Reaproveita as capas já exibidas na página inicial antes de montar as abas.
    // Não faz novas consultas nem altera a origem dos itens/listas.
    applyHomePostersToLibrary(visible, channelMode);
    navigationChannels = visible;
    const showSaimo = channelMode === "my-list" || !selectedListIds.length || saimoSelected;
    const remoteItems = !showSaimo ? [] : channelMode === "movie" ? saimoMovieItems.filter(item => !term || item.title.toLocaleLowerCase("pt-BR").includes(term)) : channelMode === "series" ? saimoSeriesItems.filter(item => !term || item.title.toLocaleLowerCase("pt-BR").includes(term)) : [];
    const chaveCatalogo = channelMode + ":" + channels.length + ":" + saimoSeriesItems.length + ":" + saimoMovieItems.length;
    let displayItems;
    if (channelMode === "my-list") {
      const eligibleSeriesChannels = channels.filter(c => c.contentType === "series" && belongsToActiveLists(c) && !(adultUnlocked ? !isAdultChannel(c) : isAdultChannel(c)));
      const importedSeries = buildImportedSeriesGroups(eligibleSeriesChannels).filter(series => myListContentKeys.has(importedSeriesKey(series)));
      const selectedSaimoMovies = saimoMovieItems.filter(item => myListContentKeys.has(saimoContentKey("movie",item)));
      const selectedSaimoSeries = saimoSeriesItems.filter(item => myListContentKeys.has(saimoContentKey("series",item)));
      displayItems = [...visible, ...importedSeries.map(item => ({myListType:"imported-series",item})), ...selectedSaimoMovies.map(item => ({myListType:"saimo-movie",item})), ...selectedSaimoSeries.map(item => ({myListType:"saimo-series",item}))];
    } else if (!term && !category && catalogoPronto[chaveCatalogo]) {
      displayItems = catalogoPronto[chaveCatalogo];
    } else {
      const seriesGroups=channelMode==="series"?buildImportedSeriesGroups(visible):[];
      displayItems=channelMode==="series"?[...seriesGroups,...remoteItems]:channelMode==="movie"?[...visible,...remoteItems]:visible;
      if (!term && !category && (channelMode === "series" || channelMode === "movie")) catalogoPronto[chaveCatalogo] = displayItems;
    }
    // Ordena em conjunto os catálogos importados e SAIMO; itens sem ano ficam no final.
    if (catalogSort === "newest" && (channelMode === "movie" || channelMode === "series")) displayItems.sort(newestFirst);
    els.count.textContent=channelMode==="my-list"?displayItems.length+" itens":channelMode==="series"?displayItems.length+" séries":channelMode==="movie"?displayItems.length+" filmes":visible.length+" canais";
    const sectionTitle=$("channel-section-title");
    if(sectionTitle)sectionTitle.textContent=channelMode==="my-list"?"Minha Lista":channelMode==="radio"?"Estações de rádio":channelMode==="events"?"Eventos e esportes":channelMode==="movie"?"Filmes":channelMode==="series"?"Séries":favoriteOnly?"Meus Favoritos":"Canais";
    const renderToken = ++channelRenderToken;
    els.channels.replaceChildren();updatePlayerWelcome(visible);renderCatalogPromoBanners(displayItems, channelMode);
    if(!displayItems.length){const empty=document.createElement("div");empty.className="empty-state";empty.textContent=channelMode==="my-list"?"Sua Minha Lista está vazia. Adicione canais, filmes ou séries pelos cartões das respectivas abas.":channels.length?(channelMode==="series"?"Nenhuma série com episódios T01E01 foi encontrada nesta lista.":"Nenhum canal corresponde aos filtros."):"Adicione uma lista M3U para carregar seus canais.";els.channels.append(empty);}
    else {
      // Modo automático: adapta o tamanho dos lotes aos recursos informados pelo navegador.
      // Valores ausentes não impedem o funcionamento; nesse caso usa um lote equilibrado.
      const deviceMemory = Number(navigator.deviceMemory || 0);
      const processorCores = Number(navigator.hardwareConcurrency || 0);
      const isLowPowerDevice = (deviceMemory > 0 && deviceMemory <= 4) ||
        (processorCores > 0 && processorCores <= 4);
      const isHighPowerDevice = deviceMemory >= 8 && processorCores >= 8;
      const batchSize = isLowPowerDevice ? 15 : isHighPowerDevice ? 40 : 25;
      let renderIndex = 0;
      let batchObserver = null;
      const loadMoreButton = document.createElement("button");
      loadMoreButton.type = "button";
      loadMoreButton.className = "channel-load-more";
      loadMoreButton.textContent = "Carregar mais";
      loadMoreButton.setAttribute("aria-label", "Carregar mais conteúdos");
      const appendBatch = () => {
        if (renderToken !== channelRenderToken || renderIndex >= displayItems.length) return;
        if (batchObserver) batchObserver.disconnect();
        const fragment = document.createDocumentFragment();
        const endIndex = Math.min(renderIndex + batchSize, displayItems.length);
        for (; renderIndex < endIndex; renderIndex++) {
          const item = displayItems[renderIndex];
          if (item.myListType === "imported-series") fragment.append(importedSeriesCard(item.item));
          else if (item.myListType === "saimo-movie") fragment.append(saimoTitleCard(item.item,"movie"));
          else if (item.myListType === "saimo-series") fragment.append(saimoTitleCard(item.item,"series"));
          else if (channelMode === "series") fragment.append(item.letter ? saimoTitleCard(item, "series") : importedSeriesCard(item));
          else fragment.append(item.letter ? saimoTitleCard(item, "movie") : channelCard(item));
        }
        if (renderIndex < displayItems.length) {
          loadMoreButton.textContent = "Carregar mais (" + (displayItems.length - renderIndex) + ")";
          if (!loadMoreButton.isConnected) els.channels.append(fragment, loadMoreButton);
          else els.channels.insertBefore(fragment, loadMoreButton);
          if ("IntersectionObserver" in window) {
            batchObserver = new IntersectionObserver(entries => {
              if (entries.some(entry => entry.isIntersecting)) appendBatch();
            }, { root: null, rootMargin: "180px 0px" });
            batchObserver.observe(loadMoreButton);
          }
        } else {
          if (loadMoreButton.isConnected) loadMoreButton.remove();
          els.channels.append(fragment);
        }
      };
      loadMoreButton.addEventListener("click", appendBatch);
      appendBatch();
    }
    renderVodFeaturedShelf(remoteItems, channelMode);
    // O carregamento das capas faz parte da renderização principal do catálogo.
    // Mesmo quando os painéis secundários são adiados na troca de aba,
    // iniciar a busca das capas imediatamente evita a aba Séries vazia até
    // que outra interação do usuário aconteça.
    enrichLibraryPosters(visible,channelMode);
    if (channelMode === "movie" || channelMode === "series") {
      enrichSaimoPosters(displayItems.filter(item => item.letter), channelMode);
    }
    if (!options.deferSecondary) {
      renderLists(); renderFilters();
    }
    updateActiveChannelCard(); updateChannelNavigation();
    // Em uma simples troca de aba, não reconstrói painéis secundários ocultos.
    // Eles continuam sendo atualizados normalmente em operações de dados (render() sem opções).
    if (!options.deferSecondary) {
      renderHomeChannels();
      renderMiniGuide();
      renderLiveDashboard();
      renderQuarantine();
    }
  }
  function orderedChannels(items) {
    const copy=[...items];
    const byName=(a,b)=>(a.name||"").localeCompare(b.name||"", "pt-BR", {sensitivity:"base"});
    if(catalogSort==="az") return copy.sort(byName);
    if(catalogSort==="za") return copy.sort((a,b)=>byName(b,a));
    if(catalogSort==="favorites") return copy.sort((a,b)=>Number(favorites.has(b.id))-Number(favorites.has(a.id))||byName(a,b));
    if(catalogSort==="category") return copy.sort((a,b)=>(a.group||"").localeCompare(b.group||"","pt-BR")||byName(a,b));
    if(catalogSort==="popular") return copy.sort((a,b)=>(playCounts[b.id]||0)-(playCounts[a.id]||0)||byName(a,b));
    if(catalogSort==="custom") { const pos=new Map(channelOrder.map((id,i)=>[String(id),i])); return copy.sort((a,b)=>(pos.get(String(a.id))??Number.MAX_SAFE_INTEGER)-(pos.get(String(b.id))??Number.MAX_SAFE_INTEGER)||byName(a,b)); }
    return copy;
  }
  function normalizeHomeMovieKey(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR")
      .replace(/\.(mkv|mp4|avi|mov)$/i, "")
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\((?:19|20)\d{2}\)/g, " ")
      .replace(/\b(?:19|20)\d{2}\b/g, " ")
      .replace(/\b(?:4k|8k|uhd|fhd|full\s?hd|hd|sd|hdr10?|dolby\s?vision|web[- ]?dl|web[- ]?rip|bluray|blu[- ]?ray|brrip|dvdrip|h\.?264|h\.?265|x264|x265|dublado|legendado|dual\s?audio|lançamento|lancamento)\b/gi, " ")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }

  function appendHomePosterCards(target, items, kind) {
    if (!target) return;
    target.replaceChildren();
    // Sem capa, sem cartão: nada de banner escuro sem informação.
    const seenTitles = new Set();
    // Na vitrine de filmes/séries, logo de canal não é capa. Aceitamos
    // somente arte identificada como poster/capa e descartamos imagens genéricas.
    const available = (items || [])
      .filter(item => /^https?:\/\//i.test(item.posterUrl || item.capa || ""))
      .filter(item => {
        const rawTitle = item.title || item.name || item.nome;
        const key = kind === "movie" ? normalizeHomeMovieKey(rawTitle) : normalizeHomeTitle(rawTitle);
        if (!key || seenTitles.has(key)) return false;
        seenTitles.add(key);
        return true;
      })
      .slice(0, 18);
    const shelf = target.closest(".home-shelf");
    if (shelf) shelf.hidden = false;
    if (!available.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = kind === "series"
        ? (saimoVodTried.series && !saimoVodLoading.series
          ? "Não foi possível carregar as séries agora."
          : "Carregando séries em destaque...")
        : "Nenhum filme com capa disponível agora.";
      target.append(empty);
      if (kind === "series" && saimoVodTried.series && !saimoVodLoading.series) {
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "button button-primary";
        retry.textContent = "Tentar carregar de novo";
        retry.addEventListener("click", () => loadSaimoVOD("series", true));
        target.append(retry);
      }
      return;
    }
    try {
      localStorage.setItem("flavio-tv-home-v2-" + kind, JSON.stringify(available.slice(0, 18).map(item => ({
        title: item.title || item.name || "", name: item.name || item.title || "",
        posterUrl: item.posterUrl || item.capa || "",
        saimo: Boolean(item.saimo), letter: item.letter || "", year: item.year || "",
        url: item.url || "", contentType: item.contentType || kind
      }))));
    } catch (_) {}
    available.forEach(item => {
      const card = document.createElement("div");
      card.className = "home-image-banner home-fallback-poster home-poster-action";
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      const title = item.title || item.name || item.nome || (kind === "movie" ? "Filme" : "Série");
      card.setAttribute("aria-label", (kind === "movie" ? "Abrir filme " : "Abrir série ") + title);
      // Referência direta ao item para o listener delegado de segurança.
      card.__flavioHomeItem = item;
      card.__flavioHomeKind = kind;
      const art = item.posterUrl || item.capa || "";
      if (art && /^https?:\/\//i.test(art)) {
        const image = document.createElement("img");
        image.src = art; image.alt = ""; image.loading = "lazy"; image.decoding = "async";
        image.onerror = () => {
          image.remove();
          card.classList.add("no-poster");
          card.style.setProperty("background", "linear-gradient(160deg,#123a7a,#f97316)", "important");
        };
        card.append(image);
      } else {
        card.classList.add("no-poster");
        const cores = [["#123a7a","#f97316"],["#3b1470","#d4af37"],["#0b4f4a","#38bdf8"],["#6d1230","#fb7185"],["#14532d","#a3e635"]];
        const soma = [...title].reduce((acc, letra) => acc + letra.charCodeAt(0), 0);
        const [c1, c2] = cores[soma % cores.length];
        card.style.setProperty("background", "linear-gradient(160deg," + c1 + "," + c2 + ")", "important");
        const selo = document.createElement("span");
        selo.className = "home-poster-selo";
        selo.textContent = "▶ SÉRIE";
        card.append(selo);
      }
      const caption = document.createElement("span");
      caption.className = "home-poster-caption"; caption.textContent = title; card.append(caption);
      const open = () => openHomePosterItem(item, kind);
      card.addEventListener("click", open);
      card.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); } });
      target.append(card);
    });
  }

  function renderHomeLocalChannels(target = $("home-featured-live")) {
    if (!target) return;
    // Busca as emissoras em uma única passagem. Evita filtrar a lista inteira
    // repetidamente quando o usuário possui catálogos muito grandes.
    const preferred = [
      {re:/\bglobo\b|rede globo/i},
      {re:/\bsbt\b|sistema brasileiro de televisao/i},
      {re:/\brecord\b/i},
      {re:/\bband\b|bandeirantes/i},
      {re:/rede\s?tv|redetv/i},
      {re:/tv brasil/i},
      {re:/tv cultura|cultura/i},
      {re:/tv gazeta|gazeta/i},
      {re:/tv aparecida|aparecida/i},
      {re:/can[cç][aã]o nova/i}
    ];
    const selected = new Array(preferred.length).fill(null);
    for (const channel of channels) {
      if ((channel.contentType || "live") !== "live" || isAdultChannel(channel)) continue;
      const art = channel.logo || channel.posterUrl || "";
      if (!/^https?:\/\//i.test(art)) continue;
      const name = channel.name || "";
      for (let i = 0; i < preferred.length; i++) {
        if (!selected[i] && preferred[i].re.test(name)) {
          selected[i] = channel;
          break;
        }
      }
      if (selected.every(Boolean)) break;
    }
    const matches = selected.filter(Boolean);
    if (matches.length < 12) {
      for (const channel of channels) {
        if (matches.length >= 12) break;
        if ((channel.contentType || "live") !== "live" || isAdultChannel(channel)) continue;
        if (matches.includes(channel)) continue;
        const art = channel.logo || channel.posterUrl || "";
        if (!/^https?:\/\//i.test(art)) continue;
        matches.push(channel);
      }
    }
    target.replaceChildren();
    matches.forEach(channel => {
      const tile = document.createElement("div");
      tile.className = "home-channel-image";
      tile.setAttribute("role", "button");
      tile.setAttribute("tabindex", "0");
      tile.setAttribute("aria-label", "Assistir " + (channel.name || "canal"));
      tile.__flavioHomeChannel = channel;
      const openChannel = () => { setView("live"); requestPlayerFullscreenFromGesture(); playChannel(channel); focusMainPlayer(); };
      tile.addEventListener("click", openChannel);
      tile.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openChannel(); } });
      const image = document.createElement("img");
      image.src = channel.logo || channel.posterUrl;
      image.alt = channel.name || "";
      image.loading = "lazy";
      image.decoding = "async";
      image.onerror = () => { image.remove(); tile.classList.add("no-channel-logo"); tile.textContent = (channel.name || "TV").slice(0,2).toUpperCase(); };
      tile.append(image);
      target.append(tile);
    });
    const liveShelf = target.closest(".home-shelf");
    if (liveShelf) liveShelf.hidden = !matches.length;
  }

  function normalizeHomeTitle(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR")
      .replace(/\.(mkv|mp4|avi|mov)$/i, "").replace(/[^a-z0-9]+/g, " ").trim();
  }

  function requestPlayerFullscreenFromGesture() {
    const target = $("player-wrap");
    if (!target || document.fullscreenElement === target) return;
    // Solicita fullscreen diretamente no player após setView() torná-lo visível.
    // A chamada permanece síncrona no gesto original do usuário.
    if (typeof target.requestFullscreen === "function") {
      try {
        const request = target.requestFullscreen({ navigationUI: "hide" });
        request?.then(() => {
          try { screen.orientation?.lock?.("landscape").catch?.(() => {}); } catch (_) {}
        }).catch(error => console.info("[FLÁVIO TV] Tela cheia automática não permitida pelo navegador:", error?.name || error));
      } catch (error) {
        console.info("[FLÁVIO TV] Tela cheia automática indisponível:", error?.name || error);
      }
    }
  }

  function openHomePosterItem(item, kind) {
    if (item.saimo) {
      if (kind === "series") openSaimoSeries(item);
      else openSaimoMovie(item);
      return;
    }
    const title = item.title || item.name || item.nome || "";
    const normalized = normalizeHomeTitle(title);
    if (kind === "movie") {
      const match = channels.find(channel => channel.contentType === "movie" &&
        normalizeHomeTitle(channel.name || channel.title || channel.nome) === normalized && !isAdultChannel(channel));
      if (match) {
        openImportedMoviePreview(match);
      } else if (els.message) {
        els.message.textContent = "Este destaque não foi encontrado nas listas de filmes importadas.";
      }
      return;
    }
    const groups = buildImportedSeriesGroups(channels.filter(channel => channel.contentType === "series" && !isAdultChannel(channel)));
    const match = groups.find(series => normalizeHomeTitle(series.name) === normalized);
    if (match?.episodes?.length) {
      openImportedSeriesDetails(match);
      return;
    }
    // Série solta da lista: abre o próprio episódio em vez de não fazer nada.
    const canal = (item.url || item.sources?.length) ? item :
      channels.find(channel => channel.contentType === "series" && !isAdultChannel(channel) &&
        normalizeHomeTitle(channel.name || channel.title || "").includes(normalized));
    if (canal) {
      openImportedSeriesDetails({
        name: title,
        posterUrl: canal.posterUrl || canal.logo || "",
        seasons: [1],
        episodes: [{ channel: canal, season: 1, number: 1 }]
      });
    } else if (els.message) {
      els.message.textContent = "Esta série não foi encontrada nas listas de séries importadas.";
    }
  }

  function renderHomeLocalCatalog(kind) {
    const target = $(kind === "movie" ? "home-movie-posters" : "home-series-posters");
    if (!target) return;
    if (kind === "series" && target.querySelector(".home-poster-action") &&
        Date.now() - (target.dataset.renderedAt || 0) < 60000) return;
    target.dataset.renderedAt = String(Date.now());
    // Abre na hora com a fileira guardada; atualiza depois em segundo plano.
    if (!target.querySelector(".home-poster-action")) {
      try {
        const guardado = JSON.parse(localStorage.getItem("flavio-tv-home-v2-" + kind) || "[]");
        if (guardado.length) appendHomePosterCards(target, guardado, kind);
      } catch (_) {}
    }
    // A página inicial precisa de poucas capas; não ordena centenas de milhares
    // de registros para depois descartar quase todos.
    if (kind === "series") {
      if (saimoSeriesItems.length) {
        const saimoFeatured = saimoSeriesItems.slice(0, 18).map(item => ({...item, saimo: true}));
        appendHomePosterCards(target, saimoFeatured, kind);
        if (saimoFeatured.some(item => !item.posterUrl)) {
          enrichSaimoPosters(saimoFeatured, kind).then(() => {
            if (activeView === "home") appendHomePosterCards(target, saimoFeatured, kind);
          }).catch(error => console.warn("Falha ao atualizar capas das séries:", error));
        }
        return;
      }
      // A vitrine deve representar séries agrupadas, não episódios isolados.
      // Isso garante que o toque encontre a série pelo nome reconhecido no parser.
      const seriesChannels = channels.filter(channel => channel.contentType === "series" && !isAdultChannel(channel));
      const groups = buildImportedSeriesGroups(seriesChannels);
      // Completa a fileira: séries agrupadas com capa primeiro e,
      // depois, as demais séries ativas da lista.
      const groupedNames = new Set(groups.map(group => normalizeHomeTitle(group.name)));
      const extras = seriesChannels.filter(channel => {
        const parsed = parseImportedEpisode(channel);
        return !parsed || !groupedNames.has(normalizeHomeTitle(parsed.seriesName));
      });
      // Recalcula a capa a partir dos episódios: buildImportedSeriesGroups
      // também pode herdar logo de canal, que não deve aparecer como cartaz.
      const groupedItems = groups.map(group => {
        const episodePoster = group.episodes?.map(ep => ep.channel?.posterUrl || ep.channel?.capa).find(Boolean) || "";
        return {...group, posterUrl: episodePoster};
      });
      const extraItems = extras.map(channel => ({
        ...channel,
        title: channel.title || channel.name,
        posterUrl: channel.posterUrl || channel.capa || ""
      }));
      let items = [...groupedItems, ...extraItems]
        .sort((a, b) => Number(Boolean(b.posterUrl || b.capa)) - Number(Boolean(a.posterUrl || a.capa)))
        .slice(0, 18);
      if (items.length < 18) {
        if (saimoSeriesItems.length) {
          const known = new Set(items.map(item => normalizeHomeTitle(item.title || item.name)));
          const catalogo = saimoSeriesItems
            .filter(item => !known.has(normalizeHomeTitle(item.title)))
            .sort((a, b) => (b.year || 0) - (a.year || 0))
            .slice(0, 18 - items.length)
            .map(item => ({...item, saimo: true}));
          items = [...items, ...catalogo];
        } else if (!saimoVodTried.series || saimoVodLoading.series) {
          loadSaimoVOD("series");
          const shelf = target.closest(".home-shelf");
          if (shelf) shelf.hidden = false;
          target.replaceChildren();
          const loading = document.createElement("p");
          loading.className = "muted";
          loading.textContent = "Carregando séries em destaque...";
          target.append(loading);
          return;
        }
      }
      appendHomePosterCards(target, items, kind);
      return;
    }
    if (saimoMovieItems.length) {
      const saimoFeatured = [...saimoMovieItems]
        .sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0))
        .slice(0, 18).map(item => ({...item, saimo: true}));
      appendHomePosterCards(target, saimoFeatured, kind);
      if (saimoFeatured.some(item => !item.posterUrl)) {
        enrichSaimoPosters(saimoFeatured, kind).then(() => {
          if (activeView === "home") appendHomePosterCards(target, saimoFeatured, kind);
        }).catch(error => console.warn("Falha ao atualizar capas dos filmes:", error));
      }
      return;
    }
    // Fileira "Filmes mais novos": somente filmes ativos na lista
    // importada, ordenados pelo ano mais recente encontrado nos
    // metadados ou no título. Sem ano, o filme vai para o fim.
    const anoDoFilme = channel => {
      const fontes = [channel.releaseYear, channel.year, channel.releaseDate,
        channel.release_date, channel.name, channel.title, channel.group];
      let ano = 0;
      for (const fonte of fontes) {
        const achados = String(fonte || "").match(/\b(19\d{2}|20\d{2})\b/g) || [];
        for (const achado of achados) {
          const valor = Number(achado);
          if (valor >= 1900 && valor <= new Date().getFullYear() + 1) ano = Math.max(ano, valor);
        }
      }
      return ano;
    };
    // Mantém apenas os 18 melhores enquanto percorre a lista uma única vez.
    // Evita criar e ordenar centenas de milhares de objetos em listas grandes.
    const topMovies = [];
    const movieTitlesSeen = new Set();
    for (const channel of channels) {
      if (channel.contentType !== "movie" || isAdultChannel(channel)) continue;
      const movieKey = normalizeHomeMovieKey(channel.name || channel.title || channel.nome);
      if (!movieKey || movieTitlesSeen.has(movieKey)) continue;
      movieTitlesSeen.add(movieKey);
      const candidate = { channel, ano: anoDoFilme(channel), name: String(channel.name || "") };
      let low = 0;
      let high = topMovies.length;
      while (low < high) {
        const middle = (low + high) >>> 1;
        const current = topMovies[middle];
        const comesBefore = candidate.ano > current.ano ||
          (candidate.ano === current.ano && candidate.name.localeCompare(current.name, "pt-BR") < 0);
        if (comesBefore) high = middle;
        else low = middle + 1;
      }
      if (low < 18) {
        topMovies.splice(low, 0, candidate);
        if (topMovies.length > 18) topMovies.pop();
      }
    }
    appendHomePosterCards(target, topMovies.map(item => item.channel), kind);
  }

  let homeMoviesLoaded = false;
  async function loadHomeMoviePosters(force = false) {
    const target = $("home-movie-posters");
    if (!target || (homeMoviesLoaded && !force)) return;
    // Exibe somente filmes que existem no catálogo importado. Assim, cada
    // capa da página inicial aponta para uma fonte real e pode iniciar o filme.
    // Destaques genéricos do TMDB não são reproduzíveis e não devem substituir
    // os itens locais nem encaminhar o usuário para uma aba sem seleção.
    renderHomeLocalCatalog("movie");
    homeMoviesLoaded = true;
  }


  // Carrossel panorâmico da página inicial: utiliza as imagens de filmes
  // e séries reunidas pelos carregamentos já existentes do catálogo.
  let homeArtworkTimer = null;
  let homeArtworkIndex = 0;
  let homeArtworkSlides = [];

  function renderHomeArtworkCarousel() {
    const artwork = document.querySelector("#home-view .home-static-artwork");
    const mainImage = artwork?.querySelector(":scope > img");
    if (!artwork || !mainImage || homeArtworkSlides.length < 3) return;

    let collage = artwork.querySelector(".home-artwork-collage");
    if (!collage) {
      collage = document.createElement("div");
      collage.className = "home-artwork-collage";
      collage.setAttribute("aria-label", "Imagens em destaque de filmes e séries");
      artwork.insertBefore(collage, artwork.querySelector(".home-see-all") || null);
    }

    const captionText = homeArtworkSlides[homeArtworkIndex % homeArtworkSlides.length]?.label || "DESTAQUES FLÁVIO TV";
    collage.replaceChildren();

    const count = Math.min(5, homeArtworkSlides.length);
    for (let i = 0; i < count; i++) {
      const slide = homeArtworkSlides[(homeArtworkIndex + i) % homeArtworkSlides.length];
      if (!slide?.src) continue;
      const tile = document.createElement("div");
      tile.className = "home-artwork-tile";
      const image = document.createElement("img");
      image.src = slide.src;
      image.alt = slide.label || "Destaque FLÁVIO TV";
      image.loading = "eager";
      image.decoding = "async";
      image.onerror = () => tile.remove();
      tile.append(image);
      collage.append(tile);
    }

    if (!collage.children.length) return;

    let caption = artwork.querySelector(".home-artwork-caption");
    if (!caption) {
      caption = document.createElement("div");
      caption.className = "home-artwork-caption";
      artwork.append(caption);
    }
    caption.textContent = captionText;
    mainImage.hidden = true;
    collage.hidden = false;
  }

  function startHomeArtworkCarousel() {
    const artwork = document.querySelector("#home-view .home-static-artwork");
    const mainImage = artwork?.querySelector(":scope > img");
    if (!artwork || !mainImage) return;

    if (homeArtworkTimer) {
      clearInterval(homeArtworkTimer);
      homeArtworkTimer = null;
    }

    // Mantém a arte original enquanto as imagens do catálogo são carregadas.
    if (homeArtworkSlides.length >= 3) renderHomeArtworkCarousel();
    else {
      mainImage.hidden = false;
      const collage = artwork.querySelector(".home-artwork-collage");
      if (collage) collage.hidden = true;
      const caption = artwork.querySelector(".home-artwork-caption");
      if (caption) caption.hidden = true;
    }

    // Os carregamentos de filmes/séries são assíncronos. O timer aguarda
    // as imagens chegarem e depois alterna o mosaico sem afetar a navegação.
    homeArtworkTimer = window.setInterval(() => {
      if (document.hidden || !artwork.isConnected || !homeArtworkSlides.length) return;
      if (homeArtworkSlides.length >= 3) {
        homeArtworkIndex = (homeArtworkIndex + 5) % homeArtworkSlides.length;
        renderHomeArtworkCarousel();
      }
    }, 6500);
  }

  let homeSeriesLoaded = false;
  function loadHomeSeriesPosters(force = false) {
    const target = $("home-series-posters");
    if (!target || (homeSeriesLoaded && !force)) return;
    // Não usa tendências externas: cada capa precisa corresponder a uma série
    // agrupada a partir dos episódios realmente importados.
    renderHomeLocalCatalog("series");
    homeSeriesLoaded = true;
  }

  let homeLiveLoaded = false;
  function loadHomeFeaturedLive(force = false) {
    const target = $("home-featured-live");
    if (!target) return;
    // A grade usa somente a lista já carregada no próprio FLÁVIO TV.
    // Não substitui as capas por uma consulta externa que pode falhar ou oscilar.
    renderHomeLocalChannels(target);
    homeLiveLoaded = true;
  }

  function renderHomeFavorites() {
    const target = $("home-favorite-channels");
    if (!target) return;
    target.replaceChildren();
    const featured = orderedChannels(channels.filter(channel => favorites.has(channel.id) && !isAdultChannel(channel))).slice(0, 12);
    if (!featured.length) {
      const empty = document.createElement("p");
      empty.className = "muted small";
      empty.textContent = "Marque canais com ★ para acessá-los rapidamente aqui.";
      target.append(empty);
      return;
    }
    featured.forEach(channel => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "home-favorite-card";
      const logo = document.createElement("span");
      logo.className = "home-favorite-logo";
      if (channel.logo) {
        const image = document.createElement("img");
        image.src = channel.logo; image.alt = ""; image.loading = "lazy"; image.decoding = "async";
        image.onerror = () => { image.remove(); logo.textContent = "▶"; };
        logo.append(image);
      } else logo.textContent = "▶";
      const name = document.createElement("strong");
      name.textContent = channel.name;
      card.append(logo, name);
      card.addEventListener("click", () => { setView("live"); requestPlayerFullscreenFromGesture(); playChannel(channel); focusMainPlayer(); });
      target.append(card);
    });
  }
  // Fallback delegado: garante que capas e logos continuem abrindo mesmo
  // quando um elemento interno/overlay intercepta os listeners individuais.
  document.addEventListener("click", event => {
    const poster = event.target.closest?.(".home-poster-action");
    if (poster?.__flavioHomeItem) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openHomePosterItem(poster.__flavioHomeItem, poster.__flavioHomeKind);
      return;
    }
    const channelTile = event.target.closest?.(".home-channel-image");
    if (channelTile?.__flavioHomeChannel) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const channel = channelTile.__flavioHomeChannel;
      setView("live");
      playChannel(channel);
      focusMainPlayer();
    }
  }, true);

  function updateHomeFeature() {
    const title = $("home-feature-title");
    const subtitle = $("home-feature-subtitle");
    const button = $("home-feature-play");
    const current = channels.find(channel => String(channel.id) === String(currentChannelId));
    let last = null;
    try { last = JSON.parse(localStorage.getItem("flaviotv_ultimo_visto") || "null"); } catch (_) {}
    const featured = current || last;
    const tag = $("hero-tag");
    if (featured) {
      if (tag) tag.textContent = "◷ CONTINUAR ASSISTINDO";
      if (title) title.textContent = featured.name || featured.nome || "Seu último conteúdo";
      if (subtitle) subtitle.textContent = current ? "Você está assistindo agora. Continue de onde parou." : "Seu último conteúdo está pronto para continuar.";
      if (button) button.textContent = "▶ Continuar assistindo";
      const banner = document.querySelector(".home-feature-banner");
      if (banner) banner.style.backgroundImage = featured.posterUrl || featured.capa ? "url('" + String(featured.posterUrl || featured.capa).replace(/['\\\\]/g, "") + "')" : "";
    }
  }
  $("home-add-list")?.addEventListener("click", () => $("add-list-top")?.click());
  $("home-admin-toggle")?.addEventListener("click", () => $("admin-mode-toggle")?.click());
  const homeMenu = $("home-menu-drawer");
  const homeMenuToggle = $("home-menu-toggle");
  function closeHomeMenu() {
    if (!homeMenu || !homeMenuToggle) return;
    homeMenu.hidden = true;
    homeMenuToggle.setAttribute("aria-expanded", "false");
    homeMenuToggle.setAttribute("aria-label", "Abrir menu");
  }
  // O clique do menu é tratado pelo listener delegado registrado no início do arquivo.
  homeMenu?.addEventListener("click", event => {
    const add = event.target.closest("#home-menu-add-list");
    if (add) { closeHomeMenu(); openDialog(); return; }
    if (event.target.closest("[data-view]")) closeHomeMenu();
  });
  document.addEventListener("click", event => {
    if (!homeMenu || homeMenu.hidden) return;
    if (!homeMenu.contains(event.target) && !homeMenuToggle?.contains(event.target)) closeHomeMenu();
  });
  const globalSearchDialog = $("global-search-dialog");
  const globalSearchInput = $("global-search-input");
  const globalSearchResults = $("global-search-results");
  function runGlobalSearch() {
    if (!globalSearchInput || !globalSearchResults) return;
    const term = globalSearchInput.value.trim().toLocaleLowerCase("pt-BR");
    globalSearchResults.replaceChildren();
    if (term.length < 2) {
      const hint = document.createElement("p"); hint.className = "muted small";
      hint.textContent = "Digite pelo menos 2 letras para pesquisar canais, filmes e séries.";
      globalSearchResults.append(hint); return;
    }
    const available = channels.filter(item => !isAdultChannel(item) &&
      ((item.name || "") + " " + (item.group || "")).toLocaleLowerCase("pt-BR").includes(term));
    const liveItems = available.filter(item => !item.contentType || item.contentType === "live").slice(0, 12);
    const movieItems = available.filter(item => item.contentType === "movie").slice(0, 12);
    const seriesItems = buildImportedSeriesGroups(available.filter(item => item.contentType === "series")).slice(0, 12);
    const groups = [
      { title: "Canais", type: "live", items: liveItems },
      { title: "Filmes", type: "movie", items: movieItems },
      { title: "Séries", type: "series", items: seriesItems }
    ];
    let total = 0;
    groups.forEach(group => {
      if (!group.items.length) return;
      const heading = document.createElement("h3"); heading.className = "global-search-group-title"; heading.textContent = group.title;
      globalSearchResults.append(heading);
      group.items.forEach(item => {
        total++;
        const button = document.createElement("button"); button.type = "button"; button.className = "global-search-result";
        const art = document.createElement("span"); art.className = "global-search-art";
        const imageUrl = group.type === "series" ? item.posterUrl : (item.posterUrl || item.logo);
        if (imageUrl) {
          const image = document.createElement("img"); image.src = imageUrl; image.alt = ""; image.loading = "lazy"; image.decoding = "async";
          image.onerror = () => { image.remove(); art.textContent = group.type === "live" ? "▶" : "▣"; };
          art.append(image);
        } else art.textContent = group.type === "live" ? "▶" : "▣";
        const info = document.createElement("span"); info.className = "global-search-info";
        const name = document.createElement("strong"); name.textContent = item.name || "Sem título";
        const meta = document.createElement("small");
        meta.textContent = group.type === "live" ? (item.group || "Canal ao vivo") : group.type === "movie" ? (item.group || "Filme") : item.seasons.length + " temporada(s) • " + item.episodes.length + " episódio(s)";
        info.append(name, meta); button.append(art, info);
        button.addEventListener("click", () => {
          globalSearchDialog?.close();
          if (group.type === "series") { setView("library-series"); openImportedSeriesDetails(item); }
          else if (group.type === "movie") { setView("library-movies"); openImportedMoviePreview(item); }
          else { setView("live"); playChannel(item); }
        });
        globalSearchResults.append(button);
      });
    });
    if (!total) {
      const empty = document.createElement("p"); empty.className = "muted small";
      empty.textContent = "Nenhum resultado encontrado nas listas importadas.";
      globalSearchResults.append(empty);
    }
  }
  $("home-search-button")?.addEventListener("click", () => {
    if (globalSearchDialog?.showModal) {
      globalSearchDialog.showModal();
      globalSearchInput.value = "";
      globalSearchResults.replaceChildren();
      const hint = document.createElement("p"); hint.className = "muted small";
      hint.textContent = "Pesquise nas listas importadas: canais, filmes e séries.";
      globalSearchResults.append(hint);
      setTimeout(() => globalSearchInput.focus(), 60);
    } else { setView("live"); setTimeout(() => $("search")?.focus(), 80); }
  });
  globalSearchInput?.addEventListener("input", runGlobalSearch);
  $("global-search-close")?.addEventListener("click", () => globalSearchDialog?.close());
  globalSearchDialog?.addEventListener("click", event => {
    if (event.target === globalSearchDialog) globalSearchDialog.close();
  });
  // Banners sempre ativos: procura na lista importada o filme mais
  // novo, uma série e um canal ao vivo, com capa quando houver.
  // Sem lista, mantém os banners padrão.
  let homeShowcaseSlides = [
    {tag:"⚽ ESPORTES AO VIVO",title:"Emoção em Tempo Real",desc:"Acompanhe partidas, eventos e seus canais favoritos.",view:"live"},
    {tag:"🎬 CINEMA & LANÇAMENTOS",title:"Sua próxima sessão começa aqui",desc:"Explore filmes e descubra novos títulos no seu catálogo.",view:"library-movies"},
    {tag:"🍿 SÉRIES & ENTRETENIMENTO",title:"Escolha sua próxima maratona",desc:"Encontre séries e episódios nas suas listas importadas.",view:"library-series"}
  ];
  let homeShowcaseIndex = 0;
  let showcasePausedUntil = 0;
  function mudarBannerManualmente(index) {
    showcasePausedUntil = Date.now() + 15000;
    showHomeShowcaseSlide(index);
  }
  let bannersCacheKey = "";
  let bannersCacheAt = 0;
  function refreshActiveBanners() {
    const key = channels.length + ":" + (channels[0]?.id || "") + ":" + (channels[channels.length - 1]?.id || "");
    if (key === bannersCacheKey && Date.now() - bannersCacheAt < 600000) return;
    bannersCacheKey = key;
    bannersCacheAt = Date.now();
    const ano = item => {
      let maior = 0;
      for (const fonte of [item?.releaseYear, item?.year, item?.name, item?.title, item?.group]) {
        for (const achado of String(fonte || "").match(/\b(19\d{2}|20\d{2})\b/g) || []) {
          const valor = Number(achado);
          if (valor <= new Date().getFullYear() + 1) maior = Math.max(maior, valor);
        }
      }
      return maior;
    };
    const arte = item => item?.posterUrl || item?.capa || item?.logo || item?.image || "";
    const slides = [];
    // Testa vários títulos reais da lista importada, em vez de repetir
    // somente o filme mais recente. Prioriza itens com capa válida para que
    // cada banner seja visível e abra o próprio filme selecionado.
    const filmesDestaque = [];
    const titulosVistos = new Set();
    const capasVistas = new Set();
    // Percorre o catálogo sem ordenar centenas de milhares de registros.
    // Elimina títulos repetidos e também entradas diferentes que reutilizam a mesma capa.
    for (const item of channels) {
      if (item.contentType !== "movie" || isAdultChannel(item) ||
          !(item.name || item.title)) continue;
      const titulo = normalizeHomeTitle(item.name || item.title);
      const imagem = /^https?:\/\//i.test(arte(item)) ? String(arte(item)) : "";
      const capa = imagem ? imagem.split("?")[0].replace(/\\/g, "/").toLowerCase() : "";
      if (!titulo || titulosVistos.has(titulo) || (capa && capasVistas.has(capa))) continue;
      titulosVistos.add(titulo);
      if (capa) capasVistas.add(capa);
      const candidate = item;
      let position = filmesDestaque.findIndex(existing =>
        ano(candidate) > ano(existing) ||
        (ano(candidate) === ano(existing) &&
          String(candidate.name || candidate.title).localeCompare(
            String(existing.name || existing.title), "pt-BR") < 0));
      if (position < 0) position = filmesDestaque.length;
      filmesDestaque.splice(position, 0, candidate);
      if (filmesDestaque.length > 4) filmesDestaque.pop();
    }
    filmesDestaque.forEach((filme, index) => slides.push({
      tag: "🎬 FILME DA SUA LISTA" + (ano(filme) ? " • " + ano(filme) : "") +
        " • " + (index + 1) + "/" + filmesDestaque.length,
      title: filme.name || filme.title || "Filme em destaque",
      desc: "Filme encontrado na sua lista. Toque em assistir para testar a abertura.",
      view: "library-movies", art: arte(filme), channel: filme
    }));
    const serie = buildImportedSeriesGroups(
      channels.filter(item => item.contentType === "series" && !isAdultChannel(item))
    ).find(group => group.episodes?.length);
    if (serie) slides.push({
      tag: "🍿 SÉRIE ATIVA NA SUA LISTA",
      title: serie.title || serie.name || "Série em destaque",
      desc: serie.seasons?.length ? serie.seasons.length + " temporada(s) disponível(is) para maratonar." : "Episódios disponíveis para maratonar.",
      view: "library-series", art: arte(serie), channel: serie.episodes[0].channel, series: serie
    });
    else {
      const serieAtiva = channels.find(item => item.contentType === "series" && !isAdultChannel(item));
      if (serieAtiva) slides.push({
        tag: "🍿 SÉRIE ATIVA NA SUA LISTA",
        title: serieAtiva.name || "Série em destaque",
        desc: "Ativa na sua lista. Toque em assistir para começar agora.",
        view: "library-series", art: arte(serieAtiva), channel: serieAtiva
      });
    }
    const aoVivo = channels.find(item => (!item.contentType || item.contentType === "live") &&
      !isAdultChannel(item) && favorites.has(item.id)) ||
      channels.find(item => (!item.contentType || item.contentType === "live") &&
        !isAdultChannel(item) && /esporte|futebol|sport/i.test((item.name || "") + " " + (item.group || ""))) ||
      channels.find(item => (!item.contentType || item.contentType === "live") && !isAdultChannel(item));
    if (aoVivo) slides.push({
      tag: "⚽ AO VIVO AGORA",
      title: aoVivo.name || "Canal ao vivo",
      desc: (aoVivo.group || "Canal ao vivo") + " • ativo na sua lista.",
      view: "live", art: arte(aoVivo), channel: aoVivo
    });
    if (slides.length) homeShowcaseSlides = slides;
  }
  function showHomeShowcaseSlide(index) {
    refreshActiveBanners();
    homeShowcaseIndex = (index + homeShowcaseSlides.length) % homeShowcaseSlides.length;
    const slide = homeShowcaseSlides[homeShowcaseIndex];
    const tag = $("hero-tag"), title = $("home-feature-title"), subtitle = $("home-feature-subtitle");
    if (tag) tag.textContent = slide.tag;
    if (title) title.textContent = slide.title;
    if (subtitle) subtitle.textContent = slide.desc;
    const dotsHost = document.querySelector(".showcase-dots");
    if (dotsHost) {
      dotsHost.replaceChildren();
      homeShowcaseSlides.forEach((item, i) => {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.dataset.showcaseSlide = String(i);
        dot.classList.toggle("active", i === homeShowcaseIndex);
        dot.setAttribute("aria-label", "Abrir banner " + (i + 1) + ": " + (item.title || "Destaque"));
        dot.addEventListener("click", () => mudarBannerManualmente(i));
        dotsHost.append(dot);
      });
    }
    const banner = document.querySelector(".home-feature-banner");
    if (banner) {
      banner.dataset.showcaseView = slide.view;
      if (slide.art && /^https?:\/\//i.test(slide.art)) {
        banner.style.setProperty("background-image",
          "linear-gradient(90deg, rgba(5,7,13,.94) 8%, rgba(5,7,13,.55) 55%, rgba(5,7,13,.18)), url('" +
          String(slide.art).replace(/['\\\\]/g, "") + "')", "important");
        banner.style.setProperty("background-size", "cover", "important");
        banner.style.setProperty("background-position", "center", "important");
      } else {
        banner.style.removeProperty("background-image");
        banner.style.removeProperty("background-size");
        banner.style.removeProperty("background-position");
      }
    }
  }
  $("showcase-prev")?.addEventListener("click", () => mudarBannerManualmente(homeShowcaseIndex - 1));
  $("showcase-next")?.addEventListener("click", () => mudarBannerManualmente(homeShowcaseIndex + 1));
  const homeBanner = document.querySelector(".home-feature-banner");
  if (homeBanner) {
    homeBanner.setAttribute("role", "button");
    homeBanner.setAttribute("tabindex", "0");
    homeBanner.setAttribute("aria-label", "Abrir conteúdo do banner");
    homeBanner.style.cursor = "pointer";
    homeBanner.addEventListener("click", event => {
      if (event.target.closest("button")) return;
      if (Date.now() < (homeBanner.dataset.suppressClickUntil || 0)) return;
      $("home-feature-play")?.click();
    });
    let bannerTouchX = null;
    homeBanner.addEventListener("touchstart", event => {
      bannerTouchX = event.changedTouches?.[0]?.clientX ?? null;
    }, { passive: true });
    homeBanner.addEventListener("touchend", event => {
      const endX = event.changedTouches?.[0]?.clientX;
      if (bannerTouchX === null || endX === undefined) return;
      const delta = endX - bannerTouchX;
      bannerTouchX = null;
      if (Math.abs(delta) < 45) return;
      homeBanner.dataset.suppressClickUntil = String(Date.now() + 600);
      mudarBannerManualmente(homeShowcaseIndex + (delta < 0 ? 1 : -1));
    }, { passive: true });
    homeBanner.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        $("home-feature-play")?.click();
      }
    });
  }
  $("showcase-lists")?.addEventListener("click", () => openDialog());
  document.querySelectorAll(".home-shortcuts [data-view]").forEach(button => button.addEventListener("click", () => {
    const view = button.dataset.view;
    document.querySelectorAll(".home-shortcuts [data-view]").forEach(item => {
      item.classList.toggle("active", item === button);
      if (item === button) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    });
    const target = document.querySelector('.main-nav [data-view="' + view + '"]');
    if (target) target.click();
    else if (["home","live","library-movies","library-series"].includes(view)) setView(view);
  }));
  if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    window.setInterval(() => {
      if (!document.hidden && Date.now() >= showcasePausedUntil && $("home-view") && !$("home-view").hidden) {
        showHomeShowcaseSlide(homeShowcaseIndex + 1);
      }
    }, 5000);
  }
  showHomeShowcaseSlide(0);
  $("home-feature-play")?.addEventListener("click", () => {
    const view = document.querySelector(".home-feature-banner")?.dataset.showcaseView || "live";
    let channel = homeShowcaseSlides[homeShowcaseIndex]?.channel || null;
    let destination = view;
    if (channel) {
      destination = view;
    } else if (view === "library-movies") {
      channel = channels.find(item => item.contentType === "movie" && !isAdultChannel(item));
    } else if (view === "library-series") {
      const groups = buildImportedSeriesGroups(channels.filter(item => item.contentType === "series" && !isAdultChannel(item)));
      channel = groups.find(group => group.episodes?.length)?.episodes?.[0]?.channel || null;
    } else {
      let last = null;
      try { last = JSON.parse(localStorage.getItem("flaviotv_ultimo_visto") || "null"); } catch (_) {}
      channel = last ? channels.find(item => String(item.id) === String(last.id) || (last.url && (item.url === last.url || item.sources?.some(source => source.url === last.url)))) : null;
      channel ||= channels.find(item => (!item.contentType || item.contentType === "live") && !isAdultChannel(item));
      destination = "live";
    }
    if (channel && destination === "library-movies") {
      openImportedMoviePreview(channel);
    } else if (channel && destination === "library-series") {
      const series = homeShowcaseSlides[homeShowcaseIndex]?.series;
      if (series?.episodes?.length) openImportedSeriesDetails(series);
      else openHomePosterItem(channel, "series");
    } else if (channel) {
      setView(destination);
      requestPlayerFullscreenFromGesture();
      playChannel(channel);
      focusMainPlayer();
    } else {
      setView(destination);
      if (els.message) els.message.textContent = view === "library-movies"
        ? "Importe uma lista de filmes para iniciar a reprodução pelo banner."
        : view === "library-series"
          ? "Importe uma lista de séries com episódios para iniciar a reprodução pelo banner."
          : "Nenhum canal disponível para iniciar a reprodução.";
    }
  });
  function renderHomeChannels() {
    const target = $("home-channels");
    if (!target) return;
    target.replaceChildren();
    const featured = [];
    for (const channel of channels) {
      if (isAdultChannel(channel)) continue;
      featured.push(channel);
      if (featured.length >= 12) break;
    }
    if (!featured.length) {
      const empty = document.createElement("div"); empty.className = "empty-state home-empty-state";
      const message = document.createElement("p");
      message.textContent = "Adicione uma lista M3U para exibir seus canais aqui.";
      const load = document.createElement("button");
      load.type = "button"; load.className = "button button-primary";
      load.textContent = "＋ Adicionar lista M3U";
      load.addEventListener("click", () => openDialog());
      empty.append(message, load); target.append(empty); return;
    }
    featured.forEach(channel => {
      const card = document.createElement("button"); card.type = "button"; card.className = "home-channel-card";
      const logoWrap = document.createElement("span"); logoWrap.className = "home-channel-logo";
      if (channel.logo) {
        const image = document.createElement("img"); image.src = channel.logo; image.alt = ""; image.loading = "lazy"; image.decoding = "async";
        image.onerror = () => { image.remove(); logoWrap.textContent = "▶"; };
        logoWrap.append(image);
      } else logoWrap.textContent = "▶";
      const name = document.createElement("span"); name.className = "home-channel-name"; name.textContent = channel.name;
      const play = document.createElement("span"); play.className = "home-channel-play"; play.textContent = "▶";
      card.append(logoWrap, name, play);
      card.addEventListener("click", () => { setView("live"); playChannel(channel); });
      target.append(card);
    });
  }
  function updateActiveChannelCard() {
    if (!els.channels) return;
    const activeId = currentChannelId == null ? "" : String(currentChannelId);
    let activeCard = null;
    els.channels.querySelectorAll(".channel-card[data-channel-id]").forEach(card => {
      const active = !!activeId && card.dataset.channelId === activeId;
      card.classList.toggle("active", active);
      const play = card.querySelector(".channel-play-button");
      if (play) play.setAttribute("aria-current", active ? "true" : "false");
      if (active) activeCard = card;
    });
    // Ao trocar de canal, acompanha o item selecionado dentro do painel do catálogo,
    // trazendo-o para o topo sem deslocar a página nem o player ao lado.
    if (activeCard) requestAnimationFrame(() => {
      const panelRect = els.channels.getBoundingClientRect();
      const cardRect = activeCard.getBoundingClientRect();
      const nextTop = els.channels.scrollTop + cardRect.top - panelRect.top - 4;
      els.channels.scrollTo({ top: Math.max(0, nextTop), behavior: "smooth" });
    });
  }

  // Sinopse antes de abrir: usa a descrição da lista quando houver e,
  // senão, procura um resumo público pelo título.
  async function buscarSinopse(item, kind) {
    const pronta = item?.synopsis || item?.overview || item?.description || item?.sinopse || "";
    if (String(pronta).trim().length > 40) return String(pronta).trim();
    const bruto = String(item?.title || item?.name || item?.nome || "").trim();
    const ano = (bruto.match(/\b(19\d{2}|20\d{2})\b/) || [])[1] || item?.year || "";
    const titulo = bruto
      .replace(/\s*[-–—:]?\s*(?:T|S)\d{1,2}\s*E\d{1,3}.*$/i, "")
      .replace(/\(\d{4}\)/g, "")
      .replace(/\b(dublado|legendado|dub|leg|4k|hd|fhd)\b/gi, "")
      .replace(/[\s\-–—:]+$/g, "").trim();
    if (!titulo) return "Sinopse não encontrada para este título.";
    const cacheKey = "flavio-tv-sinopse-v2-" + kind + "-" + titulo.toLocaleLowerCase("pt-BR") + "-" + ano;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) return cached;
    } catch (_) {}
    const busca = '"' + titulo + '" ' + (kind === "series" ? "série" : "filme");
    const url = "https://pt.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=" +
      encodeURIComponent(busca) + "&gsrlimit=5&prop=extracts&exintro=1&explaintext=1&format=json&origin=*";
    const response = await fetch(url);
    if (!response.ok) throw new Error("sinopse indisponível");
    const data = await response.json();
    const normalizar = valor => String(valor || "").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g, " ").trim();
    const tituloNorm = normalizar(titulo);
    const pages = Object.values(data?.query?.pages || {})
      .sort((a, b) => (a.index || 99) - (b.index || 99))
      // Só aceita página do próprio título: nada de lista de eventos do ano.
      .filter(page => {
        const pageTitle = normalizar(page.title);
        if (/^(lista|ano|eventos?)\b/.test(pageTitle)) return false;
        return pageTitle.includes(tituloNorm) ||
          normalizar(page.extract).includes(tituloNorm);
      });
    const extract = pages.map(page => String(page.extract || "").trim())
      .find(text => text.length > 80);
    const sinopse = extract ? extract.slice(0, 900) : "Sinopse não encontrada para este título.";
    try { localStorage.setItem(cacheKey, sinopse); } catch (_) {}
    return sinopse;
  }
  function blocoSinopse(item, kind) {
    const wrap = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = "Sinopse";
    const text = document.createElement("p");
    text.className = "detail-synopsis";
    text.textContent = "Buscando sinopse...";
    wrap.append(title, text);
    buscarSinopse(item, kind)
      .then(sinopse => { text.textContent = sinopse; })
      .catch(() => { text.textContent = "Sinopse não encontrada para este título."; });
    return wrap;
  }
  function openImportedMoviePreview(channel) {
    const dialog = $("catalog-detail-dialog");
    const body = $("catalog-detail-body");
    dialog?.classList.remove("imported-series-preview");
    dialog?.classList.add("imported-movie-preview");
    if (!dialog || !body) {
      setView("library-movies");
      playChannel(channel);
      return;
    }
    body.replaceChildren();
    const artworkUrl = channel.posterUrl || channel.logo || "";
    const backdrop = document.createElement("div");
    backdrop.className = "movie-detail-backdrop";
    if (artworkUrl) {
      const background = document.createElement("img");
      background.src = artworkUrl;
      background.alt = "";
      background.setAttribute("aria-hidden", "true");
      background.onerror = () => background.remove();
      backdrop.append(background);
    }
    const content = document.createElement("section");
    content.className = "movie-detail-content";
    const artwork = document.createElement("img");
    artwork.className = "detail-poster";
    artwork.alt = "Pôster de " + (channel.name || "filme");
    if (artworkUrl) artwork.src = artworkUrl;
    else artwork.hidden = true;
    artwork.onerror = () => { artwork.hidden = true; };
    const label = document.createElement("p");
    label.className = "movie-detail-kicker";
    label.textContent = "FILME";
    const heading = document.createElement("h2");
    heading.textContent = channel.name || "Filme";
    const year = String(channel.name || "").match(/\b(?:19|20)\d{2}\b/);
    const facts = document.createElement("div");
    facts.className = "movie-detail-facts";
    [year?.[0], channel.language === "dub" ? "Dublado" : channel.language === "leg" ? "Legendado" : "", channel.group && channel.group !== "Filmes" ? channel.group : ""]
      .filter(Boolean).forEach(value => {
        const chip = document.createElement("span");
        chip.textContent = value;
        facts.append(chip);
      });
    const actions = document.createElement("div");
    actions.className = "movie-detail-actions";
    const play = document.createElement("button");
    play.type = "button";
    play.className = "button button-primary";
    play.textContent = "▶ Assistir";
    play.addEventListener("click", () => {
      dialog.close();
      setView("library-movies");
      playChannel(channel);
      focusMainPlayer();
    });
    const favorite = document.createElement("button");
    favorite.type = "button";
    const updateFavoriteLabel = () => {
      const active = favorites.has(channel.id);
      favorite.className = "button button-outline movie-detail-favorite" + (active ? " active" : "");
      favorite.textContent = active ? "♥ Favoritado" : "♡ Favoritar";
      favorite.setAttribute("aria-pressed", String(active));
    };
    updateFavoriteLabel();
    favorite.addEventListener("click", () => {
      favorites.has(channel.id) ? favorites.delete(channel.id) : favorites.add(channel.id);
      save();
      updateFavoriteLabel();
    });
    actions.append(play, favorite);
    const description = blocoSinopse(channel, "movie");
    description.classList.add("movie-detail-description");
    content.append(artwork, label, heading, facts, actions, description);
    body.append(backdrop, content);
    dialog.showModal();
  }
  function parseImportedEpisode(channel) {
    const name=String(channel.name||"").trim();
    // Aceita os formatos comuns das listas: "Série - T01E01",
    // "Série S01E01", "Série 1x01" e "Série Temporada 1 Episódio 1".
    const patterns=[
      /^(.*?)\s*[-–—:]?\s*(?:T|S)(\d{1,2})\s*E(\d{1,3})\b/i,
      /^(.*?)\s*[-–—:]?\s*(\d{1,2})x(\d{1,3})\b/i,
      /^(.*?)\s*[-–—:]?\s*temporada\s*(\d{1,2})\D{0,12}epis[oó]dio\s*(\d{1,3})\b/i
    ];
    for (const pattern of patterns) {
      const match=name.match(pattern);
      if (match && match[1].trim()) {
        return {seriesName:match[1].replace(/[-–—:\s]+$/,"").trim(),season:Number(match[2]),episode:Number(match[3])};
      }
    }
    return null;
  }
  function buildImportedSeriesGroups(items) {
    const groups=new Map();
    items.forEach(channel=>{
      const parsed=parseImportedEpisode(channel); if(!parsed)return;
      const key=parsed.seriesName.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR")+"|"+(channel.language||"");
      if(!groups.has(key))groups.set(key,{id:"series-"+key,name:parsed.seriesName,posterUrl:channel.posterUrl||channel.logo||"",language:channel.language||"",episodes:[]});
      const group=groups.get(key); if(!group.posterUrl)group.posterUrl=channel.posterUrl||channel.logo||"";
      let episode=group.episodes.find(item=>item.season===parsed.season&&item.number===parsed.episode);
      if(!episode){episode={season:parsed.season,number:parsed.episode,channel:{...channel,sources:[...(channel.sources||[])]}};group.episodes.push(episode);}
      else {const known=new Set((episode.channel.sources||[]).map(source=>source.url));(channel.sources||[]).forEach(source=>{if(source.url&&!known.has(source.url)){episode.channel.sources.push(source);known.add(source.url);}});}
    });
    return [...groups.values()].map(group=>{group.episodes.sort((a,b)=>a.season-b.season||a.number-b.number);group.seasons=[...new Set(group.episodes.map(item=>item.season))].sort((a,b)=>a-b);return group;}).sort((a,b)=>a.name.localeCompare(b.name,"pt-BR",{sensitivity:"base"}));
  }
  function openImportedSeriesDetails(series) {
    const dialog = $("catalog-detail-dialog"), body = $("catalog-detail-body");
    if (!dialog || !body) return;
    dialog.classList.remove("imported-movie-preview");
    dialog.classList.add("imported-series-preview");
    body.replaceChildren();
    const firstEpisode = [...(series.episodes || [])].sort((a,b) =>
      a.season - b.season || a.number - b.number
    )[0];
    const posterUrl = series.posterUrl || firstEpisode?.channel?.posterUrl || firstEpisode?.channel?.logo || "";
    const backdrop = document.createElement("div");
    backdrop.className = "movie-detail-backdrop";
    if (posterUrl) {
      const background = document.createElement("img");
      background.src = posterUrl;
      background.alt = "";
      background.setAttribute("aria-hidden", "true");
      background.onerror = () => background.remove();
      backdrop.append(background);
    }
    const content = document.createElement("section");
    content.className = "movie-detail-content series-detail-content";
    const poster = document.createElement("img");
    poster.className = "detail-poster";
    poster.alt = "Pôster de " + series.name;
    if (posterUrl) poster.src = posterUrl; else poster.hidden = true;
    poster.onerror = () => { poster.hidden = true; };
    const kicker = document.createElement("p");
    kicker.className = "movie-detail-kicker";
    kicker.textContent = "SÉRIE";
    const heading = document.createElement("h2");
    heading.textContent = series.name || "Série";
    const facts = document.createElement("div");
    facts.className = "movie-detail-facts";
    const factValues = [
      series.year || (String(series.name || "").match(/\b(?:19|20)\d{2}\b/) || [])[0],
      (series.seasons || []).length + " temporada(s)",
      String(series.episodes?.length || 0) + " episódio(s)",
      series.language === "dub" ? "Dublado" : series.language === "leg" ? "Legendado" : ""
    ].filter(Boolean);
    factValues.forEach(value => {
      const chip = document.createElement("span");
      chip.textContent = value;
      facts.append(chip);
    });
    const actions = document.createElement("div");
    actions.className = "movie-detail-actions";
    const playFirst = document.createElement("button");
    playFirst.type = "button";
    playFirst.className = "button button-primary";
    playFirst.textContent = firstEpisode
      ? "▶ Assistir T" + String(firstEpisode.season).padStart(2,"0") + " E" + String(firstEpisode.number).padStart(2,"0")
      : "Episódios indisponíveis";
    playFirst.disabled = !firstEpisode;
    playFirst.addEventListener("click", () => {
      dialog.close();
      setView("library-series");
      playChannel(firstEpisode.channel);
      focusMainPlayer();
    });
    const favoriteId = firstEpisode?.channel?.id || series.id;
    const favorite = document.createElement("button");
    favorite.type = "button";
    const updateFavorite = () => {
      const active = favorites.has(favoriteId);
      favorite.className = "button button-outline movie-detail-favorite" + (active ? " active" : "");
      favorite.textContent = active ? "♥ Favoritado" : "♡ Favoritar";
      favorite.setAttribute("aria-pressed", String(active));
    };
    updateFavorite();
    favorite.addEventListener("click", () => {
      favorites.has(favoriteId) ? favorites.delete(favoriteId) : favorites.add(favoriteId);
      save();
      updateFavorite();
    });
    actions.append(playFirst, favorite);
    const description = blocoSinopse(series, "series");
    description.classList.add("movie-detail-description");
    content.append(poster, kicker, heading, facts, actions, description);
    body.append(backdrop, content);

    const section = document.createElement("section");
    section.className = "detail-seasons series-detail-seasons";
    const seasonTitle = document.createElement("h3");
    seasonTitle.textContent = "Temporadas e episódios";
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Escolher temporada");
    (series.seasons || []).forEach(number => select.add(new Option(
      number === 0 ? "Especiais" : "Temporada " + number, String(number)
    )));
    const episodeList = document.createElement("div");
    episodeList.className = "episode-list";
    const renderEpisodes = () => {
      episodeList.replaceChildren();
      (series.episodes || []).filter(item => item.season === Number(select.value)).forEach(item => {
        const row = document.createElement("article");
        row.className = "episode-row";
        const label = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = "T" + String(item.season).padStart(2,"0") +
          " E" + String(item.number).padStart(2,"0") + " · " + (item.channel.name || series.name);
        const sourceInfo = document.createElement("p");
        sourceInfo.className = "detail-muted";
        sourceInfo.textContent = (item.channel.sources || []).length + " fonte(s) disponível(is)";
        label.append(name, sourceInfo);
        const play = document.createElement("button");
        play.type = "button";
        play.className = "button button-primary";
        play.textContent = "▶ Assistir";
        play.addEventListener("click", () => {
          dialog.close();
          setView("library-series");
          playChannel(item.channel);
          focusMainPlayer();
        });
        row.append(label, play);
        episodeList.append(row);
      });
      if (!episodeList.children.length) {
        const empty = document.createElement("p");
        empty.className = "muted";
        empty.textContent = "Nenhum episódio encontrado nesta temporada.";
        episodeList.append(empty);
      }
    };
    if (select.options.length) {
      select.value = String(firstEpisode?.season ?? series.seasons[0]);
      select.addEventListener("change", renderEpisodes);
      section.append(seasonTitle, select, episodeList);
      body.append(section);
      renderEpisodes();
    }
    dialog.showModal();
  }

  function importedSeriesCard(series) {
    const card=document.createElement("div");card.className="channel-card imported-series-card";
    card.dataset.seriesKey=series.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR")+"|"+(series.language||"");
    const play=document.createElement("button");play.type="button";play.className="channel-play-button";
    let artwork;if(series.posterUrl){artwork=document.createElement("img");artwork.src=series.posterUrl;artwork.alt="Capa de "+series.name;artwork.loading = "lazy"; artwork.decoding = "async";artwork.onerror=()=>{const fallback=document.createElement("div");fallback.className="channel-logo channel-placeholder";fallback.textContent="▶";artwork.replaceWith(fallback);};}else{artwork=document.createElement("div");artwork.className="channel-logo channel-placeholder";artwork.textContent="▶";}
    artwork.className="channel-logo"+(series.posterUrl?" library-poster":" channel-placeholder");
    const info=document.createElement("div");info.className="channel-info";const name=document.createElement("div");name.className="channel-name";name.textContent=series.name;
    const meta=document.createElement("div");meta.className="channel-meta";meta.textContent=series.seasons.length+" temporada(s) • "+series.episodes.length+" episódio(s)";
    info.append(name,meta);play.append(artwork,info);play.setAttribute("aria-label","Abrir série "+series.name);play.addEventListener("click",()=>openImportedSeriesDetails(series));
    const actions=document.createElement("div");actions.className="channel-card-actions";actions.append(makeMyListContentButton(importedSeriesKey(series),series.name));
    card.append(play,actions);return card;
  }
  function channelCard(channel) {
    const card=document.createElement("div"); card.className="channel-card"+(String(channel.id)===String(currentChannelId)?" active":""); card.dataset.channelId=String(channel.id);
    card.draggable = catalogSort === "custom";
    card.addEventListener("dragstart", event=>{event.dataTransfer.setData("text/plain",String(channel.id));event.dataTransfer.effectAllowed="move";card.classList.add("dragging");});
    card.addEventListener("dragend",()=>card.classList.remove("dragging"));
    card.addEventListener("dragover",event=>{if(catalogSort==="custom"){event.preventDefault();event.dataTransfer.dropEffect="move";}});
    card.addEventListener("drop",event=>{if(catalogSort!=="custom")return;event.preventDefault();const from=event.dataTransfer.getData("text/plain"),to=String(channel.id);if(!from||from===to)return;const ids=channelOrder.length? [...channelOrder]:channels.map(c=>String(c.id));const fromIndex=ids.indexOf(from),toIndex=ids.indexOf(to);if(fromIndex<0||toIndex<0)return;ids.splice(toIndex,0,ids.splice(fromIndex,1)[0]);channelOrder=ids;save();render();});
    let logo=document.createElement("div"); logo.className="channel-logo channel-placeholder"; logo.textContent="▶";
    const artwork = channel.posterUrl || channel.logo;
    if (artwork) {
      const img=document.createElement("img"); img.className="channel-logo" + (channel.posterUrl ? " library-poster" : ""); img.alt=channel.posterUrl ? "Capa de "+channel.name : ""; img.loading = "lazy"; img.decoding = "async"; img.src=artwork;
      img.onerror=()=>img.replaceWith(logo); logo=img;
    }
    const info=document.createElement("div"); info.className="channel-info";
    const title=document.createElement("div"); title.className="channel-name"; title.textContent=channel.name;
    const meta=document.createElement("div"); meta.className="channel-meta"; meta.textContent=(categoryNames[channel.group] || channel.group) + ((channel.sources?.length > 1) ? " • "+channel.sources.length+" fontes" : "");
    info.append(title,meta);
    const play=document.createElement("button"); play.type="button"; play.className="channel-play-button"; play.style.cssText="padding:0;border:0;background:transparent;color:inherit;min-width:0;min-height:48px;flex:1;display:flex;align-items:center;text-align:left;cursor:pointer";
    play.append(logo,info);
    play.setAttribute("aria-label","Abrir canal "+channel.name);
    play.addEventListener("click",event=>{
      event.preventDefault();
      event.stopPropagation();
      try {
        if (channelMode === "movie" || channel.contentType === "movie") openImportedMoviePreview(channel);
        else playChannel(channel);
      } catch (error) {
        els.status.textContent="Não foi possível abrir este conteúdo.";
        els.message.textContent=error?.message || "Tente novamente.";
      }
    });
    const actions=document.createElement("div"); actions.className="channel-card-actions";
    const inMyList = myListChannelIds.has(String(channel.id));
    const myListButton = document.createElement("button"); myListButton.type="button";
    myListButton.className = "button button-outline my-list-toggle" + (inMyList ? " active" : "");
    myListButton.textContent = inMyList ? "✓ Minha lista" : "＋ Minha lista";
    myListButton.title = inMyList ? "Retirar da Minha Lista" : "Adicionar à Minha Lista";
    myListButton.setAttribute("aria-label", myListButton.title + ": " + channel.name);
    myListButton.addEventListener("click", event => {
      event.preventDefault(); event.stopPropagation();
      const id=String(channel.id), selected=myListChannelIds.has(id);
      if (selected) myListChannelIds.delete(id); else myListChannelIds.add(id);
      try { localStorage.setItem("flavio-tv-my-list-ids", JSON.stringify([...myListChannelIds])); }
      catch (_) { if (!selected) myListChannelIds.delete(id); els.message.textContent = "Não foi possível salvar Minha Lista: espaço local insuficiente."; }
      render();
    });
    const fav=document.createElement("button"); fav.type="button"; fav.className="favorite"+(favorites.has(channel.id)?" active":""); fav.textContent=favorites.has(channel.id)?"★":"☆"; fav.setAttribute("aria-label","Favoritar "+channel.name);
    fav.addEventListener("click",()=>{favorites.has(channel.id)?favorites.delete(channel.id):favorites.add(channel.id);save();render();});    const remove=document.createElement("button"); remove.type="button"; remove.className="remove-channel"; remove.textContent="🗑"; remove.title="Mover para quarentena"; remove.setAttribute("aria-label","Mover "+channel.name+" para quarentena");
    remove.addEventListener("click",()=>quarantineChannel(channel));
    actions.append(myListButton,fav,remove); card.append(play,actions); return card;
  }
  function removeChannel(channel) {
    if (!confirm("Excluir \"" + channel.name + "\" da sua grade? Essa ação remove o canal de todas as listas deste dispositivo.")) return;
    if (currentChannelId === channel.id) {
      playbackAttempt++;
      stopCurrentPlayback();
      currentChannelId = null;
      els.title.textContent = "Selecione um canal";
      els.status.textContent = "Canal removido da grade.";
      els.empty.style.display = "";
    }
    channels = channels.filter(item => item.id !== channel.id);
    favorites.delete(channel.id);
    if (localStorage.getItem("flavio-tv-last-channel-id") === channel.id) localStorage.removeItem("flavio-tv-last-channel-id");
    save();
    render();
  }
  function stopIfCurrentChannel(channel, statusMessage) {
    if (String(currentChannelId) !== String(channel.id)) return;
    playbackAttempt++;
    stopCurrentPlayback();
    currentChannelId = null;
    els.title.textContent = "Selecione um canal";
    els.status.textContent = statusMessage;
    els.empty.style.display = "";
  }
  function quarantineChannel(channel, reason = "Movido manualmente") {
    if (!channels.some(item => String(item.id) === String(channel.id))) return;
    if (!confirm("Mover \"" + channel.name + "\" para a quarentena? O canal poderá ser restaurado depois.")) return;
    stopIfCurrentChannel(channel, "Canal movido para a quarentena.");
    channels = channels.filter(item => String(item.id) !== String(channel.id));
    if (!quarantinedChannels.some(item => String(item.channel?.id) === String(channel.id))) {
      quarantinedChannels.push({channel, quarantinedAt:new Date().toISOString(), reason});
    }
    save(); render();
  }
  function restoreQuarantinedChannel(id) {
    const entry = quarantinedChannels.find(item => String(item.channel?.id) === String(id));
    if (!entry) return;
    if (channels.some(item => String(item.id) === String(id))) { alert("Este canal já está na grade principal."); return; }
    channels.push(entry.channel);
    quarantinedChannels = quarantinedChannels.filter(item => String(item.channel?.id) !== String(id));
    save(); render();
  }
  function permanentlyDeleteQuarantinedChannel(id) {
    const entry = quarantinedChannels.find(item => String(item.channel?.id) === String(id));
    if (!entry || !confirm("Excluir \"" + (entry.channel.name || "este canal") + "\" definitivamente? Esta ação não poderá ser desfeita.")) return;
    quarantinedChannels = quarantinedChannels.filter(item => String(item.channel?.id) !== String(id));
    favorites.delete(id); channelOrder = channelOrder.filter(item => String(item) !== String(id));
    save(); renderQuarantine();
  }
  function renderQuarantine() {
    const target = $("quarantine-list"), count = $("quarantine-count"), toggle = $("toggle-quarantine");
    if (!target) return;
    const visible = quarantinedChannels.filter(entry => entry?.channel && (adultUnlocked || !isAdultChannel(entry.channel)));
    if (count) count.textContent = visible.length + " canais";
    if (toggle) toggle.textContent = "🗃 Quarentena (" + quarantinedChannels.length + ")";
    target.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement("div"); empty.className = "empty-state";
      empty.textContent = quarantinedChannels.length ? "Desbloqueie a seção ADULTO para ver os canais protegidos." : "A quarentena está vazia.";
      target.append(empty); return;
    }
    visible.forEach(entry => {
      const channel = entry.channel, card = document.createElement("article"); card.className = "channel-card";
      const info = document.createElement("div"); info.className = "channel-info";
      const name = document.createElement("div"); name.className = "channel-name"; name.textContent = channel.name || "Canal sem nome";
      const meta = document.createElement("div"); meta.className = "channel-meta";
      meta.textContent = (channel.group || "Outros") + " • " + (channel.sources?.length || (channel.url ? 1 : 0)) + " fonte(s) • " + (entry.reason || "Quarentena");
      info.append(name, meta);
      const actions = document.createElement("div"); actions.className = "channel-card-actions";
      const restore = document.createElement("button"); restore.type = "button"; restore.className = "button button-outline"; restore.textContent = "↶ Restaurar";
      restore.addEventListener("click", () => restoreQuarantinedChannel(channel.id));
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "remove-channel"; remove.textContent = "🗑"; remove.title = "Excluir definitivamente";
      remove.addEventListener("click", () => permanentlyDeleteQuarantinedChannel(channel.id));
      actions.append(restore, remove); card.append(info, actions); target.append(card);
    });
  }
  $("toggle-quarantine")?.addEventListener("click", () => {
    const panel = $("quarantine-panel"); if (!panel) return;
    panel.hidden = !panel.hidden;
    if (!panel.hidden) { renderQuarantine(); panel.scrollIntoView({behavior:"smooth", block:"nearest"}); }
  });

  function exportLiveM3U() {
    // Exporta somente canais permitidos na sessão atual; a seção ADULTO só entra após desbloqueio.
    const exportable = channels.filter(channel => adultUnlocked || !isAdultChannel(channel));
    const entries = [];
    const clean = value => String(value || "").replace(/[\r\n"]/g, " ").trim();
    exportable.forEach(channel => {
      const sources = channel.sources?.length ? channel.sources : [{url:channel.url}];
      sources.forEach((source, index) => {
        const url = String(source.url || "").trim();
        if (!/^https?:\/\//i.test(url)) return;
        const name = clean(channel.name) || "Canal sem nome";
        const logo = clean(channel.logo);
        const group = clean(categoryNames[channel.group] || channel.group || "Outros");
        const id = clean(channel.id);
        const extra = sources.length > 1 && source.sourceName ? " (" + clean(source.sourceName) + ")" : "";
        entries.push('#EXTINF:-1 tvg-id="' + id + '" tvg-name="' + name + '" tvg-logo="' + logo + '" group-title="' + group + '",' + name + extra + "\n" + url);
      });
    });
    const status = $("export-m3u-status");
    if (!entries.length) {
      if (status) status.textContent = "Nenhum endereço HTTP/HTTPS disponível para exportar.";
      return;
    }
    const content = "#EXTM3U\n" + entries.join("\n") + "\n";
    const blob = new Blob(["\uFEFF", content], {type:"audio/x-mpegurl;charset=utf-8"});
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = "flavio-tv-canais-ao-vivo.m3u";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    if (status) status.textContent = entries.length + " endereço(s) exportado(s) para flavio-tv-canais-ao-vivo.m3u.";
  }
  let verifyCancelled = false;
  let verifyCurrentController = null;
  const cancelVerifyButton = $("cancel-verify-channels");
  if (cancelVerifyButton) {
    cancelVerifyButton.addEventListener("click", () => {
      verifyCancelled = true;
      if (verifyCurrentController) verifyCurrentController.abort();
      cancelVerifyButton.disabled = true;
      cancelVerifyButton.textContent = "Cancelando...";
    });
  }
  async function verifyChannels() {
    const candidates = channels.filter(channel => adultUnlocked || !isAdultChannel(channel));
    if (!candidates.length) { alert("Não há canais nesta seção para verificar."); return; }
    if (!confirm("Verificar " + candidates.length + " canais? A verificação testa o acesso aos endereços. Alguns servidores bloqueiam testes pelo navegador; nesses casos o resultado será inconclusivo.")) return;
    const failed = [], unknown = [];
    const button = $("verify-channels");
    verifyCancelled = false;
    if (button) { button.disabled = true; button.textContent = "Verificando..."; }
    if (cancelVerifyButton) { cancelVerifyButton.hidden = false; cancelVerifyButton.disabled = false; cancelVerifyButton.textContent = "Cancelar verificação"; }
    try {
      for (let i = 0; i < candidates.length; i++) {
        if (verifyCancelled) break;
        const channel = candidates[i];
        let result = "unknown";
        for (const source of (channel.sources?.length ? channel.sources : [{url:channel.url}])) {
          if (verifyCancelled) break;
          if (!source.url || !/^https?:\/\//i.test(source.url)) continue;
          const controller = new AbortController();
          verifyCurrentController = controller;
          const timer = setTimeout(() => controller.abort(), 7000);
          try {
            const response = await fetch(source.url, {method:"HEAD", mode:"cors", cache:"no-store", signal:controller.signal});
            if (response.ok) { result = "ok"; break; }
            // 403, 429 e bloqueios não provam que o canal esteja fora do ar.
            if ([404,410].includes(response.status) && result !== "ok") result = "failed";
            else if (result !== "ok") result = "unknown";
          } catch (_) {
            if (!verifyCancelled && result !== "failed") result = "unknown";
          } finally {
            clearTimeout(timer);
            if (verifyCurrentController === controller) verifyCurrentController = null;
          }
        }
        if (verifyCancelled) break;
        if (result === "ok") channel.availability = "active";
        else if (result === "failed") { channel.availability = "inactive"; failed.push(channel); }
        else { channel.availability = "unknown"; unknown.push(channel); }
        if (button) button.textContent = "Verificando " + (i + 1) + "/" + candidates.length;
      }
      if (verifyCancelled) {
        alert("Verificação cancelada. Nenhum canal foi removido.");
        return;
      }
      save();
      render();
      let message = "Verificação concluída.\n\nCanais confirmados ativos: " + candidates.filter(channel => channel.availability === "active").length + "\nEndereços indisponíveis (404/410): " + failed.length + "\nNão foi possível confirmar (CORS/bloqueio/servidor): " + unknown.length;
      if (failed.length && confirm(message + "\n\nDeseja revisar e excluir os canais que responderam com erro?")) {
        for (const channel of failed) {
          if (!channels.some(item => item.id === channel.id)) continue;
          if (confirm("Excluir \"" + channel.name + "\"?")) removeChannel(channel);
        }
      } else alert(message);
    } finally {
      verifyCurrentController = null;
      if (button) { button.disabled = false; button.textContent = "🔎 Verificar canais"; }
      if (cancelVerifyButton) { cancelVerifyButton.hidden = true; cancelVerifyButton.disabled = false; cancelVerifyButton.textContent = "Cancelar verificação"; }
    }
  }
  // Testador independente de arquivos M3U/TXT: não altera canais nem listas salvas.
  const testerFile = $("m3u-tester-file");
  const testerStart = $("m3u-tester-start");
  if (testerFile && testerStart) {
    testerStart.disabled = !testerFile.files?.length;
    testerFile.addEventListener("change", () => {
      const file = testerFile.files?.[0];
      testerStart.disabled = !file;
      if (testerStatus) testerStatus.textContent = file
        ? "Arquivo selecionado: " + file.name + " (" + (file.size / 1024 / 1024).toFixed(1) + " MB). Clique em Testar links."
        : "Selecione um arquivo M3U ou TXT para começar.";
      if (testerSummary) testerSummary.hidden = true;
    });
  }
  const testerCancel = $("m3u-tester-cancel");
  const testerExport = $("m3u-tester-export");
  const testerExportAll = $("m3u-tester-export-all");
  const testerStatus = $("m3u-tester-status");
  const testerSummary = $("m3u-tester-summary");
  const testerBody = $("m3u-tester-results");
  let testerResults = [];
  let testerCancelled = false;
  let testerPreviewHls = null;
  let testerPreviewDash = null;
  let testerPreviewFlv = null;
  const testerPreview = $("m3u-tester-preview");
  const testerVideo = $("m3u-tester-video");
  const testerPreviewTitle = $("m3u-tester-preview-title");
  const testerPreviewStatus = $("m3u-tester-preview-status");
  function stopTesterPreview() {
    try { testerVideo.pause(); } catch (_) {}
    if (testerPreviewHls) { try { testerPreviewHls.destroy(); } catch (_) {} testerPreviewHls=null; }
    if (testerPreviewDash) { try { testerPreviewDash.reset(); } catch (_) {} testerPreviewDash=null; }
    if (testerPreviewFlv) { try { testerPreviewFlv.pause(); testerPreviewFlv.unload(); testerPreviewFlv.detachMediaElement(); testerPreviewFlv.destroy(); } catch (_) {} testerPreviewFlv=null; }
    testerVideo.removeAttribute("src");
    testerVideo.load();
  }
  let testerCurrentItem = null;
  async function loadTesterPreviewUrl(url, label) {
    stopTesterPreview();
    const startedAt = performance.now();
    testerPreviewStatus.textContent = label || "Conectando à transmissão...";
    testerVideo.preload = "auto";
    const markTesterPlaybackError = (detail) => {
      testerPreviewStatus.textContent = detail;
      if (testerCurrentItem) {
        testerCurrentItem.status = "error";
        testerCurrentItem.detail = "Erro confirmado na tentativa de reprodução: " + detail;
        if (!testerResults.some(x => x.url === testerCurrentItem.url)) testerResults.push(testerCurrentItem);
        renderTesterRows();
      }
    };
    testerVideo.onerror = () => markTesterPlaybackError("O player não conseguiu decodificar ou receber o vídeo. A origem, o formato ou a autorização podem impedir a reprodução.");
    testerVideo.onplaying = () => {
      const seconds = ((performance.now() - startedAt) / 1000).toFixed(1);
      testerPreviewStatus.textContent = "Reproduzindo • iniciou em " + seconds + " s.";
      if (testerCurrentItem) {
        testerCurrentItem.status = "active";
        testerCurrentItem.detail = "✓ Reprodução confirmada no player";
        if (!testerResults.some(x => x.url === testerCurrentItem.url)) testerResults.push(testerCurrentItem);
        renderTesterRows();
        if (testerExport) testerExport.disabled = false;
        if (testerExportAll) testerExportAll.disabled = false;
      }
    };
    testerVideo.onwaiting = () => {
      testerPreviewStatus.textContent = "Carregando transmissão...";
    };
    testerVideo.oncanplay = () => {
      if (testerVideo.paused) testerPreviewStatus.textContent = "Vídeo pronto. Iniciando reprodução...";
    };
    try {
      if (/\.flv($|[?#])/i.test(url)) {
        if (!window.flvjs || !window.flvjs.isSupported()) {
          testerPreviewStatus.textContent = "Link FLV reconhecido e testado. Este navegador não oferece suporte à reprodução FLV neste dispositivo.";
          return;
        }
        let flvUrl = url;
        let flvViaWorker = false;
        if (testerUseWorker?.checked) {
          try {
            flvUrl = testerRequestUrl(url, "GET");
            flvViaWorker = flvUrl !== url;
          } catch (workerError) {
            testerPreviewStatus.textContent = workerError.message || "Endereço do Worker inválido.";
            return;
          }
        }
        testerPreviewFlv = window.flvjs.createPlayer(
          { type: "flv", url: flvUrl, isLive: true },
          { enableStashBuffer: false, stashInitialSize: 128, lazyLoad: false, autoCleanupSourceBuffer: true }
        );
        testerPreviewFlv.attachMediaElement(testerVideo);
        testerPreviewFlv.on(window.flvjs.Events.ERROR, (errorType, errorDetail) => {
          const detail = String(errorDetail || errorType || "erro não identificado");
          testerPreviewStatus.textContent = "Falha FLV (" + detail + "). " +
            (flvViaWorker ? "O Worker respondeu, mas não entregou um fluxo FLV compatível; " : "A origem não entregou um fluxo FLV compatível; ") +
            "confira se o endereço é HTTP-FLV contínuo e se o servidor permite reprodução.";
        });
        testerPreviewFlv.on(window.flvjs.Events.LOADING_COMPLETE, () => {
          testerPreviewStatus.textContent = "A origem encerrou o fluxo FLV.";
        });
        testerPreviewFlv.load();
        testerPreviewStatus.textContent = flvViaWorker ? "Carregando FLV pelo Worker Cloudflare..." : "Carregando transmissão FLV...";
      } else if (/\.mpd($|[?#])/i.test(url) && window.dashjs) {
        testerPreviewDash = window.dashjs.MediaPlayer().create();
        testerPreviewDash.initialize(testerVideo, url, true);
        testerPreviewStatus.textContent = "Carregando manifesto DASH...";
      } else if (/\.m3u8($|[?#])/i.test(url) && window.Hls && Hls.isSupported()) {
        testerPreviewHls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          startFragPrefetch: true,
          capLevelToPlayerSize: true,
          maxBufferLength: 12,
          maxMaxBufferLength: 24,
          backBufferLength: 12
        });
        testerPreviewHls.on(Hls.Events.MANIFEST_PARSED, () => {
          testerPreviewStatus.textContent = "Lista recebida. Preparando vídeo...";
          testerVideo.play().catch(() => {
            testerPreviewStatus.textContent = "Vídeo pronto. Toque em Play para iniciar.";
          });
        });
        testerPreviewHls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) markTesterPlaybackError("Falha HLS (" + data.type + "). Verifique disponibilidade, autorização ou compatibilidade da origem.");
        });
        testerPreviewHls.loadSource(url);
        testerPreviewHls.attachMedia(testerVideo);
      } else {
        testerVideo.src = url;
        testerVideo.load();
      }
      try {
        await testerVideo.play();
      } catch (_) {
        testerPreviewStatus.textContent = "Aguardando dados do vídeo. Se não iniciar sozinho, toque em Play.";
      }
    } catch (error) {
      testerPreviewStatus.textContent = "Não foi possível iniciar o player: " + (error.message || "erro de reprodução");
    }
  }
  async function previewTesterLink(item) {
    if (!item || !["active","unknown"].includes(item.status)) return;
    testerCurrentItem=item;
    if(!isTesterPlayableUrl(item.url)) {
      testerPreview.hidden=false;
      testerPreviewTitle.textContent=item.name || "Pré-visualização";
      testerPreviewStatus.textContent="Este endereço é uma página ou formato não reconhecido como mídia. Não será aberto como vídeo.";
      return;
    }
    stopTesterPreview();
    // Move o player para o body: evita que overflow/transform dos painéis impeçam o position:fixed.
    if (testerPreview.parentElement !== document.body) document.body.appendChild(testerPreview);
    // Aplicar o posicionamento diretamente no elemento, sem depender do CSS externo.
    const compactMobile = window.innerWidth <= 600;
    const floatingStyles = {
      position:"fixed", right:compactMobile?"8px":"18px",
      bottom:compactMobile?"72px":"82px",
      left:"auto", top:"auto", width:compactMobile?"min(285px, calc(100vw - 16px))":"min(340px, calc(100vw - 36px))",
      maxWidth:compactMobile?"calc(100vw - 16px)":"calc(100vw - 36px)",
      height:"auto", maxHeight:compactMobile?"210px":"260px",
      overflow:"auto", margin:"0", padding:compactMobile?"8px":"10px",
      border:"1px solid rgba(80,205,255,.7)", borderRadius:"13px",
      background:"rgba(12,18,32,.98)", boxShadow:"0 10px 34px rgba(0,0,0,.6)",
      zIndex:"2147483000", boxSizing:"border-box"
    };
    Object.entries(floatingStyles).forEach(([key,value])=>testerPreview.style.setProperty(key.replace(/[A-Z]/g,m=>"-"+m.toLowerCase()),value,"important"));
    testerVideo.style.setProperty("width","100%","important");
    testerVideo.style.setProperty("height",compactMobile?"112px":"145px","important");
    testerVideo.style.setProperty("min-height",compactMobile?"112px":"145px","important");
    testerVideo.style.setProperty("max-height",compactMobile?"112px":"145px","important");
    testerVideo.style.setProperty("object-fit","contain","important");
    testerPreview.hidden=false;
    testerPreviewTitle.textContent=item.name || "Pré-visualização";
    const proxyButton=$("m3u-tester-proxy");
    if(proxyButton) proxyButton.hidden=!/\.m3u8($|[?#])/i.test(item.url);
    if(!isTesterPlayableUrl(item.url)) {
      testerPreviewStatus.textContent="Este endereço não tem extensão de mídia reconhecida. Não será aberto como vídeo.";
      return;
    }
    await loadTesterPreviewUrl(item.url,/\.flv($|[?#])/i.test(item.url)?"Tentando reprodução FLV...":"Tentando reprodução direta...");
  }
  async function previewTesterViaProxy() {
    if (!testerCurrentItem) return;
    const original=testerCurrentItem.url;
    if (!/\.m3u8($|[?#])/i.test(original)) {
      testerPreviewStatus.textContent="O modo alternativo do Worker está preparado para HLS (.m3u8). Outros formatos continuam em reprodução direta.";
      return;
    }
    const proxy=(getTesterWorkerUrl() || localStorage.getItem("flavio-tv-proxy") || "https://yellow-band-f965.flaviolcm1.workers.dev").trim();
    try {
      const worker=new URL(proxy);
      if (worker.protocol!=="https:" || !worker.hostname.endsWith(".workers.dev")) throw new Error();
      worker.searchParams.set("stream","1");
      worker.searchParams.set("url",original);
      await loadTesterPreviewUrl(worker.toString(),"Tentando reprodução HLS pelo proxy...");
    } catch (_) {
      testerPreviewStatus.textContent="Endereço do Worker inválido. Confira a configuração do proxy nas opções de importação.";
    }
  }
  $("m3u-tester-proxy")?.addEventListener("click",previewTesterViaProxy);
  $("m3u-tester-preview-close")?.addEventListener("click",()=>{stopTesterPreview();testerPreview.hidden=true;testerPreviewStatus.textContent="Pré-visualização fechada.";});
  const testerWorkerUrl = $("m3u-tester-worker-url");
  const testerUseWorker = $("m3u-tester-use-worker");
  if (testerWorkerUrl) testerWorkerUrl.value = localStorage.getItem("flavio-tv-tester-worker") || localStorage.getItem("flavio-tv-proxy") || "https://yellow-band-f965.flaviolcm1.workers.dev";
  function getTesterWorkerUrl() {
    const value = (testerWorkerUrl?.value || "").trim();
    if (testerWorkerUrl) localStorage.setItem("flavio-tv-tester-worker", value);
    return value;
  }
  function testerRequestUrl(url, method = "GET") {
    if (!testerUseWorker?.checked) return url;
    const workerValue = getTesterWorkerUrl();
    const worker = new URL(workerValue);
    if (worker.protocol !== "https:" || !worker.hostname.endsWith(".workers.dev")) throw new Error("Informe um endereço HTTPS válido do seu Worker Cloudflare.");
    worker.searchParams.set("url", url);
    return worker.toString();
  }
  const testerSingleUrl = $("m3u-tester-single-url");
  const testerSingleAuthorized = $("m3u-tester-authorized");
  const testerSingleStart = $("m3u-tester-single-start");
  if (testerSingleStart) testerSingleStart.addEventListener("click", async () => {
    const url = (testerSingleUrl?.value || "").trim();
    let parsed;
    try { parsed = new URL(url); } catch (_) { testerStatus.textContent = "Cole um endereço válido."; return; }
    if (!["http:","https:"].includes(parsed.protocol)) { testerStatus.textContent = "Use um endereço HTTP ou HTTPS."; return; }
    if (isTesterImageUrl(url)) { testerStatus.textContent = "Este endereço é uma imagem, não uma transmissão de vídeo."; return; }
    testerSingleStart.disabled = true;
    testerSingleStart.textContent = "Testando...";
    testerStatus.textContent = "Consultando o endereço individual...";
    try {
      const filePath = parsed.pathname.toLowerCase();
      const isPlaylistFile = /\.(?:m3u|txt)$/.test(filePath);
      if (isPlaylistFile) {
        testerStatus.textContent = "Lendo a playlist M3U/TXT (não é um vídeo)...";
        const playlistText = await fetchText(url, 30000, testerUseWorker?.checked ? getTesterWorkerUrl() : "");
        testerResults = parseTesterFile(playlistText).map(item => ({
          ...item,
          authorized: !!testerSingleAuthorized?.checked
        }));
        if (!testerResults.length) {
          testerSummary.hidden = false;
          testerSummary.textContent = "O endereço respondeu, mas não foram encontrados links de mídia no conteúdo. Confira se o arquivo é uma playlist M3U válida.";
          testerStatus.textContent = "Playlist lida; nenhum endereço de mídia reconhecido.";
        } else {
          renderTesterRows();
          testerCancelled = false;
          testerCancel.hidden = false;
          testerCancel.disabled = false;
          testerSingleStart.disabled = true;
          let next = 0, done = 0;
          testerStatus.textContent = "Playlist lida: " + testerResults.length + " links. Verificando os endereços...";
          const checkWorker = async () => {
            while (!testerCancelled) {
              const index = next++;
              if (index >= testerResults.length) return;
              const result = await checkTesterUrl(testerResults[index].url);
              testerResults[index] = { ...testerResults[index], ...result };
              updateTesterRow(testerResults[index]);
              done++;
              testerStatus.textContent = "Verificando canais: " + done + " de " + testerResults.length + "...";
              if (done % 8 === 0 || done === testerResults.length) {
                renderTesterRows();
                await new Promise(resolve => setTimeout(resolve, 0));
              }
            }
          };
          try {
            await Promise.all(Array.from({ length: Math.min(8, testerResults.length) }, checkWorker));
          } finally {
            testerSingleStart.disabled = false;
            testerCancel.hidden = true;
            testerCancel.disabled = false;
          }
          const active = testerResults.filter(x => x.status === "active").length;
          const inactive = testerResults.filter(x => x.status === "inactive").length;
          const unknown = testerResults.filter(x => x.status === "unknown" || x.status === "pending").length;
          renderTesterRows();
          testerSummary.hidden = false;
          testerSummary.textContent = "Lista analisada: " + testerResults.length + " links • Acesso HTTP: " + active + " • Não encontrados: " + inactive + " • Inconclusivos: " + unknown + ". Acesso HTTP não garante reprodução.";
          testerStatus.textContent = testerCancelled ? "Verificação interrompida; resultados parciais mantidos." : "Verificação da playlist concluída.";
        }
      } else {
        const result = await checkTesterUrl(url);
        const item = {name:decodeURIComponent(parsed.pathname.split("/").filter(Boolean).pop() || "Link individual"),url,group:"Teste individual",category:"outros",authorized:!!testerSingleAuthorized?.checked,...result};
        testerResults = [item];
        renderTesterRows();
        testerSummary.hidden = false;
        testerSummary.textContent = "Resultado: " + result.detail + ". A resposta HTTP não garante que o vídeo reproduza.";
        testerStatus.textContent = "Teste individual concluído.";
        if (item.status === "active" || item.status === "unknown") await previewTesterLink(item);
      }
    } catch (error) {
      testerStatus.textContent = "Falha ao ler/testar: " + (error.message || "erro desconhecido") + ". Se for CORS, configure o Worker próprio nas opções de importação.";
    } finally {
      testerSingleStart.disabled = false;
      testerSingleStart.textContent = "Testar este link";
    }
  });
  if (testerFile) testerFile.addEventListener("change", () => {
    const file = testerFile.files && testerFile.files[0];
    testerStart.disabled = !file;
    testerStatus.textContent = file ? "Arquivo selecionado: " + file.name : "Aguardando arquivo.";
    testerExport.disabled = true;
    testerSummary.hidden = true;
    testerBody.replaceChildren();
    const row = document.createElement("tr"), cell = document.createElement("td");
    cell.colSpan = 3; cell.className = "muted"; cell.textContent = "Pronto para testar.";
    row.append(cell); testerBody.append(row);
    testerResults = [];
  });
  function classifyTesterCategory(name, group) {
    const text=(String(group||"")+" "+String(name||"")).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    if (/infantil|kids|crianca|cartoon|desenho|disney junior|nick jr|baby tv/.test(text)) return "infantil";
    if (/esporte|sport|futebol|football|soccer|nba|nfl|ufc|combate|espn|fox sports|premiere|sportv|tenis/.test(text)) return "esportes";
    if (/\b(filme|filmes|movie|cinema|vod movie)\b/.test(text)) return "filmes";
    if (/\b(serie|series|season|temporada|episodio|episode)\b/.test(text)) return "series";
    if (/\b(ao vivo|live|tv aberta|noticia|news|canal|canais)\b/.test(text)) return "ao-vivo";
    return "outros";
  }
  function isTesterImageUrl(url) {
    return /\.(?:png|jpe?g|webp|gif|svg|avif|ico)(?:$|[?#])/i.test(String(url||""));
  }
  function isTesterPlayableUrl(url) {
    try {
      const path = new URL(url).pathname.toLowerCase();
      return /\.(?:flv|m3u8|mpd|mp4|m4v|webm|ts|mkv|mov|mp3|aac|mpg|mpeg|wmv|asf)$/.test(path);
    } catch (_) { return false; }
  }
  function parseTesterFile(raw) {
    const normalized=String(raw||"")
      .replace(/^\uFEFF/,"")
      .replace(/\\uFEFF/gi,"")
      .replace(/\\+r\\+n/gi,"\n")
      .replace(/\\+n/gi,"\n")
      .replace(/\\+r/gi,"\n")
      .replace(/\\+t/gi,"\t");
    const lines=normalized.split(/\r?\n/);
    const found=[];
    let pendingName="",pendingGroup="",expectingMediaUrl=false;
    const urlPattern=/https?:\/\/[^\s"'<>]+/ig;
    const addMedia=(candidate,name,group)=>{
      const cleaned=String(candidate||"").replace(/[),.;]+$/,"").trim();
      let parsed;
      try { parsed=new URL(cleaned); } catch (_) { return; }
      if (!["http:","https:"].includes(parsed.protocol) || isTesterImageUrl(cleaned)) return;
      const mediaUrl=parsed.href;
      const category=classifyTesterCategory(name,group);
      found.push({name:name||"Link "+(found.length+1),url:mediaUrl,group:group||"",category,status:"pending",detail:"Aguardando"});
    };
    for(const original of lines) {
      const line=original.trim();
      if(!line) continue;
      if(line.startsWith("#EXTINF")) {
        const comma=line.lastIndexOf(",");
        pendingName=comma>=0?line.slice(comma+1).trim():(line.match(/tvg-name="([^"]+)"/i)?.[1]||"Sem nome");
        pendingGroup=line.match(/group-title="([^"]*)"/i)?.[1]||"";
        if(!pendingName || pendingName==="Sem nome") pendingName=line.match(/tvg-name="([^"]+)"/i)?.[1]||pendingName;
        expectingMediaUrl=true;
        continue;
      }
      // Metadados M3U (incluindo tvg-logo) nunca são endereços de transmissão.
      if(line.startsWith("#") || /(?:tvg-logo|group-title|tvg-id|tvg-name)\s*=/i.test(line)) continue;
      const urls=line.match(urlPattern);
      if(!urls) {
        if(!/^https?:\/\//i.test(line)) pendingName=line.split(/[|,\t;]/)[0].trim()||pendingName;
        continue;
      }
      const parts=line.split(/[|,\t;]/);
      const explicitName=parts.length>1 && !/^https?:\/\//i.test(parts[0].trim()) ? parts[0].trim() : "";
      for(const rawUrl of urls) {
        const url=rawUrl.replace(/[),.;]+$/,"");
        if(isTesterImageUrl(url)) continue;
        // Em M3U, somente a linha imediatamente posterior ao EXTINF é a mídia.
        // Em TXT/linhas simples, aceita o endereço quando não há metadados de logo.
        if(expectingMediaUrl || explicitName || !/(?:tvg-logo|group-title)\s*=/i.test(line)) {
          addMedia(url,explicitName||pendingName||"Link "+(found.length+1),pendingGroup);
          expectingMediaUrl=false;
          pendingName=""; pendingGroup="";
        }
      }
    }
    const unique=new Map();
    found.forEach(item=>{if(!unique.has(item.url)) unique.set(item.url,item);});
    return Array.from(unique.values());
  }
  const testerCategoryLabels={esportes:"Esportes",infantil:"Infantil",filmes:"Filmes",series:"Séries","ao-vivo":"Canais ao vivo",outros:"Outros"};
  const testerRowMap = new Map();
  function renderTesterRows() {
    testerRowMap.clear();
    testerBody.replaceChildren();
    const selectedCategory=$("m3u-tester-category")?.value||"all";
    const visible=testerResults.filter(item=>selectedCategory==="all"||item.category===selectedCategory);
    if(!visible.length) {
      const row=document.createElement("tr"),cell=document.createElement("td");
      cell.colSpan=3; cell.className="muted";
      cell.textContent=testerResults.length?"Nenhum link nesta categoria.":"Nenhum link encontrado no arquivo.";
      row.append(cell); testerBody.append(row); return;
    }
    visible.forEach(item=>{
      const row=document.createElement("tr");
      const name=document.createElement("td");
      const title=document.createElement("div"); title.textContent=item.name; name.append(title);
      if(item.authorized) {
        const authorization=document.createElement("span");
        authorization.className="tester-authorized-badge";
        authorization.textContent="✓ Autorizado";
        name.append(authorization);
      }
      const category=document.createElement("select");
      category.className="tester-row-category";
      Object.entries(testerCategoryLabels).forEach(([value,label])=>{
        const option=document.createElement("option"); option.value=value; option.textContent=label;
        option.selected=item.category===value; category.append(option);
      });
      category.setAttribute("aria-label","Categoria de "+item.name);
      category.addEventListener("change",()=>{
        item.category=category.value;
        item.group=testerCategoryLabels[item.category];
        updateTesterCategorySummary();
        if(selectedCategory!=="all"&&selectedCategory!==item.category) renderTesterRows();
      });
      name.append(category);
      const url=document.createElement("td"); url.className="tester-url"; url.textContent=item.url;
      const status=document.createElement("td"); status.className="tester-status tester-"+item.status;
      status.textContent=item.detail;
      if(item.status==="active"||item.status==="unknown"||item.status==="error") {
        const preview=document.createElement("button");
        preview.type="button"; preview.className="button button-outline tester-preview-button";
        preview.textContent=/\.flv($|[?#])/i.test(item.url)?"▶ Testar FLV":(item.status==="active"?"▶ Visualizar":"▶ Tentar novamente");
        preview.addEventListener("click",()=>previewTesterLink(item));
        status.append(document.createTextNode(" "),preview);
      }
      row.append(name,url,status); testerBody.append(row);
      testerRowMap.set(item.url,row);
    });
    if(testerExport) testerExport.disabled=!testerResults.some(x=>x.status==="active"&&(selectedCategory==="all"||x.category===selectedCategory));
    updateTesterCategorySummary();
  }
  function updateTesterRow(item) {
    const row=testerRowMap.get(item.url);
    if(!row) return;
    const status=row.cells[2];
    if(!status) return;
    status.className="tester-status tester-"+item.status;
    status.replaceChildren(document.createTextNode(item.detail||"Resultado recebido"));
    if((item.status==="active"||item.status==="unknown"||item.status==="error") && isTesterPlayableUrl(item.url)) {
      const preview=document.createElement("button");
      preview.type="button";
      preview.className="button button-outline tester-preview-button";
      preview.textContent=/\.flv($|[?#])/i.test(item.url)?"▶ Testar FLV":(item.status==="active"?"▶ Abrir agora":"▶ Tentar novamente");
      preview.addEventListener("click",()=>previewTesterLink(item));
      status.append(document.createTextNode(" "),preview);
    }
    const selectedCategory=$("m3u-tester-category")?.value||"all";
    if(testerExport) testerExport.disabled=!testerResults.some(x=>x.status==="active"&&(selectedCategory==="all"||x.category===selectedCategory));
    if(testerExportAll) testerExportAll.disabled=!testerResults.some(x=>x.status==="active");
  }
  function updateTesterCategorySummary() {
    const summary=$("m3u-tester-category-summary");
    if(summary) summary.textContent=Object.entries(testerCategoryLabels).map(([key,label])=>{
      const count=testerResults.filter(x=>x.category===key&&x.status==="active").length;
      return label+": "+count;
    }).join(" • ");
    if(testerExportAll) testerExportAll.disabled=!testerResults.some(x=>x.status==="active");
    document.querySelectorAll("[data-export-category]").forEach(button=>{
      button.disabled=!testerResults.some(x=>x.category===button.dataset.exportCategory&&x.status==="active");
    });
  }
  function exportTesterCategory(category) {
    const valid=testerResults.filter(x=>x.status==="active"&&(category==="all"||x.category===category));
    if(!valid.length) return;
    const content="#EXTM3U\\n"+valid.map(x=>{
      const group=testerCategoryLabels[x.category]||"Outros";
      const safeName=String(x.name||"Canal").replace(/[\\r\\n,"]/g," ");
      return '#EXTINF:-1 group-title="'+group+'",'+safeName+"\\n"+x.url;
    }).join("\\n")+"\\n";
    const blob=new Blob(["\\uFEFF",content],{type:"audio/x-mpegurl;charset=utf-8"});
    const url=URL.createObjectURL(blob),link=document.createElement("a");
    link.href=url; link.download="flavio-tv-"+(category==="all"?"validos":category)+".m3u";
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function checkTesterUrl(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const requestUrl = testerRequestUrl(url, "HEAD");
      let response = await fetch(requestUrl,{method:"HEAD",mode:"cors",cache:"no-store",credentials:"omit",signal:controller.signal});
      if ([405,501].includes(response.status)) {
        response = await fetch(requestUrl,{method:"GET",headers:{Range:"bytes=0-0"},mode:"cors",cache:"no-store",credentials:"omit",signal:controller.signal});
      }
      if (response.ok) return {status:"unknown",detail:"HTTP "+response.status+" respondeu; reprodução ainda não confirmada"};
      if ([404,410].includes(response.status)) return {status:"inactive",detail:"Não encontrado / removido ("+response.status+")"};
      if ([401,403].includes(response.status)) return {status:"unknown",detail:"Acesso negado ou requer autorização ("+response.status+")"};
      if (response.status===429) return {status:"unknown",detail:"Limite de requisições (429); tente mais tarde"};
      if (response.status>=500) return {status:"unknown",detail:"Erro no servidor de origem ("+response.status+")"};
      return {status:"unknown",detail:"Resposta HTTP não conclusiva ("+response.status+")"};
    } catch (error) {
      return {status:"unknown",detail:error.name === "AbortError" ? "Tempo esgotado; servidor não respondeu em 8 segundos" : "CORS ou falha de rede; o navegador não permite distinguir com certeza"};
    } finally { clearTimeout(timeout); }
  }
  if (testerStart) testerStart.addEventListener("click", async () => {
    const file = testerFile.files && testerFile.files[0];
    if (!file) return;
    if (file.size > 250*1024*1024) { testerStatus.textContent="O arquivo ultrapassa o limite de 250 MB do Testador."; return; }
    testerStart.disabled=true; testerCancelled=false; testerResults=[];
    testerBody.replaceChildren();
    testerSummary.hidden=true;
    testerCancel.hidden=false; testerCancel.disabled=false; testerCancel.textContent="Cancelar";
    testerStatus.textContent="Abrindo arquivo em modo econômico...";
    const BATCH_SIZE=100, CONCURRENCY=4;
    let pendingName="", pendingGroup="", expectingMedia=false;
    let totalRead=0, tested=0, active=0, inactive=0, unknown=0;
    let batch=[], batchUrls=new Set();
    const urlPattern=/https?:\/\/[^\s"'<>]+/ig;
    const processBatch=async()=>{
      if(!batch.length || testerCancelled) return;
      const current=batch;
      batch=[]; batchUrls=new Set();
      let next=0;
      const workers=Array.from({length:Math.min(CONCURRENCY,current.length)},async()=>{
        while(!testerCancelled) {
          const index=next++;
          if(index>=current.length) return;
          const result=await checkTesterUrl(current[index].url);
          const item={...current[index],...result};
          tested++;
          testerResults.push(item);
          if(item.status==="active") active++;
          else if(item.status==="inactive") inactive++;
          else unknown++;
        }
      });
      await Promise.all(workers);
      renderTesterRows();
      testerStatus.textContent="Lotes de 100 • lidos: "+totalRead+" • testados: "+tested+" • ativos: "+active+".";
      testerSummary.hidden=false;
      testerSummary.textContent="Até agora: "+active+" funcionando • "+inactive+" indisponíveis • "+unknown+" inconclusivos.";
      testerExport.disabled=active===0;
      testerExportAll.disabled=active===0;
    };
    const processLine=async(line)=>{
      const value=line.trim();
      if(!value) return;
      if(value.startsWith("#EXTINF")) {
        const comma=value.lastIndexOf(",");
        pendingName=comma>=0?value.slice(comma+1).trim():(value.match(/tvg-name="([^"]+)"/i)?.[1]||"Sem nome");
        pendingGroup=value.match(/group-title="([^"]*)"/i)?.[1]||"";
        expectingMedia=true;
        return;
      }
      if(value.startsWith("#")) return;
      const urls=value.match(urlPattern);
      if(!urls) return;
      const parts=value.split(/[|,\t;]/);
      const explicitName=parts.length>1&&!/^https?:\/\//i.test(parts[0].trim())?parts[0].trim():"";
      for(const rawUrl of urls) {
        const url=rawUrl.replace(/[),.;]+$/,"");
        if(isTesterImageUrl(url)) continue;
        if(!expectingMedia && !explicitName && /(?:tvg-logo|group-title)\s*=/i.test(value)) continue;
        let parsed; try { parsed=new URL(url); } catch (_) { continue; }
        if(!["http:","https:"].includes(parsed.protocol)) continue;
        const normalized=parsed.href;
        if(batchUrls.has(normalized)) continue;
        batchUrls.add(normalized);
        const name=explicitName||pendingName||"Link "+(totalRead+1);
        batch.push({name,url:normalized,group:pendingGroup,category:classifyTesterCategory(name,pendingGroup),status:"pending",detail:"Aguardando"});
        totalRead++;
        expectingMedia=false; pendingName=""; pendingGroup="";
        if(batch.length>=BATCH_SIZE) await processBatch();
        if(testerCancelled) return;
      }
    };
    try {
      if(!file.stream || !file.stream().getReader) throw new Error("Seu navegador não oferece leitura em fluxo. Atualize o Chrome.");
      const reader=file.stream().getReader();
      const decoder=new TextDecoder();
      let carry="", bytesRead=0;
      while(!testerCancelled) {
        const {value,done}=await reader.read();
        if(done) break;
        bytesRead+=value.byteLength;
        const textChunk=carry+decoder.decode(value,{stream:true});
        const lines=textChunk.split(/\r?\n/);
        carry=lines.pop()||"";
        for(const line of lines) {
          await processLine(line);
          if(testerCancelled) break;
        }
        testerStatus.textContent="Leitura em fluxo: "+(bytesRead/1024/1024).toFixed(1)+" / "+(file.size/1024/1024).toFixed(1)+" MB • "+tested+" links testados.";
      }
      carry+=decoder.decode();
      if(carry.trim()&&!testerCancelled) await processLine(carry);
      if(batch.length&&!testerCancelled) await processBatch();
      testerSummary.hidden=false;
      testerSummary.textContent="Resultado: "+tested+" testados • "+active+" funcionando • "+inactive+" indisponíveis • "+unknown+" inconclusivos. A tabela e a exportação mantêm somente links ativos.";
      testerStatus.textContent=testerCancelled
        ?"Teste cancelado. Os links ativos encontrados permanecem disponíveis."
        :"Processamento concluído. Foram testados "+tested+" links em lotes de 100.";
      testerExport.disabled=active===0;
      testerExportAll.disabled=active===0;
    } catch(error) {
      testerStatus.textContent="Falha ao ler/testar o arquivo: "+(error.message||"erro desconhecido");
    } finally {
      testerStart.disabled=false;
      testerCancel.hidden=true; testerCancel.disabled=false; testerCancel.textContent="Cancelar";
    }
  });
  if (testerCancel) testerCancel.addEventListener("click",()=>{testerCancelled=true;testerCancel.disabled=true;testerCancel.textContent="Cancelando...";});
  $("m3u-tester-category")?.addEventListener("change",renderTesterRows);
  if(testerExport) testerExport.addEventListener("click",()=>exportTesterCategory($("m3u-tester-category")?.value||"all"));
  if(testerExportAll) testerExportAll.addEventListener("click",()=>exportTesterCategory("all"));
  document.querySelectorAll("[data-export-category]").forEach(button=>button.addEventListener("click",()=>exportTesterCategory(button.dataset.exportCategory)));
  function renderLists() {
    els.lists.replaceChildren();
    if (!lists.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "Nenhuma lista adicionada.";
      els.lists.append(empty);
      return;
    }
    const actions = document.createElement("div");
    actions.className = "list-selection-actions";
    const summary = document.createElement("span");
    summary.className = "muted small";
    const updateSummary = () => {
      const active = activeListIds.size;
      summary.textContent = active + " de " + lists.length + " listas selecionadas";
    };
    const saveSelection = () => { save(); updateSummary(); };
    const makeAction = (label, active) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-outline";
      button.textContent = label;
      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        lists.forEach(list => {
          const id = String(list.id);
          if (active) activeListIds.add(id);
          else activeListIds.delete(id);
          list.active = active;
        });
        els.lists.querySelectorAll("input[data-list-active]").forEach(input => { input.checked = active; });
        saveSelection();
      });
      return button;
    };
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "button button-primary";
    apply.textContent = "Aplicar seleção";
    apply.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      save();
      render();
    });
    const bulkUpdate = document.createElement("button");
    bulkUpdate.type = "button";
    bulkUpdate.className = "button button-primary";
    bulkUpdate.textContent = "Atualizar catálogo SAIMO";
    const bulkPicker = document.createElement("input");
    bulkPicker.type = "file";
    bulkPicker.accept = ".m3u,.m3u8,.txt";
    bulkPicker.multiple = true;
    bulkPicker.hidden = true;
    bulkUpdate.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      bulkPicker.click();
    });
    bulkPicker.addEventListener("change", async () => {
      const selectedFiles = Array.from(bulkPicker.files || []);
      bulkPicker.value = "";
      if (!selectedFiles.length) return;
      const matched = [];
      const unmatched = [];
      for (const file of selectedFiles) {
        const candidates = lists.filter(list => String(list.source || "") === file.name);
        if (candidates.length !== 1) {
          unmatched.push(file.name + (candidates.length > 1 ? " (nome duplicado nas listas)" : " (não corresponde ao nome de uma lista cadastrada)"));
          continue;
        }
        const target = candidates[0];
        if (file.size > 5 * 1024 * 1024) {
          unmatched.push(file.name + " (maior que 5 MB)");
          continue;
        }
        try {
          const raw = await file.text();
          const id = String(target.id);
          let parsed = target.format === "saimo"
            ? parseSaimoCatalog(raw, id, target.name)
            : await parseM3UInChunks(raw, id, target.name);
          if (!parsed.length) throw new Error("arquivo sem itens reconhecidos");
          parsed = parsed.map(channel => ({
            ...channel,
            contentType: target.contentType || "live",
            language: target.language || ""
          }));
          matched.push({file, target, parsed});
        } catch (error) {
          unmatched.push(file.name + " (" + (error.message || "não foi possível ler") + ")");
        }
      }
      if (!matched.length) {
        alert("Nenhuma lista foi atualizada.\n\n" + (unmatched.length ? unmatched.join("\n") : "Os arquivos selecionados não corresponderam às listas cadastradas."));
        return;
      }
      const summaryText = matched.map(item => "• " + item.target.name + " — " + item.parsed.length + " itens").join("\n");
      const warningText = unmatched.length ? "\n\nArquivos ignorados:\n" + unmatched.join("\n") : "";
      if (!confirm("Serão substituídas somente estas listas, identificadas pelo mesmo nome de arquivo cadastrado:\n\n" + summaryText + warningText + "\n\nAs outras listas e os favoritos serão preservados. Continuar?")) return;
      for (const item of matched) {
        channels = window.FlavioLists.removeListSources(channels, item.target.id);
        mergeChannels(item.parsed);
        item.target.count = item.parsed.length;
        item.target.updatedAt = new Date().toISOString();
      }
      save();
      await writeStoredChannels(channels);
      render();
      alert("Atualização concluída.\n\n" + matched.map(item => item.target.name + ": " + item.parsed.length + " itens").join("\n") + (unmatched.length ? "\n\nNão atualizados:\n" + unmatched.join("\n") : ""));
    });
    actions.append(summary, bulkUpdate, bulkPicker, makeAction("Selecionar todas", true), makeAction("Desmarcar todas", false), apply);
    els.lists.append(actions);
    lists.forEach(list => {
      const item = document.createElement("div");
      item.className = "list-card";
      const info = document.createElement("div");
      info.className = "list-card-info";
      const title = document.createElement("strong");
      title.textContent = list.name;
      const detail = document.createElement("small");
      detail.textContent = list.count + " canais • " + (list.adult ? "ADULTO • " : "TV • ") + list.source;
      info.append(title, detail);
      const controls = document.createElement("div");
      controls.className = "list-card-controls";
      // Checkbox independente, sem label envolvendo o controle, para evitar
      // duplo acionamento em navegadores móveis e WebView.
      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.className = "list-active-checkbox";
      toggle.checked = activeListIds.has(String(list.id));
      toggle.dataset.listActive = String(list.id);
      toggle.setAttribute("aria-label", "Ativar lista " + list.name);
      toggle.addEventListener("click", event => event.stopPropagation());
      toggle.addEventListener("change", event => {
        event.stopPropagation();
        const targetList = lists.find(entry => String(entry.id) === toggle.dataset.listActive);
        if (!targetList) return;
        if (toggle.checked) activeListIds.add(String(targetList.id));
        else activeListIds.delete(String(targetList.id));
        targetList.active = toggle.checked;
        saveSelection();
      });
      const toggleText = document.createElement("span");
      toggleText.className = "list-active-text";
      toggleText.textContent = "Ativa";
      const activeControl = document.createElement("div");
      activeControl.className = "list-active-toggle";
      activeControl.append(toggle, toggleText);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove-list";
      remove.textContent = "Remover";
      remove.addEventListener("click", event => {
        event.stopPropagation();
        if (!confirm("Remover esta lista e os endereços dela nos canais?")) return;
        channels = window.FlavioLists.removeListSources(channels, list.id);
        lists = lists.filter(entry => entry.id !== list.id);
        save();
        render();
      });
      const update = document.createElement("button");
      update.type = "button";
      update.className = "button button-outline";
      update.textContent = "Substituir arquivo";
      update.addEventListener("click", event => {
        event.stopPropagation();
        openDialog();
        $("list-dialog").querySelector(".eyebrow").textContent = "ATUALIZAR FONTE";
        $("list-dialog").querySelector("h2").textContent = "Atualizar " + list.name;
        $("list-name").value = list.name;
        $("list-name").readOnly = true;
        $("list-format").value = list.format === "saimo" ? "saimo" : "m3u";
        $("list-destination").value = list.adult ? "adult" : list.contentType === "movie" ? "movie" : list.contentType === "series" ? "series" : "tv";
        $("list-language").value = list.language || "dub";
        $("list-url").value = "";
        $("list-raw-text").value = "";
        $("list-file").value = "";
        $("selected-list-file").textContent = "Selecione o novo arquivo para substituir o conteúdo desta lista.";
        $("list-form").dataset.updatingListId = String(list.id);
        const submit = $("list-form").querySelector('button[type="submit"]');
        if (submit) submit.textContent = "Atualizar lista";
      });
      controls.append(activeControl, update, remove);
      item.append(info, controls);
      els.lists.append(item);
    });
    updateSummary();
  }
  function listFilterStorageKey(mode = channelMode) {
    // Cada área mantém sua própria seleção de listas: TV ao vivo, filmes e séries.
    const section = mode === "movie" ? "movies" : mode === "series" ? "series" : "live";
    return "flavio-tv-selected-list-filter-" + section;
  }
  function renderListPickerCheckboxes() {
    const host = $("list-filter-checkboxes");
    if (!host) return;
    host.replaceChildren();
    [...els.listFilter.options].forEach(option => {
      const label = document.createElement("label");
      label.className = "list-filter-check-row";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = String(option.value);
      checkbox.checked = option.selected;
      checkbox.addEventListener("change", () => {
        option.selected = checkbox.checked;
        // Salva na hora: sair da aba Filmes sem apertar OK
        // não pode perder a lista escolhida.
        try {
          const selectedIds = [...els.listFilter.selectedOptions].map(item => String(item.value));
          localStorage.setItem(listFilterStorageKey(), JSON.stringify(selectedIds));
          localStorage.setItem("flavio-tv-selected-list-filter-last",
            JSON.stringify({ section: channelMode, ids: selectedIds, savedAt: Date.now() }));
        } catch (_) {}
        const summary = $("list-filter-summary");
        if (summary) {
          const chosen = [...els.listFilter.selectedOptions].map(item => item.textContent);
          summary.textContent = chosen.length ? chosen.join(", ") : "Nenhuma lista selecionada — serão exibidas todas";
        }
      });
      const name = document.createElement("span");
      name.textContent = option.textContent;
      label.append(checkbox, name);
      host.append(label);
    });
    const summary = $("list-filter-summary");
    if (summary) {
      const chosen = [...els.listFilter.selectedOptions].map(item => item.textContent);
      summary.textContent = chosen.length ? chosen.join(", ") : "Nenhuma lista selecionada — serão exibidas todas";
    }
  }
  function renderFilters() {
    const currentCategory=els.category.value;
    // Restaura sempre a seleção salva para esta área (Ao Vivo, Filmes ou Séries).
    const savedLists=load(listFilterStorageKey(), []);
    const currentLists=Array.isArray(savedLists) ? savedLists.map(String) : [];
    const groups=[...new Set(channels.filter(c=>!isAdultChannel(c)).map(c=>c.group))].sort((a,b)=>a.localeCompare(b));
    els.category.replaceChildren(new Option("Todas as categorias",""));
    groups.forEach(g=>els.category.add(new Option(categoryNames[g] || g,g)));
    els.category.value=groups.includes(currentCategory)?currentCategory:"";
    els.listFilter.replaceChildren();
    lists.forEach(l=>els.listFilter.add(new Option(l.name,l.id)));
    if (channelMode === "movie" || channelMode === "series") {
      els.listFilter.add(new Option("SAIMO completo","__saimo__"));
    }
    els.listFilter.multiple = true;
    [...els.listFilter.options].forEach(option=>{ option.selected=currentLists.includes(String(option.value)); });
    els.listFilter.setAttribute("aria-label","Filtrar por listas — selecione uma ou mais; sem seleção mostra todas");
    renderListPickerCheckboxes();
  }
  function showPlayerLoading(message = "Carregando...") {
    const overlay = $("player-loading");
    if (overlay) {
      overlay.hidden = false;
      const label = overlay.querySelector(".player-loading-message");
      if (label) label.textContent = message;
      else overlay.textContent = message;
    }
  }
  function hidePlayerLoading() {
    const overlay = $("player-loading");
    if (overlay) overlay.hidden = true;
  }

  function stopCurrentPlayback() {
    // Encerra completamente a transmissão anterior antes de iniciar outro canal.
    if (playbackTimer) { clearTimeout(playbackTimer); playbackTimer = null; }
    if (playbackStallTimer) { clearTimeout(playbackStallTimer); playbackStallTimer = null; }
    playbackStallAttempts = 0;
    els.player.pause();
    els.player.onerror = null;
    if (hls) { try { hls.stopLoad(); hls.detachMedia(); hls.destroy(); } catch (_) {} hls=null; }
    if (dash) { try { dash.reset(); } catch (_) {} dash=null; }
    if (mpegtsPlayer) { try { mpegtsPlayer.pause(); mpegtsPlayer.unload(); mpegtsPlayer.detachMediaElement(); mpegtsPlayer.destroy(); } catch (_) {} mpegtsPlayer=null; }
    try { els.player.srcObject = null; } catch (_) {}
    els.player.removeAttribute("src");
    els.player.load();
  }
  function registrarRecente(nome, url) {
    if (!url) return;
    let recentes = [];
    try {
      const saved = JSON.parse(localStorage.getItem("flaviotv_recentes") || "[]");
      recentes = Array.isArray(saved) ? saved : [];
    } catch (_) {}
    recentes = recentes.filter(item => item && item.url !== url);
    recentes.unshift({
      nome: nome || "Conteúdo",
      url,
      hora: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    });
    localStorage.setItem("flaviotv_recentes", JSON.stringify(recentes.slice(0, 6)));
  }
  function playChannel(channel, sourceIndex = 0, isFallback = false, triedChannelIds = [], allowChannelFallback = false, triedSourceIndexes = []) {
    if (sourceIndex === 0 && !isFallback) {
      playbackSession++;
      if (playbackTotalTimer) clearTimeout(playbackTotalTimer);
      const session = playbackSession;
      playbackTotalTimer = setTimeout(() => {
        if (session !== playbackSession || !currentChannelId) return;
        playbackAttempt++;
        if (playbackTimer) { clearTimeout(playbackTimer); playbackTimer = null; }
        if (playbackStallTimer) { clearTimeout(playbackStallTimer); playbackStallTimer = null; }
        playbackFallbackTriggered = true;
        stopCurrentPlayback();
        hidePlayerLoading();
        els.status.textContent = "Tempo limite excedido";
        els.message.textContent = "A transmissão não iniciou após 90 segundos. Verifique a fonte, a conexão e a autorização do provedor.";
        playbackTotalTimer = null;
      }, 90000);
      playCounts[channel.id]=(playCounts[channel.id]||0)+1;
      localStorage.setItem("flavio-tv-play-counts", JSON.stringify(playCounts));
    }
    const sources = channel.sources?.length ? channel.sources : [{url:channel.url,listName:"Fonte principal"}];
    if (sourceIndex >= sources.length) { els.status.textContent="Todas as fontes falharam"; return; }
    const attemptedSourceIndexes = new Set([...triedSourceIndexes, sourceIndex]);
    try { localStorage.setItem("flaviotv_ultimo_visto", JSON.stringify({id:String(channel.id),nome:channel.name||"Conteúdo",url:(sources[sourceIndex]?.url||channel.url||""),capa:channel.posterUrl||channel.logo||""})); } catch (_) {}
    const attempt = ++playbackAttempt;
    const tried = new Set([...triedChannelIds, channel.id]);
    let playbackStarted = false;
    let playbackDiagnostic = "A origem não iniciou a reprodução.";
    const handlePlaybackStartError = error => {
      if (attempt !== playbackAttempt) return true;
      const blocked = error?.name === "NotAllowedError" ||
        /user gesture|user interaction|autoplay|not allowed/i.test(String(error?.message || ""));
      if (!blocked) return false;
      if (playbackTimer) { clearTimeout(playbackTimer); playbackTimer = null; }
      if (playbackTotalTimer) { clearTimeout(playbackTotalTimer); playbackTotalTimer = null; }
      hidePlayerLoading();
      els.status.textContent = "Toque em Play para iniciar";
      els.message.textContent = "O navegador bloqueou a reprodução automática. A transmissão foi mantida; pressione ▶ no vídeo.";
      console.info("[FLÁVIO TV] Reprodução aguardando interação do usuário:", error?.name || "NotAllowedError");
      return true;
    };
    playbackFallbackTriggered = false;
    stopCurrentPlayback();
    const playerErrorOverlay = $("player-error-overlay");
    if (playerErrorOverlay) playerErrorOverlay.hidden = true;
    els.title.textContent=channel.name; currentChannelId=channel.id; localStorage.setItem("flavio-tv-last-channel-id", channel.id); currentSourceIndex=sourceIndex;
    updateChannelNavigation(); updateSourceButton(); els.empty.style.display="none";
    showPlayerLoading(channel.contentType === "movie" || channelMode === "movie" ? "Carregando filme..."
      : channel.contentType === "series" || channelMode === "series" ? "Carregando série..."
      : "Carregando canal...");
    updateActiveChannelCard(); updateFloatingPlayer();
    const source=sources[sourceIndex];
    registrarRecente(channel.name, source.url || channel.url);
    els.status.textContent=isFallback?"Tentando fonte alternativa...":"Conectando...";
    els.message.textContent="Fonte "+(sourceIndex+1)+" de "+sources.length+": "+(source.listName||"Transmissão");
    const url=source.url;
    let tryingTsAsHls = false;
    let triedOriginalTs = false;
    const originalTsUrl = url;
    const startOriginalTs = () => {
      if (attempt !== playbackAttempt || triedOriginalTs) return false;
      triedOriginalTs = true;
      tryingTsAsHls = false;
      if (hls) { try { hls.destroy(); } catch (_) {} hls = null; }
      if (mpegtsPlayer) { try { mpegtsPlayer.destroy(); } catch (_) {} mpegtsPlayer = null; }
      els.player.onerror = () => failOver();
      els.status.textContent = "Tentando transmissão TS original...";
      els.message.textContent = "A versão HLS não iniciou. Voltando à fonte original."; 
      showPlayerLoading("Tentando fonte TS original...");
      if (playbackTimer) clearTimeout(playbackTimer);
      playbackTimer = setTimeout(() => { if (attempt === playbackAttempt && !playbackStarted) failOver(); }, 45000);
      // Reproduzir a fonte TS original diretamente; o proxy é opcional e
      // não deve interceptar automaticamente canais que já funcionavam. 
      const tsPlaybackUrl = originalTsUrl;
      if (window.mpegts && window.mpegts.isSupported()) {
        // Alguns ambientes Chromium falham ao iniciar o MSE no Worker.
        // Tenta primeiro o modo padrão e, se houver erro/exceção, refaz uma
        // única vez sem Worker, sem avançar prematuramente para outra fonte.
        let workerFallbackAttempted = false;
        let tsPlayerGeneration = 0;
        const destroyTsPlayer = () => {
          if (!mpegtsPlayer) return;
          try { mpegtsPlayer.pause(); } catch (_) {}
          try { mpegtsPlayer.unload(); } catch (_) {}
          try { mpegtsPlayer.detachMediaElement(); } catch (_) {}
          try { mpegtsPlayer.destroy(); } catch (_) {}
          mpegtsPlayer = null;
        };
        const startMpegTs = (enableWorker) => {
          if (attempt !== playbackAttempt) return;
          const generation = ++tsPlayerGeneration;
          destroyTsPlayer();
          try {
            mpegtsPlayer = window.mpegts.createPlayer(
              {type:"mpegts",url:tsPlaybackUrl,isLive:true},
              {enableWorker,lazyLoad:false,liveBufferLatencyChasing:true,liveBufferLatencyMaxLatency:8,liveBufferLatencyMinRemain:2}
            );
            mpegtsPlayer.on(window.mpegts.Events.ERROR, (errorType, errorDetail) => {
              if (attempt !== playbackAttempt || generation !== tsPlayerGeneration) return;
              playbackDiagnostic = "Falha no fluxo TS (" + String(errorDetail || errorType || "erro desconhecido").slice(0, 90) + ").";
              if (enableWorker && !workerFallbackAttempted) {
                workerFallbackAttempted = true;
                console.warn("[FLÁVIO TV] MPEG-TS falhou com Worker; tentando modo compatível sem Worker.", errorType, errorDetail);
                startMpegTs(false);
                return;
              }
              failOver();
            });
            mpegtsPlayer.attachMediaElement(els.player);
            mpegtsPlayer.load();
            mpegtsPlayer.play().catch(error => {
              if (attempt !== playbackAttempt || generation !== tsPlayerGeneration) return;
              if (handlePlaybackStartError(error)) return;
              if (enableWorker && !workerFallbackAttempted) {
                workerFallbackAttempted = true;
                console.warn("[FLÁVIO TV] Não foi possível iniciar MPEG-TS com Worker; tentando sem Worker.", error);
                startMpegTs(false);
              } else {
                els.status.textContent = "Fluxo TS conectado; aguardando dados de vídeo...";
              }
            });
          } catch (error) {
            if (attempt !== playbackAttempt || generation !== tsPlayerGeneration) return;
            playbackDiagnostic = "Falha ao inicializar o fluxo TS (" + String(error?.message || error || "erro desconhecido").slice(0, 90) + ").";
            if (enableWorker && !workerFallbackAttempted) {
              workerFallbackAttempted = true;
              console.warn("[FLÁVIO TV] Exceção ao criar MPEG-TS com Worker; tentando sem Worker.", error);
              startMpegTs(false);
            } else {
              failOver();
            }
          }
        };
        startMpegTs(true);
      } else {
        els.player.src = tsPlaybackUrl;
        els.player.play().catch(error => { if (!handlePlaybackStartError(error) && attempt === playbackAttempt) failOver(); });
      }
      return true;
    };
    const failOver=()=>{
      if (attempt === playbackAttempt && tryingTsAsHls && !triedOriginalTs) { startOriginalTs(); return; }
      if(attempt!==playbackAttempt || playbackFallbackTriggered)return;
      playbackFallbackTriggered = true;
      showPlayerLoading("Fonte sem sinal. Procurando alternativa...");
      if (playbackTimer) { clearTimeout(playbackTimer); playbackTimer = null; }
      const nextSourceIndex = Array.from({length:sources.length},(_,offset)=>(sourceIndex+offset+1)%sources.length)
        .find(index=>!attemptedSourceIndexes.has(index));
      if(nextSourceIndex !== undefined){
        els.status.textContent="Fonte indisponível; tentando alternativa...";
        els.message.textContent="A fonte "+(sourceIndex+1)+" falhou. Testando a fonte "+(nextSourceIndex+1)+" de "+sources.length+".";
        setTimeout(()=>{if(attempt===playbackAttempt)playChannel(channel,nextSourceIndex,true,[...tried],allowChannelFallback,[...attemptedSourceIndexes]);},500);
      } else {
        const candidates = allowChannelFallback ? channels.filter(item => !isAdultChannel(item) && !tried.has(item.id)) : [];
        if (candidates.length) {
          const currentIndex = channels.findIndex(item => item.id === channel.id);
          const nextChannel = channels.slice(currentIndex + 1).find(item => candidates.some(candidate => candidate.id === item.id)) || candidates[0];
          els.status.textContent="Canal indisponível; tentando outro...";
          els.message.textContent=channel.name+" não iniciou. Testando "+nextChannel.name+".";
          setTimeout(()=>{if(attempt===playbackAttempt)playChannel(nextChannel,0,true,[...tried]);},500);
        } else {
          if (playbackTotalTimer) { clearTimeout(playbackTotalTimer); playbackTotalTimer = null; }
          hidePlayerLoading();
          els.status.textContent="Não foi possível iniciar";
          els.message.textContent=playbackDiagnostic + " Verifique a disponibilidade e a autorização da fonte.";
          const errorOverlay = $("player-error-overlay");
          if (errorOverlay) {
            errorOverlay.hidden = false;
            const retryButton = $("player-error-retry");
            const homeButton = $("player-error-home");
            if (retryButton) retryButton.onclick = () => {
              errorOverlay.hidden = true;
              playChannel(channel, 0, true, [], allowChannelFallback);
            };
            if (homeButton) homeButton.onclick = () => {
              errorOverlay.hidden = true;
              setView("home");
              window.scrollTo({ top: 0, behavior: "auto" });
            };
          }
        
        }
      }
    };
    els.player.onerror=()=>failOver();
    const clearStallTimer = () => {
      if (playbackStallTimer) { clearTimeout(playbackStallTimer); playbackStallTimer = null; }
    };
    const scheduleStallRecovery = () => {
      clearStallTimer();
      playbackStallTimer = setTimeout(() => {
        if (attempt !== playbackAttempt || playbackFallbackTriggered || !playbackStarted) return;
        if (els.player.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA && !els.player.paused) return;
        if (playbackStallAttempts < 3 && hls && !hls.destroyed) {
          playbackStallAttempts++;
          els.status.textContent = "Recuperando transmissão (" + playbackStallAttempts + "/3)...";
          try { hls.startLoad(-1); } catch (_) {}
          scheduleStallRecovery();
        } else {
          failOver();
        }
      }, 25000);
    };
    els.player.onplaying=()=>{
      if(attempt!==playbackAttempt)return;
      if (playbackTimer) { clearTimeout(playbackTimer); playbackTimer = null; }
      clearStallTimer();
      playbackStallAttempts = 0;
      playbackStarted = true;
      if (playbackTotalTimer) { clearTimeout(playbackTotalTimer); playbackTotalTimer = null; }
      hidePlayerLoading();
      els.status.textContent="Reproduzindo";
      els.message.textContent="Ao vivo · "+(source.listName||"Transmissão");
    };
    els.player.onwaiting=()=>{
      if(attempt===playbackAttempt && !playbackFallbackTriggered) {
        els.status.textContent="Carregando transmissão...";
        if (playbackStarted) scheduleStallRecovery();
      }
    };
    els.player.onstalled=()=>{
      if(attempt===playbackAttempt && playbackStarted && !playbackFallbackTriggered) scheduleStallRecovery();
    };
    // Evita deixar o player preso indefinidamente numa fonte que não inicia.
    playbackTimer=setTimeout(()=>{
      if(attempt===playbackAttempt && !playbackStarted) failOver();
    },45000);
    if(/\.mpd($|[?#])/i.test(url)&&window.dashjs){
      dash=dashjs.MediaPlayer().create();
      dash.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED,()=>{
        if(attempt!==playbackAttempt)return;
        els.player.play().catch(error=>{if(!handlePlaybackStartError(error)&&attempt===playbackAttempt)failOver();});
      });
      dash.on(dashjs.MediaPlayer.events.ERROR,()=>{if(attempt===playbackAttempt)failOver();});
      dash.initialize(els.player,url,true);
    }else if(/\.ts($|[?#])/i.test(url)){
      // Não presumir que um endereço .ts também ofereça uma playlist HLS .m3u8.
      // Primeiro testar o transporte TS original; o Worker pode encaminhar HTTP autorizado.
      startOriginalTs();
    }else if(window.Hls&&Hls.isSupported()&&/\.m3u8($|[?#])/i.test(url)){
      hls=new Hls({
        enableWorker:true,
        // Prioriza estabilidade em redes variáveis, aceitando alguns segundos extras de latência.
        lowLatencyMode:false,
        liveSyncDurationCount:4,
        liveMaxLatencyDurationCount:10,
        // Mantém o buffer mais enxuto para reduzir erros de SourceBuffer em transmissões ao vivo.
        maxBufferLength:20,
        maxMaxBufferLength:40,
        backBufferLength:15,
        appendErrorMaxRetry:8,
        maxBufferHole:0.5,
        startLevel:-1,
        manifestLoadingMaxRetry:6,
        manifestLoadingRetryDelay:2000,
        levelLoadingMaxRetry:6,
        levelLoadingRetryDelay:2000,
        fragLoadingMaxRetry:8,
        fragLoadingRetryDelay:2000
      });
      let recoveredMediaError = false;
      let recoveredNetworkError = false;
      let retriedFreshMediaSource = false;
      hls.on(Hls.Events.BUFFER_CREATED,(_,data)=>{
        if (attempt !== playbackAttempt || !hls) return;
        const tracks = data?.tracks || {};
        console.info("[FLÁVIO TV] Faixas HLS criadas:", Object.fromEntries(Object.entries(tracks).map(([name,track])=>[name,{codec:track?.codec || null,container:track?.container || null,levelCodec:track?.levelCodec || null}])));
      });
      hls.on(Hls.Events.MANIFEST_PARSED,()=>{
        if(attempt!==playbackAttempt)return;
        // Algumas playlists master anunciam primeiro uma variante somente de áudio
        // (CODECS=mp4a.40.2, sem RESOLUTION) antes das variantes com vídeo.
        // Evita iniciar automaticamente nessa variante quando há níveis de vídeo disponíveis.
        const levels = Array.isArray(hls.levels) ? hls.levels : [];
        const firstVideoLevel = levels.findIndex(level =>
          Number(level?.width) > 0 || Number(level?.height) > 0 || Boolean(level?.videoCodec)
        );
        const leadingAudioOnlyLevel = firstVideoLevel > 0 &&
          levels.slice(0, firstVideoLevel).some(level =>
            !(Number(level?.width) > 0 || Number(level?.height) > 0 || level?.videoCodec) &&
            Boolean(level?.audioCodec)
          );
        console.info("[FLÁVIO TV] Níveis HLS detectados:", levels.map((level,index)=>({
          index, width:level?.width || null, height:level?.height || null,
          audioCodec:level?.audioCodec || null, videoCodec:level?.videoCodec || null
        })));
        if (leadingAudioOnlyLevel) {
          hls.startLevel = firstVideoLevel;
          hls.loadLevel = firstVideoLevel;
          console.warn("[FLÁVIO TV] Variante somente de áudio ignorada no início; selecionando primeiro nível com vídeo:", firstVideoLevel);
        }
        els.player.play().catch(error=>{if(!handlePlaybackStartError(error)&&attempt===playbackAttempt)failOver();});
      });
      hls.on(Hls.Events.ERROR,(_,data)=>{
        if (attempt !== playbackAttempt || playbackFallbackTriggered) return;
        console.warn("[FLÁVIO TV] Diagnóstico HLS ao vivo:", { type: data.type, details: data.details, fatal: data.fatal, error: data.error?.message || null, reason: data.reason || null, fragType: data.frag?.type || null, level: data.level ?? null, videoReadyState: els.player.readyState, videoNetworkState: els.player.networkState, mediaError: els.player.error?.code || null });
        const detail = String(data.details || data.type || "falha de reprodução");
        playbackDiagnostic = "Erro HLS (" + detail.slice(0, 90) + ").";

        // Deixe o HLS.js executar tentativas internas para erros não fatais.
        if (!data.fatal) return;
        const errorText = String(data.error?.message || data.reason || "");
        const missingSourceBuffer = data.details === Hls.ErrorDetails.BUFFER_APPEND_ERROR &&
          /(?:audio|video) SourceBuffer.*does not exist/i.test(errorText);
        if (missingSourceBuffer) {
          // SourceBuffer removido: não usar recoverMediaError(), que desmonta o MediaSource.
          // Tentar uma única instância limpa; se repetir, avançar para outra fonte.
          if (!isFallback && !retriedFreshMediaSource) {
            retriedFreshMediaSource = true;
            els.status.textContent = "Reconstruindo buffers de áudio e vídeo...";
            console.warn("[FLÁVIO TV] SourceBuffer ausente; reconstruindo uma vez a instância HLS.", {
              missingTrack: /audio SourceBuffer/i.test(errorText) ? "audio" : "video"
            });
            setTimeout(()=>{
              if (attempt === playbackAttempt) playChannel(channel,sourceIndex,true,[...tried],allowChannelFallback,[...attemptedSourceIndexes].filter(index=>index!==sourceIndex));
            },250);
          } else {
            failOver();
          }
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && els.player.error && !recoveredMediaError) {
          recoveredMediaError = true;
          els.status.textContent = "Recuperando erro de decodificação...";
          try { hls.recoverMediaError(); } catch (_) { failOver(); }
        } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !recoveredNetworkError) {
          recoveredNetworkError = true;
          els.status.textContent = "Reconectando à transmissão...";
          try { hls.startLoad(-1); } catch (_) { failOver(); }
        } else {
          failOver();
        }
      });
      // Preserva o comportamento anterior: HLS é carregado diretamente da origem.
      // O Worker não deve interceptar automaticamente todos os canais ao vivo.
      hls.loadSource(url);
      hls.attachMedia(els.player);
    }else{
      els.player.src=url;
      els.player.play().then(()=>{
        // O status "Reproduzindo" só é confirmado pelo evento onplaying.
      }).catch(()=>{if(attempt===playbackAttempt)failOver();});
    }
  }
  function updateSourceButton(){    const button=$("switch-source"), channel=channels.find(item=>item.id===currentChannelId), total=channel?.sources?.length||1;
    button.hidden=total<2; button.textContent="Fonte "+(currentSourceIndex+1)+"/"+total+" · Trocar"; $("fs-source").hidden=total<2; $("fs-source").textContent="Fonte "+(currentSourceIndex+1)+"/"+total+" · Trocar";  }
  $("switch-source").addEventListener("click",()=>{
    const channel=channels.find(item=>item.id===currentChannelId);
    if(channel?.sources?.length>1)playChannel(channel,(currentSourceIndex+1)%channel.sources.length);
  });
  const pipButton = $("player-pip-toggle");
  const supportsPiP = () => Boolean(document.pictureInPictureEnabled && els.player?.requestPictureInPicture);
  pipButton.hidden = !supportsPiP() && !("webkitSupportsPresentationMode" in (els.player || {}));
  pipButton.addEventListener("click", async () => {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (supportsPiP()) {
        await els.player.requestPictureInPicture();
      } else if (els.player?.webkitSupportsPresentationMode?.("picture-in-picture")) {
        els.player.webkitSetPresentationMode("picture-in-picture");
      } else {
        els.message.textContent = "A tela flutuante não é compatível com este navegador.";
      }
    } catch (error) {
      els.message.textContent = "Não foi possível abrir a tela flutuante. Inicie a reprodução e tente novamente.";
    }
  });
  els.player.addEventListener("enterpictureinpicture", () => { pipButton.textContent = "⧉ Voltar do flutuante"; });
  els.player.addEventListener("leavepictureinpicture", () => { pipButton.textContent = "⧉ Tela flutuante"; });

  // Rodapé de controles do player (barra fixa abaixo do vídeo).
  (() => {
    const video = els.player;
    const playButton = $("pf-play"), muteButton = $("pf-mute"), volumeInput = $("pf-volume");
    const progressInput = $("pf-progress"), timeLabel = $("pf-time");
    if (!video || !playButton || !progressInput) return;
    video.controls = false;
    const formatTime = seconds => {
      if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
      const total = Math.floor(seconds);
      const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
      const mm = h ? String(m).padStart(2, "0") : String(m).padStart(2, "0");
      return (h ? h + ":" : "") + mm + ":" + String(s).padStart(2, "0");
    };
    let seeking = false;
    const updateFooter = () => {
      playButton.textContent = video.paused ? "▶" : "❚❚";
      muteButton.textContent = video.muted || video.volume === 0 ? "🔇" : "🔊";
      if (document.activeElement !== volumeInput) volumeInput.value = video.muted ? 0 : video.volume;
      const live = !Number.isFinite(video.duration) || video.duration === 0;
      progressInput.disabled = live;
      if (!seeking) progressInput.value = live ? 0 : Math.round((video.currentTime / video.duration) * 1000);
      timeLabel.textContent = live
        ? formatTime(video.currentTime) + " / AO VIVO"
        : formatTime(video.currentTime) + " / " + formatTime(video.duration);
    };
    const togglePlay = () => { if (video.paused) video.play().catch(() => {}); else video.pause(); };
    playButton.addEventListener("click", togglePlay);
    video.addEventListener("click", togglePlay);
    $("pf-back")?.addEventListener("click", () => { video.currentTime = Math.max(0, video.currentTime - 10); });
    $("pf-forward")?.addEventListener("click", () => {
      if (Number.isFinite(video.duration)) video.currentTime = Math.min(video.duration, video.currentTime + 10);
    });
    muteButton.addEventListener("click", () => { video.muted = !video.muted; updateFooter(); });
    volumeInput.addEventListener("input", () => {
      video.volume = Number(volumeInput.value);
      video.muted = video.volume === 0;
      updateFooter();
    });
    progressInput.addEventListener("input", () => {
      seeking = true;
      if (Number.isFinite(video.duration)) {
        timeLabel.textContent = formatTime((Number(progressInput.value) / 1000) * video.duration) +
          " / " + formatTime(video.duration);
      }
    });
    progressInput.addEventListener("change", () => {
      if (Number.isFinite(video.duration)) video.currentTime = (Number(progressInput.value) / 1000) * video.duration;
      seeking = false;
      updateFooter();
    });
    const rates = [1, 1.25, 1.5, 2, 0.5];
    $("pf-rate")?.addEventListener("click", () => {
      const next = rates[(rates.indexOf(video.playbackRate) + 1) % rates.length] || 1;
      video.playbackRate = next;
      const label = $("pf-rate-label");
      if (label) label.textContent = next + "x";
    });
    $("pf-pip")?.addEventListener("click", () => pipButton.click());
    // Tela cheia direto neste clique: passar pelo botão oculto fazia o
    // navegador recusar o pedido no PC.
    let lastFullscreenToggle = 0;
    const toggleFullscreen = event => {
      event?.preventDefault();
      event?.stopPropagation();
      // Um clique só: sem esta trava, o pedido duplicado fazia a tela
      // cheia aumentar e voltar na hora.
      const now = Date.now();
      if (now - lastFullscreenToggle < 900) return;
      lastFullscreenToggle = now;
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
        return;
      }
      const wrap = $("player-wrap");
      const targets = [wrap, video, document.documentElement];
      const tryNext = index => {
        if (index >= targets.length) {
          timeLabel.textContent = "Tela cheia bloqueada pelo navegador";
          if (els.message) els.message.textContent = "O navegador bloqueou a tela cheia. Clique de novo no botão ⛶ do rodapé.";
          return;
        }
        const target = targets[index];
        const request = target?.requestFullscreen || target?.webkitRequestFullscreen;
        if (!request) { tryNext(index + 1); return; }
        try {
          const result = request.call(target);
          if (result?.catch) result.catch(() => {
            if (!document.fullscreenElement && !document.webkitFullscreenElement) tryNext(index + 1);
          });
        } catch (_) { tryNext(index + 1); }
      };
      tryNext(0);
    };
    $("pf-fullscreen")?.addEventListener("click", toggleFullscreen);
    video.addEventListener("dblclick", toggleFullscreen);
    // Rodapé flutuante: aparece ao mexer o mouse/tocar e some após 3s
    // assistindo; pausado, fica visível.
    let hideControlsTimer = 0;
    const showControls = () => {
      playerWrap.classList.remove("pf-hide-controls");
      clearTimeout(hideControlsTimer);
      if (!video.paused && !video.ended) {
        hideControlsTimer = setTimeout(() => {
          if (!video.paused && !video.ended) playerWrap.classList.add("pf-hide-controls");
        }, 3000);
      }
    };
    playerWrap.addEventListener("mousemove", showControls);
    playerWrap.addEventListener("touchstart", showControls, { passive: true });
    playerWrap.addEventListener("mouseleave", () => {
      if (!video.paused && !video.ended) playerWrap.classList.add("pf-hide-controls");
    });
    video.addEventListener("play", showControls);
    video.addEventListener("pause", () => {
      clearTimeout(hideControlsTimer);
      playerWrap.classList.remove("pf-hide-controls");
    });
    ["play", "pause", "timeupdate", "loadedmetadata", "durationchange", "volumechange", "ended"]
      .forEach(event => video.addEventListener(event, updateFooter));
    updateFooter();
  })();
  function updateChannelNavigation() {
    // Navegação anterior/próximo e guia de canais pertencem somente ao Ao Vivo.
    const vodMode = channelMode === "movie" || channelMode === "series";
    playerWrap?.classList.toggle("vod-mode", vodMode);
    const list = navigationChannels.length ? navigationChannels : channels;
    const index = list.findIndex(channel => channel.id === currentChannelId);
    const previous = $("previous-channel");
    const next = $("next-channel");
    const position = $("channel-position");
    previous.disabled = index <= 0;
    next.disabled = index < 0 || index >= list.length - 1;
    position.textContent = index < 0 ? "Nenhum canal selecionado" : (index + 1) + " de " + list.length;
    updateSourceButton();
  }
  $("previous-channel").addEventListener("click", () => {
    const list = navigationChannels.length ? navigationChannels : channels;
    const index = list.findIndex(channel => channel.id === currentChannelId);
    if (index > 0) playChannel(list[index - 1]);
  });
  $("next-channel").addEventListener("click", () => {
    const list = navigationChannels.length ? navigationChannels : channels;
    const index = list.findIndex(channel => channel.id === currentChannelId);
    if (index >= 0 && index < list.length - 1) playChannel(list[index + 1]);
  });
  let fullscreenControlsTimer = null;
  const playerVideo = playerWrap?.querySelector("video");
  const isPlayerFullscreen = () => document.fullscreenElement === playerWrap || document.fullscreenElement === playerVideo || playerWrap.matches(":fullscreen") || playerWrap.matches(":-webkit-full-screen") || Boolean(playerVideo && (playerVideo.matches(":fullscreen") || playerVideo.matches(":-webkit-full-screen")));
  const setFullscreenFrameClean = (active) => {
    playerWrap.classList.toggle("player-fullscreen-clean", active);
    if (active) {
      ["border","outline","box-shadow","border-radius"].forEach(property => playerWrap.style.setProperty(property, "0", "important"));
      playerWrap.style.setProperty("background", "#000", "important");
    } else {
      ["border","outline","box-shadow","border-radius","background"].forEach(property => playerWrap.style.removeProperty(property));
    }
  };
  const showFullscreenControls = () => {
    if (!isPlayerFullscreen()) return;
    playerWrap.classList.remove("controls-hidden");
    if (fullscreenControlsTimer) clearTimeout(fullscreenControlsTimer);
    fullscreenControlsTimer = setTimeout(() => playerWrap.classList.add("controls-hidden"), 5000);
  };
  const lockPlayerLandscape = async () => {
    try {
      if (screen.orientation?.lock) await screen.orientation.lock("landscape");
    } catch (_) {
      // Alguns celulares e navegadores só permitem travar a orientação em apps instalados.
    }
  };
  const unlockPlayerOrientation = () => {
    try { screen.orientation?.unlock?.(); } catch (_) {}
  };
  document.addEventListener("fullscreenchange", () => {
    const active = isPlayerFullscreen();
    setFullscreenFrameClean(active);
    if (active) { showFullscreenControls(); lockPlayerLandscape(); }
    else { playerWrap.classList.remove("controls-hidden"); if (fullscreenControlsTimer) clearTimeout(fullscreenControlsTimer); unlockPlayerOrientation(); }
  });
  document.addEventListener("webkitfullscreenchange", () => {
    const active = isPlayerFullscreen();
    setFullscreenFrameClean(active);
    if (active) { showFullscreenControls(); lockPlayerLandscape(); }
    else { playerWrap.classList.remove("controls-hidden"); if (fullscreenControlsTimer) clearTimeout(fullscreenControlsTimer); unlockPlayerOrientation(); }
  });
  document.addEventListener("pointerdown", () => showFullscreenControls(), true);
  document.addEventListener("mousemove", () => showFullscreenControls(), true);
  document.addEventListener("keydown", event => { if (isPlayerFullscreen() && ["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Enter"," "].includes(event.key)) showFullscreenControls(); }, true);
  $("fullscreen-open")?.addEventListener("click", () => {
    // A chamada precisa ocorrer diretamente no gesto do usuário (sem await anterior).
    setFullscreenFrameClean(true);
    const request = playerWrap?.requestFullscreen || playerWrap?.webkitRequestFullscreen;
    if (request) {
      try {
        const result = request.call(playerWrap);
        Promise.resolve(result).then(() => lockPlayerLandscape()).catch(error => {
          console.error("FLÁVIO TV: falha ao abrir tela cheia do player:", error);
          if (!isPlayerFullscreen()) setFullscreenFrameClean(false);
          if (els.message) els.message.textContent = "O navegador bloqueou a tela cheia. Clique novamente ou use o botão de tela cheia do vídeo.";
      });
      } catch (error) {
        console.error("FLÁVIO TV: erro ao solicitar tela cheia:", error);
        if (!isPlayerFullscreen()) setFullscreenFrameClean(false);
        if (els.message) els.message.textContent = "Não foi possível ampliar o player neste navegador.";
      }
      return;
    }
    // Safari/iOS pode oferecer tela cheia apenas no elemento de vídeo.
    try {
      if (playerVideo?.webkitEnterFullscreen) playerVideo.webkitEnterFullscreen();
      else throw new Error("API de tela cheia indisponível");
    } catch (error) {
      console.error("FLÁVIO TV: tela cheia indisponível:", error);
      setFullscreenFrameClean(false);
      if (els.message) els.message.textContent = "A tela cheia não está disponível neste navegador.";
    }
  });
  $("fs-exit").addEventListener("click",()=>{if(document.fullscreenElement)document.exitFullscreen?.();else playerWrap.webkitExitFullscreen?.();});
  $("fs-previous").addEventListener("click",()=>$("previous-channel").click());
  $("fs-next").addEventListener("click",()=>$("next-channel").click());
  $("fs-source").addEventListener("click",()=>$("switch-source").click());
  $("fs-list").addEventListener("click", toggleMiniGuide);
  $("mini-guide-toggle").addEventListener("click", toggleMiniGuide);
  $("mini-guide-close").addEventListener("click", closeMiniGuide);
  $("mini-guide-search").addEventListener("input", renderMiniGuide);
  $("mini-guide-list").addEventListener("keydown", event => { if (event.key === "Escape") closeMiniGuide(); });
  $("show-channel-list").addEventListener("click", () => {
    closeMiniGuide();
    $("channels").scrollIntoView({behavior:"smooth", block:"start"});
  });
  // A administração só é liberada após validação do papel no Supabase Auth.
  // Nunca confiar em flags locais, user_metadata ou apenas no e-mail digitado.
  const adminToggle = $("admin-mode-toggle");
  if (adminToggle) adminToggle.addEventListener("click", async () => {
    if (document.body.classList.contains("admin-mode")) {
      document.body.classList.remove("admin-mode");
      adminToggle.setAttribute("aria-pressed", "false");
      adminToggle.textContent = "⚙ Administração";
      if ($("settings-view") && !$("settings-view").hidden) setView("home");
      return;
    }
    try {
      let accessToken = syncSession?.access_token;
      if (!accessToken) {
        const email = window.prompt("E-mail da conta administradora:");
        if (!email) return;
        const wantsRecovery = window.confirm("Esqueceu sua senha?\n\nClique em OK para receber um link de redefinição no e-mail informado. Clique em Cancelar para entrar com sua senha.");
        if (wantsRecovery) {
          const redirectTo = window.location.origin + window.location.pathname + window.location.search;
          const recoveryResponse = await fetch(SYNC_SUPABASE_URL + "/auth/v1/recover?redirect_to=" + encodeURIComponent(redirectTo), {
            method: "POST",
            headers: {"Content-Type":"application/json","apikey":SYNC_SUPABASE_KEY},
            body: JSON.stringify({email:email.trim()})
          });
          const recoveryData = await recoveryResponse.json().catch(() => ({}));
          if (!recoveryResponse.ok) {
            throw new Error(recoveryData.msg || recoveryData.message || recoveryData.error_description || recoveryData.error || "Não foi possível solicitar a redefinição de senha.");
          }
          window.alert("Solicitação enviada. Abra o e-mail mais recente no mesmo navegador e use esse link. Não solicite outro link enquanto aguarda.");
          return;
        }
        const password = window.prompt("Senha cadastrada no Supabase:");
        if (!password) return;
        const session = await syncAuthRequest("token?grant_type=password", {email:email.trim(),password});
        saveSyncSession(session);
        accessToken = session.access_token;
      }
      const response = await fetch(SYNC_SUPABASE_URL + "/auth/v1/user", {
        method: "GET",
        headers: {"apikey":SYNC_SUPABASE_KEY,"Authorization":"Bearer "+accessToken}
      });
      const user = await response.json().catch(() => ({}));
      if (!response.ok || user?.app_metadata?.role !== "admin") {
        throw new Error("Esta conta não possui permissão administrativa.");
      }
      document.body.classList.add("admin-mode");
      adminToggle.setAttribute("aria-pressed", "true");
      adminToggle.textContent = "✓ Modo consumo";
    } catch (error) {
      document.body.classList.remove("admin-mode");
      adminToggle.setAttribute("aria-pressed", "false");
      adminToggle.textContent = "⚙ Administração";
      window.alert(error.message || "Não foi possível validar o acesso administrativo.");
    }
  });
  const homeImport = $("import-backup-home");
  if (homeImport) homeImport.addEventListener("click", () => $("backup-file").click());
  // Backup portátil compatível com versões anteriores (v1) e completo para as chaves locais conhecidas (v2).
  const portableKeys = [
    "flavio-tv-catalog-sort", "flavio-tv-channel-order", "flavio-tv-play-counts",
    "flavio-tv-proxy", "flavio-tv-brazuca-catalog", "flavio-tv-last-channel-id",
    "flavio-tv-addons", "flavio-tv-tmdb-key"
  ];
  // Somente estas chaves são gravadas como JSON. Proxy, último canal e chave TMDB
  // são textos simples e não devem passar por JSON.parse.
  const portableJsonKeys = new Set([
    "flavio-tv-catalog-sort", "flavio-tv-channel-order", "flavio-tv-play-counts",
    "flavio-tv-brazuca-catalog", "flavio-tv-addons"
  ]);
  $("export-backup").addEventListener("click", () => {
    if (!lists.length && !channels.length) { alert("Não há listas para exportar."); return; }
    const portableData = {};
    portableKeys.forEach(key => {
      const raw = localStorage.getItem(key);
      if (raw !== null) portableData[key] = raw;
    });
    const backup = {
      app: "FLAVIO-TV", version: 2, exportedAt: new Date().toISOString(),
      lists, channels, quarantinedChannels, favorites: [...favorites], categoryNames, adultPasswordHash,
      portableData
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {type:"application/json"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "flavio-tv-backup.json";
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $("import-backup").addEventListener("click", () => $("backup-file").click());
  $("backup-file").addEventListener("change", async event => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      if (backup.app !== "FLAVIO-TV" || ![1, 2].includes(backup.version) ||
          !Array.isArray(backup.lists) || !Array.isArray(backup.channels) ||
          !Array.isArray(backup.favorites) ||
          (backup.quarantinedChannels !== undefined && !Array.isArray(backup.quarantinedChannels)) ||
          (backup.version === 2 && (!backup.portableData || typeof backup.portableData !== "object" || Array.isArray(backup.portableData)))) {
        throw new Error("Este arquivo não é um backup válido do FLÁVIO TV.");
      }
      if (backup.lists.some(item => !item || typeof item !== "object" || !item.id) ||
          backup.channels.some(item => !item || typeof item !== "object" || !item.id || typeof item.url !== "string") ||
          backup.favorites.some(item => typeof item !== "string")) {
        throw new Error("O backup contém listas, canais ou favoritos em formato inválido. Nada foi alterado.");
      }
      const optional = backup.portableData || {};
      for (const key of Object.keys(optional)) {
        if (!portableKeys.includes(key) || typeof optional[key] !== "string") {
          throw new Error("O backup contém uma configuração não reconhecida. Nada foi alterado.");
        }
        if (portableJsonKeys.has(key)) {
          try { JSON.parse(optional[key]); } catch { throw new Error("A configuração " + key + " está corrompida. Nada foi alterado."); }
        }
      }
      if (!confirm("A restauração substituirá as listas, os canais, os favoritos e as configurações incluídas neste backup neste aparelho. Continuar?")) return;
      lists = backup.lists;
      channels = backup.channels.map(channel=>({...channel,sources:channel.sources?.length?channel.sources:[{url:channel.url,listId:channel.listId,listName:backup.lists.find(item=>item.id===channel.listId)?.name||"Fonte"}]}));
      quarantinedChannels = Array.isArray(backup.quarantinedChannels) ? backup.quarantinedChannels : [];
      favorites = new Set(backup.favorites);
      categoryNames = backup.categoryNames && typeof backup.categoryNames === "object" && !Array.isArray(backup.categoryNames) ? backup.categoryNames : {};
      adultPasswordHash = typeof backup.adultPasswordHash === "string" ? backup.adultPasswordHash : "";
      save();
      Object.entries(optional).forEach(([key,value]) => localStorage.setItem(key,value));
      render();
      alert("Backup restaurado. As listas e configurações incluídas já estão disponíveis neste aparelho.");
      if (Object.keys(optional).length) location.reload();
    } catch (error) { alert(error.message || "Não foi possível ler o backup."); }
    finally { event.target.value = ""; }
  });
  let searchRenderTimer = null;
  $("search").addEventListener("input", () => {
    clearTimeout(searchRenderTimer);
    searchRenderTimer = setTimeout(() => render({deferSecondary:true}), 220);
  });
  $("list-format").addEventListener("change", () => {
    if ($("list-format").value === "saimo") {
      if (!els.url.value.trim()) els.url.value = "https://saimo-canais.pages.dev/catalogo.txt";
      if (!els.name.value.trim()) els.name.value = "Saimo TV";
    } else {
      if (els.url.value.trim() === "https://saimo-canais.pages.dev/catalogo.txt") els.url.value = "";
      if (els.name.value.trim() === "Saimo TV") els.name.value = "";
    }
  });
  $("category").addEventListener("change", () => render({deferSecondary:true}));
  $("language-filter")?.addEventListener("change", () => render({deferSecondary:true}));
  $("verify-channels").addEventListener("click", verifyChannels);
  $("export-live-m3u").addEventListener("click", exportLiveM3U);
  $("adult-mode").addEventListener("click", async () => {
    if (adultUnlocked) {
      adultUnlocked = false;
      stopCurrentPlayback();
      currentChannelId = null;
      $("now-title").textContent = "Selecione um canal";
      $("player-status").textContent = "Reprodução encerrada ao fechar a seção ADULTO.";
      $("adult-mode").textContent = "🔒 ADULTO";
      render();
      return;
    }
    try {
      await openAdultSection();
      if (adultUnlocked) $("adult-mode").textContent = "🔓 ADULTO — FECHAR";
    } catch (error) { alert("Não foi possível validar a senha neste navegador. Atualize o navegador e tente novamente."); }
  });
  $("edit-category").addEventListener("click", () => {
    const group = els.category.value;
    if (!group) { alert("Selecione primeiro uma categoria para renomear."); return; }
    const currentName = categoryNames[group] || group;
    const nextName = prompt("Digite o novo nome da categoria. Deixe em branco para restaurar o nome original:", currentName);
    if (nextName === null) return;
    if (!nextName.trim()) delete categoryNames[group];
    else categoryNames[group] = nextName.trim();
    save(); render();
  });
  const listFilterApplyButton = $("list-filter-apply");
  const desktopListPicker = () => window.matchMedia("(min-width: 901px)").matches;
  function applyListFilterSelection() {
    return (async () => {
      // No PC, as caixas visíveis são a fonte principal da seleção.
      const checkboxHost = $("list-filter-checkboxes");
      let selectedIds = desktopListPicker() && checkboxHost
        ? [...checkboxHost.querySelectorAll('input[type="checkbox"]:checked')].map(input => String(input.value))
        : [...els.listFilter.selectedOptions].map(option => String(option.value));
      const adultSelections = lists.filter(list => selectedIds.includes(String(list.id)) && list.adult === true);
      if (adultSelections.length && !adultUnlocked) {
        try { await openAdultSection(); } catch (error) { alert("Não foi possível validar a senha neste navegador. Atualize o navegador e tente novamente."); }
        if (!adultUnlocked) {
          selectedIds = selectedIds.filter(id => !adultSelections.some(list => String(list.id) === id));
          render();
          return;
        }
        $("adult-mode").textContent = "🔓 ADULTO — FECHAR";
      } else if (!adultSelections.length) { adultUnlocked=false; $("adult-mode").textContent="🔒 ADULTO"; }
      // Sincroniza o filtro visível com a seleção ativa global das listas.
      // Isso impede que a renderização continue incluindo todas as listas ativas.
      [...els.listFilter.options].forEach(option => { option.selected = selectedIds.includes(String(option.value)); });
      const confirmedM3UIds = selectedIds.filter(id => id !== "__saimo__");
      if (selectedIds.length) {
        activeListIds = new Set(confirmedM3UIds);
        lists.forEach(list => { list.active = activeListIds.has(String(list.id)); });
        save();
      }
      try {
        localStorage.setItem(listFilterStorageKey(), JSON.stringify(selectedIds));
        localStorage.setItem("flavio-tv-selected-list-filter-last", JSON.stringify({ section: channelMode, ids: selectedIds, savedAt: Date.now() }));
      } catch (error) {}
      els.search.value=""; els.category.value=""; favoriteOnly=false; $("now-title").textContent="Selecione um canal"; render();
    })();
  }
  // No PC, a seleção fica aberta até confirmar no botão OK.
  const listFilterPanel = $("list-filter-panel");
  const listFilterOpenButton = $("list-filter-open");
  function configureListPicker() {
    const desktop = desktopListPicker();
    els.listFilter.size = 1;
    els.listFilter.hidden = desktop;
    if (listFilterOpenButton) listFilterOpenButton.hidden = !desktop;
    if (listFilterPanel && !desktop) listFilterPanel.hidden = true;
    if (desktop) renderListPickerCheckboxes();
  }
  configureListPicker();
  window.addEventListener("resize", configureListPicker);
  listFilterOpenButton?.addEventListener("click", () => {
    if (!listFilterPanel) return;
    renderListPickerCheckboxes();
    listFilterPanel.hidden = !listFilterPanel.hidden;
    listFilterOpenButton.setAttribute("aria-expanded", String(!listFilterPanel.hidden));
  });
  $("list-filter").addEventListener("change", () => {
    if (desktopListPicker()) return;
    applyListFilterSelection();
  });
  listFilterApplyButton?.addEventListener("click", async () => {
    await applyListFilterSelection();
    if (listFilterPanel) listFilterPanel.hidden = true;
    listFilterOpenButton?.setAttribute("aria-expanded", "false");
  });

  // Gerenciador de complementos: Stremio e listas IPTV M3U/M3U8.
  let addonSources = load("flavio-tv-addons", []);
  let catalogType = "movie";
  const tmdbKey = $("tmdb-key"), catalogGrid = $("catalog-grid"), catalogMessage = $("catalog-message");
  const tmdbImage = path => path ? "https://image.tmdb.org/t/p/w500"+path : "";
  async function fetchHomeTmdb(endpoint, key) {
    const base = "https://api.themoviedb.org/3/" + endpoint + (endpoint.includes("?") ? "&" : "?") + "language=pt-BR";
    const isReadToken = key.split(".").length === 3;
    return fetch(isReadToken ? base : base + "&api_key=" + encodeURIComponent(key), {
      headers: isReadToken ? { Authorization: "Bearer " + key, accept: "application/json" } : { accept: "application/json" }
    });
  }

  // Capas automáticas para itens importados nas abas Filmes e Séries.
  const libraryPosterCache = load("flavio-tv-library-poster-cache", {});
  const libraryPosterInFlight = new Set();
  function posterSearchName(value) {
    return String(value || "").replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
      .replace(/\b(4k|uhd|fhd|hd|sd|1080p|720p|dublado|dublada|legendado|legendada|dual audio|dual áudio)\b/gi, " ")
      .replace(/\b(19|20)\d{2}\b/g, " ").replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim();
  }
  async function lookupLibraryPoster(channel, type, key) {
    // Para séries, a busca deve usar o nome da série, não o título do episódio
    // (ex.: "Nome da Série S01E03"), que não possui pôster próprio.
    const parsedEpisode = type === "series" ? parseImportedEpisode(channel) : null;
    const lookupTitle = parsedEpisode?.seriesName || channel.name;
    const name = posterSearchName(lookupTitle);
    if (!name) return;
    const cacheKey = type + "|" + name.toLocaleLowerCase("pt-BR");
    if (libraryPosterCache[cacheKey]) {
      channel.posterUrl = libraryPosterCache[cacheKey];
      return;
    }
    // Não conservar resultados vazios: o serviço pode voltar a responder depois.
    if (libraryPosterInFlight.has(cacheKey)) return;
    libraryPosterInFlight.add(cacheKey);
    try {
      const year = String(lookupTitle || "").match(/(?:19|20)\d{2}/)?.[0] || "";
      const poster = await fetchPosterForTitle(name, type, year, key);
      if (poster) {
        libraryPosterCache[cacheKey] = poster;
        channel.posterUrl = poster;
        try { localStorage.setItem("flavio-tv-library-poster-cache", JSON.stringify(libraryPosterCache)); } catch (_) {}
      } else {
        delete libraryPosterCache[cacheKey];
      }
    } catch (error) {
      console.warn("FLÁVIO TV: não foi possível buscar a capa de " + channel.name, error);
    } finally {
      libraryPosterInFlight.delete(cacheKey);
    }
  }
  let libraryPosterRun = 0;
  async function enrichLibraryPosters(items, type) {
    if (type !== "movie" && type !== "series") return;
    const key = (tmdbKey.value || localStorage.getItem("flavio-tv-tmdb-key") || "").trim();
    const run = ++libraryPosterRun;
    const candidates = items.filter(channel => !channel.posterUrl && channel.contentType === type).slice(0, 80);
    let cursor = 0;
    const workers = Array.from({length:4}, async () => {
      while (cursor < candidates.length) {
        const channel = candidates[cursor++];
        await lookupLibraryPoster(channel, type, key);
        if (run === libraryPosterRun && channel.posterUrl) {
          const episode = type === "series" ? parseImportedEpisode(channel) : null;
          if (episode) {
            const wanted = normalizeHomeTitle(episode.seriesName);
            // Todas as temporadas/episódios passam a compartilhar a mesma capa.
            for (const sibling of items) {
              const siblingEpisode = parseImportedEpisode(sibling);
              if (siblingEpisode && normalizeHomeTitle(siblingEpisode.seriesName) === wanted &&
                  (sibling.language || "") === (channel.language || "") && !sibling.posterUrl) {
                sibling.posterUrl = channel.posterUrl;
              }
            }
            // Os grupos já montados em cache também recebem a capa encontrada.
            for (const cachedGroups of Object.values(catalogoPronto)) {
              if (!Array.isArray(cachedGroups)) continue;
              const cachedGroup = cachedGroups.find(item => item?.episodes && normalizeHomeTitle(item.name) === wanted &&
                (item.language || "") === (channel.language || ""));
              if (cachedGroup && !cachedGroup.posterUrl) cachedGroup.posterUrl = channel.posterUrl;
            }
          }
          const seriesKey = episode
            ? episode.seriesName.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR") + "|" + (channel.language || "")
            : "";
          const card = type === "series" && episode
            ? els.channels.querySelector('.imported-series-card[data-series-key="' + CSS.escape(seriesKey) + '"]')
            : els.channels.querySelector('[data-channel-id="' + CSS.escape(String(channel.id)) + '"]');
          const oldImage = card?.querySelector(".channel-play-button .channel-logo");
          if (oldImage) {
            const image = document.createElement("img");
            image.className = "channel-logo library-poster";
            image.alt = "Capa de " + (episode ? episode.seriesName : channel.name);
            image.loading = "lazy"; image.decoding = "async";
            image.dataset.retryCount = "0";
            image.onerror = () => {
              const retries = Number(image.dataset.retryCount || 0);
              if (retries < 1) {
                image.dataset.retryCount = String(retries + 1);
                setTimeout(() => { image.src = channel.posterUrl + (channel.posterUrl.includes("?") ? "&" : "?") + "retry=" + Date.now(); }, 700);
              } else image.replaceWith(oldImage);
            };
            image.src = channel.posterUrl;
            oldImage.replaceWith(image);
          }
          updatePlayerWelcome(items);
        }
      }
    });
    await Promise.all(workers);
    if (run === libraryPosterRun && candidates.some(channel => channel.posterUrl)) {
      writeStoredChannels(channels).catch(() => {});
    }
  }

  const addonUrlInput = $("addon-url"), addonMessage = $("addon-message"), addonList = $("addon-list");
  const addonTypeInput = $("addon-type");
  function normalizeAddonUrl(value, kind) {
    let raw=value.trim();
    if(kind==="stremio" && /^stremio:\/\//i.test(raw)) raw=raw.replace(/^stremio:\/\//i,"https://");
    if(!/^https?:\/\//i.test(raw)) throw new Error("Use um endereço HTTPS válido.");
    const parsed=new URL(raw);
    if(parsed.username||parsed.password) throw new Error("Não coloque usuário ou senha dentro do endereço.");
    const host=parsed.hostname.toLowerCase();
    if(host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||/^(127\.|10\.|192\.168\.|169\.254\.)/.test(host)||/^172\.(1[6-9]|2\d|3[01])\./.test(host)) throw new Error("Endereços locais ou privados não são permitidos.");
    if(kind==="stremio" && !/\/manifest\.json$/i.test(parsed.pathname)) parsed.pathname=parsed.pathname.replace(/\/$/,"")+"/manifest.json";
    return parsed.toString();
  }
  function addonBase(manifestUrl) {
    const parsed=new URL(manifestUrl);
    parsed.pathname=parsed.pathname.replace(/\/manifest\.json$/i,"").replace(/\/$/,"");
    return parsed.toString().replace(/\/$/,"");
  }
  function renderAddons() {
    addonList.replaceChildren();
    if(!addonSources.length){addonMessage.textContent="Nenhum complemento instalado.";return;}
    addonMessage.textContent=addonSources.length+" complemento(s) instalado(s).";
    addonSources.forEach((addon,index)=>{
      const row=document.createElement("div");row.className="addon-row";
      const info=document.createElement("span");
      info.textContent=(addon.name||"Complemento")+" · "+(addon.kind==="stremio"?"Stremio": "Lista IPTV")+" · "+(addon.base||addon.url);
      const remove=document.createElement("button");remove.type="button";remove.className="button button-outline";remove.textContent="Remover";
      remove.addEventListener("click",()=>{
        if(!confirm("Remover "+(addon.name||"este complemento")+"?"))return;
        if(addon.kind==="m3u" && addon.listId){
          channels = window.FlavioLists.removeListSources(channels, addon.listId);
          lists=lists.filter(list=>String(list.id)!==String(addon.listId));save();render();
        }
        addonSources.splice(index,1);localStorage.setItem("flavio-tv-addons",JSON.stringify(addonSources));renderAddons();
      });
      row.append(info,remove);addonList.append(row);
    });
  }
  $("add-addon").addEventListener("click",async()=>{
    const kind=addonTypeInput.value,raw=addonUrlInput.value.trim();
    let url;
    try{url=normalizeAddonUrl(raw,kind);}catch(error){addonMessage.textContent=error.message;return;}
    addonMessage.textContent="Validando complemento...";
    try{
      if(kind==="m3u"){
        const body=await fetchText(url);
        const id="addon-m3u-"+safeId(url);
        const name="IPTV · "+new URL(url).hostname;
        const parsed=parseM3U(body,id,name);
        if(!parsed.length)throw new Error("O endereço não retornou uma lista M3U válida.");
        if(lists.some(item=>item.id===id))throw new Error("Esta lista já está instalada.");
        lists.push({id,name,source:url,count:parsed.length,format:"m3u",addon:true});
        mergeChannels(parsed);
        addonSources.push({kind:"m3u",url,name,listId:id,installedAt:new Date().toISOString()});
        save();render();
      }else{
        const response=await fetch(url,{headers:{Accept:"application/json"}});
        if(!response.ok)throw new Error("O servidor respondeu HTTP "+response.status+".");
        const manifest=await response.json();
        const rawResources=Array.isArray(manifest.resources)?manifest.resources:(manifest.resources&&typeof manifest.resources==="object"?Object.entries(manifest.resources).map(([name,value])=>typeof value==="object"?{name,...value}:name):[]);
        const resourceNames=rawResources.map(resource=>String(typeof resource==="string"?resource:resource&&typeof resource==="object"?(resource.name||resource.id||""):"").trim().toLowerCase()).filter(Boolean);
        if(!manifest.id||!resourceNames.includes("stream"))throw new Error("Manifesto inválido: recurso stream não reconhecido. Recursos recebidos: "+(resourceNames.join(", ")||"nenhum")+".");
        if(!Array.isArray(manifest.types)||!manifest.types.some(type=>["movie","series"].includes(type)))throw new Error("Este complemento não declara suporte a filmes ou séries.");
        const base=addonBase(url);
        if(addonSources.some(item=>item.kind==="stremio"&&item.base===base))throw new Error("Este complemento já está instalado.");
        addonSources.push({kind:"stremio",base,manifestUrl:url,name:manifest.name||manifest.id,id:manifest.id,version:manifest.version||"",types:manifest.types||[],catalogs:Array.isArray(manifest.catalogs)?manifest.catalogs:[],installedAt:new Date().toISOString()});
      }
      localStorage.setItem("flavio-tv-addons",JSON.stringify(addonSources));
      addonUrlInput.value="";renderAddons();
      addonMessage.textContent="Complemento instalado com sucesso.";
    }catch(error){addonMessage.textContent="Não foi possível instalar: "+(error.message||"erro de conexão/CORS");}
  });
  renderAddons();
  const addonCatalogGrid=$("addon-catalog-grid"), addonCatalogMessage=$("addon-catalog-message");
  function renderAddonMetaCards(metas, addonName) {
    metas.forEach(meta=>{
      if(!meta||!meta.id)return;
      const card=document.createElement("article");card.className="catalog-card";
      const poster=document.createElement("img");poster.className="catalog-poster";poster.loading = "lazy"; poster.decoding = "async";poster.alt="Capa de "+(meta.name||"");poster.src=meta.poster||meta.background||"";
      poster.onerror=()=>{poster.style.display="none";};
      const info=document.createElement("div");info.className="catalog-card-info";
      const title=document.createElement("h3");title.textContent=meta.name||meta.id;
      const type=document.createElement("p");type.className="catalog-year";type.textContent=(meta.type==="series"?"Série":"Filme")+" · "+addonName;
      const overview=document.createElement("p");overview.className="catalog-overview";overview.textContent=meta.description||meta.releaseInfo||"";
      const button=document.createElement("button");button.type="button";button.className="button button-primary";button.textContent="Consultar fontes";
      button.addEventListener("click",()=>showAddonChoices(meta.type||"movie",meta.id,meta.name||meta.id,info));
      info.append(title,type,overview,button);card.append(poster,info);addonCatalogGrid.append(card);
    });
  }
  $("load-addon-catalogs").addEventListener("click",async()=>{
    const targets=addonSources.filter(item=>item.kind==="stremio");
    addonCatalogGrid.replaceChildren();
    if(!targets.length){addonCatalogMessage.textContent="Nenhum complemento Stremio instalado.";return;}
    addonCatalogMessage.textContent="Consultando os catálogos principais...";
    let total=0;
    const failures=[];
    for(const addon of targets){
      if(!Array.isArray(addon.catalogs)||!addon.catalogs.length){
        try{
          const manifestResponse=await fetch(addon.manifestUrl,{headers:{Accept:"application/json"}});
          if(!manifestResponse.ok)throw new Error("Manifesto HTTP "+manifestResponse.status);
          const manifest=await manifestResponse.json();
          addon.catalogs=Array.isArray(manifest.catalogs)?manifest.catalogs:[];
          addon.types=manifest.types||addon.types||[];
          addon.name=manifest.name||addon.name;
          localStorage.setItem("flavio-tv-addons",JSON.stringify(addonSources));
        }catch(error){
          failures.push((addon.name||"Add-on")+": "+(error.message||"falha ao atualizar manifesto"));
          continue;
        }
      }
      const catalogs=[];
      for(const type of ["movie","series"]){
        const catalog=addon.catalogs.find(item=>item&&item.type===type&&item.id);
        if(catalog)catalogs.push(catalog);
      }
      if(!catalogs.length){
        failures.push((addon.name||"Add-on")+": manifesto sem catálogo de filmes ou séries.");
        continue;
      }
      for(const catalog of catalogs){
        try{
          const supportsSkip=Array.isArray(catalog.extraSupported)&&catalog.extraSupported.includes("skip");
          const endpoint=addon.base+"/catalog/"+encodeURIComponent(catalog.type)+"/"+encodeURIComponent(catalog.id)+(supportsSkip?"/skip=0":"")+".json";
          const response=await fetch(endpoint,{headers:{Accept:"application/json"}});
          if(response.status===429)throw new Error("HTTP 429: limite de consultas atingido.");
          if(!response.ok)throw new Error("HTTP "+response.status);
          const data=await response.json();
          const metas=Array.isArray(data.metas)?data.metas:[];
          renderAddonMetaCards(metas,addon.name||"Add-on");
          total+=metas.length;
          if(!metas.length)failures.push((addon.name||"Add-on")+" / "+(catalog.name||catalog.id)+": catálogo respondeu sem títulos.");
        }catch(error){
          failures.push((addon.name||"Add-on")+" / "+(catalog.name||catalog.id)+": "+(error.message||"falha de conexão/CORS"));
        }
      }
    }
    addonCatalogMessage.textContent=total+" título(s) carregado(s)."+(failures.length?" Detalhes: "+failures.join(" | "):total?"":" Nenhum catálogo retornou títulos.");
  });
  async function installOfficialAddon(manifestUrl) {
    addonTypeInput.value="stremio";
    addonUrlInput.value=manifestUrl;
    $("add-addon").click();
  }
  $("install-public-domain-addon").addEventListener("click",()=>installOfficialAddon("https://caching.stremio.net/publicdomainmovies.now.sh/manifest.json"));
  $("install-watchhub-addon").addEventListener("click",()=>installOfficialAddon("https://watchhub.strem.io/manifest.json"));
  async function getAddonStreams(type, contentId) {
    const streams=[];
    const issues=[];
    for(const addon of addonSources.filter(item=>item.kind==="stremio")) {
      const url=addon.base+"/stream/"+(type==="tv"?"series":"movie")+"/"+encodeURIComponent(contentId).replace(/%3A/gi,":")+".json";
      try {
        const response=await fetch(url);
        if(!response.ok) {
          issues.push({addonName:addon.name,status:response.status});
          continue;
        }
        const data=await response.json();
        (data.streams||[]).forEach(stream=>{
          if(stream.url && /^https?:\/\//i.test(stream.url)) streams.push({...stream, addonName:addon.name});
        });
      } catch(error) {
        issues.push({addonName:addon.name,status:0});
        console.warn("Falha ao consultar add-on",addon.name,error);
      }
    }
    return {streams,issues};
  }
  function playAddonStream(stream,title,container) {
    const scope=container||detailBody;
    const previous=scope.querySelector(".ondemand-addon-player");
    if(previous){
      const oldVideo=previous.querySelector("video");
      if(oldVideo){
        oldVideo.pause();
        oldVideo.removeAttribute("src");
        oldVideo.load();
      }
      if(previous._addonHls){try{previous._addonHls.destroy();}catch(_){}}
      previous.remove();
    }

    const rawUrl=stream.url;
    let parsedUrl;
    try { parsedUrl=new URL(rawUrl); }
    catch(_) {
      const warning=document.createElement("p");
      warning.className="muted small";
      warning.textContent="Endereço de reprodução inválido. Verifique a fonte cadastrada.";
      scope.append(warning);
      return;
    }
    if(!["http:","https:"].includes(parsedUrl.protocol)){
      const warning=document.createElement("p");
      warning.className="muted small";
      warning.textContent="Este tipo de endereço não é compatível com o player interno.";
      scope.append(warning);
      return;
    }

    const area=document.createElement("section");
    area.className="ondemand-addon-player";
    const heading=document.createElement("h3");
    heading.textContent="Reproduzindo: "+title;
    const video=document.createElement("video");
    video.className="ondemand-addon-video";
    video.controls=true;
    video.playsInline=true;
    video.preload="metadata";
    video.setAttribute("aria-label","Reprodutor de "+title);
    const status=document.createElement("p");
    status.className="muted small ondemand-addon-status";
    status.textContent="Preparando reprodução...";
    const externalUrl=stream.externalUrl||rawUrl;
    const externalLink=document.createElement("button");
    externalLink.type="button";
    externalLink.className="addon-external-player";
    externalLink.textContent="↗ ABRIR EM OUTRO APLICATIVO";
    externalLink.setAttribute("aria-label","Abrir esta fonte em outro aplicativo");
    externalLink.style.cssText="display:flex!important;visibility:visible!important;opacity:1!important;position:relative!important;z-index:20!important;width:100%!important;min-height:58px!important;margin:8px 0 14px!important;padding:14px!important;background:#0875df!important;color:#ffffff!important;border:2px solid #8bc5ff!important;border-radius:12px!important;font-size:17px!important;font-weight:800!important;line-height:1.3!important;text-align:center!important;justify-content:center!important;align-items:center!important;cursor:pointer!important";
    externalLink.addEventListener("click",()=>{
      status.textContent="Abrindo a fonte em outro aplicativo. Se o Android perguntar, escolha seu reprodutor de vídeo.";
      const opened=window.open(externalUrl,"_blank");
      if(!opened) window.location.href=externalUrl;
    });
    const close=document.createElement("button");
    close.type="button";
    close.className="button button-outline";
    close.textContent="Fechar vídeo";
    close.addEventListener("click",()=>{
      video.pause();
      if(area._addonHls){try{area._addonHls.destroy();}catch(_){}}      video.removeAttribute("src");
      video.load();
      area.remove();    });

    let addonLoadTimer=setTimeout(()=>{
      if(video.readyState<2){
        status.textContent="A fonte não entregou vídeo após 25 segundos. Pode estar indisponível, lenta ou recusando a conexão. Tente novamente mais tarde ou use uma fonte alternativa autorizada.";
      }
    },25000);
    const clearAddonLoadTimer=()=>{if(addonLoadTimer){clearTimeout(addonLoadTimer);addonLoadTimer=null;}};
    video.addEventListener("loadedmetadata",clearAddonLoadTimer,{once:true});
    video.addEventListener("playing",()=>{clearAddonLoadTimer();status.textContent="Reproduzindo no On Demand.";});
    video.addEventListener("waiting",()=>{status.textContent="Carregando transmissão...";});
    video.addEventListener("error",()=>{
      status.textContent="O player interno não conseguiu abrir esta fonte. O navegador não informa aqui o status HTTP exato (por exemplo, 403 ou 429). Isso pode ser uma recusa do servidor da fonte, formato incompatível ou bloqueio de rede. Não é possível atribuir o 429 ao add-on sem verificar a resposta da fonte de vídeo.";
    });

    area.append(heading,externalLink,video,status,close);
    const addonArea=scope.classList&&scope.classList.contains("addon-playback")?scope:scope.querySelector(".addon-playback");
    if(addonArea) addonArea.insertAdjacentElement("afterend",area);
    else scope.append(area);

    const isHls=/\.m3u8$/i.test(parsedUrl.pathname);
    if(isHls && window.Hls && Hls.isSupported()){
      const addonHls=new Hls({enableWorker:true});
      area._addonHls=addonHls;
      addonHls.loadSource(rawUrl);
      addonHls.attachMedia(video);
      addonHls.on(Hls.Events.MANIFEST_PARSED,()=>{
        video.play().catch(()=>{status.textContent="Toque no botão de reprodução do vídeo para iniciar.";});
      });
      addonHls.on(Hls.Events.ERROR,(_,data)=>{
        if(data.fatal) status.textContent="Não foi possível carregar esta fonte HLS no player interno. Tente a opção externa.";      });
    } else if(isHls && video.canPlayType("application/vnd.apple.mpegurl")){
      video.src=rawUrl;
      video.play().catch(()=>{status.textContent="Toque no botão de reprodução do vídeo para iniciar.";});    } else {
      // MP4 e demais URLs diretas compatíveis seguem pelo elemento de vídeo nativo.
      video.src=rawUrl;
      video.play().catch(()=>{status.textContent="Toque no botão de reprodução do vídeo para iniciar.";});
    }

    if(parsedUrl.protocol==="http:" && location.protocol==="https:"){
      status.textContent="Fonte HTTP detectada. O navegador pode bloquear conteúdo misto; se não iniciar, use a opção externa.";
    }
  }
  async function showAddonChoices(type,contentId,title,container) {
    const area=document.createElement("section"); area.className="addon-playback";
    const heading=document.createElement("h3"); heading.textContent="Reproduzir por add-on";
    const status=document.createElement("p"); status.className="muted small"; status.textContent=addonSources.length?"Consultando fontes cadastradas...":"Cadastre um add-on autorizado na área Fontes de reprodução.";
    area.append(heading,status); container.append(area);
    if(!addonSources.length)return;
    const result=await getAddonStreams(type,contentId);
    const streams=result.streams;
    const rateLimited=result.issues.filter(issue=>issue.status===429);
    const failed=result.issues.filter(issue=>issue.status!==429);
    if(streams.length) {
      status.textContent=streams.length+" fonte(s) direta(s) encontrada(s).";
      if(rateLimited.length) status.textContent+=" Atenção: "+rateLimited.map(issue=>issue.addonName).join(", ")+" respondeu HTTP 429 ao consultar o catálogo de reprodução.";
    } else if(rateLimited.length) {
      status.textContent="O servidor do add-on "+rateLimited.map(issue=>issue.addonName).join(", ")+" respondeu HTTP 429 (limite de requisições). Aguarde e tente mais tarde; o FLÁVIO TV não repetirá a consulta automaticamente.";
    } else if(failed.length) {
      status.textContent="Não foi possível consultar "+failed.length+" add-on(s). Verifique a conexão ou a disponibilidade das fontes cadastradas.";
    } else {
      status.textContent="Nenhuma fonte direta compatível encontrada. O add-on pode não oferecer este título ou exigir configuração/serviço externo.";
    }
    streams.forEach(stream=>{
      const button=document.createElement("button"); button.type="button"; button.className="button button-primary addon-stream";
      button.textContent=(stream.title||stream.name||stream.addonName||"Reproduzir fonte")+(stream.behaviorHints?.notWebReady?" · pode não funcionar no navegador":"");
      button.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();playAddonStream(stream,title,area);}); area.append(button);
    });
  }
  const testVideoContainer=$("test-video-container"), testVideoMessage=$("test-video-message");
  $("test-public-video").addEventListener("click",()=>{
    testVideoContainer.replaceChildren();
    const video=document.createElement("video");
    video.controls=true;
    video.muted=true;
    video.playsInline=true;
    video.preload="metadata";
    video.style.cssText="display:block;width:100%;max-width:720px;max-height:60vh;margin:12px auto;background:#000;border-radius:12px";
    video.src="https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";
    video.addEventListener("playing",()=>{testVideoMessage.textContent="Vídeo de teste reproduzindo corretamente.";});
    video.addEventListener("error",()=>{testVideoMessage.textContent="O navegador não conseguiu reproduzir o arquivo de teste. Código: "+(video.error?video.error.code:"desconhecido");});
    testVideoContainer.append(video);
    testVideoMessage.textContent="Carregando vídeo público de demonstração...";
    video.play().catch(error=>{testVideoMessage.textContent="Toque em Play no vídeo para iniciar. "+(error.message||"");});
  });
  // Teste manual de um único endereço MP4; não altera nem persiste listas.
  const mp4TestUrl=$("mp4-test-url"), mp4TestPlayer=$("mp4-test-player"), mp4TestStatus=$("mp4-test-status"), mp4TestOpen=$("mp4-test-open");
  const mp4TestPlay=$("mp4-test-play");
  const mp4TestStop=$("mp4-test-stop");
  let mp4TestVideo=null, mp4TestLastUrl="";
  function stopMp4Test(clear=true){
    if(mp4TestVideo){mp4TestVideo.pause();mp4TestVideo.removeAttribute("src");mp4TestVideo.load();mp4TestVideo=null;}
    if(clear && mp4TestPlayer) mp4TestPlayer.replaceChildren();
  }
  mp4TestOpen?.addEventListener("click",()=>{
    if(!mp4TestLastUrl) return;
    window.open(mp4TestLastUrl,"_blank","noopener");
  });
  mp4TestStop?.addEventListener("click",()=>{
    stopMp4Test(true);
    if(mp4TestOpen) mp4TestOpen.hidden=true;
    mp4TestLastUrl="";
    if(mp4TestStatus) mp4TestStatus.textContent="Teste parado. Nenhum canal ou lista foi alterado.";
  });
  mp4TestPlay?.addEventListener("click",async()=>{
    const raw=(mp4TestUrl.value||"").trim();
    let parsed;
    try{parsed=new URL(raw);}catch(_){mp4TestStatus.textContent="Cole um endereço válido começando com http:// ou https://.";mp4TestUrl.focus();return;}
    if(!["http:","https:"].includes(parsed.protocol)){mp4TestStatus.textContent="Por segurança, use somente endereços HTTP ou HTTPS.";return;}
    stopMp4Test(true);
    mp4TestLastUrl=parsed.href;
    mp4TestOpen.hidden=false;
    const isMixedContent=parsed.protocol==="http:"&&location.protocol==="https:";
    const video=document.createElement("video");
    mp4TestVideo=video;
    video.controls=true;video.playsInline=true;video.preload="metadata";
    video.style.cssText="display:block;width:100%;max-width:900px;max-height:65vh;margin:12px auto;background:#000;border-radius:12px";
    video.addEventListener("loadedmetadata",()=>{mp4TestStatus.textContent="Arquivo reconhecido. Duração: "+(Number.isFinite(video.duration)?Math.round(video.duration)+" segundos":"não informada")+". Pressione Play se necessário.";});
    video.addEventListener("playing",()=>{mp4TestStatus.textContent="Reprodução iniciada com sucesso.";});
    video.addEventListener("waiting",()=>{mp4TestStatus.textContent="Carregando a transmissão...";});
    video.addEventListener("error",()=>{
      const code=video.error?.code||0;
      const reasons={1:"reprodução interrompida",2:"falha de rede ou servidor",3:"formato ou codec não compatível",4:"endereço ou formato não suportado"};
      mp4TestStatus.textContent=isMixedContent
        ?"O link é HTTP e o FLÁVIO TV está em HTTPS. O navegador pode bloquear o vídeo dentro do aplicativo. Use “Abrir vídeo em nova aba” para confirmar a reprodução."
        :"Não foi possível reproduzir (código "+code+"): "+(reasons[code]||"erro não identificado")+". O botão “Abrir vídeo em nova aba” permite testar o endereço diretamente no navegador.";
    });
    mp4TestPlayer.append(video);
    mp4TestStatus.textContent=isMixedContent
      ?"Este endereço é HTTP e o aplicativo está em HTTPS. O navegador pode bloquear a reprodução incorporada; também deixamos a opção de abrir o vídeo em uma nova aba."
      :"Conectando ao arquivo MP4...";
    video.src=parsed.href;
    try{await video.play();}catch(error){
      if(mp4TestVideo===video && !video.error) mp4TestStatus.textContent="O navegador não iniciou automaticamente. Pressione Play no vídeo ou abra o endereço em uma nova aba.";
    }
  });
  // Catálogo de filmes identificados como domínio público no Internet Archive.
  const archiveGrid=$("archive-grid"), archiveMessage=$("archive-message"), archiveSearch=$("archive-search");
  async function searchArchiveMovies(query="") {
    archiveMessage.textContent="Consultando o acervo de domínio público...";
    archiveGrid.replaceChildren();
    try {
      const terms=['mediatype:movies','licenseurl:*publicdomain*'];
      if(query.trim()) terms.push('title:('+query.trim().replace(/[+\-&|!(){}\[\]^"~*?:\\/]/g," ").replace(/\s+/g," ").trim()+')');
      const params=new URLSearchParams();
      params.set("q",terms.join(" AND "));
      ["identifier","title","year","description","licenseurl"].forEach(field=>params.append("fl[]",field));
      params.set("rows","18"); params.set("page","1"); params.set("output","json");
      const response=await fetch("https://archive.org/advancedsearch.php?"+params.toString());
      if(!response.ok) throw new Error("Internet Archive respondeu HTTP "+response.status+".");
      const data=await response.json(), items=data.response?.docs||[];
      if(!items.length){archiveMessage.textContent="Nenhum filme encontrado com esse termo. Tente outra busca.";return;}
      archiveMessage.textContent=items.length+" filme(s) encontrado(s). Selecione um título para verificar o vídeo disponível.";
      items.forEach(item=>{
        const card=document.createElement("article");card.className="catalog-card";
        const poster=document.createElement("img");poster.className="catalog-poster";poster.loading = "lazy"; poster.decoding = "async";poster.alt="Imagem do filme "+(item.title||"");poster.src="https://archive.org/services/img/"+encodeURIComponent(item.identifier);
        const info=document.createElement("div");info.className="catalog-card-info";
        const title=document.createElement("h3");title.textContent=item.title||item.identifier;
        const year=document.createElement("p");year.className="catalog-year";year.textContent=item.year||"Ano não informado";
        const description=document.createElement("p");description.className="catalog-overview";description.textContent=typeof item.description==="string"?item.description.slice(0,180):"Item do acervo Internet Archive.";
        const play=document.createElement("button");play.type="button";play.className="button button-primary";play.textContent="Ver opções de vídeo";
        play.addEventListener("click",()=>playArchiveItem(item,card));
        const source=document.createElement("a");source.href="https://archive.org/details/"+encodeURIComponent(item.identifier);source.target="_blank";source.rel="noopener noreferrer";source.textContent="Ver direitos e detalhes no acervo";source.className="archive-source-link";
        info.append(title,year,description,play,source);card.append(poster,info);archiveGrid.append(card);
      });
    } catch(error) {archiveMessage.textContent="Não foi possível consultar o acervo: "+(error.message||"falha de conexão/CORS")+". Tente novamente mais tarde.";}
  }
  async function playArchiveItem(item,card) {
    const previous=card.querySelector(".archive-player");
    if(previous) previous.remove();
    const area=document.createElement("section");
    area.className="archive-player";
    area.textContent="Verificando arquivos de vídeo...";
    card.append(area);
    try {
      const response=await fetch("https://archive.org/metadata/"+encodeURIComponent(item.identifier)+"/files");
      if(!response.ok) throw new Error("Internet Archive respondeu HTTP "+response.status+".");
      const payload=await response.json();
      const files=payload.result||payload.files||[];
      const videos=files.filter(file=>file.name&&/\.(mp4|m4v|webm|ogv)$/i.test(file.name)&&!file.name.includes("__ia_thumb")&&!file.name.includes("_thumb"));
      if(!videos.length) throw new Error("Este item não possui arquivo MP4, M4V, WebM ou OGV para reprodução direta.");
      const formatRank=file=>/\.mp4$/i.test(file.name)?0:/\.m4v$/i.test(file.name)?1:/\.webm$/i.test(file.name)?2:3;
      videos.sort((a,b)=>formatRank(a)-formatRank(b)||(Number(b.height)||0)-(Number(a.height)||0)||(Number(a.size)||0)-(Number(b.size)||0));
      const formatSize=value=>{
        const bytes=Number(value);
        if(!Number.isFinite(bytes)||bytes<=0) return "";
        const units=["B","KB","MB","GB"];
        const index=Math.min(Math.floor(Math.log(bytes)/Math.log(1024)),3);
        return (bytes/Math.pow(1024,index)).toFixed(index>1?1:0)+" "+units[index];
      };
      area.replaceChildren();
      const label=document.createElement("p");
      label.textContent=videos.length+" arquivo(s) de vídeo encontrado(s). MP4 aparece primeiro quando disponível.";
      const select=document.createElement("select");
      select.setAttribute("aria-label","Escolher arquivo de vídeo");
      videos.forEach(file=>{
        const option=document.createElement("option");
        option.value=file.name;
        option.textContent=file.name+" · "+(file.format||file.name.split(".").pop().toUpperCase())+(file.height?" · "+file.height+"p":"")+(formatSize(file.size)?" · "+formatSize(file.size):"");
        select.append(option);
      });
      const video=document.createElement("video");
      video.controls=true;
      video.playsInline=true;
      video.preload="metadata";
      video.className="archive-video";
      video.setAttribute("aria-label","Reprodutor do acervo Internet Archive");
      const status=document.createElement("p");
      status.className="muted small";
      status.setAttribute("role","status");
      status.textContent="Preparando o primeiro arquivo. Pressione Play quando estiver pronto.";
      const fileUrl=()=> "https://archive.org/download/"+encodeURIComponent(item.identifier)+"/"+select.value.split("/").map(encodeURIComponent).join("/");
      const link=document.createElement("a");
      link.className="button button-outline";
      link.target="_blank";
      link.rel="noopener noreferrer";
      link.textContent="Abrir arquivo em outro aplicativo";
      const updateLink=()=>{link.href=fileUrl();};
      const playSelected=()=>{
        video.pause();
        video.removeAttribute("src");
        video.load();
        video.src=fileUrl();
        updateLink();
        status.textContent="Carregando "+select.value+"...";
        video.load();
      };
      video.addEventListener("loadedmetadata",()=>{
        const dimensions=video.videoWidth&&video.videoHeight?" ("+video.videoWidth+" × "+video.videoHeight+")":"";
        status.textContent="Arquivo carregado"+dimensions+". Pressione Play para assistir.";
      });
      video.addEventListener("canplay",()=>{status.textContent="Vídeo pronto para reprodução.";});
      video.addEventListener("playing",()=>{status.textContent="Reproduzindo no FLÁVIO TV.";});
      video.addEventListener("waiting",()=>{status.textContent="Carregando vídeo...";});
      video.addEventListener("error",()=>{
        const code=video.error?video.error.code:0;
        const reason=code===2?"falha de rede":code===3?"formato ou decodificação não compatível":code===4?"arquivo ou formato não suportado":"erro não identificado";
        status.textContent="Não foi possível reproduzir este arquivo ("+reason+"). Escolha outro arquivo na lista.";
      });
      select.addEventListener("change",playSelected);
      const rights=document.createElement("a");
      rights.href="https://archive.org/details/"+encodeURIComponent(item.identifier);
      rights.target="_blank";
      rights.rel="noopener noreferrer";
      rights.textContent="Consultar página e licença do filme";
      area.append(label,select,video,status,link,rights);
      playSelected();
    } catch(error) {
      area.textContent="Não foi possível carregar os arquivos de vídeo: "+(error.message||"erro desconhecido")+". Consulte a página do item no Internet Archive.";
    }
  }
  $("archive-search-button").addEventListener("click",()=>searchArchiveMovies(archiveSearch.value));
  archiveSearch.addEventListener("keydown",event=>{if(event.key==="Enter")searchArchiveMovies(archiveSearch.value);});

  async function loadCatalog(query = "") {
    const key = (tmdbKey.value || localStorage.getItem("flavio-tv-tmdb-key") || "").trim();
    if (!key) { catalogMessage.textContent = "Cole sua chave de API do TMDB e clique em Salvar chave."; return; }
    catalogMessage.textContent = "Carregando catálogo...";
    catalogGrid.replaceChildren();
    const endpoint = query
      ? "https://api.themoviedb.org/3/search/"+(catalogType==="movie"?"movie":"tv")+"?api_key="+encodeURIComponent(key)+"&language=pt-BR&query="+encodeURIComponent(query)
      : "https://api.themoviedb.org/3/trending/"+(catalogType==="movie"?"movie":"tv")+"/week?api_key="+encodeURIComponent(key)+"&language=pt-BR";
    try {
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error(response.status===401 ? "Chave TMDB inválida. Confira a chave e salve novamente." : "Não foi possível consultar o TMDB (HTTP "+response.status+").");
      const data = await response.json();
      const results = (data.results || []).filter(item => item.poster_path).sort((a,b) => {
        const dateA = catalogType === "movie" ? (a.release_date || "") : (a.first_air_date || "");
        const dateB = catalogType === "movie" ? (b.release_date || "") : (b.first_air_date || "");
        return dateB.localeCompare(dateA) || (a.title || a.name || "").localeCompare(b.title || b.name || "", "pt-BR");
      });
      $("catalog-count").textContent = results.length+" títulos";
      if (!results.length) { catalogMessage.textContent = "Nenhum título encontrado."; return; }
      catalogMessage.textContent = query ? "Resultados da busca." : "Em alta nesta semana.";
      results.forEach(item => {
        const card=document.createElement("article"); card.className="catalog-card";
        const poster=document.createElement("img"); poster.className="catalog-poster"; poster.loading = "lazy"; poster.decoding = "async"; poster.alt="Capa de "+(item.title||item.name||""); poster.src=tmdbImage(item.poster_path);
        const info=document.createElement("div"); info.className="catalog-card-info";
        const title=document.createElement("h3"); title.textContent=item.title||item.name||"Sem título";
        const date=document.createElement("p"); date.className="catalog-year"; date.textContent=(item.release_date||item.first_air_date||"").slice(0,4)||"Ano não informado";
        const overview=document.createElement("p"); overview.className="catalog-overview"; overview.textContent=item.overview||"Sinopse não disponível.";
        const detailsButton=document.createElement("button");
        detailsButton.type="button"; detailsButton.className="button button-primary catalog-details-button";
        detailsButton.textContent="Ver detalhes";
        detailsButton.addEventListener("click",event=>{event.stopPropagation();openCatalogDetails(item);});
        info.append(title,date,overview,detailsButton); card.append(poster,info);
        card.tabIndex=0; card.setAttribute("role","group");
        card.addEventListener("click",()=>openCatalogDetails(item));
        catalogGrid.append(card);
      });
    } catch(error) { catalogMessage.textContent=error.message||"Erro ao carregar catálogo."; }
  }
  const detailDialog=$("catalog-detail-dialog"), detailBody=$("catalog-detail-body");
  $("catalog-detail-close").addEventListener("click",()=>detailDialog.close());
  async function openCatalogDetails(item) {
    detailDialog.classList.remove("imported-movie-preview");
    const key=(tmdbKey.value||localStorage.getItem("flavio-tv-tmdb-key")||"").trim();
    const type=catalogType==="movie"?"movie":"tv";
    detailBody.replaceChildren();
    const loading=document.createElement("p"); loading.className="muted"; loading.textContent="Carregando detalhes..."; detailBody.append(loading);
    detailDialog.showModal();
    try {
      const response=await fetch("https://api.themoviedb.org/3/"+type+"/"+item.id+"?api_key="+encodeURIComponent(key)+"&language=pt-BR&append_to_response=credits");
      if(!response.ok) throw new Error("Não foi possível carregar os detalhes (HTTP "+response.status+").");
      const data=await response.json();
      detailBody.replaceChildren();
      const layout=document.createElement("div"); layout.className="detail-layout";
      const poster=document.createElement("img"); poster.className="detail-poster"; poster.alt="Pôster de "+(data.title||data.name||""); poster.src=tmdbImage(data.poster_path||data.backdrop_path);
      const info=document.createElement("div"); info.className="detail-info";
      const heading=document.createElement("h2"); heading.textContent=data.title||data.name||"Sem título";
      const tagline=document.createElement("p"); tagline.className="detail-tagline"; tagline.textContent=data.tagline||"";
      const facts=document.createElement("p"); facts.className="detail-facts";
      const year=(data.release_date||data.first_air_date||"").slice(0,4);
      const genres=(data.genres||[]).map(g=>g.name).join(" • ");
      facts.textContent=[year,genres,data.runtime?data.runtime+" min":(data.number_of_seasons?data.number_of_seasons+" temporadas":""),data.vote_average?"Nota TMDB: "+data.vote_average.toFixed(1)+"/10":""].filter(Boolean).join("  |  ");
      const overviewTitle=document.createElement("h3"); overviewTitle.textContent="Sinopse";
      const overview=document.createElement("p"); overview.textContent=data.overview||"Sinopse não disponível.";
      const cast=document.createElement("p"); cast.className="detail-muted";
      cast.textContent="Elenco: "+(data.credits?.cast||[]).slice(0,5).map(person=>person.name).join(", ");
      info.append(heading,tagline,facts,overviewTitle,overview,cast); layout.append(poster,info); detailBody.append(layout);
      const externalResponse=await fetch("https://api.themoviedb.org/3/"+type+"/"+item.id+"/external_ids?api_key="+encodeURIComponent(key));
      const externalIds=externalResponse.ok?await externalResponse.json():{};
      if(externalIds.imdb_id) await showAddonChoices(type,externalIds.imdb_id,data.title||data.name||"Título",detailBody);
      else { const missing=document.createElement("p"); missing.className="muted small"; missing.textContent="Não há identificador IMDb disponível para consultar os add-ons."; detailBody.append(missing); }
      if(type==="tv" && Array.isArray(data.seasons) && data.seasons.length) {
        const section=document.createElement("section"); section.className="detail-seasons";
        const seasonHeading=document.createElement("h3"); seasonHeading.textContent="Temporadas";
        const select=document.createElement("select"); select.setAttribute("aria-label","Escolher temporada");
        data.seasons.filter(season=>season.season_number>=0).forEach(season=>{const option=document.createElement("option");option.value=season.season_number;option.textContent=season.name+" ("+season.episode_count+" episódios)";select.append(option);});
        const episodes=document.createElement("div"); episodes.className="episode-list";
        const loadSeason=async number=>{
          episodes.textContent="Carregando episódios...";
          try {
            const res=await fetch("https://api.themoviedb.org/3/tv/"+data.id+"/season/"+number+"?api_key="+encodeURIComponent(key)+"&language=pt-BR");
            if(!res.ok) throw new Error("Falha ao consultar episódios.");
            const season=await res.json(); episodes.replaceChildren();
            (season.episodes||[]).forEach(ep=>{
              const row=document.createElement("article"); row.className="episode-row";
              const name=document.createElement("strong"); name.textContent=ep.episode_number+". "+ep.name;
              const desc=document.createElement("p"); desc.textContent=ep.overview||"Descrição não disponível.";
              const playEpisode=document.createElement("button"); playEpisode.type="button"; playEpisode.className="button button-outline episode-play"; playEpisode.textContent="Buscar reprodução";
              playEpisode.addEventListener("click",()=>showAddonChoices("tv",externalIds.imdb_id+":"+number+":"+ep.episode_number,(data.name||"Série")+" · "+name.textContent,row));
              row.append(name,desc,playEpisode); episodes.append(row);
            });
            if(!season.episodes?.length) episodes.textContent="Nenhum episódio listado para esta temporada.";
          } catch(error) { episodes.textContent=error.message; }
        };
        select.addEventListener("change",()=>loadSeason(select.value));
        section.append(seasonHeading,select,episodes); detailBody.append(section);
        if(select.options.length) loadSeason(select.value);
      }
      const note=document.createElement("p"); note.className="detail-attribution"; note.textContent="Dados e imagens fornecidos por TMDB. Este catálogo é informativo e não reproduz vídeos.";
      detailBody.append(note);
    } catch(error) { detailBody.replaceChildren(); const message=document.createElement("p");message.className="error";message.textContent=error.message;detailBody.append(message); }
  }
  function setView(view) {
    // Ao sair da aba de serviços, encerra o iframe para liberar recursos do navegador.
    if (view !== "services") {
      const serviceFrame = $("service-player-frame");
      if (serviceFrame && serviceFrame.getAttribute("src") && serviceFrame.getAttribute("src") !== "about:blank") {
        serviceFrame.src = "about:blank";
      }
    }
    const libraryView = view === "library-movies" || view === "library-series";
    document.body.classList.toggle("library-view-active", libraryView);
    // O banner promocional não é repetido nas abas Filmes e Séries.
    const homeArtwork = $("home-view")?.querySelector(".home-static-artwork");
    if (homeArtwork) homeArtwork.hidden = libraryView;
    document.body.classList.toggle("home-view-fixed", view === "home");
    // Cada aba inicia com o player limpo e a marca FLÁVIO TV.
    // O conteúdo anterior só é carregado novamente quando o usuário escolhe um item
    // na seção atual; isso evita deixar o destino anterior tocando ao trocar de aba.
    if (activeView !== view) {
      playbackAttempt++;
      // Só desmonta e recarrega o elemento de vídeo quando existe reprodução/fonte ativa.
      // Evita chamar player.load() desnecessariamente em cada toque nas abas.
      const hasActiveMedia = !!(currentChannelId || playbackTimer || playbackStallTimer ||
        hls || dash || els.player.currentSrc || els.player.srcObject);
      if (hasActiveMedia) stopCurrentPlayback();
      currentChannelId = null;
      currentSourceIndex = 0;
      els.title.textContent = "FLÁVIO TV";
      els.status.textContent = "Aguardando seleção";
      els.message.textContent = "Escolha um canal, filme ou episódio nesta seção para iniciar a reprodução.";
      els.empty.style.display = "grid";
      hidePlayerLoading();
      updateChannelNavigation();
      updateSourceButton();
      updateActiveChannelCard();
    }
    activeView = view;
    document.body.dataset.view = view;
    if (["movies","series","library-movies","library-series"].includes(view)) {
      catalogSort = "newest";
      if ($("catalog-sort")) $("catalog-sort").value = "newest";
      save();
    }
    const catalog = view==="movies" || view==="series";
    const playExtra = view === "play-extra";
    const live = view==="live" || view==="favorites" || view==="events" || view==="radio" || view==="my-list" || libraryView;
    favoriteOnly = view === "favorites";
    channelMode = view === "events" ? "events" : view === "radio" ? "radio" : view === "my-list" ? "my-list" : view === "library-movies" ? "movie" : view === "library-series" ? "series" : view === "live" ? "live" : "all";
    $("language-filter").hidden = !(channelMode === "movie" || channelMode === "series");
    $("language-filter").value = "";
    $("home-view").hidden = view !== "home";
    if (view === "home") {
      // Fluindo igual streaming: fileiras guardadas aparecem na hora,
      // o resto atualiza em segundo plano sem travar a tela.
      renderHomeLocalCatalog("movie");
      renderHomeLocalCatalog("series");
      updateHomeFeature();
      startHomeArtworkCarousel();
      loadSaimoVOD("movie");
      loadSaimoVOD("series");
      window.setTimeout(() => {
        if (activeView !== "home") return;
        loadHomeFeaturedLive();
        renderHomeFavorites();
        renderHomeChannels();
      }, 120);
      window.setTimeout(() => {
        if (activeView === "home") {
          loadHomeMoviePosters();
          loadHomeSeriesPosters();
        }
      }, 600);
    }
    $("live-view").hidden = !live;
    $("catalog-view").hidden = !catalog;
    $("play-extra-view").hidden = !playExtra;
    $("services-view").hidden = view !== "services";
    $("megaflix-view").hidden = view !== "megaflix";
    // Atualiza o player flutuante somente depois de trocar a visibilidade das seções.
    // Assim, uma falha no player não impede a abertura de MegaFlix ou dos demais menus.
    try { updateFloatingPlayer(); } catch (error) {
      console.warn("Não foi possível atualizar o player flutuante ao trocar de seção:", error);
    }
    const mainHero = document.querySelector("main > .hero");
    if (mainHero) mainHero.hidden = true;
    $("settings-view").hidden = view !== "settings";
    document.querySelectorAll("[data-view]").forEach(button=>button.classList.toggle("active",button.dataset.view===view));
    if (view === "my-list") { loadSaimoVOD("movie"); loadSaimoVOD("series"); }
    if (view === "library-movies") loadSaimoVOD("movie");
    if (view === "library-series") loadSaimoVOD("series");
    if (view === "favorites") {
      $("now-title").textContent = "Meus Favoritos";
      $("search").value = "";
      $("category").value = "";
      $("list-filter").value = "";
      render({ deferSecondary: true });
    } else if (live) {
      $("now-title").textContent = view === "events" ? "Eventos e esportes" : view === "radio" ? "Rádios" : view === "my-list" ? "Minha Lista" : view === "favorites" ? "Meus Favoritos" : view === "library-movies" ? "Filmes importados" : view === "library-series" ? "Séries importadas" : currentChannelId ? $("now-title").textContent : "Selecione um canal";
      $("search").value = "";
      $("category").value = "";
      $("list-filter").value = "";
      requestAnimationFrame(() => render({ deferSecondary: true }));

      // Não iniciar automaticamente: a logo FLÁVIO TV permanece no player
      // até o usuário selecionar um canal nesta seção.
    }
    if(catalog) {
      catalogType=view==="movies"?"movie":"tv";
      $("catalog-heading").textContent=view==="movies"?"Filmes":"Séries";
      $("catalog-search").value="";
      loadCatalog();
    }
  }
  // Navegação centralizada: instalada somente quando setView e os dados do app já existem.
  document.addEventListener("click", event => {
    const button = event.target.closest(".home-see-all[data-view], .main-nav [data-view], .home-menu-drawer [data-view], .home-shortcuts [data-view]");
    if (!button) return;
    const view = button.dataset.view;
    if (!["home","live","events","radio","my-list","library-movies","library-series","favorites","settings","movies","series","play-extra","services","megaflix"].includes(view)) return;
    event.preventDefault();
    try {
      setView(view);
      window.scrollTo({ top: 0, behavior: "auto" });
    } catch (error) {
      console.error("Falha ao trocar de aba:", error);
    }
  }, true);

  // O botão de abertura do MegaFlix tem destinos diferentes por sistema.
  document.addEventListener("click", event => {
    const launch = event.target.closest("#megaflix-launch");
    if (!launch) return;
    const ua = navigator.userAgent || "";
    if (/Android/i.test(ua)) {
      event.preventDefault();
      const fallback = "https://themegaflix.net.br/";
      const intent = "intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=site.megaflixapp;S.browser_fallback_url=" + encodeURIComponent(fallback) + ";end";
      window.location.href = intent;
    } else if (/iPhone|iPad|iPod/i.test(ua)) {
      event.preventDefault();
      window.location.href = "https://themegaflix.net.br/";
    }
    // Windows mantém o protocolo megaflix-local://open já configurado.
  }, true);

  // Serviços externos: a página pode abrir no iframe sem que o vídeo consiga iniciar.
  // Por segurança do navegador, não é possível inspecionar a reprodução dentro de outro domínio.
  let servicePlaybackHintTimer = null;
  const serviceFrame = $("service-player-frame");
  const serviceHint = $("service-player-help");
  const serviceExternal = $("service-player-external");
  function showServicePlaybackHint(message) {
    if (serviceHint) {
      serviceHint.textContent = message;
      serviceHint.hidden = false;
    }
  }
  document.querySelectorAll("[data-service-embed]").forEach(button => {
    button.addEventListener("click", () => {
      const panel = $("service-player-panel");
      const frame = $("service-player-frame");
      const external = $("service-player-external");
      const url = button.dataset.serviceUrl;
      if (!panel || !frame || !external || !url) return;
      clearTimeout(servicePlaybackHintTimer);
      if (serviceHint) {
        serviceHint.hidden = false;
        serviceHint.textContent = "Carregando a página do serviço. Aguarde; abrir a página não garante que o vídeo seja reproduzido aqui.";
      }
      $("service-player-title").textContent = button.dataset.serviceName || "Serviço selecionado";
      external.href = url;      frame.src = "about:blank";
      panel.hidden = false;
      frame.src = url;
      panel.scrollIntoView({behavior:"smooth", block:"start"});      servicePlaybackHintTimer = setTimeout(() => {
        showServicePlaybackHint("Se o vídeo ainda não começou, esta plataforma pode exigir reprodução fora do FLÁVIO TV. Use o botão abaixo para continuar no site oficial.");
      }, 12000);
    });
  });
  if (serviceFrame) {
    serviceFrame.addEventListener("load", () => {
      // Evento load confirma apenas o carregamento da página, nunca o início do vídeo.
      if (serviceHint && !serviceHint.hidden) {
        serviceHint.textContent = "Página carregada. Se o vídeo não iniciar, use “Abrir serviço oficial”; o navegador não permite verificar a reprodução interna.";
      }
    });
  }
  const closeServicePlayer = $("service-player-close");
  if (closeServicePlayer) closeServicePlayer.addEventListener("click", () => {
    clearTimeout(servicePlaybackHintTimer);
    if (serviceFrame) serviceFrame.src = "about:blank";
    if ($("service-player-panel")) $("service-player-panel").hidden = true;
  });

  // Navegação por controle remoto (TV): setas movem o foco, OK ativa e Voltar retorna ao início.
  function remoteFocusableElements() {
    const overlay = document.querySelector(".tv-select-overlay");
    const scope = overlay || document;
    return [...scope.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter(element => {
        if (element.closest("dialog") && !element.closest("dialog").open) return false;
        if (element.closest("[hidden]")) return false;        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== "hidden";
      });
  }
  // Controles explícitos de rolagem para controles de Smart TV.
  const channelScrollControls = document.createElement("div");
  channelScrollControls.className = "channel-scroll-controls";
  channelScrollControls.innerHTML = '<button type="button" class="button button-outline" id="channels-scroll-up">▲ Canais anteriores</button><button type="button" class="button button-primary" id="channels-scroll-down">▼ Mais canais</button>';
  $("channels").before(channelScrollControls);
  const scrollChannelList = direction => {
    const panel = $("channels");
    if (!panel) return;
    const amount = Math.max(220, Math.round(panel.clientHeight * 0.72));
    panel.scrollTop = Math.max(0, Math.min(panel.scrollHeight, panel.scrollTop + direction * amount));
    const visible = [...panel.querySelectorAll(".channel-card > .channel-play-button")];
    const target = visible.find(button => { const rect = button.getBoundingClientRect(), bounds = panel.getBoundingClientRect(); return rect.bottom > bounds.top + 8 && rect.top < bounds.bottom - 8; });
    if (target) target.focus({preventScroll:true});
  };
  $("channels-scroll-up").addEventListener("click", () => scrollChannelList(-1));
  $("channels-scroll-down").addEventListener("click", () => scrollChannelList(1));
  // Mantém o canal focado visível dentro da lista rolável, inclusive em controles de Smart TV.
  $("channels").addEventListener("focusin", event => {
    const focused = event.target.closest(".channel-card");
    const container = $("channels");
    if (!focused || !container) return;
    requestAnimationFrame(() => {
      const itemRect = focused.getBoundingClientRect();
      const boxRect = container.getBoundingClientRect();
      if (itemRect.bottom > boxRect.bottom) {
        container.scrollTop += itemRect.bottom - boxRect.bottom + 18;
      } else if (itemRect.top < boxRect.top) {
        container.scrollTop -= boxRect.top - itemRect.top + 18;
      }
    });
  });
  function moveChannelRemoteFocus(direction) {
    const container = $("channels");
    const active = document.activeElement;
    if (!container || !active || !container.contains(active)) return false;
    const items = [...container.querySelectorAll(".channel-card > .channel-play-button")]
      .filter(item => item.getBoundingClientRect().width > 0 && item.getBoundingClientRect().height > 0);
    if (!items.length) return false;
    const current = items.find(item => item === active || item.contains(active));
    if (!current) return false;
    const from = current.getBoundingClientRect();
    const cx = from.left + from.width / 2;
    const cy = from.top + from.height / 2;
    let next = null, best = Infinity;
    for (const item of items) {
      if (item === current) continue;
      const rect = item.getBoundingClientRect();
      const dx = rect.left + rect.width / 2 - cx;
      const dy = rect.top + rect.height / 2 - cy;
      const primary = direction === "down" ? dy : direction === "up" ? -dy : direction === "right" ? dx : -dx;
      if (primary <= 3) continue;
      const secondary = (direction === "up" || direction === "down") ? Math.abs(dx) : Math.abs(dy);
      const score = primary + secondary * 2.5;
      if (score < best) { best = score; next = item; }
    }
    if (!next) return false;
    next.focus();
    // Força a rolagem do próprio painel; não depende do scrollIntoView da TV.
    const itemRect = next.getBoundingClientRect();
    const boxRect = container.getBoundingClientRect();
    if (itemRect.bottom > boxRect.bottom - 12) {
      container.scrollTop = container.scrollTop + itemRect.bottom - boxRect.bottom + 36;
    } else if (itemRect.top < boxRect.top + 12) {
      container.scrollTop = Math.max(0, container.scrollTop - (boxRect.top - itemRect.top + 36));
    }
    return true;
  }
  function moveRemoteFocus(direction) {
    const items = remoteFocusableElements();
    if (!items.length) return;
    const active = document.activeElement;
    if (!items.includes(active)) { items[0].focus(); return; }
    const current = active.getBoundingClientRect();
    const cx = current.left + current.width / 2;
    const cy = current.top + current.height / 2;
    let best = null;
    let bestScore = Infinity;
    items.forEach(item => {
      if (item === active) return;
      const rect = item.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const dx = x - cx, dy = y - cy;
      const primary = direction === "right" ? dx : direction === "left" ? -dx : direction === "down" ? dy : -dy;
      if (primary <= 4) return;
      const secondary = direction === "left" || direction === "right" ? Math.abs(dy) : Math.abs(dx);
      const score = primary + secondary * 2.2 + Math.max(0, secondary - primary) * 0.35;
      if (score < bestScore) { bestScore = score; best = item; }
    });
    if (best) {
      best.focus({preventScroll:true});
      best.scrollIntoView({block:"nearest",inline:"nearest",behavior:"smooth"});
    }
  }
  let remoteSelectOverlay = null;
  function openRemoteSelect(select) {
    if (remoteSelectOverlay) remoteSelectOverlay.remove();
    const overlay = document.createElement("div");
    overlay.className = "tv-select-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", select.getAttribute("aria-label") || "Escolher opção");
    const panel = document.createElement("div");
    panel.className = "tv-select-panel";
    const heading = document.createElement("strong");
    heading.className = "tv-select-heading";
    heading.textContent = select.labels?.[0]?.textContent?.trim() || "Selecione uma opção";
    panel.append(heading);
    [...select.options].forEach((option, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tv-select-option";
      button.textContent = option.textContent;
      button.setAttribute("aria-selected", String(index === select.selectedIndex));
      button.addEventListener("click", () => {
        select.selectedIndex = index;
        select.dispatchEvent(new Event("change", {bubbles:true}));
        overlay.remove();
        remoteSelectOverlay = null;
        select.focus();
      });
      panel.append(button);
    });
    overlay.append(panel);
    overlay.addEventListener("click", event => {
      if (event.target === overlay) {
        overlay.remove();
        remoteSelectOverlay = null;
        select.focus();
      }
    });
    document.body.append(overlay);
    remoteSelectOverlay = overlay;
    panel.querySelector(".tv-select-option")?.focus();
  }

  document.addEventListener("keydown", event => {
    const key = event.key;
    const active = document.activeElement;
    // Smart TV: abrir explicitamente os menus nativos dos campos de seleção.
    if (active?.tagName === "SELECT" && (key === "Enter" || key === " " || key === "Accept" || key === "Select")) {
      event.preventDefault();
      openRemoteSelect(active);
      return;
    }
    if (remoteSelectOverlay && (key === "Escape" || key === "Backspace" || key === "BrowserBack")) {
      event.preventDefault();
      remoteSelectOverlay.remove();
      remoteSelectOverlay = null;
      return;
    }
    const editing = active && (active.matches("input,textarea,select") || active.isContentEditable);
    if (editing && key !== "Escape" && key !== "Backspace") return;
    if (key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight") {
      if (active?.tagName === "VIDEO") return;
      event.preventDefault();
      const direction = key.replace("Arrow","").toLowerCase();
      const panel = $("channels");
      if ((direction === "up" || direction === "down") && panel && !$("live-view").hidden && (panel.contains(active) || active?.closest(".channel-scroll-controls"))) {
        scrollChannelList(direction === "down" ? 1 : -1);
        return;
      }
      if ((direction === "up" || direction === "down") && moveChannelRemoteFocus(direction)) return;
      moveRemoteFocus(direction);
    } else if (key === "Enter" && active && active !== document.body && active !== document.documentElement) {
      if (active.matches("button,a,[role=button]")) {
        event.preventDefault();
        active.click();
      }
    } else if (key === "Escape" || key === "Backspace" || key === "BrowserBack") {
      const openDialog = document.querySelector("dialog[open]");
      if (openDialog) { openDialog.close(); event.preventDefault(); return; }
      if (document.activeElement?.tagName === "VIDEO") return;
      event.preventDefault();
      setView("home");
      const homeButton = document.querySelector('[data-view="home"]');
      if (homeButton) homeButton.focus();
    }
  });

  $("save-tmdb-key").addEventListener("click",()=>{
    const key=tmdbKey.value.trim();
    if(!key){catalogMessage.textContent="Cole sua chave de API antes de salvar.";return;}
    localStorage.setItem("flavio-tv-tmdb-key",key);
    catalogMessage.textContent="Chave salva neste navegador.";
    loadCatalog();
    homeMoviesLoaded = false; homeSeriesLoaded = false;
    loadHomeMoviePosters(true); loadHomeSeriesPosters(true);
    render();
  });
  tmdbKey.value=localStorage.getItem("flavio-tv-tmdb-key")||"";
  $("catalog-search-button").addEventListener("click",()=>loadCatalog($("catalog-search").value.trim()));
  $("catalog-search").addEventListener("keydown",event=>{if(event.key==="Enter")loadCatalog(event.target.value.trim());});
  $("catalog-home-button").addEventListener("click",()=>{$("catalog-search").value="";loadCatalog();});

  // Sincronização manual criptografada entre dispositivos via Supabase.
  const SYNC_SUPABASE_URL = "https://xoozoafuwfymchvfdoms.supabase.co";
  const SYNC_SUPABASE_KEY = "sb_publishable_ULm3ClL2Hdi4HYtglo6bLg_-g4hg0fO";
  const syncSessionKey = "flavio-tv-sync-session";
  const syncStoredKeys = [
    "flavio-tv-channels","flavio-tv-quarantine","flavio-tv-favorites","flavio-tv-catalog-sort","flavio-tv-channel-order","flavio-tv-play-counts",
    "flavio-tv-category-names","flavio-tv-adult-password-hash",
    "flavio-tv-addons","flavio-tv-tmdb-key","flavio-tv-proxy"
  ];
  const syncEmail = $("sync-email"), syncPassword = $("sync-login-password");
  const syncPassphrase = $("sync-encryption-password");
  const syncStatus = $("sync-status");
  let syncSession = load(syncSessionKey, null);
  // Trata o retorno de recuperação de senha e o retorno OAuth do Supabase.
  const oauthHash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const recoveryError = oauthHash.get("error_description") || oauthHash.get("error_code");
  const oauthAccessToken = oauthHash.get("access_token");
  if (recoveryError) {
    const readableError = (oauthHash.get("error_code") || "recovery_error") + ": " + (oauthHash.get("error_description") || oauthHash.get("error") || "Não foi possível validar o link.");
    window.setTimeout(() => window.alert("O Supabase não validou o link de recuperação. " + readableError + "\\nSolicite um novo link e abra somente a mensagem mais recente."), 0);
  } else if (oauthAccessToken && oauthHash.get("type") === "recovery") {
    (async () => {
      try {
        const response = await fetch(SYNC_SUPABASE_URL + "/auth/v1/user", {
          method: "GET",
          headers: {"apikey":SYNC_SUPABASE_KEY,"Authorization":"Bearer "+oauthAccessToken}
        });
        const user = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(user.msg || user.message || "O link de recuperação não foi validado.");
        const newPassword = window.prompt("Link validado. Digite sua nova senha (mínimo de 8 caracteres):");
        if (!newPassword) return;
        if (newPassword.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");
        const confirmPassword = window.prompt("Digite novamente a nova senha:");
        if (confirmPassword !== newPassword) throw new Error("As senhas não conferem.");
        const updateResponse = await fetch(SYNC_SUPABASE_URL + "/auth/v1/user", {
          method: "PUT",
          headers: {"Content-Type":"application/json","apikey":SYNC_SUPABASE_KEY,"Authorization":"Bearer "+oauthAccessToken},
          body: JSON.stringify({password:newPassword})
        });
        const updateData = await updateResponse.json().catch(() => ({}));
        if (!updateResponse.ok) throw new Error(updateData.msg || updateData.message || updateData.error_description || "Não foi possível atualizar a senha.");
        history.replaceState(null, document.title, location.pathname + location.search);
        window.alert("Senha atualizada. Agora entre em Administração com seu e-mail e a nova senha.");
      } catch (error) {
        window.alert(error.message || "Falha ao redefinir a senha.");
      }
    })();
  } else if (oauthAccessToken) {
    (async () => {
      try {
        const oauthRefreshToken = oauthHash.get("refresh_token");
        const oauthExpiresIn = Number(oauthHash.get("expires_in") || 3600);
        const response = await fetch(SYNC_SUPABASE_URL + "/auth/v1/user", {
          method: "GET",
          headers: {"apikey":SYNC_SUPABASE_KEY,"Authorization":"Bearer "+oauthAccessToken}
        });
        const user = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error("Não foi possível concluir o login Google.");
        saveSyncSession({access_token:oauthAccessToken,refresh_token:oauthRefreshToken,expires_in:oauthExpiresIn,user});
        history.replaceState(null, document.title, location.pathname + location.search);
        syncMessage("Login Google concluído. Verifique a permissão administrativa ao abrir Administração.");
      } catch (error) {
        syncMessage(error.message || "Falha no retorno do Google.", true);
      }
    })();
  }
  function syncMessage(message, isError=false) {
    if (syncStatus) { syncStatus.textContent=message; syncStatus.dataset.state=isError?"error":"ok"; }
  }
  function syncHeaders(token) {
    return {"Content-Type":"application/json","apikey":SYNC_SUPABASE_KEY,"Authorization":"Bearer "+(token||SYNC_SUPABASE_KEY)};
  }
  async function syncAuthRequest(path, body) {
    const response=await fetch(SYNC_SUPABASE_URL+"/auth/v1/"+path,{
      method:"POST",headers:{"Content-Type":"application/json","apikey":SYNC_SUPABASE_KEY},body:JSON.stringify(body)
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.msg||data.message||data.error_description||data.error||"Falha na autenticação (HTTP "+response.status+").");
    return data;
  }
  function saveSyncSession(session) {
    syncSession={...session,expires_at:Date.now()+((session.expires_in||3600)*1000)};
    localStorage.setItem(syncSessionKey,JSON.stringify(syncSession));
    updateSyncUI();
  }
  function updateSyncUI() {
    const logged=!!(syncSession&&syncSession.access_token);
    $("sync-auth-actions").hidden=logged;
    $("sync-account-actions").hidden=!logged;
    $("sync-account-label").textContent=logged?"Conectado: "+(syncSession.user?.email||"conta autenticada"):"Não conectado";
  }
  async function getSyncAccessToken() {
    if(!syncSession?.access_token) throw new Error("Entre na sua conta antes de sincronizar.");
    if(syncSession.expires_at>Date.now()+60000) return syncSession.access_token;
    if(!syncSession.refresh_token) throw new Error("Sua sessão expirou. Entre novamente.");
    const refreshed=await syncAuthRequest("token?grant_type=refresh_token",{refresh_token:syncSession.refresh_token});
    saveSyncSession(refreshed);
    return syncSession.access_token;
  }
  function bytesToBase64(bytes) {
    let binary=""; new Uint8Array(bytes).forEach(byte=>binary+=String.fromCharCode(byte)); return btoa(binary);
  }
  function base64ToBytes(value) {
    return Uint8Array.from(atob(value),char=>char.charCodeAt(0));
  }
  async function deriveSyncKey(passphrase,salt) {
    const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(passphrase),"PBKDF2",false,["deriveKey"]);
    return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:310000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  }
  async function encryptSyncPayload(payload,passphrase) {
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await deriveSyncKey(passphrase,salt);
    const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(payload)));
    return {version:1,algorithm:"AES-GCM",kdf:"PBKDF2-SHA256",iterations:310000,salt:bytesToBase64(salt),iv:bytesToBase64(iv),ciphertext:bytesToBase64(cipher)};
  }
  async function decryptSyncPayload(envelope,passphrase) {
    if(envelope.version!==1||envelope.algorithm!=="AES-GCM") throw new Error("Formato de backup não reconhecido.");
    const key=await deriveSyncKey(passphrase,base64ToBytes(envelope.salt));
    const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:base64ToBytes(envelope.iv)},key,base64ToBytes(envelope.ciphertext));
    return JSON.parse(new TextDecoder().decode(plain));
  }
  async function collectSyncPayload() {
    const data={};
    syncStoredKeys.forEach(key=>{const value=localStorage.getItem(key);if(value!==null)data[key]=value;});
    // O catálogo principal fica no IndexedDB, não no localStorage.
    data.__flavio_tv_indexeddb_channels = JSON.stringify(channels);
    data.__flavio_tv_indexeddb_lists = JSON.stringify(lists);
    return {format:"flavio-tv-sync-v1",created_at:new Date().toISOString(),data};
  }
  async function uploadSync() {
    const pass=syncPassphrase.value;
    if(!pass||pass.length<10){syncMessage("Crie uma senha de criptografia com pelo menos 10 caracteres.",true);syncPassphrase.focus();return;}
    try {
      const token=await getSyncAccessToken();
      syncMessage("Criptografando seus dados...");
      const payload=await encryptSyncPayload(await collectSyncPayload(),pass);
      const query=SYNC_SUPABASE_URL+"/rest/v1/flavio_tv_sync?select=id,user_id,updated_at";
      const headers={...syncHeaders(token),"Prefer":"return=representation"};
      const lookup=await fetch(query+"&user_id=eq."+encodeURIComponent(syncSession.user.id),{headers:syncHeaders(token)});
      if(!lookup.ok) throw new Error("Não foi possível consultar a sincronização (HTTP "+lookup.status+").");
      const rows=await lookup.json();
      let response;
      if(rows.length){
        response=await fetch(query+"&user_id=eq."+encodeURIComponent(syncSession.user.id),{method:"PATCH",headers,body:JSON.stringify({payload,updated_at:new Date().toISOString()})});
      } else {
        response=await fetch(query,{method:"POST",headers,body:JSON.stringify({user_id:syncSession.user.id,payload})});
      }
      if(!response.ok){const error=await response.json().catch(()=>({}));throw new Error(error.message||"Falha ao enviar dados (HTTP "+response.status+").");}
      syncMessage("Backup criptografado enviado. Você já pode baixá-lo no outro dispositivo.");
    } catch(error) {syncMessage(error.message||"Não foi possível enviar a sincronização.",true);}
  }
  async function downloadSync() {
    const pass=syncPassphrase.value;
    if(!pass){syncMessage("Digite a senha de criptografia usada no envio.",true);syncPassphrase.focus();return;}
    if(!confirm("Baixar e substituir neste dispositivo as listas, favoritos, add-ons e configurações atuais?")) return;
    try {
      const token=await getSyncAccessToken();
      syncMessage("Buscando backup...");
      const response=await fetch(SYNC_SUPABASE_URL+"/rest/v1/flavio_tv_sync?select=payload&user_id=eq."+encodeURIComponent(syncSession.user.id)+"&limit=1",{headers:syncHeaders(token)});
      if(!response.ok) throw new Error("Falha ao buscar backup (HTTP "+response.status+").");
      const rows=await response.json();
      if(!rows.length) throw new Error("Ainda não existe backup para esta conta. Envie primeiro pelo dispositivo que contém seus dados.");
      syncMessage("Descriptografando backup...");
      const restored=await decryptSyncPayload(rows[0].payload,pass);
      if(restored.format!=="flavio-tv-sync-v1"||!restored.data) throw new Error("O conteúdo do backup não é válido.");
      const indexedDbChannels = restored.data.__flavio_tv_indexeddb_channels;
      const indexedDbLists = restored.data.__flavio_tv_indexeddb_lists;
      syncStoredKeys.forEach(key=>localStorage.removeItem(key));
      Object.entries(restored.data).forEach(([key,value])=>{if(syncStoredKeys.includes(key)&&key!=="flavio-tv-channels"&&typeof value==="string")localStorage.setItem(key,value);});
      if (typeof indexedDbLists === "string") {
        const parsedLists = JSON.parse(indexedDbLists);
        if (!Array.isArray(parsedLists)) throw new Error("A relação de listas do backup não é válida.");
        await writeStoredValue("lists", parsedLists);
      } else if (typeof restored.data["flavio-tv-lists"] === "string") {
        // Compatibilidade com backups antigos que guardavam os metadados em localStorage.
        const parsedLists = JSON.parse(restored.data["flavio-tv-lists"]);
        if (!Array.isArray(parsedLists)) throw new Error("A relação de listas do backup não é válida.");
        await writeStoredValue("lists", parsedLists);
      }
      if (typeof indexedDbChannels === "string") {
        const parsedChannels = JSON.parse(indexedDbChannels);
        if (!Array.isArray(parsedChannels)) throw new Error("O catálogo do backup não é válido.");
        await writeStoredChannels(parsedChannels);
      } else if (typeof restored.data["flavio-tv-channels"] === "string") {
        // Compatibilidade com backups antigos, que guardavam canais no localStorage.
        localStorage.setItem("flavio-tv-channels", restored.data["flavio-tv-channels"]);
      }
      syncMessage("Backup restaurado. Atualizando o FLÁVIO TV...");
      location.reload();
    } catch(error) {syncMessage(error.name==="OperationError"?"Senha de criptografia incorreta ou backup danificado.":(error.message||"Não foi possível baixar o backup."),true);}
  }
  $("sync-signup").addEventListener("click",async()=>{
    try {
      const email=syncEmail.value.trim(),password=syncPassword.value;
      if(!email||password.length<8) throw new Error("Informe e-mail e senha com pelo menos 8 caracteres.");
      syncMessage("Criando conta...");
      const result=await syncAuthRequest("signup",{email,password});
      if(result.access_token){saveSyncSession(result);syncMessage("Conta criada e conectada.");}
      else syncMessage("Conta criada. Confira seu e-mail para confirmar o cadastro e depois entre.");
    } catch(error){syncMessage(error.message,true);}
  });
  $("sync-reset-password").addEventListener("click",async()=>{
    try {
      const email=syncEmail.value.trim();
      if(!email) throw new Error("Informe seu e-mail antes de solicitar a recuperação.");
      const redirectTo=window.location.origin+window.location.pathname+window.location.search;
      syncMessage("Solicitando recuperação de senha...");
      const response=await fetch(SYNC_SUPABASE_URL+"/auth/v1/recover?redirect_to="+encodeURIComponent(redirectTo),{
        method:"POST",
        headers:{"Content-Type":"application/json","apikey":SYNC_SUPABASE_KEY},
        body:JSON.stringify({email})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.msg||data.message||data.error_description||data.error||"Não foi possível solicitar a recuperação.");
      syncMessage("E-mail de recuperação solicitado. Abra o link mais recente neste mesmo navegador e endereço do aplicativo.");
    } catch(error){syncMessage(error.message,true);}
  });
  $("sync-resend-confirmation").addEventListener("click",async()=>{
    try {
      const email=syncEmail.value.trim();
      if(!email) throw new Error("Informe o mesmo e-mail usado no cadastro.");
      syncMessage("Solicitando novo e-mail de confirmação...");
      await syncAuthRequest("resend",{type:"signup",email});
      syncMessage("Solicitação enviada. Verifique a caixa de entrada e o spam. Se não chegar, pode haver uma limitação de envio ou configuração de e-mail no serviço.");
    } catch(error){syncMessage(error.message,true);}
  });
  // Trata links de recuperação enviados pelo Supabase (tokens no fragmento da URL).
  const recoveryHashParams = new URLSearchParams(location.hash.replace(/^#/, ""));
  const recoveryQueryParams = new URLSearchParams(location.search);
  const recoveryMode = recoveryHashParams.get("type") === "recovery" || recoveryQueryParams.get("type") === "recovery";
  let recoveryAccessToken = recoveryHashParams.get("access_token") || recoveryQueryParams.get("access_token") || null;
  if (recoveryMode) {
    // O painel de recuperação fica dentro de Configurações; abrir a tela explicitamente
    // ao retornar do e-mail, sem exigir o modo administrativo.
    document.body.classList.add("admin-mode");
    if (typeof setView === "function") setView("settings");
    $("sync-auth-actions").hidden = true;
    $("sync-account-actions").hidden = true;
    $("sync-recovery-panel").hidden = false;
    syncMessage(recoveryAccessToken ? "Defina uma nova senha para concluir a recuperação." : "Link de recuperação inválido ou expirado. Solicite outro e-mail.", !recoveryAccessToken);
    $("sync-recovery-panel").scrollIntoView({behavior:"smooth",block:"center"});
  }
  $("sync-save-new-password").addEventListener("click", async()=>{
    try {
      const password=$("sync-new-password").value;
      const confirmation=$("sync-confirm-password").value;
      if(!recoveryAccessToken) throw new Error("O link de recuperação é inválido ou expirou. Solicite outro e-mail.");
      if(password.length<8) throw new Error("A nova senha deve ter pelo menos 8 caracteres.");
      if(password!==confirmation) throw new Error("As senhas não conferem.");
      syncMessage("Salvando nova senha...");
      const response=await fetch(SYNC_SUPABASE_URL+"/auth/v1/user",{
        method:"PUT",
        headers:{"Content-Type":"application/json","apikey":SYNC_SUPABASE_KEY,"Authorization":"Bearer "+recoveryAccessToken},
        body:JSON.stringify({password})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.msg||data.message||data.error_description||data.error||"Não foi possível redefinir a senha.");
      recoveryAccessToken=null;
      history.replaceState(null,document.title,location.pathname+location.search);
      $("sync-recovery-panel").hidden=true;
      $("sync-auth-actions").hidden=false;
      syncEmail.value=data.email||syncEmail.value;
      syncPassword.value="";
      syncMessage("Senha alterada. Entre com seu e-mail e a nova senha.");
    } catch(error){syncMessage(error.message,true);}
  });
  $("sync-login").addEventListener("click",async()=>{
    try {
      const email=syncEmail.value.trim(),password=syncPassword.value;
      if(!email||!password) throw new Error("Informe seu e-mail e sua senha.");
      syncMessage("Entrando...");
      saveSyncSession(await syncAuthRequest("token?grant_type=password",{email,password}));
      syncMessage("Conectado. Você pode enviar ou baixar seu backup.");
    } catch(error){syncMessage(error.message,true);}
  });
  $("sync-logout").addEventListener("click",async()=>{
    try {if(syncSession?.access_token) await fetch(SYNC_SUPABASE_URL+"/auth/v1/logout",{method:"POST",headers:syncHeaders(await getSyncAccessToken())});}catch(_){}
    syncSession=null;localStorage.removeItem(syncSessionKey);updateSyncUI();syncMessage("Sessão encerrada neste dispositivo.");
  });
  $("sync-upload").addEventListener("click",uploadSync);
  $("sync-download").addEventListener("click",downloadSync);
  updateSyncUI();

  let deferredInstallPrompt = null;
  const installButton = $("install-app");
  if (installButton) {
    window.addEventListener("beforeinstallprompt", event => {
      event.preventDefault();
      deferredInstallPrompt = event;
      installButton.hidden = false;
    });
    installButton.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installButton.hidden = true;
    });
    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      installButton.hidden = true;
    });
  }
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", async () => {
      try {
        const reg = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
        const updateDialog = $("app-update-dialog");
        const laterButton = $("app-update-later");
        const updateButton = $("app-update-now");
        const showUpdate = () => {
          if (reg.waiting && navigator.serviceWorker.controller && updateDialog && !updateDialog.open) updateDialog.showModal();
        };
        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed") showUpdate();
          });
        });
        laterButton?.addEventListener("click", () => updateDialog?.close());
        updateButton?.addEventListener("click", () => {
          if (reg.waiting) {
            updateButton.disabled = true;
            updateButton.textContent = "Atualizando...";
            reg.waiting.postMessage({ type: "SKIP_WAITING" });
          }
        });
        let refreshing = false;
        navigator.serviceWorker.addEventListener("controllerchange", () => {
          if (refreshing) return;
          refreshing = true;
          window.location.reload();
        });
        await reg.update();
        showUpdate();
      } catch (error) {
        console.warn("FLÁVIO TV: não foi possível verificar atualizações", error);
      }
    });
  }
  // Ao iniciar uma nova carga do aplicativo, sempre abrir na página Início.
  setView("home");
  render();
  enrichMissingChannelLogos();
})();