import { describe, it, expect } from "@jest/globals";
import type { Etapa, Atividade } from "../entity/tipos.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ContextoObraPlanejamento } from "../../obras/api.ts";
import type { DependenciasManutencao, TransacaoManutencao } from "./repositorio-manutencao.ts";
import {
  editarEtapa,
  editarAtividade,
  excluirEtapa,
  cancelarAtividadePersistida,
} from "./manter-estrutura.ts";
const id = () => crypto.randomUUID();
const usuario: UsuarioAutenticado = { id: id(), nome: "Gestor", email: null, perfis: ["gestor"] };
const e: Etapa = {
  id: id(),
  codigo: "PEX-ETA-001",
  versao: 1,
  nome: "Fundação",
  ordem: 1,
  peso: 1,
  inicioPlanejado: "2027-01-04",
  terminoPlanejado: "2027-02-26",
};
const outra: Etapa = {
  ...e,
  id: id(),
  codigo: "PEX-ETA-002",
  nome: "Alvenaria",
  inicioPlanejado: "2027-01-01",
  terminoPlanejado: "2027-12-31",
};
const a: Atividade = {
  id: id(),
  codigo: "PEX-ATI-0001",
  versao: 1,
  etapaId: e.id,
  nome: "Escavação",
  peso: 1,
  prioridade: "Normal",
  responsavelId: id(),
  inicioPlanejado: "2027-01-04",
  terminoPlanejado: "2027-01-08",
  progresso: 45,
  inicioReal: "2027-01-04",
  cancelada: false,
};
const dadosEtapa = {
  nome: e.nome,
  descricao: "",
  ordem: e.ordem,
  peso: e.peso,
  inicioPlanejado: e.inicioPlanejado,
  terminoPlanejado: e.terminoPlanejado,
  versao: 1,
};
const dadosAtividade = {
  etapaId: a.etapaId,
  nome: a.nome,
  descricao: "",
  peso: a.peso,
  prioridade: a.prioridade,
  responsavelId: a.responsavelId,
  inicioPlanejado: a.inicioPlanejado,
  terminoPlanejado: a.terminoPlanejado,
  versao: 1,
};
const justificativa = { versao: 1, motivo: "Cancelada por revisão técnica do projeto." };
function ambiente() {
  let estado: { etapas: Etapa[]; atividades: Atividade[]; historico: unknown[] } = {
    etapas: [{ ...e }, { ...outra }],
    atividades: [{ ...a }],
    historico: [],
  };
  const contexto: ContextoObraPlanejamento = {
    codigo: "OBR-1",
    nome: "Obra",
    inicioPrevisto: "2027-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    usuario: { id: usuario.id, ativo: true, administrador: false, gestor: true },
    papeis: ["Gestor da obra"],
  };
  const op = {
    contexto: contexto as ContextoObraPlanejamento | undefined,
    referenciada: false,
    falharHistorico: false,
    cas: false,
    casExcluir: false,
    responsavelAtivo: true,
  };
  let dentro = false;
  const deps: DependenciasManutencao = {
    gerarId: id,
    agora: () => "2026-11-20T03:00:00Z",
    obras: {
      consultarContexto: async () => {
        expect(dentro).toBe(true);
        return op.contexto;
      },
      listarContextos: async () => [contexto],
      listarResponsaveis: async (_obra, bloquear) => {
        expect(bloquear).toBe(true);
        return op.responsavelAtivo
          ? [{ id: a.responsavelId, papeis: ["Integrante da equipe"] }]
          : [];
      },
    },
    repositorio: {
      async transacionar<T>(f: (tx: TransacaoManutencao) => Promise<T>): Promise<T> {
        const antes = structuredClone(estado);
        dentro = true;
        try {
          return await f({
            consultarEtapa: async (obra, id) =>
              obra === contexto.codigo ? estado.etapas.find((i) => i.id === id) : undefined,
            consultarAtividade: async (obra, id) =>
              obra === contexto.codigo ? estado.atividades.find((i) => i.id === id) : undefined,
            atividadesDaEtapa: async (_obra, id) =>
              estado.atividades.filter((i) => i.etapaId === id),
            existeNomeEtapa: async (_obra, nome, exceto) =>
              estado.etapas.some((i) => i.id !== exceto && i.nome.toLowerCase() === nome),
            temReferenciaEtapa: async () => op.referenciada,
            alterarEtapa: async (_obra, antes, nova) => {
              if (op.cas) return false;
              estado.etapas = estado.etapas.map((i) => (i.id === antes.id ? nova : i));
              return true;
            },
            alterarAtividade: async (_obra, antes, nova) => {
              if (op.cas) return false;
              estado.atividades = estado.atividades.map((i) => (i.id === antes.id ? nova : i));
              return true;
            },
            excluirEtapa: async (_obra, etapa) => {
              if (op.casExcluir) return "Conflito";
              estado.etapas = estado.etapas.filter((i) => i.id !== etapa.id);
              return "Excluida";
            },
            registrarHistorico: async (r) => {
              if (op.falharHistorico) throw new Error("Falha simulada");
              estado.historico.push(r);
            },
          });
        } catch (erro) {
          estado = antes;
          throw erro;
        } finally {
          dentro = false;
        }
      },
    },
  };
  return {
    deps,
    op,
    contexto,
    get estado() {
      return estado;
    },
  };
}
describe("Edição de Etapas", () => {
  it("altera campos e incrementa versão preservando identidade", async () => {
    const t = ambiente();
    expect(
      await editarEtapa(t.deps, usuario, "OBR-1", e.id, {
        ...dadosEtapa,
        nome: "Fundação revisada",
      }),
    ).toEqual({ tipo: "Alterada" });
    expect(t.estado.etapas[0]).toMatchObject({
      id: e.id,
      codigo: e.codigo,
      versao: 2,
      nome: "Fundação revisada",
    });
    expect(t.estado.historico[0]).toMatchObject({
      acao: "Etapa alterada",
      autorId: usuario.id,
      antes: e,
      depois: { versao: 2 },
    });
  });
  it("recusa nome usado por outra Etapa", async () => {
    const t = ambiente();
    expect(
      (await editarEtapa(t.deps, usuario, "OBR-1", e.id, { ...dadosEtapa, nome: "ALVENARIA" }))
        .tipo,
    ).toBe("NomeEmUso");
  });
  it("recusa redução que deixe Atividade fora da Etapa", async () => {
    const t = ambiente();
    expect(
      (
        await editarEtapa(t.deps, usuario, "OBR-1", e.id, {
          ...dadosEtapa,
          inicioPlanejado: "2027-01-05",
        })
      ).tipo,
    ).toBe("CamposInvalidos");
    expect(t.estado.historico).toHaveLength(0);
  });
  it("protege também datas de Atividades canceladas", async () => {
    const t = ambiente();
    t.estado.atividades[0] = { ...a, cancelada: true, motivoCancelamento: justificativa.motivo };
    expect(
      (
        await editarEtapa(t.deps, usuario, "OBR-1", e.id, {
          ...dadosEtapa,
          inicioPlanejado: "2027-01-05",
        })
      ).tipo,
    ).toBe("CamposInvalidos");
  });
  it("recusa datas fora da Obra", async () => {
    const t = ambiente();
    expect(
      (
        await editarEtapa(t.deps, usuario, "OBR-1", e.id, {
          ...dadosEtapa,
          inicioPlanejado: "2026-12-31",
        })
      ).tipo,
    ).toBe("CamposInvalidos");
  });
});
describe("Edição de Atividades", () => {
  it("move para outra Etapa da Obra preservando progresso e início real", async () => {
    const t = ambiente();
    expect(
      (
        await editarAtividade(t.deps, usuario, "OBR-1", a.id, {
          ...dadosAtividade,
          etapaId: outra.id,
          nome: "Escavação revisada",
        })
      ).tipo,
    ).toBe("Alterada");
    expect(t.estado.atividades[0]).toMatchObject({
      etapaId: outra.id,
      versao: 2,
      codigo: a.codigo,
      progresso: 45,
      inicioReal: a.inicioReal,
    });
  });
  it("recusa Etapa de outra Obra ou inexistente", async () => {
    const t = ambiente();
    expect(
      (await editarAtividade(t.deps, usuario, "OBR-1", a.id, { ...dadosAtividade, etapaId: id() }))
        .tipo,
    ).toBe("CamposInvalidos");
  });
  it("recusa responsável cujo vínculo foi revogado", async () => {
    const t = ambiente();
    t.op.responsavelAtivo = false;
    expect((await editarAtividade(t.deps, usuario, "OBR-1", a.id, dadosAtividade)).tipo).toBe(
      "CamposInvalidos",
    );
  });
  it("recusa datas fora da Etapa", async () => {
    const t = ambiente();
    expect(
      (
        await editarAtividade(t.deps, usuario, "OBR-1", a.id, {
          ...dadosAtividade,
          terminoPlanejado: "2027-03-01",
        })
      ).tipo,
    ).toBe("CamposInvalidos");
  });
  it("recusa edição de Atividade cancelada", async () => {
    const t = ambiente();
    t.estado.atividades[0] = { ...a, cancelada: true };
    expect((await editarAtividade(t.deps, usuario, "OBR-1", a.id, dadosAtividade)).tipo).toBe(
      "AtividadeCancelada",
    );
  });
});
describe("Exclusão de Etapas", () => {
  it("exclui somente Etapa vazia e registra o estado removido", async () => {
    const t = ambiente();
    expect((await excluirEtapa(t.deps, usuario, "OBR-1", outra.id, { versao: 1 })).tipo).toBe(
      "Excluida",
    );
    expect(t.estado.etapas.some((i) => i.id === outra.id)).toBe(false);
    expect(t.estado.historico[0]).toMatchObject({ acao: "Etapa excluída", antes: outra });
  });
  for (const cancelada of [false, true])
    it(`impede exclusão com Atividade, cancelada=${cancelada}`, async () => {
      const t = ambiente();
      t.estado.atividades[0] = { ...a, cancelada };
      expect((await excluirEtapa(t.deps, usuario, "OBR-1", e.id, { versao: 1 })).tipo).toBe(
        "EtapaReferenciada",
      );
      expect(t.estado.etapas).toHaveLength(2);
    });
  it("impede exclusão por referência registrada de Marco, linha de base ou outro módulo", async () => {
    const t = ambiente();
    t.op.referenciada = true;
    expect((await excluirEtapa(t.deps, usuario, "OBR-1", outra.id, { versao: 1 })).tipo).toBe(
      "EtapaReferenciada",
    );
  });
  it("detecta exclusão concorrente na gravação condicional", async () => {
    const t = ambiente();
    t.op.casExcluir = true;
    expect((await excluirEtapa(t.deps, usuario, "OBR-1", outra.id, { versao: 1 })).tipo).toBe(
      "Conflito",
    );
    expect(t.estado.historico).toHaveLength(0);
  });
});
describe("Cancelamento de Atividades", () => {
  it("preserva progresso, datas e identidade e acrescenta justificativa", async () => {
    const t = ambiente();
    expect(
      (await cancelarAtividadePersistida(t.deps, usuario, "OBR-1", a.id, justificativa)).tipo,
    ).toBe("Cancelada");
    expect(t.estado.atividades[0]).toEqual({
      ...a,
      versao: 2,
      cancelada: true,
      motivoCancelamento: justificativa.motivo,
    });
    expect(t.estado.historico).toHaveLength(1);
  });
  for (const motivo of ["curto", "a".repeat(501)])
    it(`recusa justificativa de ${motivo.length} caracteres`, async () => {
      const t = ambiente();
      expect(
        (await cancelarAtividadePersistida(t.deps, usuario, "OBR-1", a.id, { versao: 1, motivo }))
          .tipo,
      ).toBe("CamposInvalidos");
      expect(t.estado.historico).toHaveLength(0);
    });
  it("não duplica o histórico de cancelamento", async () => {
    const t = ambiente();
    await cancelarAtividadePersistida(t.deps, usuario, "OBR-1", a.id, justificativa);
    expect(
      (
        await cancelarAtividadePersistida(t.deps, usuario, "OBR-1", a.id, {
          ...justificativa,
          versao: 2,
        })
      ).tipo,
    ).toBe("JaCancelada");
    expect(t.estado.historico).toHaveLength(1);
  });
});
const operacoes = [
  { nome: "editar Etapa", id: e.id, dados: dadosEtapa, executar: editarEtapa },
  { nome: "editar Atividade", id: a.id, dados: dadosAtividade, executar: editarAtividade },
  { nome: "excluir Etapa", id: outra.id, dados: { versao: 1 }, executar: excluirEtapa },
  {
    nome: "cancelar Atividade",
    id: a.id,
    dados: justificativa,
    executar: cancelarAtividadePersistida,
  },
];
for (const operacao of operacoes)
  describe(operacao.nome + ": autorização, concorrência e atomicidade", () => {
    it("exige identidade", async () => {
      const t = ambiente();
      expect(
        (await operacao.executar(t.deps, undefined, "OBR-1", operacao.id, operacao.dados)).tipo,
      ).toBe("NaoAutenticado");
    });
    for (const papeis of [[], ["Responsável técnico"], ["Cliente"]] as const)
      it(`recusa papel ${papeis.join() || "ausente"}`, async () => {
        const t = ambiente();
        t.op.contexto = { ...t.contexto, papeis };
        expect(
          (await operacao.executar(t.deps, usuario, "OBR-1", operacao.id, operacao.dados)).tipo,
        ).toBe("AcessoNegado");
      });
    for (const situacao of ["Concluída", "Cancelada"] as const)
      it(`bloqueia Obra ${situacao}`, async () => {
        const t = ambiente();
        t.op.contexto = { ...t.contexto, situacao };
        expect(
          (await operacao.executar(t.deps, usuario, "OBR-1", operacao.id, operacao.dados)).tipo,
        ).toBe("ObraEncerrada");
      });
    it("recusa item fora da Obra sem alterá-lo", async () => {
      const t = ambiente();
      expect(
        (await operacao.executar(t.deps, usuario, "OUTRA", operacao.id, operacao.dados)).tipo,
      ).toBe("NaoEncontrada");
      expect(t.estado.historico).toHaveLength(0);
    });
    it("recusa versão antiga antes de gravar", async () => {
      const t = ambiente();
      expect(
        (
          await operacao.executar(t.deps, usuario, "OBR-1", operacao.id, {
            ...operacao.dados,
            versao: 2,
          })
        ).tipo,
      ).toBe("Conflito");
      expect(t.estado.historico).toHaveLength(0);
    });
    it("reverte estado e versão se o histórico falhar", async () => {
      const t = ambiente();
      const antes = structuredClone(t.estado);
      t.op.falharHistorico = true;
      expect(
        (await operacao.executar(t.deps, usuario, "OBR-1", operacao.id, operacao.dados)).tipo,
      ).toBe("FalhaAoGravar");
      expect(t.estado).toEqual(antes);
    });
    it("recusa campos imutáveis fornecidos pelo cliente", async () => {
      const t = ambiente();
      expect(
        (
          await operacao.executar(t.deps, usuario, "OBR-1", operacao.id, {
            ...operacao.dados,
            codigo: "forjado",
            progresso: 100,
          })
        ).tipo,
      ).toBe("CamposInvalidos");
    });
  });
