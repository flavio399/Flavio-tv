# Configuração da sincronização do FLÁVIO TV

A sincronização entre dispositivos usa Supabase Auth e a tabela `public.flavio_tv_sync`. O navegador cifra o conteúdo com AES-256-GCM antes de enviá-lo; o Supabase recebe somente o envelope cifrado.

## Preparar o banco

1. Abra o projeto Supabase configurado em `app.js`.
2. Entre em **SQL Editor**.
3. Abra e execute `supabase/migrations/202612090001_flavio_tv_sync.sql`.
4. Em **Authentication → Providers → Email**, habilite Email se desejar cadastro por e-mail.
5. Configure a confirmação de e-mail conforme sua preferência. Se a confirmação estiver habilitada, o usuário precisa confirmar o endereço antes de entrar.
6. Não coloque a `service_role` key no aplicativo. O frontend usa apenas a chave publicável e a sessão do usuário autenticado.

A migração cria a tabela com uma linha por usuário, ativa RLS e restringe SELECT/INSERT/UPDATE/DELETE a `auth.uid() = user_id`.

## Como testar

Faça o teste primeiro com dados não sensíveis:

1. No computador, abra **Configurações → Sincronização PC ↔ TV**.
2. Crie uma conta ou entre com uma conta de teste.
3. Defina uma senha de criptografia com pelo menos 10 caracteres. Ela deve ser a mesma em todos os dispositivos e é diferente da senha da conta.
4. Envie o backup e confirme a mensagem de sucesso.
5. Em outro dispositivo, entre na mesma conta e baixe o backup usando a mesma senha de criptografia.
6. Confirme listas, canais, favoritos, ordenação e preferências de reprodução.

## Limites atuais

- A sincronização é manual: enviar e depois baixar. Não é tempo real.
- O download substitui os dados sincronizados do dispositivo de destino; faça backup local antes de testar.
- A senha de criptografia não é enviada ao Supabase e não pode ser recuperada.
- O projeto precisa ter a tabela e as políticas RLS aplicadas. Sem isso, chamadas REST podem retornar HTTP 401/403/404.
- Esta documentação não afirma que o banco já foi configurado ou que o teste de ponta a ponta foi executado.
