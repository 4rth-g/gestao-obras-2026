# Consulta do histórico geral do plano

> **Estado atual — 20/11/2026:** a regressão completa passou na cópia conectada:
> 443 testes Jest, 125 testes nativos com PostgreSQL real e 35 cenários Playwright.
> Os relatos de incrementos e testes neste documento são históricos; referências a
> validações ainda pendentes descrevem o momento daquele incremento. As integrações
> com os módulos de origem e a homologação com carga concorrente continuam pendentes.

Implementação somente na V2, cobrindo T-PEX-8 e a consulta prevista na tabela 60.
A gravação imutável de RF-PEX-38 já existia; esta entrega acrescenta a leitura
paginada e sua interface, sem reescrever registros anteriores.

## Acesso e apresentação

Administrador, Gestor com perfil global e vínculo ativo de Gestor da Obra, e
Responsável técnico com vínculo ativo podem consultar. Integrante da equipe,
Cliente e Responsável financeiro não recebem o histórico geral. Isso difere da
consulta de atualizações de progresso da própria Atividade em UC-PEX-04.
Obra Concluída ou Cancelada continua disponível para consulta autorizada.

A página `/historico` lista apenas Obras autorizadas para essa finalidade e
permite selecionar a Obra. Cada operação apresenta ação, identificação histórica
do item, autor, instante e campos anteriores/novos. Os identificadores de autor e
responsáveis são preservados: não são inventados nomes nem consultado o estado
atual dos itens para reconstruir o passado. Um item excluído continua legível
pelos valores gravados na operação.

A apresentação reconhece os cadastros planos antigos (`dados` diretamente com
campos) e os registros com `antes`/`depois`. Em edição, mostra somente campos
alterados; em cadastro/exclusão, mostra os campos existentes no respectivo estado.
Progresso anterior/novo é apresentado na mesma linha de percentual, inclusive
quando o valor anterior é zero. O registro original não é modificado.

Formato legado ou campo não reconhecido gera aviso, preservando os campos
legíveis sem enviar objetos técnicos ou JSON bruto ao navegador. O original
permanece no banco protegido pelos triggers existentes. Isso permite adicionar
mapeamentos futuros sem descartar os dados já gravados.

## API e paginação

- GET `/api/planejamento/historico/obras`: Obras em que o solicitante pode ler histórico geral.
- GET `/api/planejamento/obras/:codigo/historico`: primeira página.
- GET `/api/planejamento/obras/:codigo/historico?antesDe=<uuid>`: registros anteriores ao último exibido.

Cada página contém até 50 operações. Ordenação decrescente por instante e UUID
resolve empates de horário. O cursor é validado dentro da mesma Obra; UUID de
registro de outra Obra ou inexistente retorna erro genérico de página inválida.
Parâmetros desconhecidos, arrays e UUID inválido são rejeitados. A autorização
é repetida em cada consulta e não depende da seleção da interface.

A comparação do cursor acontece no PostgreSQL com o instante original da linha,
sem convertê-lo em parâmetro Date de JavaScript. Essa conversão perderia os
microssegundos e poderia omitir registros próximos. O instante exibido usa a
precisão de milissegundos de Date; a navegação mantém a precisão original do banco.

Novas operações mais recentes não são misturadas nas páginas antigas já
navegadas. **Atualizar histórico** volta à primeira página e consulta novamente.
A navegação permite voltar às páginas anteriores; recarregar o navegador volta
à primeira página. A consulta não representa uma cópia congelada de toda a tabela:
importações com instantes retroativos podem aparecer em consultas posteriores.

Não existem endpoints de cadastro, alteração ou exclusão de histórico. Não há
botões para editar/remover entradas. Os controles de escrita e triggers de
imutabilidade continuam em vigor.

## Migration e verificação

A décima migration, `20261120080000_consulta_historico`, cria o índice por Obra,
instante e UUID e substitui o índice anterior por Obra/instante. Não altera dados,
triggers nem as nove migrations já aplicadas. O roteiro SQL opcional foi estendido
para conferir o índice e a comparação com precisão de microssegundos.

Passaram 423 testes Jest, incluindo 32 novos casos de apresentação, permissões,
paginação e interface. Também passaram 124 testes nativos, tipos, lint, formatação,
schema Prisma e compilação de API/interface. O teste PostgreSQL nativo foi
ignorado sem a variável de conexão, e a suíte conjunta atualizada ainda precisa
ser executada no ambiente local. Os testes verificam campos históricos, preservação do
original, redução/conclusão, formatos legados, autorização antes da leitura,
limite de página, cursor fora da Obra e falhas de consulta. O roteiro com as dez
migrations passou em PGlite. Em 20/11/2026, o responsável aplicou a décima
migration no PostgreSQL local e executou os quatro cenários de histórico:
**4 aprovados em 16,7 segundos**, conforme resultado informado pelo terminal.

Os quatro cenários aprovados de `testes/e2e/historico.spec.ts` cobrem:

1. Cadastro, edição e exclusão reais, consulta após recarregar, ausência de mutação HTTP e acessibilidade.
2. Paginação com horários iguais e microssegundos, inclusão posterior e cursor de outra Obra.
3. Perfil Padrão como Responsável técnico permitido, Integrante/Cliente negados, listagem de Obras filtrada e consulta após encerramento.
4. Formato legado sem exposição de objeto técnico nem perda do registro original.

```bash
pnpm db:deploy
pnpm exec playwright test testes/e2e/historico.spec.ts
```

Depois da validação isolada, a revisão conjunta usa o script já existente:

```bash
bash scripts/revisar-planejamento.sh
```

A suíte completa passa a ter 31 cenários em 11 arquivos. Os quatro novos cenários
passaram isoladamente; a repetição conjunta após esta entrega continua pendente.
Nenhuma biblioteca foi adicionada, e a implantação oficial e o Git não foram alterados.
