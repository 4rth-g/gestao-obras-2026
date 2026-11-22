# Dependências entre Atividades

> **Estado atual — 20/11/2026:** a regressão completa passou na cópia conectada:
> 443 testes Jest, 125 testes nativos com PostgreSQL real e 35 cenários Playwright.
> Os relatos de incrementos e testes neste documento são históricos; referências a
> validações ainda pendentes descrevem o momento daquele incremento. As integrações
> com os módulos de origem e a homologação com carga concorrente continuam pendentes.

Implementadas somente na V2. A sexta migration,
`20261120040000_dependencias`, acrescenta as relações ao plano vigente.

## Comportamento e rastreabilidade

| Requisito | Implementação                                                                                                              |
| --------- | -------------------------------------------------------------------------------------------------------------------------- |
| RF-PEX-11 | Cadastro e edição entre Atividades da mesma Obra, quatro tipos e defasagem inteira assinada em dias úteis.                 |
| RF-PEX-12 | Autodependência rejeitada na entrada e por restrição SQL.                                                                  |
| RF-PEX-13 | Inclusão e edição validam o grafo completo e rejeitam ciclos diretos ou indiretos.                                         |
| RF-PEX-14 | Consulta apresenta predecessora, sucessora, data mínima, data atual e diferença em dias úteis de cada conflito.            |
| RF-PEX-15 | Link leva à Obra e à Atividade corretas para ajuste explícito das datas. A dependência nunca altera datas automaticamente. |
| RF-PEX-38 | Cadastro, edição e exclusão registram autor, instante e estado anterior/posterior na mesma transação.                      |
| RF-PEX-39 | Edição e exclusão exigem a versão exibida. O formulário preserva os valores em conflito e oferece recarga.                 |

A página `/dependencias` usa os vínculos e as permissões públicas de Obras.
Administrador e Gestor autorizado mantêm relações; os demais perfis com consulta
detalhada podem lê-las. Cliente não recebe o grafo detalhado. Obra encerrada
permite consulta, mas bloqueia manutenção.

Os endpoints estão em `/api/planejamento/obras/:codigo/dependencias`:
GET consulta, POST cadastra, PATCH `/:id` edita e DELETE `/:id` exclui com versão.
Uma exclusão remove somente a relação vigente e mantém seu histórico.

## Calendário e decisões provisórias

O calendário atual considera segunda a sexta, sem feriados. Os intervalos são
inclusivos; Término-Início com defasagem zero exige início no próximo dia útil.
Os outros tipos comparam seus extremos com a defasagem informada. Essa convenção
já está documentada na fundação do domínio e precisa permanecer uniforme na linha de base.

Conflitos de datas são persistidos e apresentados, para permitir ajustes explícitos.
A aprovação futura da linha de base deverá rejeitar conflitos ainda não resolvidos.
Uma defasagem que ultrapasse o calendário suportado é rejeitada na gravação; na
leitura de dados importados, o problema é apresentado sem ocultar os demais conflitos.

Atividades canceladas conservam suas relações e participam da detecção de ciclos,
mas não geram conflitos temporais. Relações paralelas são permitidas: a ERS não
estabelece unicidade por par ou tipo. Não foi criada uma restrição adicional.
A lista de Atividades bloqueadas por um ciclo pode conter descendentes dele;
não é apresentada como um percurso exato do ciclo.

## Integridade e concorrência

As chaves estrangeiras compostas garantem que os dois extremos pertençam à Obra.
O SQL restringe tipos, versão positiva e extremos distintos e protege Atividades
referenciadas contra exclusão física. Nenhuma migration já aplicada foi alterada.

A manutenção adquire o bloqueio exclusivo da Obra antes de ler o grafo. O controle
valida o candidato e grava relação e histórico na mesma transação. A transação
explicita READ COMMITTED para que a leitura após uma espera pelo bloqueio veja a
última gravação confirmada. Isso impede que duas inclusões opostas sejam aprovadas
com base em estados antigos. A consulta do grafo usa bloqueio compartilhado da Obra
para ler Atividades e relações consistentes com esse protocolo.

A prevenção de ciclos pertence ao controle e ao protocolo de bloqueio, não a um
trigger SQL. Importações ou escritas diretas no banco precisam respeitar essa
validação. O cenário concorrente com Prisma e PostgreSQL passou no ambiente local
do responsável em 20/11/2026.

## Validação

A suíte Jest inclui regras, autorização, rollback, concorrência otimista e
formulários. O teste SQL opcional de `testes/planejamento/banco.test.ts` agora aplica
as seis migrations e verifica extremos, Obra, tipo, versão, exclusão protegida e
rollback quando o histórico falha. Esse mesmo roteiro passou em PGlite por um
adaptador em processo; isso não comprova o bloqueio concorrente do PostgreSQL real.

Há quatro cenários Playwright em `testes/e2e/dependencias.spec.ts`:

1. Cadastro, conflito de datas, ajuste explícito, edição, exclusão, histórico e acessibilidade.
2. Autodependência e ciclos diretos, indiretos e por edição.
3. Formulário desatualizado com recarga antes de salvar.
4. Duas inclusões opostas simultâneas: somente uma deve persistir.

Verificações concluídas nesta entrega: 284 testes Jest aprovados; 124 testes
nativos aprovados e um teste PostgreSQL ignorado sem a variável de conexão; tipos,
lint, formatação, schema Prisma e compilação de API e interface aprovados. O build
da interface mantém o aviso de bundle acima de 500 kB.

Em 20/11/2026, o responsável aplicou a sexta migration no PostgreSQL local e
executou os quatro cenários: **4 aprovados em 15,8 segundos**, incluindo as duas
inclusões opostas simultâneas. Resultado informado pelo terminal do responsável.

Para repetir a validação:

```bash
pnpm db:deploy
pnpm exec playwright test testes/e2e/dependencias.spec.ts
```

O runner inicia sua própria API compilada e o Vite. Encerre servidores manuais
que estejam usando as mesmas portas antes da execução. Os cenários usam login,
Prisma e PostgreSQL reais e gravam dados de teste. Nenhuma biblioteca foi adicionada.
