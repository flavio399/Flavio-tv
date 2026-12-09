# Integração Windows — MegaFlix

## O que faz
Registra o protocolo local `megaflix-local://` no perfil atual do Windows. Ao clicar em **Abrir MegaFlix instalado** no FLÁVIO TV, o Windows inicia o executável já instalado.

## Instalação
1. Confirme que o MegaFlix está instalado neste caminho:
   `C:\Users\flavio.loureiro\AppData\Local\Programs\megaflixapp\MegaFlix.exe`
2. Baixe `install-megaflix-protocol.reg` desta pasta.
3. Dê dois cliques no arquivo e confirme a importação no Registro do Windows.
4. Abra o FLÁVIO TV, entre em **MegaFlix** e clique em **Abrir MegaFlix instalado**.
5. Se o navegador perguntar se deseja abrir um aplicativo externo, confirme.

## Remover
Execute `uninstall-megaflix-protocol.reg` para remover somente o protocolo registrado.

## Limitações
- Integração exclusiva para Windows e para o caminho acima.
- Não instala, copia, altera nem redistribui o MegaFlix.
- O FLÁVIO TV apenas solicita ao Windows que abra o executável.
- Se o MegaFlix mudar de pasta, o arquivo de instalação do protocolo deverá ser atualizado.
- O primeiro clique pode exibir um aviso de segurança do navegador para abrir um aplicativo externo.
