# Revisão de arquitetura híbrida — FLÁVIO TV

## Decisão
- Plataformas-alvo: Windows, Android, TV Box, Smart TV e iOS, com suporte condicionado às capacidades reais de cada navegador/contêiner.
- Arquitetura: híbrida. O FLÁVIO TV permanece como aplicação principal; integrações externas entram como adaptadores opcionais e isolados.
- O MegaFlix não será incorporado como dependência nem terá seus servidores, scripts remotos, autenticação ou catálogo copiados.

## Evidências observadas no pacote MegaFlix 1.2.2

O pacote enviado contém uma aplicação Electron (main.js, preload.js, src/index.html) e dependências Node/Electron. O processo principal cria uma janela oculta para abrir uma URL de origem e, após o carregamento, injeta um script hospedado em js.megafrixapi.com. O preload expõe métodos IPC como getSource, openPlayer, fetchUrl, updateHeaders e authGoogle.

A interface também consulta um endpoint remoto em megafrixapi.com/desktop/<versão>/. O arquivo app-update.yml aponta o provedor de atualização para https://fazoeli.co.za/updates.

Consequência: o mecanismo de extração não está integralmente contido no ASAR; depende de código e serviços remotos. Não há base técnica suficiente para reproduzir fielmente esse extrator apenas com os arquivos recebidos. A integração direta também criaria dependência de terceiros e risco de segurança/manutenção.

## Base existente no FLÁVIO TV
- Importação de listas M3U e catálogo Saimo;
- agrupamento de fontes alternativas por canal;
- metadados de Referer e User-Agent por fonte;
- reprodução HTML5, HLS.js e dash.js;
- tentativa automática da próxima fonte após erro ou timeout;
- interface web com invólucro Android baseado em Capacitor.

## Incremento implementado nesta branch

O player agora registra, por canal, o índice da última fonte que efetivamente chegou ao evento playing. Na próxima abertura daquele canal, tenta primeiro essa fonte. Se ela falhar, o failover existente percorre as fontes seguintes. O armazenamento guarda somente o índice, não duplica URLs nem credenciais. A preferência fica local ao navegador/dispositivo.

## Limites e critérios de integração
1. Um adaptador externo só poderá ser ativado por uma API documentada e explicitamente configurada.
2. Nenhum script remoto de extração será injetado em páginas de terceiros.
3. Referer/User-Agent serão usados apenas para compatibilidade legítima da fonte; não para contornar DRM, autenticação ou controles de acesso.
4. O fallback não deve compartilhar sessões, cookies ou credenciais entre provedores.
5. A disponibilidade de reprodução será validada por plataforma; Smart TVs e iOS podem impor limitações próprias de codecs, MSE e políticas de reprodução.
6. O FLÁVIO TV continuará funcional sem o MegaFlix instalado ou acessível.

## Validação pendente
- Testar em navegador desktop: HLS, DASH, MP4 e troca automática de fonte.
- Testar em Android/TV Box via Capacitor, incluindo retorno do app e rotação.
- Validar Safari/iOS e navegadores de Smart TV separadamente.
- Confirmar persistência da fonte preferida após recarregar o app.
- Executar testes de regressão de importação M3U, Saimo, favoritos e bloqueio da seção adulta.