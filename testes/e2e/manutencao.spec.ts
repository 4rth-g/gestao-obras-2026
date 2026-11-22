import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { bancoManutencao, prepararManutencao } from "./apoio-manutencao.ts";

test("UC-PEX-01: edita estrutura, protege Etapas e cancela Atividade mantendo histórico", async ({
  page,
}) => {
  const fixture = await prepararManutencao(page);
  const etapa = page.getByRole("listitem").filter({ hasText: "PEX-ETA-001 —" });
  await etapa.getByRole("button", { name: "Editar etapa", exact: true }).click();
  await etapa.getByLabel("Nome na edição", { exact: true }).fill("Fundação revisada");
  await etapa.getByRole("button", { name: "Salvar alterações", exact: true }).click();
  await expect(etapa.getByRole("status")).toHaveText("Alterações salvas.");
  const atividade = page.getByRole("listitem").filter({ hasText: "PEX-ATI-0001 —" });
  await atividade.getByRole("button", { name: "Editar atividade", exact: true }).click();
  await atividade.getByLabel("Nome na edição", { exact: true }).fill("Escavação revisada");
  await atividade.getByRole("button", { name: "Salvar alterações", exact: true }).click();
  await expect(atividade.getByRole("status")).toHaveText("Alterações salvas.");
  await etapa.getByRole("button", { name: "Excluir etapa", exact: true }).click();
  await etapa.getByRole("button", { name: "Confirmar exclusão da etapa", exact: true }).click();
  await expect(etapa.getByRole("status")).toContainText("não pode ser excluída");
  const referencia = page.getByRole("listitem").filter({ hasText: "PEX-ETA-003 —" });
  await referencia.getByRole("button", { name: "Excluir etapa", exact: true }).click();
  await referencia
    .getByRole("button", { name: "Confirmar exclusão da etapa", exact: true })
    .click();
  await expect(referencia.getByRole("status")).toContainText("não pode ser excluída");
  const vazia = page.getByRole("listitem").filter({ hasText: "PEX-ETA-002 —" });
  await vazia.getByRole("button", { name: "Excluir etapa", exact: true }).click();
  await vazia.getByRole("button", { name: "Confirmar exclusão da etapa", exact: true }).click();
  await expect(vazia).toHaveCount(0);
  await atividade.getByRole("button", { name: "Cancelar atividade", exact: true }).click();
  await atividade.getByLabel("Justificativa do cancelamento").fill("curto");
  await atividade
    .getByRole("button", { name: "Confirmar cancelamento da atividade", exact: true })
    .click();
  await expect(atividade.getByRole("alert")).toHaveText("Mínimo de 10 caracteres.");
  await atividade
    .getByLabel("Justificativa do cancelamento")
    .fill("Cancelamento por revisão técnica do projeto.");
  await atividade
    .getByRole("button", { name: "Confirmar cancelamento da atividade", exact: true })
    .click();
  await expect(atividade.getByText(/Atividade cancelada ·/)).toBeVisible();
  await expect(
    atividade.getByRole("button", { name: "Editar atividade", exact: true }),
  ).toHaveCount(0);
  await etapa.getByRole("button", { name: "Confirmar exclusão da etapa", exact: true }).click();
  await expect(etapa.getByRole("status")).toContainText("não pode ser excluída");
  await page.reload();
  await page.getByLabel("Obra", { exact: true }).selectOption(fixture.obra);
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: "PEX-ATI-0001 — Escavação revisada" })
      .getByText(/Atividade cancelada ·/),
  ).toBeVisible();
  const banco = bancoManutencao();
  await banco.connect();
  try {
    const registro = (
      await banco.query(
        "SELECT codigo,versao,progresso,inicio_real,cancelada,motivo_cancelamento FROM atividade WHERE id=$1",
        [fixture.atividade],
      )
    ).rows[0];
    expect(registro.codigo).toBe("PEX-ATI-0001");
    expect(registro.versao).toBe(3);
    expect(Number(registro.progresso)).toBe(40);
    expect(registro.inicio_real).toBeTruthy();
    expect(registro.cancelada).toBe(true);
    const historico = await banco.query(
      "SELECT acao,autor_id FROM historico_plano WHERE obra_codigo=$1 ORDER BY instante",
      [fixture.obra],
    );
    expect(historico.rows.map((r) => r.acao).sort()).toEqual(
      ["Atividade alterada", "Atividade cancelada", "Etapa alterada", "Etapa excluída"].sort(),
    );
    expect(historico.rows.every((r) => r.autor_id === fixture.usuarioId)).toBe(true);
  } finally {
    await banco.end();
  }
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
});

test("UC-PEX-01: rejeita formulário desatualizado e permite recarregar antes de salvar", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  const card = page.getByRole("listitem").filter({ hasText: "PEX-ETA-002 —" });
  await card.getByRole("button", { name: "Editar etapa", exact: true }).click();
  await card.getByLabel("Nome na edição", { exact: true }).fill("Nome local não salvo");
  const url = `http://127.0.0.1:3000/api/planejamento/obras/${f.obra}/etapas/${f.vazia}`;
  const resposta = await page.request.patch(url, {
    headers: { authorization: `Bearer ${f.token}` },
    data: {
      versao: 1,
      nome: "Nome concorrente",
      descricao: "",
      ordem: 2,
      peso: 1,
      inicioPlanejado: "2027-01-04",
      terminoPlanejado: "2027-02-26",
    },
  });
  expect(resposta.status()).toBe(200);
  await card.getByRole("button", { name: "Salvar alterações", exact: true }).click();
  await expect(card.getByRole("status")).toContainText("alterado por outra pessoa");
  await expect(card.getByLabel("Nome na edição", { exact: true })).toHaveValue(
    "Nome local não salvo",
  );
  page.once("dialog", (dialog) => dialog.accept());
  await card.getByRole("button", { name: "Recarregar dados atuais", exact: true }).click();
  await expect(card.getByLabel("Nome na edição", { exact: true })).toHaveValue("Nome concorrente");
  await card.getByLabel("Nome na edição", { exact: true }).fill("Nome revisado após recarga");
  await card.getByRole("button", { name: "Salvar alterações", exact: true }).click();
  await expect(card.getByRole("status")).toHaveText("Alterações salvas.");
  const banco = bancoManutencao();
  await banco.connect();
  try {
    const r = (await banco.query("SELECT nome,versao FROM etapa WHERE id=$1", [f.vazia])).rows[0];
    expect(r).toMatchObject({ nome: "Nome revisado após recarga", versao: 3 });
    expect(
      (await banco.query("SELECT * FROM historico_plano WHERE obra_codigo=$1", [f.obra])).rowCount,
    ).toBe(2);
  } finally {
    await banco.end();
  }
});
