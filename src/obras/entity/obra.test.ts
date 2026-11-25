import { describe, expect, it } from "@jest/globals";
import { Obra, type EstadoObra } from "./obra.ts";
import type { SituacaoObra } from "./situacao-obra.ts";

const HOJE = "2027-03-15";
const JUSTIFICATIVA_VALIDA = "Falta de verba do proprietário";

/** Obra de teste: sem técnico e sem datas reais, salvo o que o caso informar. */
function obraCom(alteracoes: Partial<EstadoObra> = {}): Obra {
  return new Obra({
    codigo: "OBR-2027-001",
    situacao: "Em planejamento",
    tecnicoId: null,
    inicioReal: null,
    terminoReal: null,
    versao: 0,
    ...alteracoes,
  });
}

describe("Obra.transicionar (UC-OBR-05)", () => {
  describe("RF-OBR-21: somente as transições da ERS", () => {
    it.each<[SituacaoObra, SituacaoObra]>([
      ["Concluída", "Em execução"], // obra encerrada não reabre
      ["Cancelada", "Em planejamento"],
      ["Em execução", "Em planejamento"], // não volta
      ["Em planejamento", "Concluída"], // não pula etapas
      ["Paralisada", "Concluída"],
    ])("recusa %s → %s", (de, para) => {
      const obra = obraCom({ situacao: de, tecnicoId: "TEC-1" });
      expect(obra.transicionar(para, JUSTIFICATIVA_VALIDA, HOJE)).toEqual({
        tipo: "TransicaoNaoPermitida",
      });
      expect(obra.situacao).toBe(de);
    });
  });

  describe("RF-OBR-22: Em execução exige responsável técnico", () => {
    it("recusa Em planejamento → Em execução sem técnico (A1)", () => {
      const obra = obraCom();
      expect(obra.transicionar("Em execução", undefined, HOJE)).toEqual({
        tipo: "SemResponsavelTecnico",
      });
    });

    it("aceita Em planejamento → Em execução com técnico", () => {
      const obra = obraCom({ tecnicoId: "TEC-1" });
      expect(obra.transicionar("Em execução", undefined, HOJE)).toEqual({
        tipo: "Transicionada",
        anterior: "Em planejamento",
        nova: "Em execução",
      });
      expect(obra.situacao).toBe("Em execução");
    });

    it("não exige técnico nas outras transições: cancela obra sem técnico", () => {
      const obra = obraCom();
      expect(obra.transicionar("Cancelada", JUSTIFICATIVA_VALIDA, HOJE).tipo).toBe("Transicionada");
    });
  });

  describe("RF-OBR-23: justificativa com no mínimo 10 caracteres, sem os espaços das pontas", () => {
    it.each<[string, string | undefined]>([
      ["ausente", undefined],
      ["vazia", ""],
      ["curta", "Sem verba"], // 9 caracteres
      ["só espaços", "                    "],
      ["curta entre espaços", "     Sem verba     "],
    ])("recusa justificativa %s (A2)", (_descricao, justificativa) => {
      const obra = obraCom();
      expect(obra.transicionar("Cancelada", justificativa, HOJE)).toEqual({
        tipo: "JustificativaCurta",
      });
    });

    it.each<[string, string]>([
      ["com exatamente 10 caracteres", "Sem verbas"],
      ["com espaços nas pontas", "   Sem verbas   "],
    ])("aceita justificativa %s", (_descricao, justificativa) => {
      expect(obraCom().transicionar("Cancelada", justificativa, HOJE).tipo).toBe("Transicionada");
    });

    it.each<[SituacaoObra, SituacaoObra]>([
      ["Em planejamento", "Cancelada"],
      ["Em execução", "Paralisada"],
      ["Paralisada", "Cancelada"],
    ])("exige justificativa em %s → %s", (de, para) => {
      const obra = obraCom({ situacao: de });
      expect(obra.transicionar(para, undefined, HOJE).tipo).toBe("JustificativaCurta");
    });

    it("não exige justificativa onde a ERS não condiciona: Paralisada → Em execução", () => {
      const obra = obraCom({
        situacao: "Paralisada",
        tecnicoId: "TEC-1",
        inicioReal: "2027-01-10",
      });
      expect(obra.transicionar("Em execução", "curta", HOJE).tipo).toBe("Transicionada");
    });
  });

  describe("RF-OBR-24 e 25: datas reais", () => {
    it("grava o início real na primeira ida para Em execução", () => {
      const obra = obraCom({ tecnicoId: "TEC-1" });
      obra.transicionar("Em execução", undefined, HOJE);
      expect(obra.inicioReal).toBe(HOJE);
    });

    it("não sobrescreve o início real ao retomar uma obra paralisada", () => {
      const obra = obraCom({
        situacao: "Paralisada",
        tecnicoId: "TEC-1",
        inicioReal: "2027-01-10",
      });
      obra.transicionar("Em execução", undefined, HOJE);
      expect(obra.inicioReal).toBe("2027-01-10");
    });

    it("grava o término real ao concluir", () => {
      const obra = obraCom({
        situacao: "Em execução",
        tecnicoId: "TEC-1",
        inicioReal: "2027-01-10",
      });
      obra.transicionar("Concluída", undefined, HOJE);
      expect(obra.terminoReal).toBe(HOJE);
      expect(obra.situacao).toBe("Concluída");
    });

    it("não grava datas reais ao cancelar", () => {
      const obra = obraCom();
      obra.transicionar("Cancelada", JUSTIFICATIVA_VALIDA, HOJE);
      expect(obra.inicioReal).toBeNull();
      expect(obra.terminoReal).toBeNull();
    });
  });

  describe("recusa não altera a obra", () => {
    it.each<[string, SituacaoObra, string | undefined]>([
      ["transição não permitida", "Concluída", JUSTIFICATIVA_VALIDA],
      ["sem técnico", "Em execução", undefined],
      ["justificativa curta", "Cancelada", "curta"],
    ])("%s: situação e datas continuam iguais", (_descricao, destino, justificativa) => {
      const obra = obraCom();
      obra.transicionar(destino, justificativa, HOJE);
      expect(obra.situacao).toBe("Em planejamento");
      expect(obra.inicioReal).toBeNull();
      expect(obra.terminoReal).toBeNull();
    });
  });

  it("não é alterada pelo objeto usado para criá-la", () => {
    const estado: EstadoObra = {
      codigo: "OBR-2027-001",
      situacao: "Em planejamento",
      tecnicoId: null,
      inicioReal: null,
      terminoReal: null,
      versao: 0,
    };
    const obra = new Obra(estado);
    estado.situacao = "Concluída";
    expect(obra.situacao).toBe("Em planejamento");
  });
});
