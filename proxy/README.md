# Cloudflare Worker — FLÁVIO TV

Este Worker mantém a importação M3U existente e acrescenta transporte de fontes HLS/TS autorizadas.

## Configuração obrigatória

No painel Cloudflare: Workers & Pages → seu Worker → Settings → Variables and Secrets → Variables.

Crie a variável de texto **STREAM_ALLOWED_HOSTS** com os hostnames exatos das origens autorizadas, separados por vírgula, sem protocolo ou caminho.

Exemplo fictício: `midia.exemplo.com,cdn.exemplo.net`

O Worker falha fechado quando a variável não existe ou o host não está listado. Não use curingas nem inclua domínios que você não controla ou não tem autorização para acessar. Inclua todos os hosts usados pela playlist, inclusive os hosts dos segmentos e das playlists-filhas.

## Rotas

- Importação M3U: `?url=https://raw.githubusercontent.com/iptv-com/iptv/main/lists/brazil.m3u`
- Proxy de mídia autorizada: `?stream=1&url=https%3A%2F%2FHOST%2Fplaylist.m3u8`

Playlists HLS são reescritas para que playlists-filhas e segmentos passem pelo Worker. Requisições de mídia encaminham o cabeçalho Range e os cabeçalhos Content-Range/Accept-Ranges quando fornecidos pela origem.

## Limites

- Apenas HTTP/HTTPS, sem credenciais embutidas.
- Hostnames precisam estar em STREAM_ALLOWED_HOSTS.
- Redirecionamentos são revalidados contra a mesma lista.
- Não remove DRM, não contorna autenticação, paywall ou restrições do provedor.
- O Worker não torna uma fonte indisponível ou não autorizada reproduzível.
