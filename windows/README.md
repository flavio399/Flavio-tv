# Integração MegaFlix no Windows

## Instalação automática (recomendada)

1. Baixe `instalar-megaflix.ps1` desta pasta.
2. Salve o arquivo no computador.
3. Abra o Windows PowerShell e execute:

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$HOME\Downloads\instalar-megaflix.ps1"
   ```

   Se salvou em outra pasta, ajuste o caminho do arquivo.
4. Se o MegaFlix não estiver na pasta padrão, o instalador pedirá para selecionar a pasta que contém `MegaFlix.exe`.
5. O instalador cria os dois arquivos auxiliares ao lado do executável e registra o protocolo apenas para o usuário atual do Windows.

Depois, abra o FLÁVIO TV e clique em **Abrir MegaFlix instalado**.

## O que o instalador configura

- Detecta o MegaFlix em `%LOCALAPPDATA%\Programs\megaflixapp` ou permite selecionar a pasta.
- Cria `launch-megaflix.ps1` e `launch-megaflix-hidden.vbs` na pasta do programa.
- Desbloqueia o script PowerShell criado localmente.
- Registra `megaflix-local://` sem fixar o nome da pasta do usuário.
- Mantém o aviso ALT + F4 por 10 segundos.

## Limitações

- Requer Windows e uma instalação legítima do MegaFlix com `MegaFlix.exe`.
- A instalação do protocolo é por usuário do Windows; execute o instalador em cada conta/computador.
- O instalador não inclui nem redistribui o MegaFlix.
- O aviso é uma janela auxiliar do Windows; não incorpora o catálogo nem o player do MegaFlix ao FLÁVIO TV.
- Use somente software e conteúdo aos quais você tenha direito de acesso.
