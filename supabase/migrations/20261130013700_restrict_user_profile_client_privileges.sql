-- Perfis são criados pelo trigger de Auth, não por INSERT direto do cliente.
-- Usuários autenticados podem consultar e atualizar apenas o próprio perfil (RLS).
REVOKE ALL PRIVILEGES ON TABLE public.usuarios FROM anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.usuarios TO authenticated;
