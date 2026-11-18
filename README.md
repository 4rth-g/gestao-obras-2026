# Sistema Web de Gestão de Obras

Projeto da disciplina Engenharia de Software (COMP0503, UFS, 2026.2). Monólito modular em camadas, com os oito módulos da ERS e as camadas BCE (entity, control, boundary) descritas na P2 e no guia de TypeScript e React.

| Parte          | Tecnologia                                                        |
| -------------- | ----------------------------------------------------------------- |
| Linguagem      | TypeScript 6 (modo `strict`)                                      |
| Telas          | React 19, Vite, React Router, TanStack Query, React Hook Form     |
| Servidor (API) | Node.js 24 + Fastify; o Node roda os `.ts` direto, sem compilar   |
| Validação      | Zod 4 (o mesmo schema na tela e no servidor)                      |
| Banco          | PostgreSQL 18 via Drizzle ORM (migrations em `drizzle/`)          |
| Evidências     | Armazenamento compatível com S3 (SeaweedFS no ambiente local)     |
| Qualidade      | ESLint (com regras de camadas), Prettier, Vitest, Testing Library |

## Preparar o ambiente (uma vez)

Todos usam **as mesmas versões**: Node 24, pnpm 12.21.0 e as imagens fixadas no `docker-compose.yml`. O `pnpm-lock.yaml` trava a versão exata de cada pacote.

1. **Node.js 24 (LTS).** Com [fnm](https://github.com/Schniz/fnm) ou nvm, basta `fnm use` / `nvm use` na pasta (lê o `.nvmrc`). Ou instale pelo [site oficial](https://nodejs.org).
2. **pnpm.** Escolha uma opção:
   - `corepack enable pnpm` (o Corepack vem com o instalador oficial do Node 24);
   - ou `npm install -g pnpm@12.21.0`.

   Se você tiver outra versão do pnpm, ele baixa sozinho a versão do `packageManager` do `package.json`.

3. **Docker** (Docker Desktop no Windows/macOS). Podman também serve: troque `docker compose` por `podman compose`.

## Rodar o projeto

```bash
pnpm install          # instala exatamente o que está no pnpm-lock.yaml
cp .env.example .env  # configuração local (o .env nunca vai para o Git)
pnpm infra:up         # sobe PostgreSQL e S3 (docker compose)
pnpm db:migrate       # cria as tabelas
pnpm s3:setup         # cria o bucket de evidências
pnpm dev              # API em :3000 e telas em http://localhost:5173
```

## Comandos

| Comando                                | O que faz                                                       |
| -------------------------------------- | --------------------------------------------------------------- |
| `pnpm dev`                             | API (recarrega ao salvar) + telas (Vite)                        |
| `pnpm test` / `pnpm test:watch`        | Testes (Vitest)                                                 |
| `pnpm lint`                            | Erros de código e violações de camada                           |
| `pnpm typecheck`                       | Conferência de tipos                                            |
| `pnpm format`                          | Formata tudo com Prettier                                       |
| `pnpm check`                           | Tudo acima de uma vez: **rode antes de abrir um pull request**  |
| `pnpm build`                           | Gera as telas de produção em `dist/web`                         |
| `pnpm db:generate` / `pnpm db:migrate` | Gera migration a partir de `infra/tabelas.ts` / aplica no banco |
| `pnpm db:studio`                       | Abre o Drizzle Studio para ver os dados                         |
| `pnpm infra:down` / `pnpm infra:reset` | Para os containers / para e **apaga** os dados locais           |

## Estrutura

```
src/
  compartilhado/     vocabulário comum e utilitários (dinheiro em centavos, erros de campo)
  servidor/          inicialização da API, banco, S3, configuração (.env)
  web/               casca das telas: rotas e layout
  obras/             módulo de exemplo completo (UC-OBR-01 Cadastrar obra)
    entity/          regras puras: schemas Zod, tipos, transições
    control/         casos de uso e interfaces de repositório
    boundary/http/   rotas da API (Fastify)
    boundary/web/    telas React e chamadas à API
    infra/           tabelas (Drizzle) e repositórios com SQL
    api.ts           o que o módulo oferece aos outros módulos
  planejamento/  controle/  compras/  materiais/  pessoas/  ferramentas/  orcamento/
                     mesma estrutura, ainda vazia
drizzle/             migrations geradas (versionadas)
docker-compose.yml   PostgreSQL + S3 locais
```

Antes de programar, leia o **[CONTRIBUTING.md](CONTRIBUTING.md)**: regras das camadas, como adicionar dependências e como trabalhar com branches.
