#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
for ferramenta in node pnpm; do
  if ! command -v "$ferramenta" >/dev/null; then
    echo "Falta $ferramenta no terminal. Configure Node 24 e pnpm 12.21.0 conforme o README."
    exit 1
  fi
done
node --version
pnpm --version
if command -v docker >/dev/null && docker info >/dev/null 2>&1; then
  compose=(docker compose)
elif command -v podman >/dev/null && podman info >/dev/null 2>&1; then
  compose=(podman compose)
else
  echo 'Docker/Podman precisa estar instalado e acessível neste terminal.'
  exit 1
fi
pnpm install --frozen-lockfile
if [[ ! -f .env ]]; then cp .env.example .env; fi
"${compose[@]}" pull
"${compose[@]}" up -d --wait
pnpm db:deploy
pnpm format
pnpm check
pnpm build
# O teste SQL lê a conexão com --env-file; não executa .env como código shell.
node --env-file=.env --input-type=module -e '
import { spawnSync } from "node:child_process";
const resultado = spawnSync("pnpm", ["test:planejamento"], {
  stdio: "inherit",
  env: {...process.env, PLANEJAMENTO_TEST_DATABASE_URL: process.env.DATABASE_URL}
});
if (resultado.error) throw resultado.error;
process.exit(resultado.status ?? 1);
'
pnpm test:e2e:instalar
pnpm test:e2e
echo 'Validação completa concluída. Os contêineres locais permanecem em execução.'
