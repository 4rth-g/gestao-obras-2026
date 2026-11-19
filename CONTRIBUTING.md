# Como contribuir

## Regras das camadas (BCE)

Cada módulo tem as mesmas camadas. O `pnpm lint` **dá erro** quando uma regra é quebrada, então você descobre no editor, antes do pull request.

| Camada               | Pode importar                                                          | Não pode                                      |
| -------------------- | ---------------------------------------------------------------------- | --------------------------------------------- |
| `entity/`            | `compartilhado/`, outros arquivos da própria entity, `zod`, `date-fns` | React, banco, rede, outros módulos            |
| `control/`           | entity e control do próprio módulo, **`api.ts` de outros módulos**     | React, NestJS, Prisma, entity de outro módulo |
| `boundary/http/`     | entity, control e boundary/http do próprio módulo, `servidor/`         | entity/control de outro módulo, SQL           |
| `boundary/web/`      | entity, control e boundary/web do próprio módulo, `web/`               | `servidor/` (iria para o navegador), SQL      |
| `infra/`             | entity, control e infra do próprio módulo, `servidor/`                 | outros módulos                                |
| `api.ts`             | entity e control do próprio módulo                                     | outros módulos                                |
| `<modulo>.module.ts` | todas as camadas do próprio módulo (só para montar o NestJS)           | outros módulos                                |

Duas regras valem para todos:

- **Um módulo só usa outro pelo `api.ts`.** Precisa de algo de Obras? Peça ao responsável para expor em `src/obras/api.ts`.
- **Os nomes vêm do vocabulário da ERS** (`Obra`, `Etapa`, `Atividade`…), sem traduzir nem abreviar. Sem herança entre classes: use composição e atributos de tipo.

O módulo `src/obras/` é o exemplo: copie a forma dele (schema → control → controller/tela → repositório → testes). O `control` é TypeScript puro, sem decorators; o NestJS fica na `boundary/http`, na `infra` e no `<modulo>.module.ts`.

## Login e permissões

Toda rota da API exige login (Keycloak) por padrão; quem confere é o guard em `src/servidor/autenticacao/`. No controller:

```ts
@Publico()                            // rota liberada sem login (raro)
@Perfis("gestor", "administrador")    // exige um dos perfis de acesso da ERS (senão, 403)
@Post()
cadastrar(@Body() corpo: unknown, @UsuarioAtual() usuario: UsuarioAutenticado) { … }
```

- Os **perfis de acesso** (Administrador, Gestor, Padrão) vêm do Keycloak. Os **papéis por obra** (Gestor da obra, Responsável técnico…) são vínculos do módulo Obras: para checá-los, use o que Obras expuser no `api.ts`.
- Nas telas, chame a API com `requisitar()` de `src/web/clienteHttp.ts`, que já envia o token do usuário logado.
- A autorização vale **sempre no backend**: esconder um botão na tela não protege nada.

## Começar um módulo

1. Crie o schema em `entity/` e um teste ao lado (`*.test.ts`).
2. Escreva o caso de uso em `control/`, com a interface do repositório; teste com um repositório em memória.
3. Declare os modelos em `prisma/schema/<modulo>.prisma` e rode `pnpm db:migrate --name descricao-curta`. Versione a pasta gerada em `prisma/migrations/`.
4. Implemente o repositório em `infra/` (classe `@Injectable` que recebe o `PrismaService`), o controller em `boundary/http/` e as telas em `boundary/web/`.
5. Monte o `<modulo>.module.ts` (veja `src/obras/obras.module.ts`), acrescente-o em `src/servidor/app.module.ts` e a tela em `src/web/rotas.tsx` (uma linha cada).
6. Escreva ao menos um teste de ponta a ponta do fluxo principal em `testes/e2e/` (veja `obras.spec.ts`), incluindo a verificação de acessibilidade.
7. Sem herança, como pede o professor: o `PrismaService` contém o `PrismaClient` em vez de estendê-lo; faça o mesmo.

## Dependências: mesmo ambiente para todos

- Use **sempre o pnpm**. Não use `npm install` nem `yarn`: eles ignoram o `pnpm-lock.yaml`.
- Para adicionar um pacote: `pnpm add nome` (ou `pnpm add -D nome` para ferramentas). A versão é gravada exata, e o pnpm recusa versões publicadas há menos de 3 dias.
- **Avise o grupo antes de adicionar uma biblioteca nova** e versione juntos o `package.json` e o `pnpm-lock.yaml`.
- Depois de puxar mudanças (`git pull`), rode `pnpm install` de novo.
- Mudou a versão do Node, do pnpm ou de uma imagem do Docker? É decisão do grupo, e muda para todos ao mesmo tempo.

## Fluxo de trabalho no Git

- Não trabalhe direto no `master`. Crie uma branch por tarefa: `obras/cadastrar-obra`, `compras/registrar-pedido`.
- Antes de abrir o pull request: `pnpm check` (formatação, lint, tipos e testes) e, se mexeu em telas ou rotas, `pnpm test:e2e`.
- **Nunca versione segredos**: o `.env` já está no `.gitignore`. Configuração nova vai para o `.env.example`, com valor de exemplo. O Gitleaks barra segredos no CI; para conferir antes, rode `pnpm seguranca:segredos`.
- Mensagens de commit em português, no imperativo: "Adiciona cadastro de fornecedor".
