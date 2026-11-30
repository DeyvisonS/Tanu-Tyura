-- A tabela de resultados é gravada exclusivamente pela RPC SECURITY DEFINER.
-- Os clientes não precisam acessar diretamente a sequência de IDs.
REVOKE ALL PRIVILEGES ON SEQUENCE public.resultados_id_seq FROM anon, authenticated;
