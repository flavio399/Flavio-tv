(() => {
  "use strict";
  const SUPABASE_URL = "https://xoozoafuwfymchvfdoms.supabase.co";
  // Chave pública anon do projeto. A segurança depende das políticas RLS do banco.
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhvb3pvYWZ1d2Z5bWNodmZkb21zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1OTkyNTUsImV4cCI6MjExMjE3NTI1NX0.Dq-WwCEiGZvoTXicErLHhgZRqLxFhGljf40dThZObDg";
  const SESSION_KEY = "flavio-tv-shared-playlists-session";
  const $ = id => document.getElementById(id);
  const categories = [
    { key: "live", title: "Ao Vivo", input: "shared-live-url" },
    { key: "movies", title: "Filmes", input: "shared-movies-url" },
    { key: "series", title: "Séries", input: "shared-series-url" }
  ];
  let session = null;
  try { session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null"); } catch (_) {}
  const status = $("shared-playlists-status");
  const auth = $("shared-playlists-auth");
  const editor = $("shared-playlists-editor");
  const resetPanel = $("shared-playlists-reset");
  let recoveryAccessToken = null;
  if (!status || !auth || !editor) return;

  // O Supabase redireciona o link de recuperação com access_token e type=recovery no fragmento.
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  if (hashParams.get("type") === "recovery" && hashParams.get("access_token")) {
    recoveryAccessToken = hashParams.get("access_token");
    auth.hidden = true;
    editor.hidden = true;
    if (resetPanel) resetPanel.hidden = false;
    message("Link de recuperação reconhecido. Defina sua nova senha abaixo.");
  }


  function message(text, error = false) {
    status.textContent = text;
    status.dataset.state = error ? "error" : "ok";
  }
  function headers(token) {
    return { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + (token || SUPABASE_ANON_KEY) };
  }
  async function request(path, options = {}, token = null) {
    const response = await fetch(SUPABASE_URL + path, { ...options, headers: { ...headers(token), ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.msg || data.message || data.error_description || data.error || "Falha na solicitação (HTTP " + response.status + ").");
    return data;
  }
  async function refreshSession() {
    if (!session?.refresh_token) throw new Error("Sua sessão expirou. Entre novamente.");
    const data = await request("/auth/v1/token?grant_type=refresh_token", {
      method: "POST", body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    session = data;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return session.access_token;
  }
  async function accessToken() {
    if (!session?.access_token) throw new Error("Entre com a conta administradora.");
    if (session.expires_at && session.expires_at * 1000 > Date.now() + 60000) return session.access_token;
    return refreshSession();
  }
  function showLoggedIn() {
    auth.hidden = !!session?.access_token;
    editor.hidden = !session?.access_token;
    $("shared-playlists-account").textContent = session?.user?.email ? "Conectado: " + session.user.email : "Conta autenticada";
  }
  async function loadCurrent() {
    const token = await accessToken();
    const rows = await request("/rest/v1/flavio_tv_shared_lists?select=category,title,playlist_url,enabled", {}, token);
    categories.forEach(item => {
      const row = rows.find(value => value.category === item.key);
      $(item.input).value = row?.playlist_url || "";
    });
  }
  async function login() {
    const email = $("shared-playlists-email").value.trim();
    const password = $("shared-playlists-password").value;
    if (!email || !password) throw new Error("Informe o e-mail e a senha do Supabase.");
    const data = await request("/auth/v1/token?grant_type=password", {
      method: "POST", body: JSON.stringify({ email, password })
    });
    session = { ...data, expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600) };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    // Esta consulta só retorna a própria linha do usuário administrador devido à RLS.
    const admins = await request("/rest/v1/flavio_tv_admins?select=user_id&limit=1", {}, session.access_token);
    if (!admins.length) {
      session = null;
      sessionStorage.removeItem(SESSION_KEY);
      throw new Error("Esta conta não tem permissão de administrador no FLÁVIO TV.");
    }
    showLoggedIn();
    await loadCurrent();
    message("Acesso de administrador confirmado. Confira os links e salve quando estiver pronto.");
  }
  async function save() {
    const token = await accessToken();
    const rows = categories.map(item => {
      const url = $(item.input).value.trim();
      if (!url) throw new Error("Preencha os três links antes de salvar. Para deixar uma categoria sem lista, use o campo vazio e avise para ajustarmos o cadastro.");
      let parsed;
      try { parsed = new URL(url); } catch (_) { throw new Error("O link de " + item.title + " não é uma URL válida."); }
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Use somente links HTTP ou HTTPS.");
      return { category: item.key, title: item.title, playlist_url: url, enabled: true, updated_at: new Date().toISOString() };
    });
    await request("/rest/v1/flavio_tv_shared_lists?on_conflict=category", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(rows)
    }, token);
    message("As três listas foram salvas no Supabase. O painel já pode consultá-las em outros dispositivos.");
  }
  $("shared-playlists-update-password")?.addEventListener("click", async () => {
    const password = $("shared-playlists-new-password")?.value || "";
    const confirmation = $("shared-playlists-confirm-password")?.value || "";
    if (!recoveryAccessToken) { message("O link de recuperação não está mais disponível. Solicite um novo e-mail.", true); return; }
    if (password.length < 8) { message("A nova senha deve ter pelo menos 8 caracteres.", true); return; }
    if (password !== confirmation) { message("As senhas não conferem. Digite novamente.", true); return; }
    const button = $("shared-playlists-update-password");
    button.disabled = true;
    message("Atualizando sua senha...");
    try {
      await request("/auth/v1/user", { method: "PUT", body: JSON.stringify({ password }) }, recoveryAccessToken);
      recoveryAccessToken = null;
      sessionStorage.removeItem(SESSION_KEY);
      session = null;
      if (resetPanel) resetPanel.hidden = true;
      auth.hidden = false;
      editor.hidden = true;
      history.replaceState(null, document.title, window.location.pathname + window.location.search);
      $("shared-playlists-password").value = password;
      message("Senha atualizada com sucesso. Agora clique em Entrar como administrador.");
    } catch (error) {
      message(error.message || "Não foi possível atualizar a senha. Solicite um novo link.", true);
    } finally { button.disabled = false; }
  });

  $("shared-playlists-login").addEventListener("click", async () => {
    message("Verificando a conta...");
    try { await login(); } catch (error) { message(error.message, true); }
  });
  $("shared-playlists-save").addEventListener("click", async () => {
    message("Salvando as listas...");
    try { await save(); } catch (error) { message(error.message, true); }
  });
  $("shared-playlists-logout").addEventListener("click", () => {
    session = null;
    sessionStorage.removeItem(SESSION_KEY);
    categories.forEach(item => { $(item.input).value = ""; });
    showLoggedIn();
    message("Sessão encerrada neste dispositivo.");
  });
  window.FlavioTVSharedLists = {
    async load() {
      const rows = await request("/rest/v1/flavio_tv_shared_lists?select=category,title,playlist_url,enabled&enabled=eq.true");
      return Object.fromEntries(rows.map(row => [row.category, row]));
    }
  };
  showLoggedIn();
  if (session?.access_token) loadCurrent().then(() => message("Sessão recuperada.")).catch(error => {
    session = null; sessionStorage.removeItem(SESSION_KEY); showLoggedIn(); message(error.message, true);
  });
})();