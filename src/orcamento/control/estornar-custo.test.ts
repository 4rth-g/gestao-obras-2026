import { describe, expect, test } from "@jest/globals";
import {
  estornarCusto,
  type CustoParaEstorno,
  type RepositorioEstornos,
} from "./estornar-custo.ts";
import type { ConsultaObrasPlanejamento, ContextoObraPlanejamento } from "./fonte-obras.ts";
const id = "11111111-1111-4111-8111-111111111111",
  chave = "22222222-2222-4222-8222-222222222222";
const u = { id, nome: "Financeiro", email: null, perfis: ["padrao" as const] };
const entrada = () => ({
  chaveComando: chave,
  valorCentavos: 400,
  justificativa: "Correção financeira",
});
function preparar() {
  let custos: CustoParaEstorno[] = [
    {
      id,
      codigo: "CUS-1",
      obraCodigo: "OBRA",
      categoria: "Materiais",
      etapaId: null,
      atividadeId: null,
      valorCentavos: 1000,
      saldoNaoEstornadoCentavos: 1000,
      situacao: "Realizado",
      origem: "Compras",
      data: "2026-11-26",
      estornadoId: null,
      justificativa: null,
      autorId: null,
      impressao: "origem",
    },
  ];
  const c: { -readonly [K in keyof ContextoObraPlanejamento]: ContextoObraPlanejamento[K] } = {
    codigo: "OBRA",
    nome: "Obra",
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2027-01-01",
    situacao: "Em execução",
    usuario: { id, ativo: true, administrador: false, gestor: false },
    papeis: ["Responsável financeiro"],
  };
  const obras: ConsultaObrasPlanejamento = {
    consultarContexto: async () => c,
    listarContextos: async () => [c],
  };
  const repo: RepositorioEstornos = {
    transacionar: async (f) => {
      const antes = structuredClone(custos);
      try {
        return await f();
      } catch (e) {
        custos = antes;
        throw e;
      }
    },
    imprimir: (d) => JSON.stringify(d),
    listar: async () => custos,
    buscar: async (obra, custoId) => {
      const original = custos.find((c) => c.id === custoId && c.obraCodigo === obra);
      return original
        ? {
            ...original,
            saldoNaoEstornadoCentavos:
              original.valorCentavos +
              custos
                .filter((c) => c.estornadoId === original.id)
                .reduce((n, c) => n + c.valorCentavos, 0),
          }
        : undefined;
    },
    comando: async (k) => custos.find((c) => c.id === k),
    inserir: async (original, autorId, d, impressao) => {
      const c = {
        ...original,
        id: d.chaveComando,
        codigo: `EST-${d.chaveComando}`,
        valorCentavos: -d.valorCentavos,
        saldoNaoEstornadoCentavos: 0,
        estornadoId: original.id,
        autorId,
        justificativa: d.justificativa,
        impressao,
      };
      custos.push(c);
      return c;
    },
  };
  return { repo, obras, c, custos: () => custos };
}
describe("UC-ORC-02", () => {
  test("grava negativo vinculado, preserva original e repete sem duplicação", async () => {
    const t = preparar();
    const antes = structuredClone(t.custos()[0]);
    expect((await estornarCusto(t.repo, t.obras, u, "OBRA", id, entrada())).tipo).toBe("Sucesso");
    expect(t.custos()[0]).toEqual(antes);
    expect(t.custos()[1]!.valorCentavos).toBe(-400);
    expect(t.custos()[1]!.estornadoId).toBe(id);
    expect((await estornarCusto(t.repo, t.obras, u, "OBRA", id, entrada())).tipo).toBe("Sucesso");
    expect(t.custos()).toHaveLength(2);
  });
  test("saldo não estornado limita estornos seguintes", async () => {
    const t = preparar();
    await estornarCusto(t.repo, t.obras, u, "OBRA", id, entrada());
    expect(
      (
        await estornarCusto(t.repo, t.obras, u, "OBRA", id, {
          ...entrada(),
          chaveComando: "33333333-3333-4333-8333-333333333333",
          valorCentavos: 601,
        })
      ).tipo,
    ).toBe("SaldoInsuficiente");
  });
  test("chave com justificativa divergente é recusada", async () => {
    const t = preparar();
    await estornarCusto(t.repo, t.obras, u, "OBRA", id, entrada());
    expect(
      (
        await estornarCusto(t.repo, t.obras, u, "OBRA", id, {
          ...entrada(),
          justificativa: "Outra",
        })
      ).tipo,
    ).toBe("ChaveReutilizada");
  });
  test("Gestor da obra/Integrante/Cliente não estornam e conta inativa é recusada", async () => {
    for (const papel of ["Gestor da obra", "Integrante da equipe", "Cliente"] as const) {
      const t = preparar();
      t.c.papeis = [papel];
      t.c.usuario = { ...t.c.usuario, gestor: true };
      expect((await estornarCusto(t.repo, t.obras, u, "OBRA", id, entrada())).tipo).toBe(
        "SemPermissao",
      );
    }
    const t = preparar();
    t.c.usuario = { ...t.c.usuario, ativo: false };
    expect((await estornarCusto(t.repo, t.obras, u, "OBRA", id, entrada())).tipo).toBe(
      "SemPermissao",
    );
  });
  test("obra encerrada e custo de outra obra são recusados", async () => {
    const t = preparar();
    t.c.situacao = "Cancelada";
    expect((await estornarCusto(t.repo, t.obras, u, "OBRA", id, entrada())).tipo).toBe(
      "ObraEncerrada",
    );
    t.c.situacao = "Em execução";
    expect((await estornarCusto(t.repo, t.obras, u, "OUTRA", id, entrada())).tipo).toBe(
      "NaoEncontrado",
    );
  });
  test("justificativa vazia, valor zero, negativo ou inseguro são recusados", async () => {
    const t = preparar();
    for (const d of [
      { ...entrada(), justificativa: " " },
      { ...entrada(), valorCentavos: 0 },
      { ...entrada(), valorCentavos: -1 },
      { ...entrada(), valorCentavos: Number.MAX_SAFE_INTEGER + 1 },
    ])
      expect((await estornarCusto(t.repo, t.obras, u, "OBRA", id, d)).tipo).toBe("CamposInvalidos");
  });
});
