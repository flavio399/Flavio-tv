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
  const testFilter = $("vod-m3u-test-filter");
  const languageFilter = $("vod-m3u-language-filter");
  const playerPanel = $("vod-player-panel");
  const video = $("vod-player");
  let items = read();
  let hls = null;
  let testing = false;
  let stopRequested = false;
  const activeProbeCancels = new Set();

  function read(){ try { const value=JSON.parse(localStorage.getItem(KEY)||"[]"); return Array.isArray(value)?value:[]; } catch { return []; } }
  function persist(){ try { localStorage.setItem(KEY,JSON.stringify(items)); } catch { status.textContent="Não foi possível salvar: a biblioteca excedeu o espaço disponível neste navegador."; } }
  function attr(line,name){ const m=line.match(new RegExp("(?:^|\\s)"+name+"=\"([^\"]*)\"","i")); return m?m[1]:""; }
  function normalizeLanguageText(value){
    return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g," ").trim();
  }
  function languageType(item){
    const titleText=[item.title,item.displayTitle,item.group,item.subgroup,item.source,item.url].join(" ");
    const allText=normalizeLanguageText([item.language,titleText].join(" "));
    const languageMeta=normalizeLanguageText(item.language);
    const isDubbed=/\b(dublado|dublada|dublagem|dub|dubbing|portugues|portuguese|pt\s*br|ptbr)\b/.test(allText) ||
      /\b(pt\s*br|ptbr|portugues|portuguese)\b/.test(languageMeta);
    const isSubtitled=/\b(legendado|legendada|legendas|legenda|subtitulado|subtitled|subtitles|subtitle|subbed)\b/.test(allText);
    const metadataText=normalizeLanguageText([item.language,item.group,item.subgroup].join(" "));
    const titleLanguageText=normalizeLanguageText([item.title,item.displayTitle].join(" "));
    const isOriginal=/\b(audio original|idioma original|versao original|original audio|original language|vo|v o)\b/.test(titleLanguageText) ||
      /\b(original|audio original|idioma original|versao original)\b/.test(metadataText);
    if(isDubbed)return "dubbed";
    if(isSubtitled)return "subtitled";
    if(isOriginal)return "original";
    return "unknown";
  }
  const LANGUAGE_LABELS={dubbed:"Dublado",subtitled:"Legendado",original:"Áudio original",unknown:"Sem indicação"};
  function appendLanguageBadge(node,item){
    const type=languageType(item);
    node.append(make("small","vod-language-badge",LANGUAGE_LABELS[type]));
  }
  function parse(text,sourceName){
    const lines=text.replace(/^\uFEFF/,"").split(/\r?\n/); const parsed=[]; let meta=null;
    for(const raw of lines){ const line=raw.trim(); if(!line) continue;
      if(line.startsWith("#EXTINF")){
        const comma=line.lastIndexOf(","); const title=comma>=0?line.slice(comma+1).trim():"Sem título";
        meta={title:title||"Sem título",logo:attr(line,"tvg-logo")||attr(line,"logo"),group:attr(line,"group-title")||"Sem categoria",subgroup:attr(line,"pltv-subgroup")||"",language:attr(line,"tvg-language")||attr(line,"language")||attr(line,"audio-language")||attr(line,"lang")||""};
      } else if(!line.startsWith("#") && meta){
        if(/^https?:\/\//i.test(line)){
          const seriesPattern=meta.title.match(/^(.*?)\s*(?:T(\d{1,2})\s*\|\s*EP(\d{1,3})|S(\d{1,2})E(\d{1,3})|EP(\d{1,3}))(?:\s+(.*))?$/i);
          const groupIsSeries=/\b(seriado|série|serie|temporada|epis[oó]dio)\b/i.test(meta.group);
          const isSeries=!!seriesPattern||groupIsSeries;
          const season=seriesPattern?(Number(seriesPattern[2]||seriesPattern[4]||0)):0;
          const episode=seriesPattern?(Number(seriesPattern[3]||seriesPattern[5]||seriesPattern[6]||0)):0;
          const seriesName=isSeries?(meta.subgroup||((seriesPattern?.[1]||"").trim())||meta.group):"";
          const episodeLabel=seriesPattern?((seriesPattern[7]||"").trim()):meta.title;
          parsed.push({id:line+"|"+meta.title,title:meta.title,displayTitle:episodeLabel,url:line,logo:meta.logo,group:meta.group,subgroup:meta.subgroup,language:meta.language,kind:isSeries?"series":"movie",series:seriesName,season,episode,source:sourceName});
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
    const testState=testFilter?.value||"all";
    const selectedLanguage=languageFilter?.value||"all";
    const matches=items.filter(x=>(selected==="all"||x.kind===selected)&&(!term||(x.title+" "+x.displayTitle+" "+x.series+" "+x.group+" "+x.subgroup+" "+x.source).toLocaleLowerCase("pt-BR").includes(term))&&(testState==="all"||(testState==="pending"?!x.testStatus:x.testStatus===testState))&&(selectedLanguage==="all"||languageType(x)===selectedLanguage));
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
          const seriesLanguages=new Set(list.map(languageType));
          card.append(make("small","vod-language-badge",seriesLanguages.size===1?LANGUAGE_LABELS[[...seriesLanguages][0]]:"Idiomas variados por episódio"));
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
    appendLanguageBadge(card,item);
    appendTestBadge(card,item);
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
        appendLanguageBadge(row,ep);
        appendTestBadge(row,ep);
        const play=make("button","button button-primary","▶ Assistir");play.type="button";play.addEventListener("click",()=>playItem(ep));row.append(play);grid.append(row);
      });
    });
  }

  function appendTestBadge(node,item){
    if(!item.testStatus)return;
    const labels={ok:"Fonte iniciou no teste",fail:"Não iniciou no teste",unknown:"Teste inconclusivo"};
    const badge=make("small","vod-test-state "+(item.testStatus==="ok"?"is-ok":item.testStatus==="fail"?"is-fail":"is-unknown"),labels[item.testStatus]||"Fonte testada");
    if(item.testMessage)badge.title=item.testMessage;
    node.append(badge);
  }
  function getTestCounts(){
    return {
      ok:items.filter(x=>x.testStatus==="ok").length,
      fail:items.filter(x=>x.testStatus==="fail").length,
      unknown:items.filter(x=>x.testStatus==="unknown").length,
      pending:items.filter(x=>!x.testStatus).length
    };
  }
  function updateTestSummary(){
    const target=$("vod-test-summary");if(!target)return;
    const c=getTestCounts();
    target.textContent="Iniciaram: "+c.ok+" · Não iniciaram: "+c.fail+" · Inconclusivos: "+c.unknown+" · Pendentes: "+c.pending;
    const exportButton=$("vod-test-export");
    if(exportButton)exportButton.disabled=c.ok===0;
  }
  function mediaErrorText(error){
    if(!error)return "Erro de mídia sem detalhes.";
    const messages={1:"Carregamento interrompido.",2:"Falha de rede ou acesso à fonte.",3:"Falha ao decodificar o vídeo.",4:"Formato ou endereço não suportado pelo navegador."};
    return messages[error.code]||"Não foi possível iniciar a reprodução.";
  }
  function probeSource(item){
    return new Promise(resolve=>{
      const probe=document.createElement("video");
      probe.muted=true;probe.volume=0;probe.playsInline=true;probe.preload="auto";
      probe.setAttribute("aria-hidden","true");
      probe.style.cssText="position:fixed;left:-10000px;top:-10000px;width:2px;height:2px;opacity:0;pointer-events:none";
      document.body.append(probe);
      let hlsProbe=null,dashProbe=null,done=false,timeout=null,playRequested=false;
      const cleanup=()=>{
        clearTimeout(timeout);
        probe.removeEventListener("playing",onPlaying);
        probe.removeEventListener("error",onError);
        probe.removeEventListener("loadedmetadata",tryPlay);
        probe.removeEventListener("canplay",tryPlay);
        if(hlsProbe){try{hlsProbe.destroy();}catch{}hlsProbe=null;}
        if(dashProbe){try{dashProbe.reset();}catch{}dashProbe=null;}
        try{probe.pause();probe.removeAttribute("src");probe.load();}catch{}
        probe.remove();
        activeProbeCancels.delete(cancel);
      };
      const finish=(state,message)=>{
        if(done)return;done=true;cleanup();
        item.testStatus=state;item.testMessage=message;item.testedAt=new Date().toISOString();
        resolve(state);
      };
      const onPlaying=()=>finish("ok","O navegador iniciou a reprodução.");
      const onError=()=>finish("fail",mediaErrorText(probe.error));
      const tryPlay=()=>{
        if(done||playRequested)return;playRequested=true;
        const result=probe.play();
        if(result&&typeof result.catch==="function"){
          result.catch(()=>finish("unknown","O navegador bloqueou o início automático do teste; resultado inconclusivo."));
        }
      };
      const cancel=()=>finish("unknown","Teste interrompido pelo usuário.");
      activeProbeCancels.add(cancel);
      probe.addEventListener("playing",onPlaying);
      probe.addEventListener("error",onError);
      probe.addEventListener("loadedmetadata",tryPlay,{once:true});
      probe.addEventListener("canplay",tryPlay,{once:true});
      timeout=setTimeout(()=>finish("unknown","Não houve confirmação de reprodução dentro do tempo de teste."),8000);

      if(/\.m3u8(?:$|[?#])/i.test(item.url)&&window.Hls&&Hls.isSupported()){
        hlsProbe=new Hls({enableWorker:true,lowLatencyMode:false,maxBufferLength:3,maxMaxBufferLength:5});
        hlsProbe.on(Hls.Events.MEDIA_ATTACHED,()=>hlsProbe.loadSource(item.url));
        hlsProbe.on(Hls.Events.MANIFEST_PARSED,tryPlay);
        hlsProbe.on(Hls.Events.ERROR,(_,data)=>{
          if(data&&data.fatal)finish("fail","Falha no fluxo HLS: rede, CORS, bloqueio, lista inválida ou fonte indisponível.");
        });
        hlsProbe.attachMedia(probe);
      }else if(/\.mpd(?:$|[?#])/i.test(item.url)){
        if(window.dashjs&&window.dashjs.MediaPlayer){
          try{
            dashProbe=window.dashjs.MediaPlayer().create();
            dashProbe.on(window.dashjs.MediaPlayer.events.PLAYBACK_PLAYING,onPlaying);
            dashProbe.on(window.dashjs.MediaPlayer.events.ERROR,()=>finish("fail","Falha ao carregar ou iniciar o fluxo DASH."));
            dashProbe.initialize(probe,item.url,true);
          }catch{
            finish("unknown","Não foi possível inicializar o teste DASH neste navegador.");
          }
        }else{
          finish("unknown","O formato DASH não está disponível neste navegador.");
        }
      }else{
        probe.src=item.url;
        probe.load();
      }
    });
  }
  async function testNextBatch(){
    if(testing)return;
    const pending=items.filter(x=>!x.testStatus);
    if(!pending.length){
      status.textContent="Todas as fontes da biblioteca já foram verificadas. Use o filtro para revisar os resultados.";
      updateTestSummary();return;
    }
    const batch=pending.slice(0,10);
    testing=true;stopRequested=false;
    const startButton=$("vod-test-batch"),stopButton=$("vod-test-stop");
    if(startButton)startButton.disabled=true;
    if(stopButton)stopButton.hidden=false;
    let nextIndex=0,completed=0;
    const worker=async()=>{
      while(!stopRequested){
        const index=nextIndex++;
        if(index>=batch.length)return;
        const item=batch[index];
        status.textContent="Testando fonte "+(index+1)+" de "+batch.length+": "+item.title;
        await probeSource(item);
        completed++;
        updateTestSummary();
      }
    };
    await Promise.all([worker(),worker()]);
    persist();render();updateTestSummary();
    testing=false;
    if(startButton)startButton.disabled=false;
    if(stopButton)stopButton.hidden=true;
    status.textContent=(stopRequested?"Teste interrompido. ":"Lote concluído. ")+completed+" de "+batch.length+" fontes verificadas. O resultado avalia somente o início da reprodução neste navegador.";
  }
  function stopTests(){
    if(!testing)return;
    stopRequested=true;
    [...activeProbeCancels].forEach(cancel=>cancel());
    status.textContent="Interrompendo os testes em andamento...";
  }

  function cleanKnownDeadSources(){
    const deadHosts=new Set(["cdn2.canais.ink","media-br-am.crackle.com"]);
    const deadExactUrls=new Set([
      "https://real.global.ssl.fastly.net/RCServer04/ondemand/8DIST01EP02.mp4?attachment=true",
      "https://real.global.ssl.fastly.net/RCServer12/ondemand/2BRKGLT06EP12.mp4?attachment=true",
      "https://real.global.ssl.fastly.net/RCServer13/ondemand/ACSDRVNT01EP02.mp4?attachment=true",
      "https://real.global.ssl.fastly.net/RCServer05/ondemand/AGTOSHLDT04EP07.mp4?attachment=true"
    ]);
    const getRemovalReason=item=>{
      let parsed;
      try{parsed=new URL(item.url);}catch{return null;}
      const host=parsed.hostname.toLowerCase();
      if(deadHosts.has(host))return "dns";
      const exactUrl=parsed.origin+parsed.pathname+parsed.search;
      if(deadExactUrls.has(exactUrl))return "http410";
      for(const key of ["expires","exp"]){
        const raw=parsed.searchParams.get(key);
        if(!raw)continue;
        const numeric=Number(raw);
        if(!Number.isFinite(numeric)||numeric<=0)continue;
        const expiryMs=numeric<1e12?numeric*1000:numeric;
        if(expiryMs<Date.now())return "expired";
      }
      return null;
    };
    const removals=items.map(item=>({item,reason:getRemovalReason(item)})).filter(x=>x.reason);
    if(!removals.length){
      status.textContent="Nenhuma fonte já confirmada como indisponível foi encontrada nesta biblioteca.";
      return;
    }
    const counts={
      dns:removals.filter(x=>x.reason==="dns").length,
      http410:removals.filter(x=>x.reason==="http410").length,
      expired:removals.filter(x=>x.reason==="expired").length
    };
    const message="Serão removidas "+removals.length+" entradas da biblioteca VOD:\\n"+
      counts.dns+" de domínios sem DNS público confirmado\\n"+
      counts.http410+" endereços específicos que responderam HTTP 410\\n"+
      counts.expired+" links com validade explícita vencida\\n\\n"+
      "Os demais links Fastly e as demais fontes serão preservados. As listas Ao Vivo não serão alteradas. Continuar?";
    if(!window.confirm(message))return;
    const removedIds=new Set(removals.map(x=>x.item.id));
    items=items.filter(item=>!removedIds.has(item.id));
    persist();render();updateTestSummary();
    status.textContent=removals.length+" entradas removidas: "+counts.dns+" de domínios sem DNS, "+counts.http410+" endereços HTTP 410 e "+counts.expired+" links com validade vencida. Outras fontes foram preservadas.";
  }
    function exportApproved(){
    const approved=items.filter(x=>x.testStatus==="ok");
    if(!approved.length){status.textContent="Ainda não há fontes que tenham iniciado no teste.";return;}
    const safeAttr=value=>String(value||"").replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/[\r\n]/g," ");
    const lines=["#EXTM3U"];
    for(const item of approved){
      const attrs=[];
      if(item.logo)attrs.push('tvg-logo="'+safeAttr(item.logo)+'"');
      attrs.push('group-title="'+safeAttr(item.group||"Sem categoria")+'"');
      if(item.subgroup)attrs.push('pltv-subgroup="'+safeAttr(item.subgroup)+'"');
      if(item.language)attrs.push('tvg-language="'+safeAttr(item.language)+'"');
      lines.push("#EXTINF:-1 "+attrs.join(" ")+","+String(item.title||"Sem título").replace(/[\r\n]/g," "));
      lines.push(item.url);
    }
    const blob=new Blob([lines.join("\r\n")+"\r\n"],{type:"audio/x-mpegurl;charset=utf-8"});
    const url=URL.createObjectURL(blob),link=document.createElement("a");
    link.href=url;link.download="FLAVIO-TV-fontes-aprovadas.m3u";
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
    status.textContent=approved.length+" fontes que iniciaram no teste foram exportadas. A reprodução futura ainda depende da disponibilidade dos servidores.";
  }
  function playItem(item){
    playerPanel.hidden=false;$("vod-player-title").textContent=item.title;$("vod-open-external").href=item.url;
    $("vod-player-status").textContent="Carregando fonte. A reprodução depende do formato, codec e disponibilidade do servidor.";
    if(hls){hls.destroy();hls=null;} video.pause();video.removeAttribute("src");video.load();
    if(/\.m3u8(?:$|[?#])/i.test(item.url)&&window.Hls&&Hls.isSupported()){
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
  search?.addEventListener("input",render);kind?.addEventListener("change",render);testFilter?.addEventListener("change",render);languageFilter?.addEventListener("change",render);
  $("vod-test-batch")?.addEventListener("click",testNextBatch);
  $("vod-test-stop")?.addEventListener("click",stopTests);
  $("vod-test-export")?.addEventListener("click",exportApproved);
  $("vod-remove-dead")?.addEventListener("click",cleanKnownDeadSources);
  if(items.length)status.textContent=items.length+" itens salvos nesta biblioteca.";
  updateTestSummary();render();
})();
