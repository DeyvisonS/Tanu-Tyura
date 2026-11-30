# Documentação do Banco de Dados — Tanu-Tyura

## 1. Visão geral

O banco de dados do Tanu-Tyura foi desenvolvido utilizando PostgreSQL, por meio da plataforma Supabase. Sua finalidade é armazenar e organizar as informações necessárias para a plataforma web de apoio à aprendizagem da língua Kambeba (Omágua).

A estrutura utiliza tabelas relacionais, chaves primárias, chaves estrangeiras, restrições de integridade e políticas de segurança para organizar os registros e controlar o acesso aos dados.

## 2. Tecnologias utilizadas

* **Supabase:** plataforma utilizada para gerenciamento do banco de dados e disponibilização de serviços de back-end.
* **PostgreSQL:** sistema gerenciador de banco de dados relacional utilizado para armazenar e relacionar os dados.
* **SQL:** linguagem utilizada para criação de tabelas, definição de relacionamentos, consultas e configuração de políticas de acesso.
* **Supabase Auth:** serviço responsável pela autenticação e pelo gerenciamento das credenciais dos usuários.
* **Supabase CLI:** ferramenta utilizada para vincular o projeto local ao banco remoto e gerar uma migração SQL contendo a estrutura existente.

## 3. Estrutura das tabelas

O banco de dados possui tabelas no esquema `public` para perfis, conteúdos, atividades, resultados e acompanhamento do progresso, além da tabela `private.gabaritos`, destinada ao armazenamento das respostas corretas das questões.

### 3.1. usuarios

Armazena as informações complementares dos perfis dos usuários.

Principais campos:

* `id`: identificador UUID associado à conta do usuário no Supabase Auth e chave primária.
* `nome`: nome do usuário.
* `criado_em`: data e hora de criação do perfil.

A autenticação e o gerenciamento das senhas são responsabilidade do Supabase Auth. A tabela `usuarios` não armazena diretamente as senhas.

Foi configurada uma função associada a um gatilho para criar automaticamente o perfil quando uma nova conta é registrada. Esse comportamento foi verificado com um cadastro realizado pela interface da plataforma.

### 3.2. modulos

Armazena as categorias de aprendizagem da plataforma.

Principais campos:

* `id`: identificador do módulo.
* `nome`: nome do módulo.
* `descricao`: descrição do conteúdo.
* `ordem`: posição de exibição.
* `ativo`: indica se o módulo está disponível para exibição.
* `criado_em`: data e hora de criação.

Os cinco módulos cadastrados são:

1. Cumprimentos e apresentações.
2. Números.
3. Cores.
4. Família e pessoas.
5. Palavras do cotidiano.

O campo `nome` possui restrição de unicidade, evitando o cadastro de módulos com nomes duplicados.

### 3.3. palavras

Armazena o vocabulário utilizado nos módulos de aprendizagem e no dicionário Kambeba–Português.

Principais campos:

* `id`: identificador da palavra.
* `modulo_id`: chave estrangeira relacionada à tabela `modulos`.
* `termo_kambeba`: palavra ou expressão em Kambeba.
* `traducao_portugues`: significado em português.
* `audio_url`: referência opcional ao arquivo de áudio.
* `ativo`: indica se a palavra está disponível para exibição.
* `criado_em`: data e hora de criação.

O relacionamento entre `palavras` e `modulos` permite associar cada palavra à sua categoria correspondente. Uma restrição de unicidade impede a duplicação do mesmo termo dentro de um mesmo módulo.

A tabela contém 43 palavras cadastradas, distribuídas entre os cinco módulos. Os termos e significados foram organizados a partir do arquivo de vocabulário utilizado pela equipe, indicado como revisado por uma professora Kambeba.

O campo `audio_url` permanece vazio enquanto os áudios não forem coletados e validados. No dicionário, a interface apresenta apenas o termo e a tradução em português. Nos módulos de aprendizagem, o áudio será disponibilizado quando houver um arquivo válido.

### 3.4. atividades

Armazena as atividades gerais da plataforma, independentes dos módulos de aprendizagem.

Principais campos:

* `id`: identificador da atividade.
* `titulo`: título da atividade.
* `descricao`: descrição da atividade.
* `nivel`: nível de dificuldade.
* `ativo`: indica se a atividade está disponível para exibição.
* `criado_em`: data e hora de criação.

Os níveis aceitos pelo banco são `facil`, `medio` e `avancado`, correspondentes a Fácil, Médio e Avançado na interface.

As atividades são gerais e não possuem vínculo direto com os módulos de aprendizagem.

A tabela possui três atividades ativas, correspondentes aos níveis Fácil (`facil`), Médio (`medio`) e Avançado (`avancado`). A interface carrega as atividades e suas questões a partir do Supabase e permite responder às cinco questões de cada nível.

### 3.5. questoes

Armazena as questões pertencentes às atividades.

Principais campos:

* `id`: identificador da questão.
* `atividade_id`: chave estrangeira relacionada à tabela `atividades`.
* `enunciado`: texto da questão.
* `alternativas`: alternativas armazenadas no formato JSONB.
* `ordem`: posição da questão dentro da atividade.
* `ativo`: indica se a questão está disponível para exibição.

As alternativas são identificadas pelas letras A, B, C e D. Uma restrição verifica a presença dessas identificações no objeto JSONB, enquanto outra impede a repetição da mesma ordem dentro de uma atividade.

Cada questão está associada a uma atividade existente. Foram cadastradas 15 questões iniciais, distribuídas em três atividades, com cinco questões por nível: Fácil, Médio e Avançado. As alternativas são armazenadas no próprio registro da questão, enquanto a alternativa correta permanece separada na tabela `private.gabaritos`.

As respostas corretas são armazenadas separadamente, na tabela `private.gabaritos`.

### 3.6. resultados

Armazena os resultados das tentativas realizadas pelos usuários nas atividades.

Principais campos:

* `id`: identificador do resultado.
* `usuario_id`: chave estrangeira relacionada à tabela `usuarios`.
* `atividade_id`: chave estrangeira relacionada à tabela `atividades`.
* `acertos`: quantidade de respostas corretas.
* `total_questoes`: quantidade total de questões consideradas na tentativa.
* `data_realizacao`: data e hora do registro.
* `tentativa_uuid`: identificador UUID único da tentativa, gerado automaticamente. É utilizado para reconhecer reenvios da mesma tentativa durante a sincronização e evitar registros duplicados.

A tabela possui restrições que impedem valores negativos de acertos, totais de questões menores ou iguais a zero e quantidades de acertos superiores ao total de questões.

A estrutura relaciona cada tentativa a um usuário e a uma atividade. O registro dos resultados é realizado pela função `public.corrigir_atividade()`, que grava a pontuação e o UUID da tentativa. O identificador é reutilizado em reenvios para evitar a criação de resultados duplicados.

### 3.7. private.gabaritos

Armazena as respostas corretas das questões no esquema privado `private`.

Principais campos:

* `questao_id`: chave primária e chave estrangeira relacionada à tabela `questoes`.
* `resposta_correta`: alternativa correta, identificada por A, B, C ou D.

A separação das respostas corretas em um esquema privado busca impedir o acesso direto ao gabarito pelos papéis públicos da aplicação. Foram configuradas permissões para negar o acesso direto dessa tabela aos papéis `anon` e `authenticated`.

A função `public.corrigir_atividade()` realiza a validação e o cálculo dos resultados no servidor. O front-end envia os identificadores das questões e as alternativas escolhidas; a função consulta os registros desta tabela privada sem conceder acesso direto ao gabarito.


### 3.8. palavras_visualizadas

Registra as palavras que cada usuário já visualizou nos módulos de aprendizagem.

Principais campos:

* `usuario_id`: identificador UUID do usuário, relacionado a `usuarios.id`.
* `palavra_id`: identificador da palavra, relacionado a `palavras.id`.
* `visualizada_em`: data e hora do registro, preenchida automaticamente com `now()`.

A chave primária composta por `usuario_id` e `palavra_id` impede registros duplicados da mesma palavra para o mesmo usuário. As duas chaves estrangeiras utilizam exclusão em cascata. Um índice em `palavra_id` auxilia consultas relacionadas às palavras.

A tabela possui RLS habilitado. As políticas permitem que usuários autenticados consultem e registrem somente as próprias visualizações, verificando `auth.uid() = usuario_id`. O front-end mantém registros pendentes no IndexedDB e os sincroniza com essa tabela quando existe uma sessão válida e conexão disponível.

Na tabela `resultados`, o acesso direto foi reduzido ao mínimo necessário: `anon` não possui privilégios e `authenticated` possui somente `SELECT`, limitado pela política RLS aos resultados do próprio usuário. A gravação é feita exclusivamente pela função `public.corrigir_atividade()`. Os privilégios diretos sobre a sequência `resultados_id_seq` também foram revogados para `anon` e `authenticated`; somente o papel de serviço mantém acesso à sequência.
## 4. Relacionamentos entre as tabelas

Os principais relacionamentos definidos são:

* Um módulo pode possuir várias palavras, e cada palavra está associada a um módulo.
* Cada questão está associada a uma atividade, que pode conter várias questões.
* Um usuário pode possuir vários resultados registrados.
* Uma atividade pode estar relacionada a vários resultados de tentativas diferentes.
* Cada perfil de usuário está associado à respectiva conta de autenticação do Supabase Auth.
* Cada registro de gabarito está relacionado a uma questão.
* Cada registro de palavra visualizada relaciona um usuário a uma palavra, sem permitir duplicidade para o mesmo par.

Esses relacionamentos utilizam chaves primárias e estrangeiras para estabelecer as associações entre registros e preservar a integridade referencial.

## 5. Autenticação e segurança

A autenticação é gerenciada pelo Supabase Auth, enquanto a tabela `usuarios` armazena informações complementares dos perfis.

Foi configurada uma função com um gatilho que cria automaticamente o perfil após o registro de uma nova conta. O funcionamento foi testado por meio de um cadastro realizado na interface da plataforma, seguido da verificação do perfil no banco de dados.

Também foi habilitada a segurança em nível de linha (*Row Level Security — RLS*) nas tabelas. Foram estabelecidas políticas iniciais para permitir a consulta dos conteúdos ativos e restringir o acesso aos perfis e resultados dos usuários conforme as permissões definidas.

As políticas de perfil permitem consultar e atualizar o próprio registro, além de inserir o perfil correspondente ao usuário autenticado. A tabela `palavras_visualizadas` também possui RLS, com políticas de consulta e inserção limitadas ao usuário identificado por `auth.uid()`. Para `resultados`, a consulta dos próprios registros é controlada por RLS. A gravação da pontuação ocorre por meio da função `public.corrigir_atividade()` com `SECURITY DEFINER`, após validação do usuário autenticado com `auth.uid()`; por isso, a interface não faz inserção direta na tabela.

A tabela `private.gabaritos` permanece sem acesso direto concedido aos papéis públicos da aplicação. A validação das respostas é realizada pela função `public.corrigir_atividade()`, criada com `SECURITY DEFINER`, `search_path` vazio e permissão de execução concedida somente ao papel `authenticated`. A função identifica o usuário por meio de `auth.uid()`, consulta os gabaritos no esquema privado, calcula os acertos e registra o resultado. O identificador `tentativa_uuid` permite reconhecer uma tentativa já processada e evitar gravações duplicadas. A função precisa permanecer executável por `authenticated`, pois é o mecanismo de correção utilizado pelo front-end; seu uso de `SECURITY DEFINER` é intencional e exige manutenção das validações internas e do `search_path` vazio.

As tabelas de catálogo (`modulos`, `palavras`, `atividades` e `questoes`) agora concedem somente `SELECT` aos papéis `anon` e `authenticated`, mantendo as políticas de leitura dos conteúdos ativos. A tabela `usuarios` não concede acesso a `anon`; usuários autenticados podem somente consultar e atualizar o próprio perfil. A criação do perfil continua a cargo do gatilho de Auth.

As credenciais e chaves secretas devem permanecer fora do código-fonte publicado no GitHub e não devem ser expostas no front-end.

## 6. Funcionamento offline e sincronização

A aplicação combina pré-carregamento global, IndexedDB e Service Worker para disponibilizar os conteúdos já obtidos em uma sessão online.

* **Pré-carregamento global:** durante a inicialização online, a aplicação consulta `public.modulos`, `public.palavras`, `public.atividades` e `public.questoes`. O conjunto é validado antes de ser armazenado: cinco módulos, 43 palavras, três atividades e 15 questões, com cinco questões por atividade e alternativas A–D.
* **IndexedDB:** o banco local `tanu-tyura-offline` (versão 3) possui os stores `modules`, `words`, `activities`, `questions`, `attempts` e `wordViews`. Os conteúdos públicos são compartilhados; tentativas e visualizações são associadas ao identificador do usuário. O pré-carregamento não armazena gabaritos.
* **Progresso dos módulos:** cada palavra exibida é registrada localmente para o usuário autenticado. As visualizações pendentes são enviadas por `upsert` para `public.palavras_visualizadas`, usando a chave composta `usuario_id,palavra_id`. O progresso do módulo é calculado a partir das palavras visualizadas; um módulo é considerado concluído quando todas as suas palavras cadastradas foram visualizadas.
* **Preservação do cache:** consultas com falha ou conjuntos incompletos não substituem o conteúdo local anteriormente válido. Atualizações de conteúdo não devem apagar tentativas pendentes.
* **Service Worker:** mantém o shell e os recursos estáticos permitidos em Cache Storage e oferece fallback para a navegação quando a rede não está disponível. Requisições ao Supabase, credenciais, respostas autenticadas e tentativas não são armazenadas no Cache Storage.
* **Tentativas pendentes:** ao finalizar uma atividade offline, a aplicação grava no IndexedDB o UUID, o usuário, a atividade e as cinco respostas no formato `{ questao_id, resposta }`.
* **Sincronização e correção:** quando a conexão retorna e há sessão autenticada válida, as tentativas pendentes são enviadas à função `public.corrigir_atividade()`. O mesmo UUID é reutilizado. Após confirmação válida do servidor, o resultado é salvo localmente e a tentativa é marcada como sincronizada.

Como a correção acontece no servidor, a pontuação definitiva só é exibida após a sincronização. O estudante precisa ter aberto a plataforma com internet ao menos uma vez para obter os arquivos e conteúdos. Login, cadastro, renovação de sessão expirada, sincronização e correção definitiva continuam dependendo de conexão. A reprodução de áudios hospedados externamente também depende de os arquivos estarem disponíveis localmente; a implementação atual não garante o armazenamento desses áudios.

## 7. Versionamento do banco de dados

A estrutura do banco foi extraída do projeto remoto com o Supabase CLI, gerando uma migração SQL versionada no repositório.

O arquivo `supabase/migrations/20261017001524_remote_schema.sql` registra a estrutura inicial do banco, incluindo tabelas, relacionamentos, funções, gatilhos e políticas de segurança identificados durante a extração. A migração `supabase/migrations/20261115010000_activity_correction_and_offline.sql` registra a inclusão do identificador `tentativa_uuid` e a criação da função `public.corrigir_atividade()`. A migração `supabase/migrations/20261130100006_track_palavras_visualizadas.sql` documenta a tabela `public.palavras_visualizadas`, seus relacionamentos, índice e políticas RLS.

O arquivo `supabase/seed.sql` contém os dados iniciais dos cinco módulos, das 43 palavras, das três atividades, das 15 questões e dos respectivos gabaritos. Os comandos de inserção foram organizados para evitar duplicação quando o arquivo for executado novamente.

A migração e o arquivo de dados iniciais foram enviados ao GitHub. O `seed.sql` foi versionado, mas não foi executado novamente no banco remoto após essa etapa.

## 8. Estado atual do desenvolvimento

Até o momento, foram realizadas as seguintes etapas:

* Criação das tabelas relacionais.
* Configuração das chaves primárias, chaves estrangeiras, restrições e índices.
* Habilitação do RLS e configuração de políticas iniciais.
* Configuração e teste do gatilho de criação automática de perfil.
* Cadastro dos cinco módulos de aprendizagem.
* Cadastro das 43 palavras iniciais.
* Cadastro de três atividades, 15 questões e 15 gabaritos.
* Integração dos módulos e do dicionário à interface do projeto.
* Ajuste da pesquisa do dicionário para encontrar correspondências no início do termo em Kambeba ou da tradução em português.
* Geração da migração SQL e versionamento da estrutura e dos dados iniciais no GitHub.

Na branch `feature/progresso-modulos`, a implementação atual integra as atividades ao Supabase e utiliza IndexedDB para o armazenamento local dos conteúdos públicos e das tentativas. O pré-carregamento global prepara os cinco módulos, as 43 palavras, as três atividades e as 15 questões sem exigir que o estudante abra individualmente cada seção. O Service Worker mantém o shell e os recursos permitidos em cache. A correção das atividades continua centralizada na função `public.corrigir_atividade()`, sem copiar os gabaritos para o navegador.

Foram relatados testes de compilação TypeScript e build, testes de persistência/migração do IndexedDB em Chromium, validação das quantidades de conteúdo e teste dos três níveis de atividade no preview. A mensagem de registro do Service Worker também foi observada no Console do preview do Figma Make. A validação ponta a ponta da versão exportada e sincronizada com o GitHub, incluindo reabertura após atualização completa offline e sincronização autenticada em condições reais, deve continuar antes da incorporação à branch principal.

Permanecem como etapas futuras a instalação como PWA, a estratégia de autorização local para acesso offline, a disponibilização dos áudios sem conexão e os testes finais de usabilidade e acessibilidade.

## 9. Considerações finais

A estrutura do banco de dados do Tanu-Tyura foi organizada para separar os dados de perfil, os conteúdos linguísticos, as atividades, as questões e os resultados. O uso de um banco relacional permite representar as associações entre essas entidades e estabelecer restrições de integridade.

O versionamento da estrutura e dos dados iniciais no GitHub contribui para a documentação e a manutenção do projeto, permitindo registrar alterações futuras e preparar a reprodução do banco em outro ambiente. A documentação deverá ser atualizada conforme as funcionalidades forem implementadas, testadas e validadas.


## 7. Revisão de segurança do banco remoto

Na revisão de 30 de novembro de 2026, os privilégios diretos foram reduzidos conforme o uso observado no front-end:

- `public.resultados`: `anon` não possui privilégios; `authenticated` possui somente `SELECT`, limitado pela política RLS aos resultados do próprio usuário. A gravação continua exclusivamente pela RPC `public.corrigir_atividade()`.
- As sequências `resultados_id_seq`, `modulos_id_seq`, `palavras_id_seq`, `atividades_id_seq` e `questoes_id_seq` não concedem privilégios a `anon` nem a `authenticated`.
- As tabelas de catálogo `modulos`, `palavras`, `atividades` e `questoes` concedem somente `SELECT` aos papéis `anon` e `authenticated`, mantendo as políticas de leitura dos conteúdos ativos.
- `public.usuarios` não concede acesso a `anon`. O papel `authenticated` possui somente `SELECT` e `UPDATE`, limitados ao próprio perfil pelas políticas RLS. A criação do perfil permanece no gatilho de Auth.

A função `public.corrigir_atividade()` continua executável por `authenticated` e `service_role`, não por `anon` nem por `PUBLIC`. O uso de `SECURITY DEFINER` é intencional porque a função precisa ler `private.gabaritos` e gravar em `resultados`. Ela valida a identidade com `auth.uid()`, valida os dados recebidos e mantém `search_path` vazio. Não revogar sua execução sem substituir e testar o fluxo de correção.

O Security Advisor ainda apresenta três achados que exigem interpretação:

- `private.gabaritos` tem RLS habilitado sem políticas. Isso é intencional enquanto o esquema permanecer privado e sem grants aos papéis públicos; a função de correção acessa os gabaritos no servidor.
- `corrigir_atividade()` é uma função `SECURITY DEFINER` executável por usuários autenticados. Essa execução é necessária ao fluxo de atividades e está protegida pelas validações internas descritas acima.
- A proteção contra senhas vazadas está desabilitada. A organização deste projeto está no plano Free; a documentação atual do Supabase informa que esse recurso está disponível nos planos Pro e superiores, portanto sua habilitação exige mudança de plano.

O histórico remoto de migrações contém a versão inicial `20261017001524` e as quatro migrações de privilégios `20261130013305`, `20261130013439`, `20261130013557` e `20261130013608`. As migrações antigas `20261115010000` e `20261130100006` ainda precisam de reconciliação controlada: o esquema correspondente já existe no banco, portanto não devem ser executadas novamente. Não realizar `db push` ou reset antes dessa reconciliação.
