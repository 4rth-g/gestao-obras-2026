# Execução e progresso

> **Estado atual — 20/11/2026:** a regressão completa passou na cópia conectada:
> 443 testes Jest, 125 testes nativos com PostgreSQL real e 35 cenários Playwright.
> Os relatos de incrementos e testes neste documento são históricos; referências a
> validações ainda pendentes descrevem o momento daquele incremento. As integrações
> com os módulos de origem e a homologação com carga concorrente continuam pendentes.

Implementação somente na V2. A oitava migration,
`20261120060000_execucao_progresso`, acrescenta o registro imutável de atualizações.

## Requisitos implementados

| Requisito    | Comportamento                                                                                                                                                                             |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RF-PEX-09/10 | Média ponderada das Atividades não canceladas por Etapa; média das Etapas pelos seus próprios pesos para a Obra. Etapa sem Atividades válidas contribui com zero.                         |
| RF-PEX-23    | Gestor autorizado e Administrador atualizam; Responsável técnico ou Integrante com vínculo ativo atualiza apenas a própria Atividade. Perfil global Padrão é permitido nesse último caso. |
| RF-PEX-24    | Redução exige justificativa de 10 a 500 caracteres.                                                                                                                                       |
| RF-PEX-25    | Registro de progresso anterior/novo, data de referência, autor, instante e origem manual definida pelo servidor.                                                                          |
| RF-PEX-26    | Primeira passagem de zero para progresso positivo registra o início real pela data de referência. Atualizações posteriores preservam esse primeiro início.                                |
| RF-PEX-27    | Progresso 100 exige término real válido e igual ou posterior ao início real.                                                                                                              |
| RF-PEX-29    | Situação segue a precedência da tabela 59: Cancelada, Concluída, Atrasada, Em andamento e Não iniciada.                                                                                   |
| RF-PEX-30/31 | Cronograma em lista com datas planejadas/reais, progresso, situação e Marcos; filtros combináveis por Etapa, situação, responsável, prioridade e intervalo planejado.                     |
| RF-PEX-38/39 | Atualização de Atividade, registro e histórico atômicos, com versão otimista e recarga explícita de formulário desatualizado.                                                             |

A página `/execucao` permite consultar o cronograma e abrir uma Atividade para ver
as atualizações registradas ou informar uma nova medição, conforme a permissão.
O editor preserva os dados quando há erro, falha de rede ou conflito de versão.
A recarga avisa que os dados locais serão descartados. Gravação em andamento
bloqueia a abertura de outro editor. Formulários de estrutura também ficam
obsoletos quando a medição incrementa a versão da Atividade, e vice-versa.

O Cliente recebe apenas progresso geral, quantidade de Atividades atrasadas e
Marcos resumidos. A resposta não contém plano detalhado, responsáveis,
identificadores de vínculos dos Marcos, progresso por Etapa nem atualizações.
Atividade cancelada e Obra encerrada permitem consulta autorizada, mas bloqueiam
novas medições. A validação dessas permissões acontece no servidor em cada chamada.

Endpoints em `/api/planejamento/obras/:codigo`:

- GET `/execucao`: cronograma completo ou resumo de Cliente, conforme vínculo.
- GET `/atividades/:id/progresso`: estado vigente e atualizações da Atividade, com permissão de manutenção informada pelo servidor.
- POST `/atividades/:id/progresso`: versão, novo progresso, data de referência e, quando aplicáveis, término real e justificativa.

## Regras e decisões de armazenamento

O percentual aceita até duas casas decimais, respeitando o NUMERIC(5,2) existente
na Atividade; não arredonda silenciosamente uma medição com precisão maior.
Campos de autoria, origem, chave externa, progresso anterior e instante não são
aceitos do cliente. A data de referência pode ser retroativa: a ERS não estabelece
limite de passado/futuro ou monotonicidade. Isso não reescreve o primeiro início real.

Redução de uma Atividade concluída remove seu término real do estado vigente e
preserva o término anterior no registro imutável. Retorno a zero preserva um início
real já registrado. Medição sem mudança de percentual também é registrada, pois
pode documentar uma nova data de referência. Histórico de dados antigos não é
inventado: uma Atividade existente pode ter progresso sem registros anteriores
nesta nova tabela.

As leituras e escritas usam o bloqueio por Obra já existente, na mesma transação
Prisma READ COMMITTED. A gravação condicional pela versão evita sobrescrita e
uma segunda medição sobre o mesmo formulário. Triggers rejeitam UPDATE, DELETE e
TRUNCATE nos registros. Chaves estrangeiras protegem pertencimento à Obra e
Atividade; restrições verificam percentual, redução, datas e origem.

Os totais são derivados do plano vigente, calculados no servidor dentro da
transação e enviados no sucesso. Não são caches persistidos em Obra ou Etapa.
Cada consulta recalcula os mesmos valores, incorporando também cancelamentos,
mudanças de peso e alterações da estrutura sem precisar sincronizar cópias dos
indicadores. A interface arredonda somente a apresentação para duas casas.
Filtros afetam a lista, mantendo os indicadores da Obra inteira. O intervalo usa
sobreposição inclusiva das datas planejadas. A data atual usada para situação é
fornecida pelo servidor no fuso `America/Fortaleza`, e exibida na tela.

## Integrações e limites pendentes

O consumidor interno do RF-PEX-28 foi implementado no incremento seguinte; veja
`integracao-planejamento.md`. A conexão ao produtor real de Controle continua
pendente, porque esse módulo ainda não foi implementado nesta cópia. A tabela reserva origem e chave externa única, mas não
existe endpoint público que permita fingir essa origem. O fluxo implementado
nesta entrega grava somente **Planejamento e Execução**.

Disponibilidade de recursos e impedimentos continuam pendentes dos módulos de
origem. A tela indica que a consulta não está disponível; não apresenta ausência
de impedimentos como se houvesse consultado as fontes. Também permanecem os
ensaios de carga/homologação do cronograma previstos nos requisitos não funcionais.

## Verificação

Passaram 362 testes Jest: 38 novos casos de controle e seis de interface, além da
regressão anterior. Também passaram 124 testes nativos, tipos, lint, formatação,
validação Prisma e compilação de API/interface. O teste PostgreSQL opcional ficou
ignorado sem variável de conexão; o build mantém o aviso já existente de bundle
acima de 500 kB. O roteiro SQL opcional agora inclui as oito migrations e
verifica imutabilidade, vínculo da Atividade à Obra, unicidade da versão, redução,
término, origem e rollback de Atividade/registro em falha de histórico. O roteiro
passou em PGlite; isso não substitui Prisma e PostgreSQL concorrentes reais.

Em 20/11/2026, o responsável aplicou a oitava migration no PostgreSQL local e
executou `testes/e2e/execucao.spec.ts`: **4 cenários aprovados em 17,7 segundos**,
conforme o resultado informado pelo terminal. Foram validados:

1. Primeiro início, conclusão, redução justificada, histórico, totais, filtros e acessibilidade.
2. Responsável com perfil Padrão, tentativa em outra Atividade, origem forjada, revogação e resumo de Cliente sem detalhes.
3. Formulário desatualizado, preservação dos dados e recarga antes de nova medição.
4. Duas medições simultâneas com a mesma versão persistem somente uma atualização.

Para repetir a validação:

```bash
pnpm db:deploy
pnpm exec playwright test testes/e2e/execucao.spec.ts
```

Encerre servidores manuais nas mesmas portas antes de executar o runner. Nenhuma
biblioteca foi adicionada e nenhuma migration já aplicada foi modificada.

O cronograma ganhou a representação em barras prevista em T-PEX-4, mantendo a
lista e os filtros. Consulte `cronograma-barras.md` para interpretação, limites
e os cinco cenários funcionais/de desempenho aprovados no ambiente local.
