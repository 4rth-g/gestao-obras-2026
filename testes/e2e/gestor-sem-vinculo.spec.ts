import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { entrarPerfil } from "./apoio-perfis.ts";
import { bancoManutencao } from "./apoio-manutencao.ts";

test("P11: Gestor sem vínculo consulta Compras/Agenda; emissão, reserva, alocação e Planejamento seguem restritos", async ({
  page,
}) => {
  const gestor = await entrarPerfil(page, "gestor.dev");
  const obra = `GV-${randomUUID().slice(0, 8)}`;
  const db = bancoManutencao();
  await db.connect();
  try {
    await db.query(
      "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES($1,$2,'residencial','Aracaju','SE','2026-01-01','2099-12-31')",
      [obra, `Gestor sem vínculo ${obra}`],
    );
    expect(
      (
        await db.query(
          "SELECT id FROM vinculo_obra WHERE obra_codigo=$1 AND usuario_id=$2 AND revogado_em IS NULL",
          [obra, gestor.id],
        )
      ).rowCount,
    ).toBe(0);
  } finally {
    await db.end();
  }
  const api = "http://127.0.0.1:3000/api";
  const consulta = await page.request.get(`${api}/obras/${obra}/compras/pedidos`, {
    headers: gestor.headers,
  });
  expect(consulta.status()).toBe(200);
  expect(await consulta.json()).toEqual({ pedidos: [], podeOperar: false });
  for (const caminho of ["compras/obras", "ferramentas/obras"]) {
    const r = await page.request.get(`${api}/${caminho}`, { headers: gestor.headers });
    expect(r.status()).toBe(200);
    expect(await r.json()).toEqual(
      expect.arrayContaining([expect.objectContaining({ codigo: obra })]),
    );
  }
  const agenda = await page.request.get(`${api}/ferramentas/obras/${obra}/agenda`, {
    headers: gestor.headers,
  });
  expect(agenda.status()).toBe(200);
  expect(await agenda.json()).toMatchObject({
    tipo: "AgendaConsultada",
    podeReservar: false,
    podeAlocar: false,
    podeBloquear: true,
    atividades: [],
    operadores: [],
  });
  for (const caminho of [
    `obras/${obra}/compras/pedidos`,
    `ferramentas/obras/${obra}/agenda/reservas`,
    `ferramentas/obras/${obra}/agenda/alocacoes`,
  ]) {
    expect(
      (
        await page.request.post(`${api}/${caminho}`, { headers: gestor.headers, data: {} })
      ).status(),
    ).toBe(403);
  }
  const pex = await page.request.get(`${api}/planejamento/obras`, { headers: gestor.headers });
  expect(pex.status()).toBe(200);
  expect(JSON.stringify(await pex.json())).not.toContain(obra);
});
