# Como contribuir

## Regras das camadas (BCE)

Cada módulo tem as mesmas camadas. O `pnpm lint` **dá erro** quando uma regra é quebrada, então você descobre no editor, antes do pull request.

| Camada      | Pode importar                                                          | Não pode                                    |
| ----------- | ---------------------------------------------------------------------- | ------------------------------------------- |
| `entity/`   | `compartilhado/`, outros arquivos da própria entity, `zod`, `date-fns` | React, banco, rede, outros módulos          |
| `control/`  | entity e control do próprio módulo, **`api.ts` de outros módulos**     | React, Fastify, SQL, entity de outro módulo |
| `boundary/` | entity, control e boundary do próprio módulo, `web/`                   | entity/control de outro módulo, SQL         |
| `infra/`    | entity, control e infra do próprio módulo, `servidor/`                 | outros módulos                              |
| `api.ts`    | entity e control do próprio módulo                                     | outros módulos                              |

Duas regras valem para todos:

- **Um módulo só usa outro pelo `api.ts`.** Precisa de algo de Obras? Peça ao responsável para expor em `src/obras/api.ts`.
- **Os nomes vêm do vocabulário da ERS** (`Obra`, `Etapa`, `Atividade`…), sem traduzir nem abreviar. Sem herança entre classes: use composição e atributos de tipo.

O módulo `src/obras/` é o exemplo: copie a forma dele (schema → control → rota/tela → repositório → testes).

## Começar um módulo

1. Crie o schema em `entity/` e um teste ao lado (`*.test.ts`).
2. Escreva o caso de uso em `control/`, com a interface do repositório; teste com um repositório em memória.
3. Declare as tabelas em `infra/tabelas.ts` e rode `pnpm db:generate --name descricao-curta`. Versione o `.sql` gerado em `drizzle/`.
4. Implemente o repositório em `infra/`, as rotas em `boundary/http/` e as telas em `boundary/web/`.
5. Registre as rotas em `src/servidor/app.ts` e a tela em `src/web/rotas.tsx` (uma linha cada).

## Dependências: mesmo ambiente para todos

- Use **sempre o pnpm**. Não use `npm install` nem `yarn`: eles ignoram o `pnpm-lock.yaml`.
- Para adicionar um pacote: `pnpm add nome` (ou `pnpm add -D nome` para ferramentas). A versão é gravada exata, e o pnpm recusa versões publicadas há menos de 3 dias.
- **Avise o grupo antes de adicionar uma biblioteca nova** e versione juntos o `package.json` e o `pnpm-lock.yaml`.
- Depois de puxar mudanças (`git pull`), rode `pnpm install` de novo.
- Mudou a versão do Node, do pnpm ou de uma imagem do Docker? É decisão do grupo, e muda para todos ao mesmo tempo.

## Fluxo de trabalho no Git

- Não trabalhe direto no `master`. Crie uma branch por tarefa: `obras/cadastrar-obra`, `compras/registrar-pedido`.
- Antes de abrir o pull request: `pnpm check` (formatação, lint, tipos e testes).
- **Nunca versione segredos**: o `.env` já está no `.gitignore`. Configuração nova vai para o `.env.example`, com valor de exemplo.
- Mensagens de commit em português, no imperativo: "Adiciona cadastro de fornecedor".
