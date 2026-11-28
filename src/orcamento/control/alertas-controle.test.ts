import { expect, test } from "@jest/globals";
import { receberAlertaControle, type RepositorioAlertasControle } from "./alertas-controle.ts";
import type { ConsultaObrasPlanejamento, ContextoObraPlanejamento } from "./fonte-obras.ts";
const id = "11111111-1111-4111-8111-111111111111";
const u = { id, nome: "Integrante", email: null, perfis: ["padrao" as const] };
const evento = {
  obra: "OBRA",
  ocorrenciaId: id,
  chaveOrigem: "OC-2026-001",
  estimativaCentavos: 12345,
  mensagem: "Impacto sob análise",
};
function preparar() {
  const c: ContextoObraPlanejamento = {
    codigo: "OBRA",
    nome: "Obra",
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    usuario: { id, ativo: true, administrador: false, gestor: false },
    papeis: ["Integrante da equipe"],
  };
  const salvos: unknown[] = [];
  const repo: RepositorioAlertasControle = {
    exigirTransacao: () => {},
    salvar: async (e) => {
      salvos.push(e);
    },
  };
  const obras: ConsultaObrasPlanejamento = {
    consultarContexto: async () => c,
    listarContextos: async () => [c],
  };
  return { c, repo, obras, salvos };
}
test("recebe estimativa autorizada sem contrato de lançamento de custo", async () => {
  const t = preparar();
  await receberAlertaControle(t.repo, t.obras, u, evento);
  expect(t.salvos).toEqual([evento]);
});
test("recusa fora de transação antes de acessar a Obra", async () => {
  const t = preparar();
  t.repo.exigirTransacao = () => {
    throw new Error("Transação ausente");
  };
  await expect(receberAlertaControle(t.repo, t.obras, u, evento)).rejects.toThrow(
    "Transação ausente",
  );
  expect(t.salvos).toHaveLength(0);
});
test.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
  "rejeita centavos inválidos %s",
  async (n) => {
    const t = preparar();
    await expect(
      receberAlertaControle(t.repo, t.obras, u, { ...evento, estimativaCentavos: n }),
    ).rejects.toThrow();
    expect(t.salvos).toHaveLength(0);
  },
);
test.each(["Cliente", "Gestor da obra", "Responsável financeiro"])(
  "não aceita repasse de %s isolado",
  async (papel) => {
    const t = preparar();
    const obras = {
      ...t.obras,
      consultarContexto: async () => ({
        ...t.c,
        papeis: [papel] as ContextoObraPlanejamento["papeis"],
      }),
    };
    await expect(receberAlertaControle(t.repo, obras, u, evento)).rejects.toThrow();
    expect(t.salvos).toHaveLength(0);
  },
);
test("nega conta inativa e vínculo inexistente", async () => {
  const t = preparar();
  for (const c of [undefined, { ...t.c, usuario: { ...t.c.usuario, ativo: false } }])
    await expect(
      receberAlertaControle(t.repo, { ...t.obras, consultarContexto: async () => c }, u, evento),
    ).rejects.toThrow();
  expect(t.salvos).toHaveLength(0);
});
