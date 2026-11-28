import { test, expect } from "@jest/globals";
import { podeManterMaquinario } from "./consulta-locacao.ts";
const u = { id: crypto.randomUUID(), nome: "Gestor", email: null, perfis: ["gestor" as const] };
test("gestor ativo mantém maquinário", async () => {
  expect(
    await podeManterMaquinario(u, { consultar: async () => ({ ativo: true, perfis: ["gestor"] }) }),
  ).toBe(true);
});
test.each(["inativo", "revogado", "ausente"])(
  "JWT de Gestor não supera estado %s",
  async (caso) => {
    expect(
      await podeManterMaquinario(u, {
        consultar: async () =>
          caso === "ausente"
            ? undefined
            : { ativo: caso !== "inativo", perfis: caso === "revogado" ? ["padrao"] : ["gestor"] },
      }),
    ).toBe(false);
  },
);
