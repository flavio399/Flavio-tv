# Adaptadores de provedores — FLÁVIO TV

## Objetivo
Conectar provedores externos por uma API documentada, mantendo o player e o catálogo do FLÁVIO TV independentes.

## Contrato
Um adaptador é registrado no código local confiável com `window.FlavioTVEngine.registerAdapter(id, resolver)`. O resolver recebe a fonte e o contexto do canal e pode retornar uma URL de mídia direta ou um objeto `{ url, ...metadados }`. O retorno pode ser assíncrono.

Exemplo ilustrativo (substitua pelo endpoint e pelo formato documentados pelo seu provedor):

```js
window.FlavioTVEngine.registerAdapter('provedor-exemplo', async (source, context) => {
  const response = await fetch('https://api.provedor.example/v1/resolve?id=' + encodeURIComponent(source.assetId));
  if (!response.ok) throw new Error('Provedor indisponível');
  const data = await response.json();
  return { url: data.playbackUrl };
});
```

Não use o exemplo acima como endpoint real. O domínio `.example` é reservado para documentação.

## Como marcar uma fonte
Uma fonte que use adaptador pode incluir `providerId` e os campos exigidos pela API do provedor, por exemplo `assetId`. Fontes M3U tradicionais sem `providerId` continuam indo diretamente ao player.

## Requisitos e limites
- O adaptador deve usar uma API oficial/documentada e autorizada pelo provedor.
- O adaptador deve retornar uma URL HTTP/HTTPS pública de mídia compatível com o player.
- URLs com credenciais embutidas, esquemas não HTTP(S) e endereços locais/privados são recusados para resultados de adaptadores.
- Fontes diretas existentes não são alteradas por essa validação, preservando instalações e streams locais.
- O navegador precisa conseguir acessar a mídia. CORS, codecs, DRM, autenticação, cookies e cabeçalhos personalizados podem limitar a reprodução; o adaptador não contorna essas políticas.
- Não carregar JavaScript remoto arbitrário, injetar código em páginas de terceiros, copiar sessões/cookies ou contornar DRM, paywall ou controles de acesso.
- O retorno do adaptador não injeta cabeçalhos HTTP no elemento de vídeo. Se o provedor exigir cabeçalhos que o navegador não permite configurar, será necessário um endpoint oficial compatível ou suporte específico da plataforma.

## Estado da integração
O registro, a resolução assíncrona e a ligação com o player estão implementados. Nenhum adaptador de provedor real foi cadastrado porque ainda não foi fornecida uma API documentada/autorizada. A validação em dispositivos físicos permanece pendente.