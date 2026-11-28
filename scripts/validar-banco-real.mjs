import process from "node:process";
import { spawnSync } from "node:child_process";

// O responsável carrega a configuração pelo --env-file-if-exists. Não imprime URLs.
// Escolha explícita para impedir execução inadvertida em um banco herdado.
const argumentos = new Set(process.argv.slice(2));
const permitidos = new Set(["--usar-banco-local", "--verificar-configuracao"]);
if (!argumentos.has("--usar-banco-local") || [...argumentos].some((a) => !permitidos.has(a))) {
  process.stderr.write(
    "Uso: pnpm exec node --env-file-if-exists=.env scripts/validar-banco-real.mjs --usar-banco-local [--verificar-configuracao]\n",
  );
  process.exitCode = 2;
} else if (!process.env.DATABASE_URL?.trim()) {
  process.stderr.write("DATABASE_URL não configurada. Nenhum teste foi executado.\n");
  process.exitCode = 2;
} else if (argumentos.has("--verificar-configuracao")) {
  process.stdout.write(
    "Configuração de banco presente. Nenhuma conexão, migration ou teste foi executado.\n",
  );
} else {
  process.stdout.write(
    "Executando três ensaios PostgreSQL no banco local configurado, com BEGIN/ROLLBACK.\n",
  );
  const resultado = spawnSync(
    process.execPath,
    [
      "--test",
      "--test-isolation=none",
      "testes/planejamento/banco.test.ts",
      "testes/controle/medicoes-banco.test.ts",
      "testes/compras/persistencia.test.ts",
    ],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        PLANEJAMENTO_TEST_DATABASE_URL: process.env.DATABASE_URL,
        CONTROLE_TEST_DATABASE_URL: process.env.DATABASE_URL,
        COMPRAS_TEST_DATABASE_URL: process.env.DATABASE_URL,
      },
    },
  );
  if (resultado.error) {
    process.stderr.write("Não foi possível iniciar o executor Node dos ensaios SQL.\n");
    process.exitCode = 1;
  } else {
    process.exitCode = resultado.status ?? 1;
  }
}
