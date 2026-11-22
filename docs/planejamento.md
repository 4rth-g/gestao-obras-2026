# Planejamento e Execução — implementação na V2

> **Estado atual — 20/11/2026:** a regressão completa passou na cópia conectada:
> 443 testes Jest, 125 testes nativos com PostgreSQL real e 35 cenários Playwright.
> Os relatos de incrementos e testes neste documento são históricos; referências a
> validações ainda pendentes descrevem o momento daquele incremento. As integrações
> com os módulos de origem e a homologação com carga concorrente continuam pendentes.

A V2 preserva as regras puras da P1, seção 3.6 e Apêndice A.3, e acrescenta o
cadastro e a consulta de Etapas com NestJS, Prisma, PostgreSQL e login Keycloak.
Esse cadastro é um recorte do UC-PEX-01 (Manter plano de execução).

O cadastro e a consulta de Atividades foram acrescentados; veja `atividades.md`.
Etapas, Atividades, Marcos, Dependências, linhas de base e progresso já possuem
persistência e interface; as validações estão registradas nos documentos de cada
incremento. O lado consumidor das integrações está em `integracao-planejamento.md`.
A visão geral e os comandos atuais estão no README do projeto.

## Como ler o código

Leia na ordem abaixo. Cada arquivo concentra uma responsabilidade.

| Arquivo em `src/planejamento/entity/` | Responsabilidade                                          | Referência                  |
| ------------------------------------- | --------------------------------------------------------- | --------------------------- |
| `tipos.ts`                            | Vocabulário, campos e resultados                          | Tabelas 56, 58, 59 e 63     |
| `calendario.ts`                       | Datas civis e dias úteis sem conversão para horário local | Calendário da instalação    |
| `dependencias.ts`                     | Grafo, ciclos e restrições temporais dos quatro tipos     | RF-PEX-11 a 15              |
| `progresso.ts`                        | Média ponderada, situação e atualização de progresso      | RF-PEX-09, 10 e 23 a 29; 37 |
| `validar-plano.ts`                    | Validação de campos, referências, datas e dependências    | RF-PEX-08, 12, 13, 17 e 18  |
| `linha-base.ts`                       | Cópia imutável e comparação de planejamento               | RF-PEX-17 a 22              |
| `estrutura-plano.ts`                  | Cancelamento de atividade e proteção de exclusão de etapa | RF-PEX-04 e 07              |

As referências indicam as regras tratadas, não casos de uso completamente entregues.
Por exemplo, `criarLinhaBase` valida e produz uma cópia; os controles e repositórios
de linhas de base acrescentam autorização, sequência, persistência e histórico.

## Exemplo: progresso da atividade até o progresso da obra

Uma etapa possui duas atividades de pesos 1 e 3. A primeira está 100% concluída e a
segunda está em 0%. O progresso da etapa é `(100 × 1 + 0 × 3) / (1 + 3) = 25%`.
Atividades canceladas são retiradas tanto do numerador quanto do denominador.

Se essa etapa tem peso 1 e outra etapa em 0% tem peso 3, o progresso geral da obra
é `(25 × 1 + 0 × 3) / (1 + 3) = 6,25%`. O peso da etapa é independente do peso das
atividades. A média é calculada sem arredondamentos intermediários; a tela poderá
formatar o resultado para exibição.

`atualizarProgresso` recebe a atividade atual e um comando, confere as regras e
devolve uma nova atividade e um registro de atualização. A atividade recebida não é
alterada. A camada control grava o novo estado e o registro histórico na mesma transação;
uma falha desfaz ambos.

## Decisões provisórias, visíveis para revisão do grupo

| Questão não totalmente especificada na P1     | Comportamento desta etapa                                                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Etapa sem atividades não canceladas           | Progresso zero; seu peso continua participando da média da obra                                                                       |
| Plano sem atividade não cancelada             | Não permite criar linha de base                                                                                                       |
| Redução de 100% para menos de 100%            | Retira o término real do estado vigente e o conserva no registro de atualização                                                       |
| Primeiro progresso positivo                   | Usa a data de referência informada como início real                                                                                   |
| Retorno do progresso a zero                   | Mantém o primeiro início real                                                                                                         |
| Nomes únicos de etapas                        | Compara sem espaços nas extremidades, acentos e diferença de maiúsculas/minúsculas                                                    |
| Datas planejadas                              | São inclusivas; intervalo só de sábado e domingo não constitui um dia útil de atividade                                               |
| Dependência Término-Início com defasagem zero | Sucessora começa no próximo dia útil após o término da predecessora                                                                   |
| Outros tipos de dependência                   | II compara inícios, TT compara términos, IT compara término da sucessora com início da predecessora; aplica a defasagem em dias úteis |
| Dependência de atividade cancelada            | Conserva a referência e participa da detecção de ciclos; não gera conflito temporal                                                   |
| Marco vinculado a etapa                       | Impede excluir a etapa enquanto o vínculo existir, para evitar referência órfã                                                        |

Defasagens negativas permitem antecipação. Nenhuma função ajusta datas
automaticamente. Caminho crítico e nivelamento de recursos continuam fora do escopo.

O calendário não considera feriados: até 1º de janeiro é útil quando cai de segunda
a sexta, conforme o calendário único especificado. Os instantes de histórico exigem
hora e fuso explícitos; datas civis usam somente `AAAA-MM-DD`.

## Cadastro de etapas na V2

1. `entity/esquema-etapa.ts`: o mesmo schema valida formulário e requisição desconhecida.
2. `control/cadastrar-etapa.ts`: valida permissão, situação da Obra, datas e nome único.
3. `control/repositorio-etapas.ts`: contrato de transação, sequência, gravação e histórico.
4. `infra/repositorio-etapas-prisma.ts`: implementação via Prisma, sem acesso às tabelas de Obras.
5. `boundary/http/etapas.controller.ts`: rotas NestJS protegidas pelo guard global do Keycloak.
6. `boundary/web/PaginaPlanejamento.tsx` e `FormularioEtapa.tsx`: seleção de Obra, lista e cadastro.

`Obras` oferece sua fonte oficial em `obras/api.ts`. A implementação fica em
`obras/infra/consulta-planejamento-prisma.ts`. As leituras de situação, datas e
vínculos usam a mesma transação da gravação. `PrismaService` mantém essa conexão
com `AsyncLocalStorage`; não há transação ou conexão Prisma nas regras de negócio.
A montagem de Obras publica apenas o token dessa consulta como provider global do
NestJS, permitindo a injeção em Planejamento sem importar classes internas de Obras.

A API exige Administrador ou perfil Gestor junto com vínculo ativo de Gestor da
obra para cadastrar. Responsável técnico e Integrante da equipe podem consultar.
Cliente não recebe a estrutura detalhada. Obras Concluídas ou Canceladas permitem
consulta, mas bloqueiam o cadastro. O servidor calcula código, UUID, autor e instante.

Não existe tabela paralela de perfis nem login demonstrativo: identidade e perfis
vêm do token validado pelo guard. Os vínculos de Obra ficam em `vinculo_obra`.
O cadastro e a revogação desses vínculos ainda precisam ser fornecidos por Obras;
Planejamento não concede vínculos nem confunde perfil Gestor com papel na Obra.
Para testar o primeiro fluxo sem vínculo, use `admin.dev` no Keycloak local.

O preparo dos dados fictícios anteriores foi adaptado para buscar as identidades
reais de `gestor.dev` e `padrao.dev` no Keycloak local. Após migrations e infraestrutura:

```bash
PREPARAR_PLANEJAMENTO_LOCAL=sim pnpm demo:preparar
```

O script aceita somente URLs locais, recusa produção e não imprime tokens.
Prepara duas obras fictícias (aberta e concluída), com Gestor da obra e Responsável
técnico. Registros existentes com dados diferentes causam rollback; não são
sobrescritos. `padrao.dev` recebe apenas o papel por obra, mantendo seu perfil global
Padrão. Esse comando é exclusivo de testes e não substitui o cadastro de vínculos.

A migration inclui relações com Obra, unicidade por Obra, sequência atômica,
validações de banco e proteção do histórico contra UPDATE, DELETE e TRUNCATE.
O cadastro bloqueia a linha da Obra e os vínculos consultados até o commit.
Uma falha na etapa ou no histórico reverte também o incremento da sequência.
A migration foi escrita manualmente e ainda precisa ser aplicada e validada no
PostgreSQL do projeto; não foi gerada por `prisma migrate dev` nesta sessão.

### Rodar e testar

Após instalar as dependências e configurar o ambiente conforme o README:

```bash
pnpm db:deploy
pnpm dev
```

Acesse `/planejamento` após entrar pelo Keycloak. As rotas são:

- `GET /api/planejamento/obras`
- `GET /api/planejamento/obras/:codigo/etapas`
- `POST /api/planejamento/obras/:codigo/etapas`

```bash
pnpm test:planejamento  # regressão de domínio e control com node:test
pnpm test              # Jest: testes existentes, controller e formulário
pnpm check             # inclui ambas as suítes
pnpm test:e2e          # Playwright com Keycloak real e axe-core
```

Os testes nativos foram preservados para comparação com a versão anterior, sem
adicionar biblioteca. A suíte inclui as regras puras, autorização, validação de
entrada e falha de histórico com repositório em memória. Esse repositório testa
o contrato, mas não comprova o comportamento transacional do PostgreSQL real.

Há um teste SQL opcional, isolado em um schema criado dentro de uma transação:

```bash
PLANEJAMENTO_TEST_DATABASE_URL=postgres://obras:obras@localhost:5432/gestao_obras pnpm test:planejamento
```

Sem essa variável, o teste SQL aparece como ignorado. Ele aplica as dez migrations,
confere nome único, proteção do histórico e rollback, e desfaz a sessão completa ao
terminar. Não substitui testes concorrentes do repositório Prisma. O teste Playwright
cadastra uma obra e uma etapa com `admin.dev`, recarrega a página para conferir a
persistência e executa axe-core. Ele grava dados de teste no banco local.

### Histórico: próximos incrementos identificados naquela etapa

1. Revisar a regressão conjunta dos incrementos já validados.
2. Integrar a consulta de impedimentos ao fluxo de linhas de base (veja `linhas-base.md`).
3. Validar execução/progresso no banco real e conectar os eventos dos outros módulos.
4. Impedimentos e indicadores exigidos pela ERS.
5. Concorrência de edição e deduplicação de eventos conforme protocolo acordado.
6. Integração de cadastro/revogação dos vínculos com o responsável por Obras.
7. Execução do check completo, Jest, banco real, acessibilidade e ensaios concorrentes.

O protocolo de recebimento foi definido seguindo a P2: reenvio idêntico devolve o
resultado anterior; conteúdo alterado exige nova chave. A ligação dos produtores e
o tratamento de resolução/retração de impedimentos continuam pendentes; consulte
`integracao-planejamento.md`.

A edição de Etapas/Atividades, exclusão protegida de Etapas e cancelamento de
Atividades foram implementados na V2. A validação e os contratos de referências
estão detalhados em `manutencao.md`.

Cadastro, edição, cancelamento e consulta de Marcos, com acesso de Cliente ao resumo,
foram acrescentados na V2. Consulte `marcos.md` para regras, limites e validação.

Dependências persistidas e sua interface foram acrescentadas à V2. Consulte
`dependencias.md` para regras, decisões e os quatro cenários aprovados no ambiente local.

Linhas de base persistidas, imutabilidade SQL e comparação foram acrescentadas
na V2. A sétima migration foi aplicada e os quatro cenários ponta a ponta passaram
no ambiente local do responsável. Consulte `linhas-base.md`.

Execução e progresso persistidos, cronograma com filtros e indicadores ponderados
foram acrescentados na V2. A oitava migration foi aplicada e os quatro cenários
ponta a ponta passaram no ambiente local do responsável; consulte `execucao.md`.

Contratos públicos, recebimento síncrono de Controle e consulta de impedimentos
foram implementados no lado Planejamento. A nona migration foi aplicada e os
quatro cenários passaram no ambiente local do responsável. Fornecedores e produtores reais permanecem
pendentes nos módulos de origem; veja `integracao-planejamento.md`.

A consulta do histórico geral foi acrescentada na V2, com acesso distinto do
histórico de progresso, paginação e valores anteriores/novos. Veja `historico.md`
para a décima migration aplicada e os quatro cenários aprovados localmente.
