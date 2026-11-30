# Configuração do Supabase — Tanu-Tyura

Este documento descreve como a aplicação Tanu-Tyura se conecta ao Supabase e quais cuidados devem ser observados ao configurar um ambiente de desenvolvimento.

## 1. Serviço utilizado

O Tanu-Tyura utiliza o Supabase para:

- Autenticação de usuários por e-mail e senha.
- Armazenamento dos módulos, palavras, atividades e questões.
- Registro dos resultados das atividades.
- Execução da correção das atividades no servidor por meio da função `public.corrigir_atividade()`.

O banco de dados utiliza PostgreSQL. A estrutura, tabelas, relacionamentos e políticas de segurança estão descritos em [docs/banco-de-dados.md](docs/banco-de-dados.md).

## 2. Arquivos de integração

A conexão com o Supabase está organizada nos seguintes arquivos:

- `utils/supabase/info.tsx`: arquivo de configuração gerado pelo ambiente Figma Make, contendo o identificador do projeto e a chave pública do cliente.
- `src/lib/supabase.ts`: cria e exporta o cliente Supabase utilizado pela aplicação.
- `supabase/config.toml`: configurações locais do Supabase CLI.
- `supabase/migrations/`: arquivos SQL versionados para documentar e reproduzir a estrutura do banco.
- `supabase/seed.sql`: dados iniciais para criação de um ambiente separado.

O cliente Supabase utiliza a chave pública (anon/publishable), que pode estar presente no código do navegador. Essa chave não concede privilégios administrativos por si só; a segurança depende também das políticas RLS e das permissões configuradas no banco.

**Nunca coloque no front-end ou neste repositório a chave `service_role`, senhas de banco, tokens administrativos ou outros segredos.**

## 3. Configurar a autenticação

A aplicação utiliza os métodos de cadastro e login por e-mail e senha do Supabase Auth.

Para configurar um projeto Supabase destinado ao Tanu-Tyura:

1. Crie ou selecione o projeto no painel do Supabase.
2. Na área Authentication, confira se o provedor de e-mail está habilitado.
3. Confira as configurações de cadastro e confirmação de e-mail de acordo com o fluxo de autenticação que será utilizado.
4. Configure as URLs de redirecionamento para os endereços em que a aplicação será executada e publicada.

As opções do painel podem variar conforme o ambiente de publicação. Não compartilhe credenciais administrativas para realizar essa configuração.

## 4. Configuração da aplicação

No ambiente Figma Make, a integração do Supabase é gerenciada pela configuração do projeto e refletida em `utils/supabase/info.tsx`.

O arquivo `src/lib/supabase.ts` importa o identificador do projeto e a chave pública desse arquivo e inicializa o cliente com persistência de sessão, renovação automática de token e detecção de sessão na URL.

Ao executar uma cópia do projeto fora do Figma Make, confirme que `utils/supabase/info.tsx` contém o identificador e a chave pública do projeto Supabase correto. Não substitua essa configuração por uma chave administrativa.

## 5. Estrutura do banco e migrações

As migrações estão versionadas em ordem cronológica:

1. `supabase/migrations/20261017001524_remote_schema.sql`: registra a estrutura inicial do banco, incluindo tabelas, relacionamentos, funções e políticas.
2. `supabase/migrations/20261115010000_activity_correction_and_offline.sql`: registra a coluna UUID de tentativa, o índice único e a função segura `public.corrigir_atividade()`.
3. `supabase/migrations/20261130100006_track_palavras_visualizadas.sql`: documenta a tabela `public.palavras_visualizadas`, com chave primária composta, relacionamentos, índice e políticas RLS para o progresso individual.

Em um **ambiente novo e separado**, as migrações devem ser aplicadas na ordem indicada, utilizando um fluxo controlado com Supabase CLI e conferindo o projeto conectado antes de qualquer operação.

### Atenção ao projeto remoto atualmente utilizado

A tabela `public.palavras_visualizadas` já existe no projeto remoto utilizado pela aplicação e sua estrutura e políticas RLS foram conferidas. A terceira migração foi adicionada ao repositório para documentar essa estrutura. Antes de executar qualquer `db push`, confira o histórico de migrações e o estado do esquema remoto; não aplique cegamente um arquivo que descreve uma tabela já existente.

No projeto remoto atual, as alterações das migrações `20261115010000` e `20261130100006` já estão presentes no esquema do banco. Na conferência de 30 de novembro de 2026, o histórico remoto continha apenas `20261017001524` e a nova migração `20261130013305_restrict_resultados_client_privileges`; as versões `20261115010000` e `20261130100006` ainda não estavam registradas no histórico `supabase_migrations.schema_migrations`.

Isso significa que o esquema já contém as alterações, mas o histórico de migrações ainda precisa ser regularizado. **Não execute `supabase db push`, não repita a migração SQL e não faça reset do banco remoto até concluir essa regularização.**

A regularização deve registrar a migração como aplicada sem executar novamente seu conteúdo. Consulte o histórico antes e depois do procedimento.

## 6. Dados iniciais (seed)

O arquivo `supabase/seed.sql` contém os dados de referência para um ambiente novo:

- Cinco módulos de aprendizagem.
- 43 palavras validadas.
- Três atividades, uma para cada nível.
- 15 questões, cinco por atividade.
- Respectivos gabaritos no esquema privado.

O arquivo está configurado em `supabase/config.toml` para uso no fluxo local de banco de dados.

**Não execute o seed no projeto remoto atual.** Os dados já estão cadastrados e o próprio arquivo informa que foi preparado para reproduzir os dados em outro ambiente.

## 7. Segurança da correção das atividades

As respostas corretas ficam na tabela privada `private.gabaritos`. O navegador envia apenas os identificadores das questões e as alternativas escolhidas.

A função `public.corrigir_atividade()`:

- Exige usuário autenticado.
- Valida a atividade, as cinco questões e o formato das respostas.
- Consulta o gabarito no esquema privado.
- Calcula os acertos no servidor.
- Registra o resultado associado ao usuário.
- Usa o UUID da tentativa para reconhecer reenvios e evitar duplicações.

O acesso à execução da função é concedido ao papel `authenticated`, não ao papel `anon`. O front-end não deve receber nem armazenar o gabarito.

## 8. Verificações realizadas

Em 16 de novembro de 2026, foram conferidos no banco remoto:

- Coluna `resultados.tentativa_uuid` com UUID obrigatório e valor padrão.
- Índice único `resultados_tentativa_uuid_uidx`.
- Existência da função `public.corrigir_atividade(uuid, bigint, jsonb)`.
- Propriedade `SECURITY DEFINER` da função.
- Permissão de execução para `authenticated`.
- Ausência de permissão de execução para `anon`.

A pendência de controle identificada anteriormente é o registro da migração `20261115010000` no histórico de migrações. O registro da terceira migração também deve ser conferido antes de qualquer sincronização do histórico, sem executar novamente comandos SQL sobre estruturas já existentes.

## 9. Documentação relacionada

- [Documentação do banco de dados](docs/banco-de-dados.md)
- [README do projeto](README.md)


### Revisão de privilégios do banco (30/11/2026)

Foram aplicadas ao projeto remoto as migrações:

- `20261130013305_restrict_resultados_client_privileges`
- `20261130013439_restrict_resultados_sequence_privileges`
- `20261130013557_restrict_learning_catalog_client_privileges`
- `20261130013608_restrict_user_profile_client_privileges`

As tabelas de catálogo (`modulos`, `palavras`, `atividades` e `questoes`) concedem somente `SELECT` aos papéis `anon` e `authenticated`. A tabela `resultados` não concede privilégios a `anon`; `authenticated` possui somente `SELECT`, limitado pela política RLS ao próprio usuário. A sequência de resultados não é acessível aos clientes. A tabela `usuarios` não concede privilégios a `anon`; usuários autenticados podem consultar e atualizar apenas o próprio perfil. O perfil continua sendo criado pelo gatilho de Auth.

A função `public.corrigir_atividade()` permanece `SECURITY DEFINER` e executável por `authenticated` de forma intencional, pois precisa consultar `private.gabaritos` e gravar em `resultados` sem expor o gabarito ao navegador. Ela valida a identidade com `auth.uid()` e mantém `search_path` vazio. Não revogue sua execução sem implementar e testar um mecanismo substituto.

A proteção de senhas vazadas permanece desabilitada. A organização do projeto está no plano Free e a documentação oficial informa que o recurso exige plano Pro ou superior. Consulte [Password security](https://supabase.com/docs/guides/auth/password-security).


