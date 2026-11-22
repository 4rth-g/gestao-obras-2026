# Marcos — cadastro, manutenção e consulta

> **Estado atual — 20/11/2026:** a regressão completa passou na cópia conectada:
> 443 testes Jest, 125 testes nativos com PostgreSQL real e 35 cenários Playwright.
> Os relatos de incrementos e testes neste documento são históricos; referências a
> validações ainda pendentes descrevem o momento daquele incremento. As integrações
> com os módulos de origem e a homologação com carga concorrente continuam pendentes.

Este incremento da V2 atende o RF-PEX-16 e acrescenta histórico transacional
(RF-PEX-38) e conflito de edição (RF-PEX-39). As regras vêm da P1, seção 3.6,
tabelas 58, 60 e 63. A implantação oficial não foi alterada.

## Regras e escolhas

- Nome de 3 a 160 caracteres; data civil dentro das datas previstas da Obra; natureza Decisão, Entrega ou Controle; descrição opcional.
- Marco tem duração zero. Fins de semana são permitidos; não se exige um dia útil como em Atividades.
- Pode pertencer somente à Obra ou referenciar uma Etapa ou uma Atividade da mesma Obra, nunca ambas.
- O vínculo não exige que a data do Marco caiba no intervalo da Etapa/Atividade: a tabela 58 exige contenção na Obra. Nenhuma outra data é ajustada automaticamente.
- Identificador, versão inicial e estado vigente são gerados no servidor. Não foi inventado um código sequencial para Marco, pois a P1 não o define.
- A manutenção cabe ao Administrador ou Gestor com vínculo de Gestor da obra. Obras Concluídas/Canceladas bloqueiam cadastro, edição e cancelamento, mas continuam consultáveis.
- Cancelar preserva identidade, data, natureza, descrição e vínculos. Não há exclusão física. Repetir o cancelamento da versão atual não duplica histórico.
- Não se exige justificativa de cancelamento de Marco: essa exigência está expressa para Atividade, não para Marco.
- Como escolha conservadora deste incremento, Marco cancelado não é editado nem reativado. A P1 não detalha a reativação; essa escolha pode ser revista pelo grupo se necessário.

## Integridade dos vínculos

A migration cria FKs compostas por Obra/Etapa e Obra/Atividade e um CHECK que impede
os dois vínculos simultâneos. O banco protege também contra exclusão da entidade
referenciada por um Marco cancelado.

Para vínculo direto à Etapa, o repositório sincroniza `referencia_etapa` com origem
`Marco` e chave `marco:<id>`. A troca ou remoção do vínculo altera somente a referência
daquele Marco; referências de LinhaBase, Externa ou de outros Marcos são preservadas.
Essa sincronização e o histórico participam da mesma transação da gravação.

Cancelar não remove referência. Marco ligado à Atividade acompanha essa identidade;
a proteção da Etapa continua pela própria Atividade. Não se cria uma referência
redundante à antiga Etapa que ficaria incorreta se a Atividade fosse movida.
A manutenção de Etapas consulta agora também os Marcos diretamente, além do registro
de referências, de modo que não depende somente da existência do registro auxiliar.

A versão é obrigatória na edição e no cancelamento. Escrita condicional e bloqueio
da Obra impedem sobrescrever uma versão posterior. A interface preserva os campos
após conflito ou falha; a recarga da versão atual é explícita e pede confirmação
antes de descartar alterações digitadas.

## Cliente e demais papéis

O menu **Marcos**, rota `/marcos`, lista apenas Obras cujo contexto permita consultar
Marcos. Ele também permite que Cliente acesse a consulta prevista na tabela 60.

Cliente recebe nome, data, natureza, descrição, estado e metadados de identidade/
versão do Marco. Os identificadores de Etapa e Atividade são omitidos da resposta.
Ele não carrega os seletores de vínculos nem tem permissão para cadastro/edição/
cancelamento. Os endpoints da estrutura detalhada continuam protegidos.

Responsável técnico e Integrante da equipe consultam Marcos. O papel Responsável
financeiro, isoladamente, não libera essa consulta. O perfil global Gestor não
substitui o papel de Gestor da obra para manutenção. O backend confere essas regras;
a ausência de botões na tela é somente apresentação.

A estrutura principal de Planejamento também incorpora o componente de Marcos.
A página dedicada não implementa ainda os demais itens do resumo de Cliente
(progresso geral e quantidade de Atividades atrasadas).

## API e persistência

Sob `/api/planejamento`:

- `GET /marcos/obras`: Obras permitidas para essa consulta.
- `GET /obras/:codigo/marcos`: Marcos da Obra, com resumo para Cliente.
- `GET /obras/:codigo/apoios-marcos`: opções de Etapas/Atividades, somente para manutenção.
- `POST /obras/:codigo/marcos`: cadastro.
- `PATCH /obras/:codigo/marcos/:id`: edição completa dos campos mutáveis, com versão.
- `POST /obras/:codigo/marcos/:id/cancelamento`: cancelamento, com versão.

A migration `20261120030000_marcos` é a quinta. Acrescenta a tabela e os índices,
relações e restrições necessários. As migrations já aplicadas não foram alteradas.
Cada cadastro/alteração/cancelamento registra autor, instante e valores no histórico.
Falha no histórico reverte também o Marco, sua versão e as mudanças de referência.

## Verificação realizada

- 196 testes Jest aprovados, com 73 casos novos de regras, acesso e interface.
- 124 testes nativos aprovados; o teste de PostgreSQL real permaneceu ignorado nesta sessão por ausência de conexão.
- Schema Prisma validado e build da API/interface concluído.
- Ensaio SQL temporário em PGlite, já presente como dependência transitiva, sem acrescentar biblioteca ao projeto.
- As cinco migrations passaram nesse ensaio, com verificação de vínculos exclusivos/da mesma Obra, troca de referência liberando a Etapa anterior, preservação de LinhaBase/Externa, rollback de Marco/referência quando o histórico falha, versão antiga e cancelamento sem romper vínculos.
- O teste SQL opcional do projeto foi ampliado com a quinta migration e os FKs/versões de Marcos.

O ensaio embarcado valida as instruções e restrições SQL. Não substitui o teste do
repositório Prisma no PostgreSQL real, nem constitui prova de todas as intercalações
possíveis entre transações simultâneas. A aplicação da migration e os cenários de
interface abaixo continuam pendentes no terminal do responsável.

## Validar no terminal local

Com PostgreSQL, Keycloak e S3 em execução, dentro da V2:

```bash
pnpm db:deploy
pnpm exec playwright test testes/e2e/marcos.spec.ts
```

São três cenários com autenticação real:

1. Cadastro com data de fim de semana e vínculo à Etapa; rejeição da exclusão dessa Etapa; troca para Atividade liberando a Etapa anterior; cancelamento preservando os vínculos; conferência de autor, versão e histórico; recarga e axe-core.
2. Alteração posterior à abertura do formulário: rejeição da versão antiga, preservação dos campos e recarga explícita antes de salvar.
3. Login de `padrao.dev` com vínculo fictício de Cliente: consulta dos Marcos, ausência de manutenção, omissão dos IDs estruturais, recusa de acesso a Etapas/Atividades/apoios e a uma Obra sem vínculo; axe-core.

As fixtures usam banco e Keycloak locais e deixam registros fictícios para inspeção.
Os contadores das fixtures de Etapas/Atividades foram alinhados aos códigos inseridos,
para permitir novos cadastros pela API sem colisões artificiais de código. Não há
limpeza ou sobrescrita de dados anteriores.

Validação geral e teste SQL isolado:

```bash
pnpm check
pnpm build
PLANEJAMENTO_TEST_DATABASE_URL=postgres://obras:obras@localhost:5432/gestao_obras pnpm test:planejamento
pnpm test:e2e
```

## Primeira execução no ambiente real

A quinta migration foi aplicada. Os cenários de conflito e de consulta de Cliente
passaram. O cenário de manutenção falhou na primeira chamada direta à API com
ECONNREFUSED; essa execução não comprovou seu fluxo completo.

O runner anterior aguardava somente o Vite enquanto a API era recompilada em modo
watch. A configuração Playwright foi ajustada para compilar a API antes de iniciá-la,
executá-la sem watch e aguardar `/api/saude` e o frontend separadamente. Servidores
já abertos não são reutilizados, evitando testar processo antigo ou instável.
Feche `pnpm dev` antes de iniciar a suíte. A repetição do cenário ainda está pendente.

## Confirmação posterior no ambiente real

Após ajustar a inicialização do Playwright, os três cenários de Marcos passaram
no terminal do responsável: 3 aprovados, 28,4 segundos no total. A quinta migration
já havia sido aplicada com sucesso.

Essa execução confirmou manutenção e sincronização de vínculos, proteção após
cancelamento, histórico e autoria no banco, rejeição de formulário desatualizado,
recarga explícita e consulta de Cliente sem acesso à estrutura detalhada. Os
cenários incluem as verificações axe-core descritas acima. As pendências de
migration e desses três cenários, registradas nas seções anteriores, foram resolvidas.
Isso não equivale a uma nova execução conjunta de toda a suíte nem a um ensaio de carga.
