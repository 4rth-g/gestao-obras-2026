# Linhas de base

> **Estado atual — 20/11/2026:** a regressão completa passou na cópia conectada:
> 443 testes Jest, 125 testes nativos com PostgreSQL real e 35 cenários Playwright.
> Os relatos de incrementos e testes neste documento são históricos; referências a
> validações ainda pendentes descrevem o momento daquele incremento. As integrações
> com os módulos de origem e a homologação com carga concorrente continuam pendentes.

Implementação restrita à V2. A sétima migration,
`20261120050000_linhas_base`, cria as cópias aprovadas do plano.

## Requisitos e fluxo

| Requisito    | Comportamento                                                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| RF-PEX-17/18 | Prévia valida campos, datas, responsáveis ativos, dependências, ciclos e conflitos. A aprovação repete toda a validação no servidor.                                     |
| RF-PEX-19    | Gestor autorizado da Obra ou Administrador informa nome de 3 a 80 caracteres. Obra encerrada bloqueia aprovação.                                                         |
| RF-PEX-20    | Número sequencial por Obra, autor autenticado, instante do servidor e cópia completa de Etapas, Atividades, Dependências e Marcos.                                       |
| RF-PEX-21    | Ausência de endpoints de alteração/exclusão e triggers SQL rejeitando UPDATE, DELETE e TRUNCATE.                                                                         |
| RF-PEX-22    | Qualquer cópia da Obra pode ser comparada ao vigente: inclusões, remoções, datas, duração útil e campos de escopo, com valores anteriores e atuais dos campos alterados. |
| RF-PEX-38    | Aprovação, referências de Etapas e histórico são gravados na mesma transação.                                                                                            |
| RF-PEX-39    | A confirmação usa a revisão da prévia. Mudança no plano, datas da Obra, responsáveis ativos ou última aprovação exige nova prévia.                                       |

A página `/linhas-base` começa pela seleção da Obra. O botão **Validar plano**
exibe todos os problemas encontrados, com links aos itens correspondentes. Se
houver erro, não oferece confirmação. O nome só é solicitado para um plano válido.
Uma falha mantém o nome para nova tentativa. A consulta exibe conteúdo aprovado,
autor, instante e comparação; não oferece edição de uma cópia aprovada.

Administrador, Gestor autorizado, Responsável técnico e Integrante com acesso
detalhado podem consultar cópias. Cliente não recebe o conteúdo detalhado.
A Obra na URL é preservada ao seguir os links de revisão, inclusive para Marcos.

Endpoints em `/api/planejamento/obras/:codigo/linhas-base`:

- GET: cabeçalhos das linhas aprovadas, sem carregar todas as cópias.
- GET `/previa`: validação e revisão do plano atual, restritas a quem pode aprovar.
- POST: nome e revisão; a cópia, autor, número e instante não são aceitos do cliente.
- GET `/:id`: cópia aprovada e diferenças contra o plano vigente da mesma Obra.

## Integridade e concorrência

Toda operação obtém o bloqueio da Obra antes das leituras. Aprovação e prévia
estabilizam os vínculos ativos pela consulta pública de Obras, na mesma transação
Prisma em READ COMMITTED. O número é o último aprovado mais um sob o bloqueio,
com unicidade SQL por Obra. Falha no histórico desfaz cópia e referências, sem
consumir o número. Duas confirmações da mesma prévia não devem gerar duas cópias:
a primeira altera o último número e a segunda recebe conflito de revisão.

A revisão SHA-256 inclui o conteúdo ordenado do plano, número anterior, datas da
Obra e identificadores dos responsáveis ativos. Não é uma autorização: permissões,
situação da Obra e dados são conferidos novamente em cada operação.

A cópia usa JSONB para preservar todos os itens, inclusive cancelados. Não depende
de consultas futuras aos itens para reconstruir o conteúdo aprovado. Cada Etapa
copiada recebe referência `LinhaBase`, protegendo-a contra exclusão física no
plano vigente. O plano pode continuar sendo editado e gerar novas aprovações.
Nomes de linhas de base não precisam ser únicos; a identificação é seu número.

A validação reaproveita as regras de domínio já existentes: exige ao menos uma
Etapa e uma Atividade não cancelada. Também verifica responsáveis dos itens
cancelados, preservando a regra conservadora da fundação. Progresso e datas reais
são copiados, mas suas mudanças não constituem diferenças de escopo na comparação.
Não existe reagendamento automático.

## Limite da integração de impedimentos

O UC-PEX-03 prevê mostrar impedimentos de recursos sem bloquear a aprovação por
eles. O incremento de integração acrescentou o painel com eventos recebidos e fontes
de recursos, sem bloquear aprovação por impedimentos. Os fornecedores de recursos
ainda não estão conectados; veja `integracao-planejamento.md`. A tela
informa essa indisponibilidade explicitamente: não apresenta uma lista vazia como
prova de ausência de impedimentos. Essa parte do fluxo continua pendente do
incremento de integração e não foi substituída por dados simulados.

## Verificação

Passaram 318 testes Jest (incluindo 30 novos casos de controle e quatro de
interface), 124 testes nativos e as verificações de tipos, lint, formatação e
schema Prisma. API e interface compilaram; o build mantém o aviso de bundle
acima de 500 kB já observado nos incrementos anteriores.
O teste PostgreSQL opcional permanece ignorado quando a variável de conexão não
é definida. O roteiro SQL completo, com as sete migrations, passou em PGlite:
imutabilidade, unicidade, formato/Obra da cópia e rollback da cópia e referências
quando o histórico falha. Isso não substitui a concorrência real via Prisma.

Em 20/11/2026, o responsável aplicou a sétima migration no PostgreSQL local e
executou `testes/e2e/linhas-base.spec.ts`: **4 cenários aprovados em 15,4 segundos**,
conforme o resultado informado pelo terminal. Foram validados:

1. Aprovar, consultar, proteger a cópia e a Etapa, alterar o vigente e comparar datas/duração/escopo, com acessibilidade.
2. Recusar conflito temporal e detectar responsável com vínculo revogado.
3. Recusar prévia desatualizada, preservar nome e permitir revalidação.
4. Confirmar simultaneamente a mesma prévia e manter numeração sequencial por Obra.

Para repetir a validação:

```bash
pnpm db:deploy
pnpm exec playwright test testes/e2e/linhas-base.spec.ts
```

O runner inicia API compilada e Vite; encerre servidores manuais nas mesmas portas.
Nenhuma dependência foi adicionada e nenhuma migration anterior foi alterada.
