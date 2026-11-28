import { describe, expect, test } from "@jest/globals";
import {
  consultarPanoramaFinanceiro,
  type RepositorioPanoramaFinanceiro,
} from "./consultar-panorama.ts";
import type { ConsultaObrasPlanejamento, ContextoObraPlanejamento } from "./fonte-obras.ts";
import {
  agruparFinanceiro,
  totalizarFinanceiro,
  type LancamentoFinanceiro,
  type PrevisaoFinanceira,
} from "../entity/panorama-financeiro.ts";
const id = "11111111-1111-4111-8111-111111111111",
  etapa = "22222222-2222-4222-8222-222222222222";
const u = { id, nome: "Usuário", email: null, perfis: ["padrao" as const] };
const previsoes: PrevisaoFinanceira[] = [
  { categoria: "Materiais", etapaId: etapa, atividadeId: id, valorCentavos: 10000 },
];
const custo = (dados: Partial<LancamentoFinanceiro> = {}): LancamentoFinanceiro => ({
  id,
  codigo: "CUS-1",
  categoria: "Materiais",
  etapaId: etapa,
  atividadeId: id,
  valorCentavos: 6000,
  situacao: "Realizado",
  origem: "Compras",
  data: "2026-11-26",
  estornadoId: null,
  ...dados,
});
function preparar() {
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
  const dados = {
    alertas: [
      {
        ocorrenciaId: id,
        chaveOrigem: "OC-2026-001",
        estimativaCentavos: 12345,
        mensagem: "Impacto estimado",
      },
    ],
    versao: 2,
    previsoes,
    custos: [
      custo(),
      custo({ id: etapa, codigo: "CUS-2", valorCentavos: 5000, situacao: "Comprometido" }),
    ],
  };
  const repo: RepositorioPanoramaFinanceiro = {
    transacionar: async (f) => f(),
    consultar: async () => dados,
  };
  return { c, obras, repo, dados };
}
describe("UC-ORC-03", () => {
  test("totaliza cada lançamento uma vez e sinaliza desvios na hierarquia", () => {
    const custos = [custo()];
    expect(totalizarFinanceiro(previsoes, custos)).toMatchObject({
      previstoCentavos: 10000,
      realizadoCentavos: 6000,
      saldoCentavos: 4000,
      desvio: false,
    });
    const g = agruparFinanceiro(previsoes, custos);
    expect(g.etapas[0]?.realizadoCentavos).toBe(6000);
    expect(g.atividades[0]?.realizadoCentavos).toBe(6000);
    expect(totalizarFinanceiro(previsoes, [custo({ valorCentavos: 12000 })]).desvio).toBe(true);
  });
  test("inclui estorno negativo e preserva saldo exato", () => {
    expect(
      totalizarFinanceiro(previsoes, [custo(), custo({ valorCentavos: -1000, estornadoId: id })])
        .realizadoCentavos,
    ).toBe(5000);
  });
  test("limite de centavos é verificado também nos totais", () => {
    expect(() =>
      totalizarFinanceiro(
        [],
        [custo({ valorCentavos: Number.MAX_SAFE_INTEGER }), custo({ valorCentavos: 1 })],
      ),
    ).toThrow();
  });
  test("financeiro recebe panorama completo com custos, categorias e versão vigente", async () => {
    const t = preparar(),
      r = await consultarPanoramaFinanceiro(t.repo, t.obras, u, "OBRA", {});
    expect(r.tipo).toBe("PanoramaFinanceiro");
    if (r.tipo !== "PanoramaFinanceiro") throw new Error();
    expect(r.alertas).toEqual(t.dados.alertas);
    expect(r.totais.realizadoCentavos).toBe(6000);
    expect(r.totais.comprometidoCentavos).toBe(5000);
    expect(r.versaoOrcamento).toBe(2);
    expect(r.totais.saldoCentavos).toBe(-1000);
    expect(r.grupos.categorias[0]?.desvio).toBe(true);
  });
  test("Cliente recebe só resumo e não pode explorar filtros ou livro-razão", async () => {
    const t = preparar();
    t.c.papeis = ["Cliente"];
    const r = await consultarPanoramaFinanceiro(t.repo, t.obras, u, "OBRA", {});
    expect(r.tipo).toBe("ResumoFinanceiro");
    expect(r).not.toHaveProperty("alertas");
    expect(r).not.toHaveProperty("custos");
    expect(r).not.toHaveProperty("grupos");
    expect(
      (await consultarPanoramaFinanceiro(t.repo, t.obras, u, "OBRA", { categoria: "Materiais" }))
        .tipo,
    ).toBe("SemPermissao");
  });
  test("Integrante tem acesso completo e vínculo revogado ou conta inativa não acessam", async () => {
    const t = preparar();
    t.c.papeis = ["Integrante da equipe"];
    expect((await consultarPanoramaFinanceiro(t.repo, t.obras, u, "OBRA", {})).tipo).toBe(
      "PanoramaFinanceiro",
    );
    t.c.papeis = [];
    expect((await consultarPanoramaFinanceiro(t.repo, t.obras, u, "OBRA", {})).tipo).toBe(
      "SemPermissao",
    );
    t.c.papeis = ["Responsável financeiro"];
    t.c.usuario = { ...t.c.usuario, ativo: false };
    expect((await consultarPanoramaFinanceiro(t.repo, t.obras, u, "OBRA", {})).tipo).toBe(
      "SemPermissao",
    );
  });
  test("Gestor da obra exige perfil e técnico isolado não ganha permissão financeira", async () => {
    const t = preparar();
    t.c.papeis = ["Gestor da obra"];
    expect((await consultarPanoramaFinanceiro(t.repo, t.obras, u, "OBRA", {})).tipo).toBe(
      "SemPermissao",
    );
    t.c.usuario = { ...t.c.usuario, gestor: true };
    expect((await consultarPanoramaFinanceiro(t.repo, t.obras, u, "OBRA", {})).tipo).toBe(
      "PanoramaFinanceiro",
    );
    t.c.papeis = ["Responsável técnico"];
    expect((await consultarPanoramaFinanceiro(t.repo, t.obras, u, "OBRA", {})).tipo).toBe(
      "SemPermissao",
    );
  });
  test("filtra EAP/categoria em ambos; data/origem nos custos sem inventar datas de previsão", async () => {
    const t = preparar();
    const r = await consultarPanoramaFinanceiro(t.repo, t.obras, u, "OBRA", {
      etapaId: etapa,
      atividadeId: id,
      categoria: "Materiais",
      origem: "Compras",
      inicio: "2026-11-27",
    });
    expect(r.tipo).toBe("PanoramaFinanceiro");
    if (r.tipo !== "PanoramaFinanceiro") throw new Error();
    expect(r.custos).toHaveLength(0);
    expect(r.totais.previstoCentavos).toBe(10000);
  });
  test("recusa período invertido, identificador inválido e campo desconhecido", async () => {
    const t = preparar();
    for (const f of [
      { inicio: "2026-11-27", fim: "2026-11-26" },
      { etapaId: "inválido" },
      { segredo: "não permitido" },
    ])
      expect((await consultarPanoramaFinanceiro(t.repo, t.obras, u, "OBRA", f)).tipo).toBe(
        "FiltroInvalido",
      );
  });
  test("falha de consulta não retorna valores zerados como sucesso", async () => {
    const t = preparar();
    t.repo.consultar = async () => {
      throw new Error("Indisponível");
    };
    expect((await consultarPanoramaFinanceiro(t.repo, t.obras, u, "OBRA", {})).tipo).toBe(
      "FalhaAoConsultar",
    );
  });
});
