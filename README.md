# Sistema Web de Gestão de Obras

Projeto da disciplina Engenharia de Software (COMP0503, UFS, 2026.2). Monólito modular em camadas, com os oito módulos da ERS e as camadas BCE (entity, control, boundary) descritas na P2 e no guia de TypeScript e React. A stack segue o Plano de Projeto (DEC04 e cap. 5).

| Parte            | Tecnologia                                                          |
| ---------------- | ------------------------------------------------------------------- |
| Linguagem        | TypeScript 6 (modo `strict`)                                        |
| Telas            | React 19, Vite, React Router, TanStack Query, React Hook Form       |
| Servidor (API)   | Node.js 24 + NestJS, com documentação OpenAPI em `/api/docs`        |
| Identidade       | Keycloak (OpenID Connect); autorização por perfil verificada na API |
| Validação        | Zod 4 (o mesmo schema na tela e no servidor)                        |
| Banco            | PostgreSQL 17 via Prisma (schema por módulo em `prisma/schema/`)    |
| Evidências       | Armazenamento compatível com S3 (SeaweedFS no ambiente local)       |
| Entrada          | Nginx (perfil de implantação local)                                 |
| Testes           | Jest, React Testing Library, Playwright + axe-core, k6              |
| Segurança e lint | ESLint (com regras de camadas), Prettier, Gitleaks, Trivy, ZAP      |

## Preparar o ambiente (uma vez)

Todos usam **as mesmas versões**: Node 24, pnpm 12.21.0 e as imagens fixadas no `docker-compose.yml`. O `pnpm-lock.yaml` trava a versão exata de cada pacote.

1. **Sistema.** Como no Plano de Projeto: no Windows, use **WSL2 com Ubuntu 24.04** e rode tudo dentro dele. Linux e macOS funcionam direto.
2. **Docker Engine** dentro do WSL2/Linux (não precisa do Docker Desktop). Podman também serve: troque `docker compose` por `podman compose`.
3. **Node.js 24 (LTS).** Com [fnm](https://github.com/Schniz/fnm) ou nvm, basta `fnm use` / `nvm use` na pasta (lê o `.nvmrc`).
4. **pnpm.** `corepack enable pnpm` ou `npm install -g pnpm@12.21.0`. Se você tiver outra versão, o pnpm baixa sozinho a do `packageManager` do `package.json`.

## Rodar o projeto

```bash
pnpm install          # instala o que está no pnpm-lock.yaml e gera o cliente do Prisma
cp .env.example .env  # configuração local (o .env nunca vai para o Git)
pnpm infra:up         # sobe PostgreSQL, S3 e Keycloak (docker compose)
pnpm db:migrate       # cria as tabelas
pnpm dev              # API em :3000 (docs em /api/docs) e telas em http://localhost:5173
```

### Usuários de teste (Keycloak local)

Todos com a senha `senha-dev`. Eles existem só no ambiente local (`infra/keycloak/gestao-obras-realm.json`).

| Usuário      | Perfil de acesso (ERS) | Pode cadastrar obra? |
| ------------ | ---------------------- | -------------------- |
| `admin.dev`  | Administrador          | sim                  |
| `gestor.dev` | Gestor                 | sim                  |
| `padrao.dev` | Padrão                 | não (recebe 403)     |

O console do Keycloak fica em http://localhost:8080 (usuário `admin`, senha `admin`). Os _papéis_ por obra (Gestor da obra, Responsável técnico…) não ficam no Keycloak: são vínculos gravados pelo módulo Obras.

## Comandos

| Comando                                | O que faz                                                          |
| -------------------------------------- | ------------------------------------------------------------------ |
| `pnpm dev`                             | API (recarrega ao salvar) + telas (Vite)                           |
| `pnpm test` / `pnpm test:watch`        | Testes de unidade e de tela (Jest)                                 |
| `pnpm lint`                            | Erros de código e violações de camada                              |
| `pnpm typecheck`                       | Conferência de tipos                                               |
| `pnpm format`                          | Formata tudo com Prettier                                          |
| `pnpm check`                           | Tudo acima de uma vez: **rode antes de abrir um pull request**     |
| `pnpm test:e2e:instalar`               | Baixa o Chromium do Playwright (uma vez)                           |
| `pnpm test:e2e`                        | Testes de ponta a ponta com login real e acessibilidade (axe-core) |
| `pnpm test:carga`                      | Teste de carga com k6 (API e Keycloak precisam estar no ar)        |
| `pnpm seguranca:segredos`              | Gitleaks: procura senhas e chaves no histórico do Git              |
| `pnpm seguranca:dependencias`          | Trivy: vulnerabilidades altas e críticas nas dependências          |
| `pnpm seguranca:zap`                   | ZAP baseline contra as telas em execução (`pnpm dev` antes)        |
| `pnpm build`                           | Compila a API (`dist/api`) e as telas (`dist/web`)                 |
| `pnpm implantacao:local`               | Build + Nginx em http://localhost:8088 (rode `pnpm start` antes)   |
| `pnpm implantacao:parar`               | Para só o Nginx                                                    |
| `pnpm db:migrate --name descricao`     | Cria e aplica migration a partir de `prisma/schema/*.prisma`       |
| `pnpm db:studio`                       | Abre o Prisma Studio para ver os dados                             |
| `pnpm infra:down` / `pnpm infra:reset` | Para os containers / para e **apaga** os dados locais              |

No GitHub, o workflow **CI** roda `pnpm check` e o build, e o workflow **Segurança** roda Gitleaks e Trivy a cada push. O ZAP roda sob demanda (Actions → Segurança → Run workflow, informando a URL).

## Estrutura

```
src/
  compartilhado/     vocabulário comum (dinheiro em centavos, erros de campo, usuário e perfis)
  servidor/          inicialização da API (NestJS), autenticação, Prisma, S3, configuração (.env)
  web/               casca das telas: login, rotas, layout e cliente HTTP com token
  obras/             módulo de exemplo completo (UC-OBR-01 Cadastrar obra)
    entity/          regras puras: schemas Zod, tipos, transições
    control/         casos de uso e interfaces de repositório
    boundary/http/   controllers da API (NestJS)
    boundary/web/    telas React e chamadas à API
    infra/           repositórios com Prisma
    api.ts           o que o módulo oferece aos outros módulos
    obras.module.ts  montagem NestJS do módulo (controllers e repositórios)
  planejamento/      planejamento e execução (NestJS, Prisma, React)
  controle/  compras/  materiais/  pessoas/  ferramentas/  orcamento/
                     mesma estrutura, ainda vazia
prisma/schema/       modelos do banco, um arquivo por módulo
prisma/migrations/   migrations geradas (versionadas)
testes/e2e/          testes de ponta a ponta (Playwright)
testes/carga/        testes de carga (k6)
infra/               Keycloak (realm de desenvolvimento), Nginx e S3 local
docker-compose.yml   PostgreSQL, S3 e Keycloak locais; Nginx no perfil "implantacao"
```

Antes de programar, leia o **[CONTRIBUTING.md](CONTRIBUTING.md)**: regras das camadas, login e permissões, dependências e fluxo no Git.

## Planejamento e Execução

Após o login, acesse **Planejamento** no menu. O módulo oferece gestão de
Etapas, Atividades, Marcos e dependências; aprovação e comparação de linhas de
base; acompanhamento do progresso, cronograma em lista e barras, indicadores e
histórico. As permissões dependem do perfil e do vínculo com a Obra.

Consulte [docs/planejamento.md](docs/planejamento.md) para regras e orientações,
e [docs/integracao-planejamento.md](docs/integracao-planejamento.md) para os
contratos com os demais módulos. Produtores de Controle, fornecedores de recursos
e consumidores das consultas públicas ainda precisam ser conectados.

Com os serviços locais disponíveis, execute `bash scripts/revisar-planejamento.sh`
para validar o projeto. O roteiro aplica migrations pendentes e usa o banco
configurado em `.env`; os testes de ponta a ponta criam dados nesse banco.
A regressão de 20/11/2026 passou com 443 testes Jest, 125 testes nativos com
PostgreSQL real e 35 cenários Playwright. Esses resultados são locais; a carga
concorrente em homologação e as integrações reais permanecem pendentes.
