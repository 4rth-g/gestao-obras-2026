# Cadastro e consulta de Atividades

> **Estado atual — 20/11/2026:** a regressão completa passou na cópia conectada:
> 443 testes Jest, 125 testes nativos com PostgreSQL real e 35 cenários Playwright.
> Os relatos de incrementos e testes neste documento são históricos; referências a
> validações ainda pendentes descrevem o momento daquele incremento. As integrações
> com os módulos de origem e a homologação com carga concorrente continuam pendentes.

Este incremento implementa o cadastro e a listagem de Atividades, como parte do
UC-PEX-01. As mudanças permanecem exclusivamente na V2.

## Regras implementadas

- Nome de 3 a 160 caracteres, descrição opcional de até 2.000 caracteres.
- Etapa pertencente à mesma Obra; intervalo planejado dentro da Etapa e com pelo menos um dia útil.
- Peso positivo, até quatro casas decimais, prioridades da ERS.
- Responsável escolhido entre usuários com vínculo ativo na Obra.
- Administrador ou Gestor com papel ativo de Gestor da obra pode cadastrar; obra encerrada bloqueia gravação.
- Técnico e Integrante da equipe consultam a estrutura; Cliente não recebe a lista detalhada.
- Código `PEX-ATI-NNNN` por Obra, UUID, progresso inicial zero e situação não cancelada gerados no servidor.
- Atividade, incremento da sequência e histórico gravados na mesma transação.
- Datas/situação da Obra, Etapa e vínculos consultados ficam protegidos por bloqueios durante o cadastro.
- Interface preserva campos em falhas e mostra erros por campo, carregamento e nova tentativa.

Obras expõe a consulta de responsáveis por seu contrato público; Planejamento não
consulta tabelas de outro módulo. O identificador do responsável é o `sub` do
Keycloak. O cadastro atual de vínculos não possui nomes: a tela mostra o identificador
e os papéis reais. A exibição de nomes dependerá da integração com a fonte oficial
de pessoas/identidades. Vínculo ativo é verificado no banco; esta consulta não faz
uma chamada administrativa ao Keycloak para verificar o estado de outras contas.

## Arquivos e endpoints

- `entity/esquema-atividade.ts`: validação compartilhada de entrada desconhecida e respostas.
- `control/manter-atividades.ts`: cadastro, consulta e candidatos autorizados.
- `control/repositorio-atividades.ts`: contratos de persistência transacional.
- `infra/repositorio-atividades-prisma.ts`: implementação Prisma.
- `boundary/http/atividades.controller.ts`: HTTP e autorização por perfil.
- `boundary/web/AtividadesPlano.tsx`: formulário e lista na tela de Planejamento.
- `prisma/migrations/20261120010000_cadastro_atividades/migration.sql`: nova migration manual.

Rotas sob `/api/planejamento/obras/:codigo`:

- `GET /atividades`
- `POST /atividades`
- `GET /responsaveis-planejamento` (somente manutenção)

A chave estrangeira composta impede associar uma Atividade à Etapa de outra Obra.
Ela também impede excluir uma Etapa com Atividades. A migration anterior não foi
alterada. O histórico usa a proteção append-only já existente.

## Verificação

- Tipos completos, schema Prisma, ESLint e formatação sem erros.
- Build da API e da interface concluído.
- 60 testes Jest aprovados, incluindo 39 novos casos de domínio/control e três casos de interface.
- 124 testes nativos aprovados; um teste de banco real ignorado por ausência de conexão. O teste SQL foi ampliado para a nova migration e referência de Atividade.
- As três migrations foram aplicadas num PostgreSQL embarcado (PGlite já disponível como dependência transitiva), em ensaio temporário sem adicionar dependências ao projeto.
- Nesse ensaio passaram: cadastro, FK composta por Obra/Etapa, unicidade de código, peso positivo, bloqueio de exclusão da Etapa referenciada e rollback de Atividade/sequência.

O ensaio embarcado não substitui validação do repositório Prisma no PostgreSQL real
nem prova concorrência entre clientes. A sessão de execução não alcançou
`localhost:5432` (Prisma P1001); a migration nova ainda precisa ser aplicada no
terminal do responsável.

## Validar no terminal local

Com PostgreSQL e Keycloak em execução, dentro da V2:

```bash
pnpm db:deploy
pnpm exec playwright test testes/e2e/atividades.spec.ts
```

A suíte de interface usa um worker, pois os cenários compartilham o banco local e
criam fixtures. Isso não é um ensaio de concorrência.

O teste de interface usa o login real `admin.dev`. Ele prepara uma Obra, uma Etapa
e um vínculo fictícios no PostgreSQL para aquele usuário, valida a rejeição de um
intervalo apenas de fim de semana, cadastra a Atividade, recarrega a página e verifica
persistência e acessibilidade. Não simula o login ou a API. Esses registros de teste
permanecem no banco local, assim como os dos testes anteriores. A conexão usa
`DATABASE_URL` do `.env`, com padrão local igual ao do projeto.

Para repetir a validação geral:

```bash
pnpm check
pnpm build
PLANEJAMENTO_TEST_DATABASE_URL=postgres://obras:obras@localhost:5432/gestao_obras pnpm test:planejamento
pnpm test:e2e
```

Edição e cancelamento persistidos de Atividades foram acrescentados no incremento
de manutenção; veja `manutencao.md`. Atualização de progresso, dependências, Marcos
e linhas de base continuam nos próximos incrementos.

## Validação posterior no ambiente local

A migration `20261120010000_cadastro_atividades` foi aplicada com sucesso no
PostgreSQL do responsável. A primeira execução ponta a ponta recebeu HTTP 502 do
proxy com corpo vazio. O proxy foi alinhado ao endereço IPv4 em que a API escuta
(`127.0.0.1`), e o cliente passou a informar o código HTTP em respostas sem JSON.
A causa de rede não foi comprovada isoladamente; após o ajuste e a nova execução,
o teste passou: 1 aprovado, 10,0 segundos no total (5,9 segundos no cenário).

Essa execução confirmou login real, vínculo ativo no banco, rejeição de intervalo
somente de fim de semana, cadastro de Atividade, persistência após recarregar e
verificação axe-core. A suíte Jest passou com 61 testes, e tipos e lint passaram
após a correção. O teste SQL isolado ampliado e o ensaio de concorrência continuam
separados dessa confirmação; não foram comprovados por esse resultado Playwright.
