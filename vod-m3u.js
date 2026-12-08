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
        meta={title:title||"Sem título",logo:attr(line,"tvg-logo")||attr(line,"logo"),group:attr(line,"group-title")||"Sem categoria",subgroup:attr(line,"pltv-subgroup")||""};
      } else if(!line.startsWith("#") && meta){
        if(/^https?:\\/\\//i.test(line)){
          const seriesPattern=meta.title.match(/^(.*?)\\s*(?:T(\\d{1,2})\\s*\\|\\s*EP(\\d{1,3})|S(\\d{1,2})E(\\d{1,3})|EP(\\d{1,3}))(?:\\s+(.*))?$/i);
          const groupIsSeries=/\\b(seriado|série|serie|temporada|epis[oó]dio)\\b/i.test(meta.group);
          const isSeries=!!seriesPattern||groupIsSeries;
          const season=seriesPattern?(Number(seriesPattern[2]||seriesPattern[4]||0)):0;
          const episode=seriesPattern?(Number(seriesPattern[3]||seriesPattern[5]||seriesPattern[6]||0)):0;
          const seriesName=isSeries?(meta.subgroup||((seriesPattern?.[1]||"").trim())||meta.group):"";
          const episodeLabel=seriesPattern?((seriesPattern[7]||"").trim()||meta.title):meta.title;
          parsed.push({id:line+"|"+meta.title,title:meta.title,displayTitle:episodeLabel,url:line,logo:meta.logo,group:meta.group,subgroup:meta.subgroup,kind:isSeries?"series":"movie",series:seriesName,season,episode,source:sourceName});
        }
        meta=null;
      }
    }
    return parsed;
  }
  let activeSeries=null;
  function make(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
  function render(){
    if(!grid)return;
    const term=(search?.value||"").trim().toLocaleLowerCase("pt-BR");
    const selected=kind?.value||"all";
    const matches=items.filter(x=>(selected==="all"||x.kind===selected)&&(!term||(x.title+" "+x.series+" "+x.group+" "+x.source).toLocaleLowerCase("pt-BR").includes(term)));
    grid.replaceChildren();
    if(!matches.length){grid.append(make("p","muted small",items.length?"Nenhum título corresponde ao filtro.":"Importe uma lista M3U para montar sua biblioteca."));return;}
    const movies=matches.filter(x=>x.kind!=="series");
    const episodes=matches.filter(x=>x.kind==="series");
    if(selected!=="series" && movies.length){
      const heading=make("h3","vod-group-heading","Filmes");
      grid.append(heading);
      movies.forEach(item=>renderMovie(item));
    }
    if(selected!=="movie" && episodes.length){
      const heading=make("h3","vod-group-heading","Séries");
      grid.append(heading);
      const groups=new Map();
      episodes.forEach(ep=>{const name=ep.series||ep.subgroup||"Série sem nome";if(!groups.has(name))groups.set(name,[]);groups.get(name).push(ep);});
      if(activeSeries && groups.has(activeSeries)) renderSeriesDetail(activeSeries,groups.get(activeSeries));
      else {
        activeSeries=null;
        [...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0],"pt-BR")).forEach(([name,list])=>{
          const card=make("article","vod-card vod-series-card");
          const logo=list.find(x=>x.logo)?.logo;
          if(logo){const img=make("img");img.src=logo;img.alt="";img.loading="lazy";img.onerror=()=>img.remove();card.append(img);}
          card.append(make("strong","",name));
          const seasons=new Set(list.map(x=>x.season||0));
          card.append(make("small","",list.length+" episódios · "+(seasons.size>1?seasons.size+" temporadas":(seasons.has(0)?"Temporada não identificada":"1 temporada"))));
          const open=make("button","button button-primary","Ver episódios →");open.type="button";open.addEventListener("click",()=>{activeSeries=name;render();});card.append(open);grid.append(card);
        });
      }
    }
  }
  function renderMovie(item){
    const card=make("article","vod-card");
    if(item.logo){const img=make("img");img.src=item.logo;img.alt="";img.loading="lazy";img.onerror=()=>img.remove();card.append(img);}
    card.append(make("strong","",item.title));
    card.append(make("small","",item.subgroup||item.group||"Filme"));
    const play=make("button","button button-primary","▶ Assistir");play.type="button";play.addEventListener("click",()=>playItem(item));card.append(play);grid.append(card);
  }
  function renderSeriesDetail(name,list){
    const back=make("button","button button-outline","← Todas as séries");back.type="button";back.addEventListener("click",()=>{activeSeries=null;render();});grid.append(back);
    grid.append(make("h3","vod-group-heading",name));
    const seasons=new Map();
    list.forEach(ep=>{const n=ep.season||0;if(!seasons.has(n))seasons.set(n,[]);seasons.get(n).push(ep);});
    [...seasons.entries()].sort((a,b)=>a[0]-b[0]).forEach(([season,eps])=>{
      grid.append(make("h4","vod-season-heading",season?"Temporada "+season:"Episódios"));
      eps.sort((a,b)=>(a.episode||9999)-(b.episode||9999)||a.title.localeCompare(b.title,"pt-BR")).forEach(ep=>{
        const row=make("article","vod-episode-row");
        const label=ep.episode?"Episódio "+ep.episode:"Episódio";
        row.append(make("strong","",label));
        row.append(make("small","",ep.displayTitle&&ep.displayTitle!==ep.title?ep.displayTitle:ep.title));
        const play=make("button","button button-primary","▶ Assistir");play.type="button";play.addEventListener("click",()=>playItem(ep));row.append(play);grid.append(row);
      });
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
    activeSeries=null;status.textContent=fresh.length+" itens adicionados ("+parsed.filter(x=>x.kind==="movie").length+" filmes e "+parsed.filter(x=>x.kind==="series").length+" episódios reconhecidos).";
  }
  fileInput?.addEventListener("change",async()=>{
    const file=fileInput.files?.[0];if(!file)return;status.textContent="Lendo arquivo...";
    try{add(await file.text(),file.name);}catch(e){status.textContent=e.message||"Falha ao importar arquivo.";}finally{fileInput.value="";}
  });
  $("vod-m3u-url-import")?.addEventListener("click",async()=>{
    const url=urlInput.value.trim();if(!/^https?:\/\//i.test(url)){status.textContent="Informe uma URL HTTP ou HTTPS válida.";return;}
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
