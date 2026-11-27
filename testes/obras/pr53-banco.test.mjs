import process from "node:process";
import { URL } from "node:url";
import { setTimeout, clearTimeout } from "node:timers";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../../dist/api/servidor/prisma.service.js";
import { RepositorioObrasPrisma } from "../../dist/api/obras/infra/repositorio-obras-prisma.js";
import { cadastrarObra } from "../../dist/api/obras/control/cadastrar-obra.js";
import { ObraAplicacao } from "../../dist/api/obras/control/obra-aplicacao.js";

const url = process.env.OBRAS_TEST_DATABASE_URL;
assert.ok(
  url && url === process.env.DATABASE_URL,
  "Configure OBRAS_TEST_DATABASE_URL igual a DATABASE_URL do banco isolado.",
);
assert.match(
  new URL(url).pathname,
  /^\/es_aceite_[0-9]+_[0-9]+$/,
  "Use apenas o banco novo do executor isolado.",
);
const servicos = [new PrismaService(), new PrismaService()];
const repos = servicos.map((s) => new RepositorioObrasPrisma(s));
const u = {
  id: randomUUID(),
  nome: "Administrador de ensaio",
  email: null,
  perfis: ["administrador"],
};
const diretorio = {
  obter: async () => ({ id: u.id, nome: u.nome, ativo: true, perfis: u.perfis }),
};
const apps = repos.map((r) => new ObraAplicacao(r, diretorio));
let dono;
before(async () => {
  dono = await repos[0].cadastrarProprietario({
    tipoPessoa: "Física",
    nome: "Proprietária PR53",
    documento: String(BigInt("0x" + randomUUID().replaceAll("-", "").slice(0, 12)))
      .padStart(11, "0")
      .slice(-11),
  });
  assert.ok(dono);
});
after(async () => {
  await Promise.all(servicos.map((s) => s.onModuleDestroy()));
});
function dados(nome) {
  return {
    nome,
    tipo: "residencial",
    cidade: "Aracaju",
    uf: "SE",
    inicioPrevisto: "2027-01-10",
    terminoPrevisto: "2027-12-20",
    logradouro: "Rua de ensaio",
    numero: "1",
    bairro: "Centro",
    cep: "49000000",
    proprietarioId: dono,
  };
}
function sincronizarPrevias() {
  const originais = repos.map((r) => r.existeAtivaComNome.bind(r));
  let chegaram = 0,
    liberar;
  const todos = new Promise((resolve) => {
    liberar = resolve;
  });
  repos.forEach((r, i) => {
    r.existeAtivaComNome = async (...args) => {
      const resultado = await originais[i](...args);
      if (++chegaram === 2) liberar();
      // Falhar cedo caso uma operação não chegue à consulta (não deixar lock pendurado).
      let timer;
      try {
        await Promise.race([
          todos,
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error("Barreira não alcançada")), 3000);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
      return resultado;
    };
  });
  return () =>
    repos.forEach((r, i) => {
      r.existeAtivaComNome = originais[i];
    });
}
async function obrasCom(tag) {
  return servicos[0].cliente.obra.findMany({
    where: { nome: { contains: tag, mode: "insensitive" } },
    orderBy: { codigo: "asc" },
  });
}
test("PostgreSQL: duas conexões cadastram um só nome normalizado, sem consumir sequência ou histórico do perdedor", async () => {
  const ano = new Date().getFullYear();
  const antes = await servicos[0].cliente.sequenciaObra.findUnique({ where: { ano } });
  const tag = randomUUID();
  const d = dados(`Café ${tag}`);
  const restaurar = sincronizarPrevias();
  let r;
  try {
    r = await Promise.all([
      cadastrarObra(repos[0], u, d),
      cadastrarObra(repos[1], u, { ...d, nome: ` CAFE   ${tag.toUpperCase()} ` }),
    ]);
  } finally {
    restaurar();
  }
  assert.deepEqual(r.map((x) => x.tipo).sort(), ["Cadastrada", "NomeEmUso"]);
  const obras = await obrasCom(tag);
  assert.equal(obras.length, 1);
  assert.equal(
    (await servicos[0].cliente.sequenciaObra.findUnique({ where: { ano } })).ultimo,
    (antes?.ultimo ?? 0) + 1,
  );
  assert.equal(
    await servicos[0].cliente.vinculoObra.count({ where: { obraCodigo: obras[0].codigo } }),
    1,
  );
  assert.equal(
    await servicos[0].cliente.historicoObra.count({ where: { obraCodigo: obras[0].codigo } }),
    1,
  );
});
test("PostgreSQL: alteração e cadastro concorrentes disputam a mesma chave normalizada", async () => {
  const tag = randomUUID();
  const codigo = await repos[0].cadastrar(dados(`Origem ${randomUUID()}`), u.id);
  assert.ok(codigo);
  const d = dados(`Café ${tag}`);
  const restaurar = sincronizarPrevias();
  let r;
  try {
    r = await Promise.all([
      apps[0].alterarDadosGerais(u, codigo, d, 0),
      cadastrarObra(repos[1], u, { ...d, nome: `CAFE ${tag.toUpperCase()}` }),
    ]);
  } finally {
    restaurar();
  }
  assert.equal(r.filter((x) => x.tipo === "NomeEmUso").length, 1);
  assert.ok(r.some((x) => ["Cadastrada", "DadosAlterados"].includes(x.tipo)));
  assert.equal((await obrasCom(tag)).length, 1);
  const atual = await servicos[0].cliente.obra.findUniqueOrThrow({ where: { codigo } });
  assert.equal(atual.versao, r[0].tipo === "DadosAlterados" ? 1 : 0);
  assert.equal(
    await servicos[0].cliente.historicoObra.count({ where: { obraCodigo: codigo } }),
    r[0].tipo === "DadosAlterados" ? 2 : 1,
  );
});
test("PostgreSQL: duas alterações concorrentes não gravam nomes equivalentes", async () => {
  const tag = randomUUID();
  const codigos = await Promise.all(
    repos.map((r) => r.cadastrar(dados(`Inicial ${randomUUID()}`), u.id)),
  );
  const restaurar = sincronizarPrevias();
  let r;
  try {
    r = await Promise.all(
      apps.map((a, i) =>
        a.alterarDadosGerais(u, codigos[i], dados(`${i === 0 ? "Café" : "CAFE"} ${tag}`), 0),
      ),
    );
  } finally {
    restaurar();
  }
  assert.deepEqual(r.map((x) => x.tipo).sort(), ["DadosAlterados", "NomeEmUso"]);
  assert.equal((await obrasCom(tag)).length, 1);
});
test("PostgreSQL: nome de Obra encerrada pode ser reutilizado", async () => {
  for (const situacao of ["Concluída", "Cancelada"]) {
    const d = dados(`Encerrada ${randomUUID()}`);
    const codigo = await repos[0].cadastrar(d, u.id);
    await servicos[0].cliente.obra.update({ where: { codigo }, data: { situacao } });
    const novo = await cadastrarObra(repos[1], u, d);
    assert.equal(novo.tipo, "Cadastrada");
  }
});
test("PostgreSQL: falha de histórico reverte Obra/seq/vínculo e libera o nome para nova tentativa", async () => {
  const d = dados(`Rollback ${randomUUID()}`);
  const ano = new Date().getFullYear();
  const antes = await servicos[0].cliente.sequenciaObra.findUnique({ where: { ano } });
  const fake = {
    cliente: {
      $transaction: (f, opcoes) =>
        servicos[0].cliente.$transaction(
          (tx) =>
            f(
              new Proxy(tx, {
                get(target, chave) {
                  if (chave === "historicoObra")
                    return new Proxy(target.historicoObra, {
                      get(h, m) {
                        if (m === "create")
                          return async () => {
                            throw new Error("Falha de histórico injetada");
                          };
                        return h[m];
                      },
                    });
                  return target[chave];
                },
              }),
            ),
          opcoes,
        ),
    },
  };
  await assert.rejects(
    () => new RepositorioObrasPrisma(fake).cadastrar(d, u.id),
    /Falha de histórico/,
  );
  assert.equal(await servicos[0].cliente.obra.count({ where: { nome: d.nome } }), 0);
  assert.deepEqual(await servicos[0].cliente.sequenciaObra.findUnique({ where: { ano } }), antes);
  assert.equal((await cadastrarObra(repos[1], u, d)).tipo, "Cadastrada");
});
