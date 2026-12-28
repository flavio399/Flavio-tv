(() => {
  "use strict";
  const TV_UA = /Android TV|GoogleTV|BRAVIA|AFT[A-Z0-9]+|Fire TV|SmartTV/i.test(navigator.userAgent || "");
  const params = new URLSearchParams(location.search);
  const forceTV = params.get("tv") === "1";
  const nativeApp = Boolean(window.Capacitor && window.Capacitor.isNativePlatform?.());
  const largeTVViewport = window.matchMedia("(min-width: 960px) and (min-height: 540px)").matches;
  const isTV = TV_UA || forceTV || (nativeApp && largeTVViewport);
  if (!isTV) return;

  document.documentElement.classList.add("flavio-tv-mode");
  const SELECTOR = [
    "button:not([disabled])",
    "a[href]",
    "input:not([disabled]):not([type=hidden])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])"
  ].join(",");

  const visible = el => {
    if (!(el instanceof HTMLElement) || !el.isConnected) return false;
    if (el.closest("[hidden], [inert], [aria-hidden='true']")) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const items = () => [...document.querySelectorAll(SELECTOR)].filter(visible);
  const focus = el => {
    if (!visible(el)) return false;
    try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); }
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    return document.activeElement === el;
  };
  const isTyping = el => el && /INPUT|TEXTAREA|SELECT/.test(el.tagName) && !(
    el.tagName === "INPUT" && ["button","submit","checkbox","radio"].includes(el.type)
  );

  function move(direction) {
    const openDialog = [...document.querySelectorAll("dialog[open]")].pop();
    if (openDialog) {
      const fields = [...openDialog.querySelectorAll(
        "input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href]"
      )].filter(visible);
      const currentField = fields.indexOf(document.activeElement);
      if (fields.length) {
        if (direction === "down" || direction === "right") {
          const next = fields[Math.min(fields.length - 1, currentField < 0 ? 0 : currentField + 1)];
          focus(next);
          return;
        }
        if (direction === "up" || direction === "left") {
          const previous = fields[Math.max(0, currentField < 0 ? 0 : currentField - 1)];
          focus(previous);
          return;
        }
      }
    }
    const all = items();
    if (!all.length) return;
    let current = document.activeElement;
    if (!all.includes(current)) {
      const first = all.find(el => el.matches(".main-nav .nav-tab, .home-shortcuts button, .home-menu-drawer button")) || all[0];
      focus(first);
      return;
    }
    const a = current.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bestScore = Infinity;
    for (const el of all) {
      if (el === current) continue;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const dx = x - ax, dy = y - ay;
      let primary, secondary;
      if (direction === "right") { if (dx <= 4) continue; primary = dx; secondary = Math.abs(dy); }
      if (direction === "left") { if (dx >= -4) continue; primary = -dx; secondary = Math.abs(dy); }
      if (direction === "down") { if (dy <= 4) continue; primary = dy; secondary = Math.abs(dx); }
      if (direction === "up") { if (dy >= -4) continue; primary = -dy; secondary = Math.abs(dx); }
      const score = primary + secondary * 1.7 + (secondary > primary * 1.5 ? 1000 : 0);
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) focus(best);
    else if (direction === "down") {
      const next = all.find(el => el !== current && el.getBoundingClientRect().top > a.top);
      if (next) focus(next);
    }
  }

  function goBack() {
    const openDialog = [...document.querySelectorAll("dialog[open]")].pop();
    if (openDialog) { openDialog.close(); return; }
    const drawer = document.getElementById("home-menu-drawer");
    if (drawer && !drawer.hidden) {
      drawer.hidden = true;
      const toggle = document.getElementById("home-menu-toggle");
      toggle?.setAttribute("aria-expanded", "false");
      if (toggle) focus(toggle);
      return;
    }
    const home = document.querySelector('.main-nav [data-view="home"]');
    if (home && !home.classList.contains("active")) { home.click(); focus(home); }
  }

  document.addEventListener("keydown", event => {
    const key = event.key;
    if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(key)) {
      if (isTyping(event.target)) return;
      if (event.target?.tagName === "SELECT" && ["ArrowUp","ArrowDown"].includes(key)) return;
      // Ao Vivo: com o player ativo, ↑/↓ mudam de canal. No catálogo,
      // campos, menus e diálogos, as setas continuam navegando normalmente.
      const protectedArea = event.target?.closest("#channels, .toolbar, .main-nav, dialog, input, select, textarea, [contenteditable='true']");
      const livePlayer = document.getElementById("player-wrap");
      const livePlayerVisible = livePlayer && livePlayer.getBoundingClientRect().width > 0 &&
        livePlayer.getBoundingClientRect().height > 0 && !livePlayer.hidden;
      if (!protectedArea && document.body.dataset.view === "live" && livePlayerVisible &&
          document.getElementById("now-title")?.textContent !== "Selecione um canal") {
        if (key === "ArrowUp" || key === "ArrowDown") {
          event.preventDefault();
          event.stopImmediatePropagation();
          document.getElementById(key === "ArrowDown" ? "next-channel" : "previous-channel")?.click();
          return;
        }
      }
      event.preventDefault();
      event.stopPropagation();
      move(key.slice(5).toLowerCase());
      return;
    }
    if (key === "Enter" || key === " " || key === "Select" || key === "NumpadEnter") {
      if (isTyping(event.target)) return;
      const active = document.activeElement;
      // Deixe o Android WebView tratar Enter no input file nativamente.
      // Um .click() sintético não tem ativação de usuário e pode bloquear o seletor.
      if (active?.matches('input[type="file"]')) return;
      if (active && active !== document.body && active.matches(SELECTOR)) {
        event.preventDefault();
        event.stopPropagation();
        active.click();
      }
      return;
    }
    if (["Escape","Backspace","GoBack","BrowserBack"].includes(key)) {
      event.preventDefault();
      event.stopPropagation();
      goBack();
    }
  }, true);

  document.addEventListener("click", event => {
    const target = event.target.closest(SELECTOR);
    if (target && visible(target)) focus(target);
  }, true);

  window.addEventListener("load", () => {
    if (!document.activeElement || document.activeElement === document.body) {
      const first = document.querySelector(".main-nav .nav-tab:not([hidden]), .home-shortcuts button");
      if (first) focus(first);
    }
  });
  console.info("FLÁVIO TV: navegação por controle remoto ativada.");
})();