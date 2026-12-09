# Integração MegaFlix no Windows

Esta integração permite que o FLÁVIO TV solicite ao Windows a abertura do MegaFlix já instalado no computador.

## Instalação

1. Baixe `install-megaflix-protocol.reg`.
2. Dê dois cliques no arquivo e confirme a importação no Registro do Windows.
3. Volte ao FLÁVIO TV e clique em **Abrir MegaFlix instalado**.
4. Se o navegador pedir autorização para abrir um aplicativo externo, confirme.

O registro associa o protocolo `megaflix-local://` ao executável:

`C:\Users\flavio.loureiro\AppData\Local\Programs\megaflixapp\MegaFlix.exe`

## Remoção

Execute `uninstall-megaflix-protocol.reg` para remover somente a associação do protocolo `megaflix-local`.

## Limitações

- Funciona somente no Windows e no caminho de instalação indicado.
- Não copia, modifica nem redistribui arquivos do MegaFlix.
- Não incorpora o catálogo nem o player do MegaFlix ao FLÁVIO TV.
- Se o executável mudar de local, a associação deverá ser atualizada.
- Use somente software e conteúdo aos quais você tenha direito de acesso.
