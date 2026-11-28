import { test, expect } from "@jest/globals";

import {
  concluirAlocacao,
  diasAlocados,
  type ServicosConclusaoPessoas,
} from "./concluir-alocacao.ts";
function ambiente() {
  const u = { id: crypto.randomUUID(), nome: "Gestor", email: null, perfis: ["gestor" as const] },
    a = {
      id: crypto.randomUUID(),
      obra: "OBRA",
      atividadeId: crypto.randomUUID(),
      pessoaId: crypto.randomUUID(),
      inicio: "2026-11-01",
      fim: "2026-11-03",
      diariaCentavos: 10050,
      concluida: false,
    },
    c = {
      situacao: "Em execução",
      papeis: ["Gestor da obra"],
      usuario: { ativo: true, gestor: true, administrador: false },
    };
  const eventos: unknown[] = [];
  let falha = false;
  const s: ServicosConclusaoPessoas = {
    repo: {
      transacionar: async (f) => f(),
      hoje: () => "2026-11-27",
      listar: async () => [a],
      concluir: async () => {
        a.concluida = true;
      },
    },
    obras: { consultarContexto: async () => c } as unknown as ServicosConclusaoPessoas["obras"],
    plano: {
      consultarPlano: async () => ({
        tipo: "PlanoDisponibilizado",
        plano: { atividades: [{ id: a.atividadeId, etapaId: crypto.randomUUID() }] },
      }),
    } as unknown as ServicosConclusaoPessoas["plano"],
    custos: {
      realizarAlocacao: async (e) => {
        if (falha) throw new Error();
        eventos.push(e);
      },
    } as ServicosConclusaoPessoas["custos"],
  };
  return {
    s,
    u,
    a,
    c,
    eventos: () => eventos,
    falhar: () => {
      falha = true;
    },
  };
}
test("dias inclusivos atravessam mês, ano e fevereiro bissexto", () => {
  expect(diasAlocados("2026-12-31", "2027-01-01")).toBe(2);
  expect(diasAlocados("2024-02-28", "2024-03-01")).toBe(3);
  expect(diasAlocados("2026-01-01", "2026-01-01")).toBe(1);
  expect(() => diasAlocados("2026-01-03", "2026-01-01")).toThrow();
});
test("conclusão envia snapshot e dias uma única vez", async () => {
  const t = ambiente();
  expect((await concluirAlocacao(t.s, t.u, "OBRA", t.a.id)).tipo).toBe("Sucesso");
  expect((await concluirAlocacao(t.s, t.u, "OBRA", t.a.id)).tipo).toBe("Sucesso");
  expect(t.eventos()).toHaveLength(1);
  expect(t.eventos()[0]).toMatchObject({
    origem: "Pessoas",
    dias: 3,
    diariaCentavos: 10050,
    data: "2026-11-03",
  });
});
test("falha financeira não conclui a alocação", async () => {
  const t = ambiente();
  t.falhar();
  expect((await concluirAlocacao(t.s, t.u, "OBRA", t.a.id)).tipo).toBe("FalhaAoGravar");
  expect(t.a.concluida).toBe(false);
});
test.each(["futuro", "inativo", "sem papel", "encerrada"])("recusa %s", async (caso) => {
  const t = ambiente();
  if (caso === "futuro") t.a.fim = "2099-01-01";
  if (caso === "inativo") t.c.usuario.ativo = false;
  if (caso === "sem papel") t.c.papeis = [];
  if (caso === "encerrada") t.c.situacao = "Concluída";
  expect((await concluirAlocacao(t.s, t.u, "OBRA", t.a.id)).tipo).toBe(
    caso === "futuro"
      ? "PeriodoNaoConcluido"
      : caso === "encerrada"
        ? "ObraEncerrada"
        : "SemPermissao",
  );
  expect(t.eventos()).toHaveLength(0);
});

test.each([
  ["2026-11-26", "Sucesso", 1],
  ["2026-11-27", "PeriodoNaoConcluido", 0],
  ["2026-11-28", "PeriodoNaoConcluido", 0],
])("fronteira civil de conclusão: fim=%s", async (fim, esperado, custos) => {
  const t = ambiente();
  t.a.fim = fim as string;
  expect((await concluirAlocacao(t.s, t.u, "OBRA", t.a.id)).tipo).toBe(esperado);
  expect(t.eventos()).toHaveLength(custos as number);
  expect(t.a.concluida).toBe(custos === 1);
});
