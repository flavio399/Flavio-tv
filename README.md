# Flavio-tv
Aplicativo IPTV FLÁVIO TV — listas M3U e reprodução de canais.

## Interface de reprodução
A tela organiza o player ao lado da grade de canais em telas maiores e empilha as áreas em dispositivos móveis. O canal em reprodução fica destacado na grade.

## Importação de URLs com bloqueio CORS
O navegador não pode ignorar CORS sozinho. Para importar listas de servidores que não autorizam acesso direto, publique o Worker em `proxy/worker.js` na sua conta Cloudflare Workers e informe o endereço `https://SEU-WORKER.workers.dev` no campo "Serviço intermediário CORS" do aplicativo.

O Worker aceita somente GET, URLs HTTP/HTTPS públicas nas portas padrão, listas com cabeçalho #EXTM3U e até 10 MB. Ele não remove login, senha, DRM, geobloqueio ou restrições do provedor. Não é um proxy de reprodução de vídeo: os streams continuam sujeitos às regras CORS e compatibilidade do próprio servidor.

### Publicar o Worker
1. Entre em https://dash.cloudflare.com/ e abra **Workers & Pages**.
2. Crie um Worker, escolha **Hello World** e abra **Edit code**.
3. Substitua o código pelo conteúdo de `proxy/worker.js` e publique.
4. Copie o domínio `.workers.dev` e cole no campo do FLÁVIO TV.
