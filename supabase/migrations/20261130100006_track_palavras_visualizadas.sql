-- Registra a estrutura da tabela de acompanhamento de palavras visualizadas.
-- Esta migração documenta a estrutura já existente no projeto remoto.

CREATE TABLE IF NOT EXISTS public.palavras_visualizadas (
    usuario_id UUID NOT NULL,
    palavra_id BIGINT NOT NULL,
    visualizada_em TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT palavras_visualizadas_pkey
        PRIMARY KEY (usuario_id, palavra_id),
    CONSTRAINT palavras_visualizadas_usuario_id_fkey
        FOREIGN KEY (usuario_id)
        REFERENCES public.usuarios (id)
        ON DELETE CASCADE,
    CONSTRAINT palavras_visualizadas_palavra_id_fkey
        FOREIGN KEY (palavra_id)
        REFERENCES public.palavras (id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_palavras_visualizadas_palavra_id
    ON public.palavras_visualizadas (palavra_id);

ALTER TABLE public.palavras_visualizadas
    ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'palavras_visualizadas'
          AND policyname = 'Estudantes consultam o próprio progresso'
    ) THEN
        CREATE POLICY "Estudantes consultam o próprio progresso"
            ON public.palavras_visualizadas
            FOR SELECT
            TO authenticated
            USING (auth.uid() = usuario_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'palavras_visualizadas'
          AND policyname = 'Estudantes registram o próprio progresso'
    ) THEN
        CREATE POLICY "Estudantes registram o próprio progresso"
            ON public.palavras_visualizadas
            FOR INSERT
            TO authenticated
            WITH CHECK (auth.uid() = usuario_id);
    END IF;
END
$$;
