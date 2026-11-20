# Manutenção de Etapas e Atividades

> **Estado atual — 20/11/2026:** a regressão completa passou na cópia conectada:
> 443 testes Jest, 125 testes nativos com PostgreSQL real e 35 cenários Playwright.
> Os relatos de incrementos e testes neste documento são históricos; referências a
> validações ainda pendentes descrevem o momento daquele incremento. As integrações
> com os módulos de origem e a homologação com carga concorrente continuam pendentes.

Este incremento da V2 cobre edição de Etapas/Atividades, exclusão protegida de Etapas
e cancelamento de Atividades. São partes do UC-PEX-01; Marcos, dependências e linhas
de base persistidas ainda pertencem aos próximos incrementos.

## Comportamento

- Administrador ou Gestor com papel ativo de Gestor da obra mantém a estrutura. O servidor revalida o acesso e a situação da Obra em cada operação.
- Obra Concluída/Cancelada bloqueia manutenção. Identificadores são consultados dentro da Obra solicitada.
- Edição de Etapa valida nome único normalizado, peso/ordem e datas dentro da Obra. As datas precisam continuar contendo todas as Atividades filhas, inclusive canceladas.
- Edição de Atividade valida campos, duração útil, Etapa da mesma Obra e responsável com vínculo ativo. Código, identidade, progresso e datas reais são preservados. Atividade cancelada não pode ser editada.
- Exclusão exige Etapa vazia, sem Atividades (mesmo canceladas) e sem referências registradas. A sequência de códigos permanece no banco e não é diminuída pela exclusão.
- Cancelamento exige justificativa de 10 a 500 caracteres, preserva identidade, progresso e datas e registra a mudança. Repetir o cancelamento da versão atual não duplica histórico.
- Toda alteração de estado e seu histórico ficam na mesma transação. O histórico conserva o estado anterior e, nas alterações/cancelamentos, o posterior.

Não há endpoint de exclusão física de Atividade ou de reativação de Atividade
cancelada neste incremento.

## Versões e edição concorrente

A migration acrescenta `versao`, com valor inicial 1 para os registros existentes.
A API de consulta retorna a versão persistida. Cada comando de manutenção exige
uma versão inteira válida e faz gravação/exclusão condicional na versão lida.
Uma alteração bem-sucedida incrementa a versão; conflito não grava nem cria histórico.

A interface captura o item ao abrir o formulário. Atualizações de cache não apagam
o que foi digitado. Ao receber conflito, mantém os campos e bloqueia nova gravação
até o usuário escolher recarregar os dados vigentes. A recarga pede confirmação
antes de descartar campos modificados.

O tipo puro de domínio admite versão ausente para os objetos em memória da etapa
anterior; a manutenção interpreta esses objetos como versão 1. No banco, a versão
é obrigatória. Outros casos de uso que vierem a alterar os mesmos registros deverão
seguir o protocolo de versão e bloqueio da Obra.

## Referências de Marcos, linhas de base e outros módulos

`referencia_etapa` registra referências por Obra, Etapa, origem e chave. A relação
composta e `ON DELETE RESTRICT` protegem contra referências órfãs. As origens são
`Marco`, `LinhaBase` e `Externa`.

O contrato interno `RegistroReferenciasEtapa`, publicado em `planejamento/api.ts`,
permite registrar referências de forma idempotente. O provider usa a conexão
transacional compartilhada. A inclusão de referência bloqueia a Obra antes de
registrar; a manutenção também bloqueia a Obra. Chamadores devem autorizar suas
operações e usar chave que identifique o módulo e o registro de origem.

Este contrato **não descobre referências externas automaticamente**. Os outros
módulos ainda não integram esse registro; essa integração deverá ser combinada com
os responsáveis e implementada quando houver referências concretas. Os próximos
casos de uso de Marco e linha de base também precisarão registrar seus vínculos.
Não existe rota HTTP pública para criar ou apagar essas referências.

## Arquivos principais

- `entity/esquema-manutencao.ts`: versões, entradas estritas e resultados.
- `control/manter-estrutura.ts`: autorização, validação, alterações e histórico.
- `control/repositorio-manutencao.ts`: contrato transacional.
- `infra/repositorio-manutencao-prisma.ts`: persistência e gravação condicional.
- `infra/referencias-etapa-prisma.ts`: contrato interno de referências.
- `boundary/http/manutencao.controller.ts`: rotas protegidas.
- `boundary/web/AcoesEstrutura.tsx`: edição, confirmação, justificativa e conflitos.

Rotas sob `/api/planejamento/obras/:codigo`:

- `PATCH /etapas/:id`
- `DELETE /etapas/:id` (corpo com `versao`)
- `PATCH /atividades/:id`
- `POST /atividades/:id/cancelamento`

## Verificação realizada

- 123 testes Jest aprovados, incluindo 62 casos novos de manutenção e interface.
- 124 testes nativos aprovados; o teste de PostgreSQL real está condicionado à conexão de teste e foi ignorado nesta sessão.
- Tipos, ESLint e schema Prisma conferidos sem erros.
- As quatro migrations aplicadas no PostgreSQL embarcado PGlite em ensaio temporário, sem dependência nova no projeto.
- Nesse ensaio SQL passaram: versão inicial, rejeição de escrita com versão antiga, rollback de estado/versão em falha de histórico, proteção de referências Marco/LinhaBase/Externa, proteção com Atividade ativa/cancelada e exclusão de Etapa vazia.
- O teste SQL opcional do projeto foi ampliado para cobrir esses comportamentos no PostgreSQL real.

O ensaio embarcado valida SQL, não o repositório Prisma por uma conexão de rede.
A sessão não conseguiu abrir um servidor temporário de banco nem acessar o
PostgreSQL do terminal do responsável. A aplicação da nova migration e os testes
ponta a ponta ainda precisam ser confirmados nesse terminal.

## Validar no terminal local

Com os serviços de apoio já iniciados, dentro da V2:

```bash
pnpm db:deploy
pnpm exec playwright test testes/e2e/manutencao.spec.ts
```

São dois cenários com login real no Keycloak:

1. Edita Etapa e Atividade, impede exclusão com Atividade ou referência de linha de base, exclui Etapa vazia e cancela Atividade com justificativa. Recarrega e confere estado, versão, progresso preservado, autor e histórico no banco; executa axe-core.
2. Abre um formulário, grava outra alteração pela API autenticada, verifica rejeição do formulário antigo sem perda dos campos e recarrega explicitamente antes de salvar. Confere versão e ausência de histórico para a tentativa rejeitada.

Os cenários criam registros fictícios no banco local; não apagam dados anteriores.
Não fazem download de dependências nem substituem o login ou a API por mocks.
O segundo cenário verifica conflito de versão, não constitui ensaio de carga ou
prova de todas as intercalações de transações simultâneas.

Para repetir a verificação geral e o SQL isolado:

```bash
pnpm check
pnpm build
PLANEJAMENTO_TEST_DATABASE_URL=postgres://obras:obras@localhost:5432/gestao_obras pnpm test:planejamento
pnpm test:e2e
```

## Confirmação no ambiente local

A migration de manutenção foi aplicada no PostgreSQL do responsável e os dois
cenários Playwright passaram (9,7 segundos no total). Isso confirmou o fluxo de
manutenção, proteção, histórico e conflito de versão no ambiente real.

O incremento posterior de Marcos também passou a consultar os vínculos diretos da
tabela `marco` na proteção de exclusão, além das referências auxiliares. Veja
`marcos.md` para a nova migration e sua validação ainda pendente.
