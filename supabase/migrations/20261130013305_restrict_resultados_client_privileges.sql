-- Restringe o acesso direto à tabela de resultados.
-- A correção das atividades continua sendo feita pela RPC corrigir_atividade,
-- que valida auth.uid() e grava o resultado no servidor.
-- Usuários autenticados podem consultar somente os próprios resultados via RLS.

REVOKE ALL PRIVILEGES ON TABLE public.resultados FROM anon, authenticated;
GRANT SELECT ON TABLE public.resultados TO authenticated;
