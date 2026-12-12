# Arquitetura evolutiva do FLÁVIO TV

## Objetivo

Evoluir o FLÁVIO TV para uma base compartilhada, instalável e adaptável a computador, celular, Android TV/TV Box e, futuramente, iOS/iPadOS, preservando as funcionalidades existentes.

## Estado atual verificado

- Aplicação principal em HTML, CSS e JavaScript, servida pelo GitHub Pages.
- A lógica principal está concentrada em `app.js` (aprox. 170 KB), dentro de uma IIFE.
- A interface e estilos estão em `index.html` e `styles.css`.
- O PWA usa `manifest.webmanifest` e `sw.js`; o Service Worker usa cache versionado.
- O catálogo e preferências usam `localStorage`; os canais são persistidos em IndexedDB (banco `flavio-tv-storage`, store `catalog`).
- A reprodução atual usa elemento HTML `video`, com suporte a HLS.js e dash.js, além de controle de tentativas/fallback.
- Já existe configuração Capacitor 6 para Android, mas ela aponta para o GitHub Pages via `server.url`, ou seja, carrega a aplicação hospedada remotamente. Não é ainda uma compilação independente com os arquivos web empacotados.
- Já existem integrações e áreas como TMDB, MegaFlix, Play Extra e Serviços; devem ser preservadas durante a evolução.

## Arquitetura-alvo

### Núcleo compartilhado
- Persistência e migração de dados.
- Gestão de listas e fontes.
- Catálogo e metadados.
- Favoritos, histórico e progresso.
- Motor de reprodução e estratégia de fallback.
- Preferências, perfis e controle parental.
- Sincronização e estado entre dispositivos.

### Adaptadores de plataforma
- Web/PWA: instalação pelo navegador, cache e atualização.
- Android/Android TV: empacotamento local com Capacitor, controles de foco/teclado remoto e ciclo de vida.
- iOS/iPadOS: avaliar empacotamento e políticas de reprodução após validar a experiência web.
- Desktop: navegação por teclado/mouse e janela responsiva.

### Camada de interface
- Componentes compartilhados para navegação, catálogo, fichas e controles.
- Layouts responsivos por classe de dispositivo e modalidade de entrada (toque, mouse/teclado, controle remoto).
- Player e catálogo desacoplados visualmente, sem duplicar a lógica de reprodução.

## Plano de migração incremental

1. **Inventário e proteção:** registrar funcionalidades, dados persistidos, pontos de entrada e integrações; estabelecer testes de regressão manuais.
2. **Separação por módulos:** extrair primeiro utilitários sem efeitos colaterais e contratos de dados; depois persistência, listas, catálogo e reprodução. Manter uma fachada de compatibilidade para chamadas atuais.
3. **Camada de plataforma:** centralizar detecção de plataforma, armazenamento, instalação, teclado/controle remoto e ciclo de vida.
4. **Empacotamento local Android:** migrar de `server.url` remoto para assets web locais do Capacitor somente depois de validar build, caminhos relativos, APIs externas e atualização.
5. **Adaptação de interfaces:** otimizar celular, TV/controle remoto e desktop sem duplicar regras de negócio.
6. **Sincronização:** definir modelo de identidade/dispositivo, transporte seguro e resolução de conflitos antes de sincronizar dados.
7. **Expansão:** avaliar iOS, multitela, perfis e recursos avançados conforme compatibilidade.

## Regras de segurança da migração

- Não substituir o player atual sem testes comparativos de reprodução.
- Não limpar nem renomear chaves de `localStorage` ou IndexedDB sem migração retrocompatível.
- Não tornar o novo formato de catálogo obrigatório; manter importação M3U.
- Não remover MegaFlix, Play Extra, Serviços, TMDB ou ferramentas administrativas.
- Atualizar a versão do cache do Service Worker e os parâmetros de versão dos assets quando houver mudança de frontend.
- Fazer alterações pequenas, com commits independentes e validação em celular, desktop e TV.
- Não declarar uma versão publicada ou testada em dispositivo sem confirmação correspondente.

## Critérios de aceite da primeira etapa

- Inventário dos pontos de entrada e responsabilidades concluído.
- Mapa das chaves de armazenamento preservado.
- Dependências externas e integrações documentadas.
- Nenhuma alteração funcional feita apenas para reorganização.
- Plano de extração modular definido antes de mover código de produção.

## Próximo passo técnico

Mapear as responsabilidades internas de `app.js` e as dependências entre HTML, CSS, scripts externos, persistência e Service Worker. A primeira extração deverá ser um módulo de baixo risco, sem alterar o comportamento do player ou o formato dos dados.
