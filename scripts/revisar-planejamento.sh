#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
for ferramenta in node pnpm; do
  if ! command -v "$ferramenta" >/dev/null; then
    echo "Falta $ferramenta. Use o ambiente Node/pnpm configurado para o projeto."
    exit 1
  fi
done
# Usa a infraestrutura já iniciada; não instala, reinicia ou remove serviços/dados.
pnpm db:deploy
pnpm check
pnpm build
pnpm test:desempenho:planejamento
# Exige conexão para a regressão SQL, em vez de aceitar o teste ignorado.
node --env-file-if-exists=.env --input-type=module -e '
import {spawnSync} from "node:child_process";
if (!process.env.DATABASE_URL) throw new Error("Configure DATABASE_URL no .env ou no ambiente para validar o PostgreSQL.");
const resultado=spawnSync("pnpm",["test:planejamento"],{
 stdio:"inherit",
 env:{...process.env,PLANEJAMENTO_TEST_DATABASE_URL:process.env.DATABASE_URL}
});
if(resultado.error)throw resultado.error;
process.exit(resultado.status??1);
'
pnpm test:e2e
echo 'Revisão conjunta concluída. Confira também os resultados e anexos de desempenho no relatório Playwright.'
