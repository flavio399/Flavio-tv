# Integração MegaFlix no Windows

Esta integração permite abrir o MegaFlix instalado pelo FLÁVIO TV e exibir um aviso temporário sobre a tela cheia: **Para fechar o MegaFlix, pressione ALT + F4**.

## Instalação ou atualização

1. Baixe o arquivo \`launch-megaflix.ps1\ desta pasta.
2. Salve uma cópia em:
   \`C:\Users\flavio.loureiro\AppData\Local\Programs\megaflixapp\launch-megaflix.ps1\`
3. Baixe e execute \`install-megaflix-protocol.reg\`, confirmando a importação no Registro.
4. No FLÁVIO TV, clique em **Abrir MegaFlix instalado**.

O aviso aparece no alto da tela por 10 segundos. Ele não recebe cliques, para não bloquear os controles do MegaFlix. O atalho ALT + F4 continua sendo o comando para fechar o aplicativo.

## Remoção

Execute \`uninstall-megaflix-protocol.reg\ para remover somente a associação do protocolo \`megaflix-local\`.

## Limitações

- Funciona no Windows e no caminho de instalação indicado.
- O aviso é uma janela auxiliar do Windows; não altera o programa original MegaFlix.
- Não incorpora o catálogo nem o player do MegaFlix ao FLÁVIO TV.
- Se o executável ou o perfil do Windows mudar de local, os caminhos deverão ser atualizados.
- Use somente software e conteúdo aos quais você tenha direito de acesso.
