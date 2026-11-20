# Cronograma em barras — T-PEX-4

> **Estado atual — 20/11/2026:** a regressão completa passou na cópia conectada:
> 443 testes Jest, 125 testes nativos com PostgreSQL real e 35 cenários Playwright.
> Os relatos de incrementos e testes neste documento são históricos; referências a
> validações ainda pendentes descrevem o momento daquele incremento. As integrações
> com os módulos de origem e a homologação com carga concorrente continuam pendentes.

Implementação somente na V2, complementando a lista do cronograma de RF-PEX-30/31.
A tela Execução permite alternar **Lista** e **Barras**. A lista continua sendo a
visualização inicial. Filtros, indicadores e formulário de progresso são preservados
na troca; as duas visualizações usam os mesmos dados autorizados do servidor.
Cliente continua vendo apenas Marcos e indicadores gerais, sem cronograma detalhado.

## Interpretação

Cada Atividade mostra datas planejadas, datas reais disponíveis, situação,
prioridade, responsável e percentual. As faixas Planejado e Real são separadas.
O percentual é medição informada, não uma estimativa calculada pela largura.
As barras não permitem arrastar, reagendar ou gravar datas. Os botões de progresso
usam o mesmo fluxo e as mesmas permissões já validadas na execução.

A escala usa dias civis corridos e extremos inclusivos, incluindo fins de semana.
Isso é uma escolha de apresentação, sem alterar duração e defasagem em dias úteis.
Uma Atividade de um dia possui largura positiva. O período padrão cobre os itens
visíveis, incluindo datas reais e Marcos; limites preenchidos nos filtros recortam
a escala sem mudar as datas gravadas. As datas completas continuam em texto.
Intervalos muito pequenos têm largura visual mínima em CSS; os valores exatos
são as datas exibidas, não a medição em pixels.

Atividade iniciada sem término real tem faixa identificada como **em aberto**, até
a data de referência do servidor. Se o início registrado for posterior à referência,
a faixa representa somente esse início, com aviso explícito. Nenhum término real
é criado. Atividade cancelada continua identificada como Cancelada; a faixa aberta
não indica execução ativa. Conclusão usa o término real efetivamente gravado.

Marcos aparecem como pontos de duração zero, com nome, data, natureza e estado
em texto. Os ligados à Atividade seguem os filtros dela. Marcos de Etapa seguem
a seleção de Etapa; Marcos gerais da Obra não possuem responsável/prioridade e
permanecem visíveis pelo período. Marcos cancelados conservam identificação textual.
A lista geral de Marcos da Obra permanece disponível abaixo do cronograma.

## Acessibilidade e volume

Cada barra tem descrição textual das datas e estado; os elementos gráficos
redundantes são ocultos para leitores de tela. Os botões Lista/Barras expõem
aria-pressed, funcionam por teclado e não dependem apenas de cor. Planejado/Real
possuem rótulos separados e intervalos abertos têm padrão tracejado. O layout se
adapta a telas pequenas, mantendo as datas em texto.

A escala tem no máximo sete marcas, sem criar uma coluna por dia nem uma matriz
Atividades × dias. As visualizações são alternativas: não monta dois cronogramas
de 1.000 Atividades ao mesmo tempo. Cálculos da escala e filtros são proporcionais
aos itens fornecidos; não acrescentam consultas, bibliotecas ou migrações.

## Validação

Os testes de domínio cobrem extremos inclusivos, fins de semana, um dia,
recorte de intervalos, datas reais/abertas, plano vazio, limites de ano 1 a 9999 e
filtros de Marcos sem mutação do plano. Os testes de interface cobrem texto,
permissões, cancelamento, conclusão, troca de visualização e preservação de
formulário/filtros. São 437 testes Jest aprovados, incluindo 14 casos novos. Também passaram 124 testes
nativos, tipos, lint, formatação e compilação de API/interface. O teste SQL
opcional ficou ignorado sem conexão nesta sessão; o incremento não altera o banco.

Três cenários foram preparados em `testes/e2e/cronograma.spec.ts`:

1. Datas planejadas/reais, Marco, filtros compartilhados e leitura sem alterar as datas.
2. Formulário preservado na troca de visualização e atualização após conclusão real.
3. Cancelados, teclado, tela de 375 pixels e axe-core.

O ensaio de `testes/e2e/desempenho.spec.ts` agora tem dois cenários independentes:
Lista e Barras, cada um com 1.000 Atividades e dez navegações completas. Em Barras,
a medição inclui carregar a página e ativar a visualização. Cada cenário exige
p90 até 3 s e máximo até 6 s; os limites anteriores foram mantidos. Os relatórios
separados incluem modo, amostras e medições. A massa de referência permanece no
banco local de testes, como nas demais execuções. Não equivale a homologação sob
carga concorrente.

Em 20/11/2026, o responsável executou os cinco cenários no ambiente local:
**5 aprovados em 1,0 minuto**, conforme o resultado informado pelo terminal. Os
três cenários funcionais passaram, e os ensaios com 1.000 Atividades respeitaram
os limites de p90 até 3 s e máximo até 6 s em ambas as visualizações. O log mostra
17,5 s para o cenário completo de Lista e 30,0 s para o cenário completo de
Barras; esses tempos incluem as dez navegações e não são tempos por consulta.
As medições individuais ficam nos anexos Playwright.

Para repetir a validação:

```bash
pnpm exec playwright test testes/e2e/cronograma.spec.ts testes/e2e/desempenho.spec.ts
```

Depois dessa validação, a regressão conjunta usa:

```bash
bash scripts/revisar-planejamento.sh
```

A suíte completa passa a ter 35 cenários em 12 arquivos. Este incremento mantém
as dez migrations existentes; não altera dados nem a implantação oficial.

## Regressão conjunta posterior

Na execução conjunta de 35 cenários enviada em `Texto colado(6).txt`, o teste de
Barras falhou com p90 **3.005,74 ms**; os outros 34 cenários passaram. Portanto,
o resultado isolado anterior não comprova estabilidade dentro do limite na suíte
completa. Foram eliminadas consultas por Obra na listagem e a releitura do plano
na consulta de impedimentos sem fornecedores conectados; Os limites e o teste foram preservados. A regressão conjunta posterior passou
na V2 e na cópia conectada, incluindo o ensaio de Barras.
