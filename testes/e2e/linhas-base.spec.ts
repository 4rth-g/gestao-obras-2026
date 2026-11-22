import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { bancoManutencao, prepararManutencao } from "./apoio-manutencao.ts";
const raiz = "http://127.0.0.1:3000/api/planejamento/obras";
async function previa(page: Page, obra: string, token: string) {
  const r = await page.request.get(`${raiz}/${obra}/linhas-base/previa`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(r.status()).toBe(200);
  return (await r.json()) as { revisao: string; problemas: unknown[] };
}
async function abrir(page: Page, obra: string) {
  await page.getByRole("link", { name: "Linhas de base", exact: true }).click();
  await page.getByLabel("Obra das linhas de base", { exact: true }).selectOption(obra);
  await expect(page.getByRole("button", { name: "Validar plano" })).toBeVisible();
}
test("UC-PEX-03: aprova cópia imutável, protege Etapas e compara com o vigente", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  await abrir(page, f.obra);
  await page.getByRole("button", { name: "Validar plano" }).click();
  await page.getByLabel("Nome da linha de base", { exact: true }).fill("Plano inicial aprovado");
  await page.getByRole("button", { name: "Aprovar linha de base", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Linha de base 1 aprovada." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Comparar linha de base 1", exact: true }).click();
  await expect(
    page.getByText("Nenhuma diferença de planejamento ou escopo.", { exact: true }),
  ).toBeVisible();
  const b = bancoManutencao();
  await b.connect();
  let linhaId: string;
  try {
    const l = (await b.query("SELECT * FROM linha_base WHERE obra_codigo=$1", [f.obra])).rows[0];
    linhaId = l.id;
    expect(l.autor_id).toBe(f.usuarioId);
    expect(l.plano.atividades[0].nome).toBe("Escavação");
    expect(
      (
        await b.query(
          "SELECT * FROM referencia_etapa WHERE obra_codigo=$1 AND etapa_id=$2 AND origem='LinhaBase' AND chave=$3",
          [f.obra, f.vazia, `linha-base:${l.id}`],
        )
      ).rowCount,
    ).toBe(1);
    expect(
      (
        await b.query(
          "SELECT * FROM historico_plano WHERE obra_codigo=$1 AND acao='Linha de base aprovada'",
          [f.obra],
        )
      ).rowCount,
    ).toBe(1);
    for (const sql of [
      "UPDATE linha_base SET nome='Alterado' WHERE id=$1",
      "DELETE FROM linha_base WHERE id=$1",
    ]) {
      await expect(b.query(sql, [l.id])).rejects.toThrow(/imutável/);
    }
    await expect(b.query("TRUNCATE linha_base")).rejects.toThrow(/imutável/);
  } finally {
    await b.end();
  }
  const headers = { authorization: `Bearer ${f.token}` };
  const edicao = await page.request.patch(`${raiz}/${f.obra}/atividades/${f.atividade}`, {
    headers,
    data: {
      versao: 1,
      etapaId: f.etapa,
      nome: "Escavação revisada",
      inicioPlanejado: "2027-01-05",
      terminoPlanejado: "2027-01-08",
      peso: 1,
      prioridade: "Normal",
      responsavelId: f.usuarioId,
    },
  });
  expect(edicao.status()).toBe(200);
  const exclusao = await page.request.delete(`${raiz}/${f.obra}/etapas/${f.vazia}`, {
    headers,
    data: { versao: 1 },
  });
  expect(exclusao.status()).toBe(409);
  for (const method of ["patch", "delete"] as const) {
    expect([404, 405]).toContain(
      (
        await page.request[method](`${raiz}/${f.obra}/linhas-base/${linhaId}`, {
          headers,
          data: { nome: "Indevido" },
        })
      ).status(),
    );
  }
  await page.getByRole("button", { name: "Atualizar comparação", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Escavação revisada", exact: true })).toBeVisible();
  await expect(
    page.getByRole("rowheader", { name: "Duração (dias úteis)", exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Comparar linha de base 1", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Escavação", exact: true })).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
});
test("RF-PEX-17/18: conflito temporal e responsável revogado impedem aprovação", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  const b = bancoManutencao();
  await b.connect();
  try {
    const segunda = randomUUID();
    await b.query(
      "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id) VALUES ($1,$2,$3,'PEX-ATI-0002','Sucessora','2027-01-04','2027-01-08',1,'Normal',$4)",
      [segunda, f.obra, f.etapa, f.usuarioId],
    );
    await b.query(
      "INSERT INTO dependencia(id,obra_codigo,predecessora_id,sucessora_id,tipo) VALUES ($1,$2,$3,$4,'Término-Início')",
      [randomUUID(), f.obra, f.atividade, segunda],
    );
    await abrir(page, f.obra);
    await page.getByRole("button", { name: "Validar plano" }).click();
    await expect(page.getByRole("alert")).toContainText("dia(s) útil(eis)");
    expect(
      await page.getByRole("button", { name: "Aprovar linha de base", exact: true }).count(),
    ).toBe(0);
    const p = await previa(page, f.obra, f.token);
    const r = await page.request.post(`${raiz}/${f.obra}/linhas-base`, {
      headers: { authorization: `Bearer ${f.token}` },
      data: { nome: "Inválido", revisao: p.revisao },
    });
    expect(r.status()).toBe(409);
    expect(await r.json()).toMatchObject({ tipo: "PlanoInvalido" });
    await b.query("DELETE FROM dependencia WHERE obra_codigo=$1", [f.obra]);
    await b.query("UPDATE vinculo_obra SET revogado_em=now() WHERE obra_codigo=$1", [f.obra]);
    const revogada = await previa(page, f.obra, f.token);
    expect(revogada.problemas).toEqual(
      expect.arrayContaining([expect.objectContaining({ campo: "responsavelId" })]),
    );
    expect(
      (await b.query("SELECT * FROM linha_base WHERE obra_codigo=$1", [f.obra])).rowCount,
    ).toBe(0);
  } finally {
    await b.end();
  }
});
test("RF-PEX-39: plano modificado após prévia preserva nome e exige revalidação", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  await abrir(page, f.obra);
  await page.getByRole("button", { name: "Validar plano" }).click();
  await page.getByLabel("Nome da linha de base").fill("Plano revisado");
  const b = bancoManutencao();
  await b.connect();
  try {
    await b.query("UPDATE etapa SET nome='Etapa alterada',versao=versao+1 WHERE id=$1", [f.etapa]);
  } finally {
    await b.end();
  }
  await page.getByRole("button", { name: "Aprovar linha de base", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Valide novamente");
  expect(
    await page.getByRole("button", { name: "Aprovar linha de base", exact: true }).count(),
  ).toBe(0);
  await page.getByRole("button", { name: "Validar plano" }).click();
  await expect(page.getByLabel("Nome da linha de base")).toHaveValue("Plano revisado");
  await page.getByRole("button", { name: "Aprovar linha de base", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Linha de base 1 aprovada." }),
  ).toBeVisible();
});
test("Aprovações concorrentes não duplicam prévia e numeração segue por Obra", async ({ page }) => {
  const f = await prepararManutencao(page);
  const p = await previa(page, f.obra, f.token);
  const headers = { authorization: `Bearer ${f.token}` };
  const respostas = await Promise.all(
    [1, 2].map((n) =>
      page.request.post(`${raiz}/${f.obra}/linhas-base`, {
        headers,
        data: { nome: `Plano concorrente ${n}`, revisao: p.revisao },
      }),
    ),
  );
  expect(respostas.map((r) => r.status()).sort()).toEqual([201, 409]);
  expect(await respostas.find((r) => r.status() === 409)!.json()).toMatchObject({
    tipo: "Conflito",
  });
  const p2 = await previa(page, f.obra, f.token);
  const segunda = await page.request.post(`${raiz}/${f.obra}/linhas-base`, {
    headers,
    data: { nome: "Segunda aprovação", revisao: p2.revisao },
  });
  expect(segunda.status()).toBe(201);
  expect(await segunda.json()).toMatchObject({ linhaBase: { numero: 2 } });
  const b = bancoManutencao();
  await b.connect();
  try {
    expect(
      (
        await b.query("SELECT numero FROM linha_base WHERE obra_codigo=$1 ORDER BY numero", [
          f.obra,
        ])
      ).rows,
    ).toEqual([{ numero: 1 }, { numero: 2 }]);
    expect(
      (
        await b.query(
          "SELECT * FROM historico_plano WHERE obra_codigo=$1 AND acao='Linha de base aprovada'",
          [f.obra],
        )
      ).rowCount,
    ).toBe(2);
  } finally {
    await b.end();
  }
});
