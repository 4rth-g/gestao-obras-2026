import { describe, expect, it } from "@jest/globals";
import { centavos } from "../../compartilhado/dinheiro.ts";
import {
  esquemaCriarOrcamento,
  esquemaRevisarOrcamento,
  formatarCodigoBase,
  formatarCodigoVersao,
} from "./esquema-orcamento.ts";
import { totalizarPrevisoes } from "./totalizar-orcamento.ts";

describe("esquema de orçamento e revisões (UC-ORC-01)", () => {
  it("aceita cadastro inicial sem justificativa", () => {
    const resultado = esquemaCriarOrcamento.safeParse({
      obraCodigo: "OBR-2026-001",
      previsoes: [
        { categoria: "Materiais", valorCentavos: 150000 },
        {
          categoria: "Mão de Obra",
          etapaId: "etapa-1",
          atividadeId: "ativ-1",
          valorCentavos: 80000,
        },
      ],
    });
    expect(resultado.success).toBe(true);
  });

  it("rejeita valor previsto negativo e lista vazia de previsões", () => {
    expect(
      esquemaCriarOrcamento.safeParse({
        obraCodigo: "OBR-2026-001",
        previsoes: [],
      }).success,
    ).toBe(false);

    expect(
      esquemaCriarOrcamento.safeParse({
        obraCodigo: "OBR-2026-001",
        previsoes: [{ categoria: "Materiais", valorCentavos: -100 }],
      }).success,
    ).toBe(false);
  });

  it("rejeita previsão por atividade sem etapa correspondente", () => {
    const resultado = esquemaCriarOrcamento.safeParse({
      obraCodigo: "OBR-2026-001",
      previsoes: [{ categoria: "Serviços", atividadeId: "ativ-1", valorCentavos: 50000 }],
    });
    expect(resultado.success).toBe(false);
  });

  it("rejeita previsões duplicadas na mesma categoria e nível da EAP", () => {
    const resultado = esquemaCriarOrcamento.safeParse({
      obraCodigo: "OBR-2026-001",
      previsoes: [
        { categoria: "Materiais", etapaId: "etapa-1", valorCentavos: 10000 },
        { categoria: "Materiais", etapaId: "etapa-1", valorCentavos: 20000 },
      ],
    });
    expect(resultado.success).toBe(false);
  });

  it("exige justificativa obrigatória para revisões (fluxo A1)", () => {
    const semJustificativa = esquemaRevisarOrcamento.safeParse({
      justificativa: "   ",
      previsoes: [{ categoria: "Materiais", valorCentavos: 120000 }],
    });
    expect(semJustificativa.success).toBe(false);

    const valida = esquemaRevisarOrcamento.safeParse({
      justificativa: "Reajuste de preço do aço estrutural",
      previsoes: [{ categoria: "Materiais", valorCentavos: 120000 }],
    });
    expect(valida.success).toBe(true);
  });

  it("formata código base e código da versão no padrão ORC-AAAA-NNN-vX", () => {
    const base = formatarCodigoBase(2026, 7);
    expect(base).toBe("ORC-2026-007");
    expect(formatarCodigoVersao(base, 2)).toBe("ORC-2026-007-v2");
  });
});

describe("totalização hierárquica bottom-up (RF-ORC-02)", () => {
  it("consolida Atividade -> Etapa -> Obra e categorias sem dupla contabilização", () => {
    const totais = totalizarPrevisoes([
      { categoria: "Outros", etapaId: null, atividadeId: null, valorCentavos: centavos(10000) },
      {
        categoria: "Serviços",
        etapaId: "etapa-1",
        atividadeId: null,
        valorCentavos: centavos(20000),
      },
      {
        categoria: "Mão de Obra",
        etapaId: "etapa-1",
        atividadeId: "ativ-1",
        valorCentavos: centavos(30000),
      },
      {
        categoria: "Materiais",
        etapaId: "etapa-1",
        atividadeId: "ativ-2",
        valorCentavos: centavos(40000),
      },
    ]);

    expect(totais.diretoObra).toBe(10000);
    expect(totais.porAtividade["ativ-1"]).toBe(30000);
    expect(totais.porAtividade["ativ-2"]).toBe(40000);
    expect(totais.porEtapa["etapa-1"]).toBe(90000);
    expect(totais.totalObra).toBe(100000);
    expect(totais.porCategoria["Mão de Obra"]).toBe(30000);
    expect(totais.porCategoria["Materiais"]).toBe(40000);
    expect(totais.porCategoria["Equipamentos"]).toBe(0);
  });
});
