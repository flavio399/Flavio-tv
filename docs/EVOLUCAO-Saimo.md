# Evolução FLÁVIO TV — arquitetura de referência Saimo

## Objetivo
Evoluir o FLÁVIO TV para uma experiência multiplataforma equivalente em recursos e fluxo de uso ao Saimo TV, preservando a identidade FLÁVIO TV e as funções já existentes. Esta trilha é isolada em uma branch e não altera a versão publicada.

## Referência técnica examinada
Repositório público: https://github.com/SaimoTV/Saimo-Site

A versão web consultada usa React 19, TypeScript, Vite, React Router e componentes de player com HLS.js, MPEG-TS.js e Shaka Player. A aplicação organiza telas e serviços em módulos: início, TV ao vivo, filmes/séries, favoritos, busca, rádios, ajustes, perfis, listas e add-ons. Confirmar novamente versões e licenças antes de incorporar qualquer código.

## Estado atual do FLÁVIO TV
- Aplicação web em HTML, CSS e JavaScript, com Capacitor para empacotamento Android.
- Player atual com HLS.js, DASH.js e vídeo HTML5.
- Importação e gerenciamento de listas M3U, favoritos, categorias e fontes alternativas.
- Catálogos e integrações experimentais em abas separadas (PLAY EXTRA, MegaFlix e On Demand).
- Persistência local no navegador; sincronização real entre aparelhos ainda precisa de arquitetura de conta/servidor.
- A versão principal continua na branch `main`; esta branch é apenas para evolução e validação.

## Arquitetura-alvo proposta
Separar a aplicação em módulos com contratos explícitos:
1. **Shell e navegação**: layout adaptável, rotas/telas e navegação por mouse, toque e controle remoto.
2. **Conta e perfis**: perfis locais primeiro; autenticação/sincronização somente com backend seguro e consentimento.
3. **Fontes e listas**: adaptadores M3U e Xtream compatíveis com credenciais fornecidas pelo próprio usuário.
4. **Catálogo VOD**: metadados, temporadas, episódios, histórico e favoritos, sem presumir que metadados concedem direito de reprodução.
5. **Player**: adaptadores HLS, MPEG-TS, DASH e HTML5; seleção de fonte, recuperação e mensagens de erro.
6. **EPG e rádio**: guia de programação e reprodução de rádio.
7. **Integrações externas**: conectores documentados/oficiais; sem extração de tokens, bypass de DRM, autenticação, geobloqueio ou controles de acesso.
8. **Armazenamento**: migração versionada dos dados locais existentes antes de qualquer troca de tecnologia.

## Plano por fases
### Fase 0 — inventário e proteção (esta etapa)
- Registrar a arquitetura de referência e a arquitetura atual.
- Trabalhar em branch separada.
- Não tocar na branch de produção nem apagar dados/listas.

### Fase 1 — protótipo de interface
- Implementar uma tela inicial modular com fileiras horizontais: continuar assistindo, ao vivo, favoritos e catálogo disponível.
- Criar navegação consistente e foco visível para controle remoto.
- Manter as telas atuais acessíveis durante a validação.
- Validar em desktop e viewport móvel antes de avançar.

### Fase 2 — serviços e dados
- Definir interfaces de fontes/listas, catálogo, favoritos, histórico e EPG.
- Criar migração e testes para preservar listas, canais e preferências atuais.
- Não migrar credenciais para armazenamento remoto sem projeto de segurança e consentimento.

### Fase 3 — player e VOD
- Consolidar compatibilidade dos formatos já suportados.
- Implementar seleção de fontes autorizadas e retomada de reprodução.
- Integrar catálogo e episódios apenas quando houver fontes de reprodução válidas e autorizadas.

### Fase 4 — dispositivos e sincronização
- Adaptar foco/teclas para TV, toque para celular e mouse/teclado para computador.
- Avaliar clientes nativos e requisitos de publicação por plataforma.
- Sincronização entre aparelhos exige serviço de conta/backend; não será simulada como se já existisse.

## Critérios de aceite
- Nenhuma alteração na branch `main` até aprovação explícita.
- Listas, canais, favoritos e configurações atuais preservados.
- Build e testes passam antes de cada proposta de merge.
- Navegação por teclado/controle remoto e toque testada.
- Fontes externas só são reproduzidas quando o usuário tem autorização e o serviço permite acesso.

## Próxima entrega
Protótipo da tela inicial e navegação na branch `evolucao-saimo`, sem substituir o player nem a persistência atual.
