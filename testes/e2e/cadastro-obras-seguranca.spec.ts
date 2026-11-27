import { randomInt, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

test.setTimeout(60000);
function cpf() {
  const d = Array.from({ length: 9 }, () => randomInt(10));
  for (const p of [10, 11]) d.push(((d.reduce((s, n, i) => s + n * (p - i), 0) * 10) % 11) % 10);
  return d.join("");
}
async function preparar(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.locator("#username").fill("admin.dev");
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  const headers = await page.evaluate(() => {
    const chave = Object.keys(sessionStorage).find((k) => k.startsWith("oidc.user:"));
    if (!chave) throw new Error("Sessão ausente");
    return { authorization: `Bearer ${JSON.parse(sessionStorage.getItem(chave)!).access_token}` };
  });
  const api = "http://127.0.0.1:3000/api";
  const r = await page.request.post(`${api}/proprietarios`, {
    headers,
    data: { tipoPessoa: "Física", nome: "Proprietária de ensaio PR53", documento: cpf() },
  });
  expect(r.status()).toBe(201);
  const proprietarioId = (await r.json()).id as string;
  const dados = {
    nome: `Obra PR53 ${randomUUID()}`,
    tipo: "residencial",
    cidade: "Aracaju",
    uf: "SE",
    inicioPrevisto: "2027-01-10",
    terminoPrevisto: "2027-12-20",
    logradouro: "Rua de ensaio",
    numero: "1",
    bairro: "Centro",
    cep: "49000000",
    proprietarioId,
  };
  return { api, headers, dados };
}
test("PR53: cadastro e alteração recusam proprietário malformado com 400 e preservam dados", async ({
  page,
}) => {
  const f = await preparar(page);
  const endpoint = `${f.api}/obras`;
  const invalido = await page.request.post(endpoint, {
    headers: f.headers,
    data: { ...f.dados, proprietarioId: "nao-e-uuid" },
  });
  expect(invalido.status()).toBe(400);
  expect(await invalido.json()).toMatchObject({
    tipo: "CamposInvalidos",
    erros: { proprietarioId: expect.any(String) },
  });
  const inexistente = await page.request.post(endpoint, {
    headers: f.headers,
    data: { ...f.dados, proprietarioId: randomUUID() },
  });
  expect(inexistente.status()).toBe(400);
  expect(await inexistente.json()).toMatchObject({
    tipo: "CamposInvalidos",
    erros: { proprietarioId: "Proprietário não encontrado" },
  });
  const criada = await page.request.post(endpoint, { headers: f.headers, data: f.dados });
  expect(criada.status()).toBe(201);
  const codigo = (await criada.json()).codigo as string;
  const alteracao = await page.request.put(`${endpoint}/${codigo}/dados-gerais`, {
    headers: f.headers,
    data: { ...f.dados, versao: 0, proprietarioId: "nao-e-uuid" },
  });
  expect(alteracao.status()).toBe(400);
  expect(await alteracao.json()).toMatchObject({
    tipo: "CamposInvalidos",
    erros: { proprietarioId: expect.any(String) },
  });
  const consulta = await page.request.get(`${endpoint}/${codigo}`, { headers: f.headers });
  expect(consulta.status()).toBe(200);
  expect(await consulta.json()).toMatchObject({ versao: 0, nome: f.dados.nome });
});
test("PR53: HTTP concorrente recusa nomes equivalentes no cadastro e na alteração versus cadastro", async ({
  page,
}) => {
  const f = await preparar(page);
  const endpoint = `${f.api}/obras`;
  const tag = randomUUID();
  const nomes = [`Café ${tag}`, ` CAFE   ${tag.toUpperCase()} `];
  const r = await Promise.all(
    nomes.map((nome) =>
      page.request.post(endpoint, { headers: f.headers, data: { ...f.dados, nome } }),
    ),
  );
  expect(r.map((x) => x.status()).sort()).toEqual([201, 409]);
  const perdedor = r.find((x) => x.status() === 409)!;
  expect(await perdedor.json()).toMatchObject({ tipo: "NomeEmUso" });
  const origem = await page.request.post(endpoint, { headers: f.headers, data: f.dados });
  expect(origem.status()).toBe(201);
  const codigo = (await origem.json()).codigo as string;
  const alvo = randomUUID();
  const disputa = await Promise.all([
    page.request.put(`${endpoint}/${codigo}/dados-gerais`, {
      headers: f.headers,
      data: { ...f.dados, nome: `Café ${alvo}`, versao: 0 },
    }),
    page.request.post(endpoint, {
      headers: f.headers,
      data: { ...f.dados, nome: `CAFE ${alvo.toUpperCase()}` },
    }),
  ]);
  expect(disputa.filter((x) => x.status() === 409)).toHaveLength(1);
  expect(disputa.filter((x) => [200, 201].includes(x.status()))).toHaveLength(1);
  expect(await disputa.find((x) => x.status() === 409)!.json()).toMatchObject({
    tipo: "NomeEmUso",
  });
});
