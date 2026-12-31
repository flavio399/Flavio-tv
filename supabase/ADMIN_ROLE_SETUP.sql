-- FLÁVIO TV — atribuição inicial do papel administrativo
-- Execute manualmente no SQL Editor do projeto Supabase correto.
-- Este script NÃO cria contas, NÃO altera listas e NÃO modifica políticas RLS.
-- A conta precisa existir e ter confirmado o e-mail antes da execução.

begin;

update auth.users
set raw_app_meta_data =
  coalesce(raw_app_meta_data, '{}'::jsonb)
  || jsonb_build_object('role', 'admin')
where lower(email) = lower('flaviolcm1@gmail.com');

-- Verificação: deve retornar exatamente a conta acima com role = admin.
select
  id,
  email,
  raw_app_meta_data ->> 'role' as admin_role,
  email_confirmed_at
from auth.users
where lower(email) = lower('flaviolcm1@gmail.com');

commit;

-- Para revogar posteriormente:
-- update auth.users
-- set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'role'
-- where lower(email) = lower('flaviolcm1@gmail.com');
