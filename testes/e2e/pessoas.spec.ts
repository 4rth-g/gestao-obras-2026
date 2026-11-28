import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomInt, randomUUID } from "node:crypto";
import { bancoManutencao } from "./apoio-manutencao.ts";
function cpfNovo() {
  const v = String(randomInt(100000000, 999999999)).split("").map(Number);
  for (const n of [9, 10]) {
    const soma = v.reduce((s, d, i) => s + d * (n + 1 - i), 0);
    v.push(((soma * 10) % 11) % 10);
  }
  return v.join("");
}
async function entrar(page: Page, usuario = "gestor.dev") {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.locator("#username").fill(usuario);
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  return page.evaluate(() => {
    const k = Object.keys(sessionStorage).find((k) => k.startsWith("oidc.user:"));
    if (!k) throw new Error("Sessão ausente");
    return (JSON.parse(sessionStorage.getItem(k)!) as { access_token: string }).access_token;
  });
}
test("UC-PES-01: cadastra e altera Pessoa, qualificações e Equipe mantendo histórico", async ({
  page,
}) => {
  const token = await entrar(page);
  const sufixo = randomUUID().slice(0, 8);
  const nome = `Maria ${sufixo}`;
  const equipe = `Equipe ${sufixo}`;
  const funcao = `Pedreiro ${sufixo}`;
  const headers = { authorization: `Bearer ${token}` };
  await page.getByRole("link", { name: "Pessoas e Equipes", exact: true }).click();
  await page.getByLabel("Nome da função", { exact: true }).fill(funcao);
  await page.getByRole("button", { name: "Adicionar função", exact: true }).click();
  await expect(page.getByRole("option", { name: funcao, exact: true })).toHaveCount(1);
  await page.getByLabel("Nome da Pessoa", { exact: true }).fill(nome);
  await page.getByLabel("CPF", { exact: true }).fill(cpfNovo());
  await page.getByLabel("Função", { exact: true }).selectOption({ label: funcao });
  await page.getByLabel("Valor diário de referência (R$)", { exact: true }).fill("123.45");
  await page.getByRole("button", { name: "Adicionar qualificação", exact: true }).click();
  await page.getByLabel("Nome da qualificação 1", { exact: true }).fill("NR-35");
  await page.getByLabel("Validade da qualificação 1", { exact: true }).fill("2027-12-31");
  await page.getByRole("button", { name: "Salvar Pessoa", exact: true }).click();
  await expect(
    page.getByRole("button", { name: `Editar Pessoa ${nome}`, exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: `Editar Pessoa ${nome}`, exact: true }).click();
  await expect(page.getByLabel("Valor diário de referência (R$)", { exact: true })).toHaveValue(
    "123.45",
  );
  await expect(page.getByLabel("Validade da qualificação 1", { exact: true })).toHaveValue(
    "2027-12-31",
  );
  await page.getByLabel("Nome da Pessoa", { exact: true }).fill(`${nome} Atualizada`);
  await page.getByRole("button", { name: "Salvar Pessoa", exact: true }).click();
  const nomeAtual = `${nome} Atualizada`;
  await expect(
    page.getByRole("button", { name: `Editar Pessoa ${nomeAtual}`, exact: true }),
  ).toBeVisible();
  const response = await page.request.get("/api/pessoas", { headers });
  const c = (await response.json()).catalogo;
  const primeira = c.pessoas.find((p: { nome: string }) => p.nome === nomeAtual);
  const f = c.funcoes.find((f: { nome: string }) => f.nome === funcao);
  const outra = `Joana ${sufixo}`;
  expect(
    (
      await page.request.post("/api/pessoas/pessoa", {
        headers,
        data: {
          dados: {
            nome: outra,
            cpf: cpfNovo(),
            funcaoId: f.id,
            diariaCentavos: 0,
            ativo: true,
            qualificacoes: [],
          },
        },
      })
    ).ok(),
  ).toBe(true);
  await page.reload();
  await page.getByLabel("Nome da Equipe", { exact: true }).fill(equipe);
  const membros = page.getByRole("group", { name: "Membros da Equipe", exact: true });
  await membros.getByRole("checkbox", { name: nomeAtual, exact: true }).check();
  await membros.getByRole("checkbox", { name: outra, exact: true }).check();
  await page.getByLabel("Líder da Equipe", { exact: true }).selectOption({ label: nomeAtual });
  await page.getByRole("button", { name: "Salvar Equipe", exact: true }).click();
  await expect(
    page.getByRole("button", { name: `Editar Equipe ${equipe}`, exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: `Editar Equipe ${equipe}`, exact: true }).click();
  await membros.getByRole("checkbox", { name: outra, exact: true }).uncheck();
  await page.getByRole("button", { name: "Salvar Equipe", exact: true }).click();
  await expect(
    page
      .getByRole("group", { name: "Dados da Equipe", exact: true })
      .getByLabel("Nome da Equipe", { exact: true }),
  ).toHaveValue("");
  const lista = page.getByRole("region", { name: "Lista de Equipes", exact: true });
  await expect(lista).toContainText(outra);
  await expect(lista).toContainText("Saída:");
  const atualizado = (await (await page.request.get("/api/pessoas", { headers })).json()).catalogo;
  const e = atualizado.equipes.find((e: { nome: string }) => e.nome === equipe);
  expect(e.membros).toEqual([primeira.id]);
  expect(e.historico.filter((m: { fim: string | null }) => m.fim !== null)).toHaveLength(1);
  const b = bancoManutencao();
  await b.connect();
  try {
    const sql = await b.query("SELECT diaria::text FROM pessoa WHERE id=$1", [primeira.id]);
    expect(sql.rows[0].diaria).toBe("123.45");
  } finally {
    await b.end();
  }
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
});
test("UC-PES-01: CPF concorrente, versão obsoleta e rollback da Equipe", async ({ page }) => {
  const token = await entrar(page, "admin.dev");
  const headers = { authorization: `Bearer ${token}` };
  const f = await page.request.post("/api/pessoas/funcao", {
    headers,
    data: { dados: { nome: `Função ${randomUUID()}`, ativo: true } },
  });
  const funcaoId = (await f.json()).id;
  const dados = {
    nome: "Pessoa concorrente",
    cpf: cpfNovo(),
    funcaoId,
    diariaCentavos: 1,
    ativo: true,
    qualificacoes: [],
  };
  const respostas = await Promise.all(
    [1, 2].map(() => page.request.post("/api/pessoas/pessoa", { headers, data: { dados } })),
  );
  expect(respostas.map((r) => r.status()).sort()).toEqual([201, 409]);
  const id = (await respostas.find((r) => r.status() === 201)!.json()).id;
  expect(
    (
      await page.request.put(`/api/pessoas/pessoa/${id}`, {
        headers,
        data: { versao: 1, dados: { ...dados, ativo: false } },
      })
    ).ok(),
  ).toBe(true);
  const obsoleto = await page.request.put(`/api/pessoas/pessoa/${id}`, {
    headers,
    data: { versao: 1, dados },
  });
  expect(obsoleto.status()).toBe(409);
  expect((await obsoleto.json()).tipo).toBe("Conflito");
  const repetido = await page.request.post("/api/pessoas/pessoa", { headers, data: { dados } });
  expect(repetido.status()).toBe(409);
  const equipeId = randomUUID();
  const b = bancoManutencao();
  await b.connect();
  try {
    await b.query("BEGIN");
    await b.query("INSERT INTO equipe(id,nome,lider_id) VALUES ($1,'Equipe inválida',$2)", [
      equipeId,
      id,
    ]);
    await expect(b.query("COMMIT")).rejects.toThrow();
    await b.query("ROLLBACK");
    expect((await b.query("SELECT id FROM equipe WHERE id=$1", [equipeId])).rowCount).toBe(0);
  } finally {
    await b.end();
  }
});
test("UC-PES-01: Padrão não consulta dados pessoais nem diárias e não grava", async ({ page }) => {
  const token = await entrar(page, "padrao.dev");
  const headers = { authorization: `Bearer ${token}` };
  const consulta = await page.request.get("/api/pessoas", { headers });
  expect(consulta.status()).toBe(403);
  expect(await consulta.text()).not.toContain("diariaCentavos");
  const escrita = await page.request.post("/api/pessoas/funcao", {
    headers,
    data: { dados: { nome: "Tentativa indevida", ativo: true } },
  });
  expect(escrita.status()).toBe(403);
  await page.getByRole("link", { name: "Pessoas e Equipes", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Seu perfil não permite");
});
