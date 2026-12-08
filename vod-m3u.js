(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "flavio-tv-vod-library-v1";
  const fileInput = $("vod-m3u-file");
  const urlInput = $("vod-m3u-url");
  const status = $("vod-m3u-status");
  const grid = $("vod-m3u-library");
  const search = $("vod-m3u-search");
  const kind = $("vod-m3u-kind");
  const playerPanel = $("vod-player-panel");
  const video = $("vod-player");
  let items = read();
  let hls = null;

  function read(){ try { const value=JSON.parse(localStorage.getItem(KEY)||"[]"); return Array.isArray(value)?value:[]; } catch { return []; } }
  function persist(){ try { localStorage.setItem(KEY,JSON.stringify(items)); } catch { status.textContent="Não foi possível salvar: a biblioteca excedeu o espaço disponível neste navegador."; } }
  function attr(line,name){ const m=line.match(new RegExp("(?:^|\\s)"+name+"=\"([^\"]*)\"","i")); return m?m[1]:""; }
  function parse(text,sourceName){
    const lines=text.replace(/^\\uFEFF/,"").split(/\\r?\\n/); const parsed=[]; let meta=null;
    for(const raw of lines){ const line=raw.trim(); if(!line) continue;
      if(line.startsWith("#EXTINF")){
        const comma=line.lastIndexOf(","); const title=comma>=0?line.slice(comma+1).trim():"Sem título";
        meta={title:title||"Sem título",logo:attr(line,"tvg-logo")||attr(line,"logo"),group:attr(line,"group-title")||"Sem categoria"};
      } else if(!line.startsWith("#") && meta){
        if(/^https?:\\/\\//i.test(line)){
          const episode=meta.title.match(/^(.*?)[ ._-]*S(\\d{1,2})E(\\d{1,2})(?:[ ._-]*(.*))?$/i);
          const kind=episode||/\\b(série|serie|temporada|epis[oó]dio)\\b/i.test(meta.group)?"series":"movie";
          parsed.push({id:line+"|"+meta.title,title:meta.title,url:line,logo:meta.logo,group:meta.group,kind,series:episode?episode[1].trim():"",season:episode?Number(episode[2]):0,episode:episode?Number(episode[3]):0,source:sourceName});
        }
        meta=null;
      }
    }
    return parsed;
  }
  function render(){
    if(!grid)return;
    const term=(search?.value||"").trim().toLocaleLowerCase("pt-BR");
    const selected=kind?.value||"all";
    const filtered=items.filter(x=>(selected==="all"||x.kind===selected)&&(!term||(x.title+" "+x.group+" "+x.source).toLocaleLowerCase("pt-BR").includes(term)));
    grid.replaceChildren();
    if(!filtered.length){const empty=document.createElement("p");empty.className="muted small";empty.textContent=items.length?"Nenhum título corresponde ao filtro.":"Importe uma lista M3U para montar sua biblioteca.";grid.append(empty);return;}
    filtered.forEach(item=>{
      const card=document.createElement("article");card.className="vod-card";
      if(item.logo){const img=document.createElement("img");img.src=item.logo;img.alt="";img.loading="lazy";img.onerror=()=>img.remove();card.append(img);}
      const heading=document.createElement("strong");heading.textContent=item.title;card.append(heading);
      const meta=document.createElement("small");meta.textContent=(item.kind==="series"?"Série":"Filme")+" · "+item.group;card.append(meta);
      const play=document.createElement("button");play.type="button";play.className="button button-primary";play.textContent="▶ Assistir";play.addEventListener("click",()=>playItem(item));card.append(play);grid.append(card);
    });
  }
  function playItem(item){
    playerPanel.hidden=false;$("vod-player-title").textContent=item.title;$("vod-open-external").href=item.url;
    $("vod-player-status").textContent="Carregando fonte. A reprodução depende do formato, codec e disponibilidade do servidor.";
    if(hls){hls.destroy();hls=null;} video.pause();video.removeAttribute("src");video.load();
    if(/\\.m3u8(?:$|[?#])/i.test(item.url)&&window.Hls&&Hls.isSupported()){
      hls=new Hls();hls.loadSource(item.url);hls.attachMedia(video);hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)$("vod-player-status").textContent="Não foi possível reproduzir esta fonte. Tente abrir em outro aplicativo.";});
    } else {video.src=item.url;video.load();}
    video.play().catch(()=>{$("vod-player-status").textContent="Toque em reproduzir. Se não iniciar, o formato pode não ser compatível com este dispositivo.";});
    playerPanel.scrollIntoView({behavior:"smooth",block:"nearest"});
  }
  function add(text,source){
    const parsed=parse(text,source);if(!parsed.length)throw new Error("Não encontrei entradas M3U com título e endereço HTTP/HTTPS.");
    const seen=new Set(items.map(x=>x.id));const fresh=parsed.filter(x=>!seen.has(x.id));
    items=items.concat(fresh);persist();render();
    status.textContent=fresh.length+" itens adicionados ("+parsed.filter(x=>x.kind==="movie").length+" filmes e "+parsed.filter(x=>x.kind==="series").length+" episódios reconhecidos).";
  }
  fileInput?.addEventListener("change",async()=>{
    const file=fileInput.files?.[0];if(!file)return;status.textContent="Lendo arquivo...";
    try{add(await file.text(),file.name);}catch(e){status.textContent=e.message||"Falha ao importar arquivo.";}finally{fileInput.value="";}
  });
  $("vod-m3u-url-import")?.addEventListener("click",async()=>{
    const url=urlInput.value.trim();if(!/^https?:\\/\\//i.test(url)){status.textContent="Informe uma URL HTTP ou HTTPS válida.";return;}
    status.textContent="Baixando lista...";const button=$("vod-m3u-url-import");button.disabled=true;
    try{const response=await fetch(url);if(!response.ok)throw new Error("Servidor respondeu HTTP "+response.status+".");add(await response.text(),url);}
    catch(e){status.textContent=(e.message||"Falha ao baixar a lista.")+" Se o servidor bloquear CORS, baixe o arquivo e importe pelo botão de arquivo.";}
    finally{button.disabled=false;}
  });
  $("vod-m3u-clear")?.addEventListener("click",()=>{
    if(!items.length)return;if(!confirm("Apagar todos os filmes e episódios importados nesta biblioteca?"))return;
    items=[];persist();render();status.textContent="Biblioteca VOD limpa. Suas listas Ao Vivo não foram alteradas.";
  });
  $("vod-player-close")?.addEventListener("click",()=>{video.pause();video.removeAttribute("src");video.load();if(hls){hls.destroy();hls=null;}playerPanel.hidden=true;});
  search?.addEventListener("input",render);kind?.addEventListener("change",render);
  if(items.length)status.textContent=items.length+" itens salvos nesta biblioteca.";
  render();
})();
