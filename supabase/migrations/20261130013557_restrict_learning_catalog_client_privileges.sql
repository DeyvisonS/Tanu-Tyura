-- O cliente web consulta o catálogo e as questões, mas não os altera.
-- A administração do conteúdo deve ocorrer por ambiente administrativo/servidor.
REVOKE ALL PRIVILEGES ON TABLE public.modulos, public.palavras, public.atividades, public.questoes FROM anon, authenticated;
GRANT SELECT ON TABLE public.modulos, public.palavras, public.atividades, public.questoes TO anon, authenticated;

-- As sequências identity não são utilizadas pelo cliente de leitura.
REVOKE ALL PRIVILEGES ON SEQUENCE public.modulos_id_seq, public.palavras_id_seq, public.atividades_id_seq, public.questoes_id_seq FROM anon, authenticated;
