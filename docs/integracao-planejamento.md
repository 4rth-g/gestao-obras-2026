> Atualização CTL-01 (26/11/2026): há produtor real de ocorrências na V2.
> Repasse com impacto em prazo suporta Obra inteira, Etapa ou Atividade; não
> inventa uma Atividade para representar o alvo. A origem agenda entregas
> persistidas e reenvia após falha, conforme E1 da ERS. Cada tentativa continua
> usando a porta interna transacional e idempotente de Planejamento. Os trechos
> abaixo sobre ausência de produtor e ausência de fila descrevem a entrega de
> 20/11 e o andamento síncrono. Consulte [ocorrencias.md](ocorrencias.md) para o
> estado atual e as verificações ainda pendentes em PostgreSQL real.

# Integração e impedimentos de Planejamento

> **Registro histórico — 20/11/2026:** a regressão completa passou na cópia conectada:
> 443 testes Jest, 125 testes nativos com PostgreSQL real e 35 cenários Playwright.
> Os relatos de incrementos e testes neste documento são históricos; referências a
> validações ainda pendentes descrevem o momento daquele incremento. As integrações
> com os módulos de origem e a homologação com carga concorrente continuam pendentes.

## Atualização — 26/11/2026

O produtor real de andamento UC-CTL-05 está conectado na V2: grava
`AndamentoControle` e chama a porta de Planejamento na mesma transação.
Os três E2E de Controle passaram com PostgreSQL e Keycloak locais. Os produtores
de ocorrência e medição reprovada e as demais integrações continuam pendentes.
As referências abaixo a produtor inexistente descrevem os ensaios de 20/11.
O alcance atualizado dos testes e as limitações estão em
[controle-andamento.md](controle-andamento.md). Commits e PR deste incremento
ficam para depois.

Implementação somente na V2. A nona migration,
`20261120070000_integracao_planejamento`, acrescenta registros imutáveis de
recebimento e impedimentos de Controle.

## Conexão de Pessoas — incremento UC-PES-02

A fonte real de Pessoas foi conectada na V2 e substitui a indicação de módulo
desconectado para essa origem. Ela consulta o cadastro e a agenda oficiais; não
produz falta de recursos para uma Atividade sem alocações. Materiais e Ferramentas
continuam pendentes. A validação autenticada passou no PostgreSQL/Keycloak local: oito cenários
de alocação e integração aprovados em 38,7 s, em 26/11/2026.
Veja [alocacoes-pessoas.md](alocacoes-pessoas.md) para o alcance e as limitações.

## Decisão sobre P1 e P2

Em 20/11/2026, o responsável escolheu seguir a P2 para esta integração: repasse
interno síncrono na transação da origem e resultado único por chave. Reenvio do
mesmo conteúdo normalizado e mesmo autor devolve o resultado anterior. Conteúdo
diferente com a mesma chave é rejeitado; uma nova medição corretiva usa nova chave
e a versão atual da Atividade. Isso difere da substituição implícita prevista na
P1, seção 3.1.1. A decisão deve acompanhar o contrato entregue ao responsável por
Controle, sem esconder a divergência documental.

Não existe fila, publicação HTTP ou reprocessamento assíncrono nesta entrega.
Nova chave não significa cancelar automaticamente um impedimento anterior. A
resolução/retração de impedimentos e repasses posteriores de ocorrências antigas
precisam ser acordados com Controle antes de acrescentar novos tipos de evento.

## Estado real dos módulos

Nesta cópia, `controle/api.ts`, `pessoas/api.ts`, `materiais/api.ts` e
`ferramentas/api.ts` ainda não expõem implementação. Não foram modificados nem
substituídos por fornecedores fictícios. A entrega implementa o lado consumidor
em Planejamento e os contratos públicos necessários para conectar os produtores.

| Requisito | Entregue nesta etapa                                                                                                | Dependência restante                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| RF-PEX-28 | Receber andamento pela porta interna, reaproveitando validação de progresso, autorização, datas, versão e histórico | Controle gravar seu fato e chamar a porta                   |
| RF-PEX-32 | Porta de consulta paralela de recursos, validação de resposta, timeout e sinal de cancelamento                      | Pessoas, Materiais e Ferramentas fornecerem consultas reais |
| RF-PEX-33 | Exibir recurso, período e origem de cada resposta válida, além dos eventos persistidos                              | Disponibilidade real depende das fontes                     |
| RF-PEX-34 | Fluxo somente de leitura; não existe operação para reservar, confirmar, alterar ou cancelar recursos                | Preservar essa separação ao ligar as fontes                 |
| RF-PEX-35 | Consulta pública de plano vigente e cópia aprovada da Obra, com autorização                                         | Consumidores adotarem a porta conforme suas permissões      |
| RF-PEX-36 | Ocorrência com impacto em prazo e medição reprovada viram impedimentos sem alterar datas nem progresso              | Controle produzir eventos reais                             |
| RF-PEX-37 | Consulta pública restrita a progresso geral e quantidade de Atividades atrasadas                                    | Obras conectar a consulta ao panorama                       |

## Contratos públicos

Outros módulos importam somente `src/planejamento/api.ts`:

- `RECEBIMENTO_CONTROLE_PLANEJAMENTO` / `RecebimentoControlePlanejamento`.
- `CONSULTA_PLANEJAMENTO` / `ConsultaPlanejamento`.
- `FONTES_DISPONIBILIDADE_PLANEJAMENTO`, `FonteDisponibilidade` e tipos de pedido/resposta.

A porta de recebimento não é um controller HTTP. Identidade autenticada é passada
pelo caso de uso da origem; não é um campo do evento. Planejamento confere vínculo,
acesso, situação da Obra, Atividade da mesma Obra e autorização para o andamento.
Controle continua responsável por autorizar e validar a ocorrência ou decisão da
medição na fonte. O destino não aprova nem reprova medições.

### Transação conjunta

O produtor deve abrir sua unidade de trabalho com o PrismaService compartilhado,
adquirir o bloqueio da Obra antes de gravar o fato e aguardar o recebimento:

```ts
return repositorioOrigem.transacionar(async () => {
  await planejamento.preparar(usuarioAutenticado, codigoObra);
  const fato = await repositorioOrigem.gravar(comando);
  await planejamento.receber(usuarioAutenticado, eventoDoFato);
  return fato;
});
```

`preparar` verifica acesso e adquire o bloqueio da Obra. `receber` repete as
verificações relevantes. Ambas exigem transação ativa; isso evita um commit
isolado do destino. O bloqueio vem antes das escritas da origem para manter a
ordem de aquisição, inclusive nas referências por chave estrangeira.

Falha técnica ou recusa do evento rejeita a Promise. A origem não deve capturá-la
para confirmar a transação: precisa permitir o rollback conjunto. O recebimento
reaproveita o contexto AsyncLocalStorage do PrismaService. Não captura falhas de
persistência para convertê-las em sucesso ou resultado ignorável.

### Envelope e chave

`EventoControle` admite três tipos:

- `AndamentoRegistrado`: Obra, UUID da Atividade, chave e comando `progresso` com versão observada, novo percentual, data de referência e campos condicionais de conclusão/redução.
- `OcorrenciaPrazo`: Obra, UUID da Atividade, chave, descrição e período civil explícito (`inicio` e `termino`). A origem valida que há impacto positivo em prazo.
- `MedicaoReprovada`: mesmos campos de impedimento; a origem valida a decisão da medição.

A origem fornece o período explicitamente; Planejamento não deduz datas a partir
de um texto ou estimativa. Os UUIDs são os identificadores públicos do plano, não
os códigos sequenciais isolados. A chave tem até 160 caracteres e deve identificar
um fato globalmente dentro de seu tipo. Se o código da origem for sequencial por
Obra, a origem precisa compor uma chave inequívoca com a Obra ou usar UUID estável.

A chave do registro de recebimento é `(tipo, chaveOrigem)`. A impressão SHA-256
inclui envelope normalizado e identificador do autor. Ordem dos campos JSON e
espaços removidos pelo schema não tornam uma repetição em evento novo. A chave de
andamento também é conservada na atualização com origem Controle Operacional.

A consulta do recibo precede nova aplicação. Um reenvio autorizado depois de uma
medição posterior ou do encerramento devolve a confirmação antiga sem reverter o
estado vigente. Novo evento em Obra encerrada ou Atividade cancelada é rejeitado.
Falha não consome a chave. Unicidade SQL e bloqueio da Obra protegem contra
reenvios simultâneos. Colisão global de chave entre Obras diferentes é recusada;
se ocorrer em corrida, a restrição SQL aborta a transação perdedora.

Registros, impedimentos e histórico são imutáveis. Não existe comando local para
editar o fato recebido, removê-lo ou convertê-lo em alocação/reserva.

### Consultas públicas de plano e panorama

`consultarPlano(usuario, obra)` devolve o plano vigente. Com `linhaId`, devolve a
cópia aprovada daquela Obra. Exige acesso detalhado de Planejamento; Cliente não
recebe a estrutura por uma chamada interna. Também não é um atalho que concede
esse acesso ao papel financeiro: consultas reduzidas para outros papéis devem ser
acordadas com os consumidores quando eles forem implementados.

`consultarIndicadores(usuario, obra)` devolve somente progresso geral e quantidade
de Atividades atrasadas, inclusive para Cliente autorizado. Não inclui o plano
mesmo quando o solicitante poderia consultá-lo. Obras deve aplicar seu limite
conjunto de panorama ao conectar essa consulta.

## Disponibilidade e interface

Cada fonte implementa apenas `consultar(pedido, sinal)`. O pedido contém a Obra e
os identificadores/datas planejadas das Atividades; uma cópia é passada a cada
fonte. A implementação oficial deve devolver `Consultada` e seus impedimentos,
sem escrever alocações ou reservas. Cada item identifica Atividade, recurso,
período, tipo, descrição e chave de origem. A combinação de chave, Atividade e
recurso é única na resposta; o mesmo fato pode afetar Atividades diferentes.

Uma composição global futura registra um único array no token de fontes,
combinando os serviços públicos dos três módulos. Cada módulo mantém a consulta
a seus próprios dados. Planejamento não acessa tabelas nem repositórios alheios.

As consultas são paralelas, depois de concluir a leitura transacional do plano,
sem manter bloqueio de Obra enquanto espera fornecedores. Limite atual: 2 segundos
por fonte, em paralelo; não é uma afirmação de homologação do requisito de carga.
Timeout aciona AbortSignal, mas a fonte precisa cooperar com o cancelamento.
Resposta inválida, vínculos fora da consulta, itens duplicados ou falha de uma
fonte a tornam indisponível, preservando os outros resultados e eventos recebidos.
Ausência de configuração também é indisponibilidade, nunca prova de ausência de
impedimentos. Uma resposta válida e vazia é mostrada distintamente.

GET `/api/planejamento/obras/:codigo/impedimentos` exige acesso detalhado. A tela de
Execução e a preparação de linhas de base mostram fontes, períodos e eventos.
Cliente não recebe esse painel nem a resposta detalhada. Os impedimentos são
consultivos: não mudam datas/progresso e não bloqueiam uma linha de base cujo
plano passe pela validação obrigatória.

## Validação e execução pendente

Passaram 391 testes Jest e 124 testes nativos. Tipos, lint, formatação, schema
Prisma e compilação de API/interface também passaram; o build mantém o aviso de
bundle acima de 500 kB já observado. O teste SQL opcional fica ignorado quando
a variável de conexão não é definida.

Os testes de controle cobrem repetição, chave alterada, permissões, versão,
redução/conclusão, falha de recibo, leitura pública, consulta paralela, timeout,
respostas inválidas e falha parcial. A interface distingue fonte indisponível de
consulta vazia. O roteiro SQL com nove migrations passou em PGlite, incluindo
imutabilidade, unicidade, FKs e rollback em falha de recibo. A montagem dos módulos
reais com Prisma e a rejeição de chamada fora de transação foram conferidas sem
acessar banco. Isso não comprova a execução do produtor real, que ainda não existe.

Em 20/11/2026, o responsável aplicou a nona migration no PostgreSQL local e
executou `testes/e2e/integracao.spec.ts`: **4 cenários aprovados em 22,8 segundos**,
conforme resultado informado pelo terminal. Foram validados:

1. Recebimento, repetição após medição posterior, chave reutilizada, eventos visíveis, fontes desconectadas e linha de base com impedimentos.
2. Falha posterior da origem desfaz escrita representativa da origem, progresso, histórico e recibo; chamada sem transação é rejeitada.
3. Reenvios simultâneos gravam um efeito e devolvem a mesma confirmação.
4. Consulta pública de plano/base e resumo de Cliente sem estrutura nem impedimentos detalhados.

O auxiliar `apoio-integracao.mjs` é exclusivo de testes: monta os módulos reais de
Obras e Planejamento com Prisma e chama a porta interna na unidade de trabalho.
Ele não cria endpoint de publicação nem simula um Controle pronto. A escrita de
origem usada no ensaio de rollback é uma alteração na Obra fictícia de teste,
inteiramente desfeita. S3 não participa desse contexto de teste da porta; o runner
HTTP normal continua usando a aplicação completa.

Para repetir a validação desses quatro cenários no PostgreSQL local:

```bash
pnpm db:deploy
pnpm exec playwright test testes/e2e/integracao.spec.ts
```

Encerre servidores manuais nas mesmas portas. Os cenários usam banco e login reais,
e gravam somente massas de teste. Nenhuma biblioteca foi adicionada e nenhuma
migration já aplicada foi modificada. O fechamento real dos RF-PEX-28/32/35/37
continua dependendo da adoção desses contratos pelos responsáveis dos módulos.
