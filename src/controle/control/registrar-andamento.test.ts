import { describe, expect, it } from "@jest/globals";
import { registrarAndamento, type RepositorioAndamento } from "./registrar-andamento.ts";
import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import type {
  ConsultaPlanejamento,
  RecebimentoControlePlanejamento,
} from "../../planejamento/api.ts";
const usuario = {
  id: "11111111-1111-4111-8111-111111111111",
  nome: "Responsável",
  email: null,
  perfis: ["padrao"],
} as const;
const dados = {
  chaveComando: "22222222-2222-4222-8222-222222222222",
  atividadeId: "33333333-3333-4333-8333-333333333333",
  versao: 1,
  novoProgresso: 20,
  dataReferencia: "2026-11-26",
  observacao: "Concretagem iniciada",
};
function ambiente(papeis: string[] = ["Integrante da equipe"], responsavel: string = usuario.id) {
  let gravado: { id: string; impressao: string } | undefined;
  let recebidos = 0;
  const repo = {
    imprimir: (valor: string) => valor,
    transacionar: async <T>(f: () => Promise<T>) => {
      const anterior = gravado;
      try {
        return await f();
      } catch (e) {
        gravado = anterior;
        throw e;
      }
    },
    buscar: async () => gravado,
    inserir: async (_obra: string, _autor: string, _dados: unknown, impressao: string) => {
      gravado = { id: "andamento", impressao };
      return gravado.id;
    },
  } satisfies RepositorioAndamento;
  const obras = {
    consultarContexto: async () => ({ usuario: { ativo: true, administrador: false }, papeis }),
  } as unknown as ConsultaObrasPlanejamento;
  const consulta = {
    consultarPlano: async () => ({
      tipo: "PlanoDisponibilizado",
      plano: { atividades: [{ id: dados.atividadeId, responsavelId: responsavel }] },
    }),
  } as unknown as ConsultaPlanejamento;
  const planejamento = {
    preparar: async () => {},
    receber: async () => {
      recebidos++;
      return { tipo: "AndamentoRecebido" };
    },
  } as unknown as RecebimentoControlePlanejamento;
  return {
    repo,
    obras,
    consulta,
    planejamento,
    get gravado() {
      return gravado;
    },
    get recebidos() {
      return recebidos;
    },
  };
}
describe("UC-CTL-05", () => {
  it("grava o fato e reenvio idêntico não duplica evento", async () => {
    const a = ambiente();
    expect(
      (await registrarAndamento(a.repo, a.planejamento, a.consulta, a.obras, usuario, "A", dados))
        .tipo,
    ).toBe("Registrado");
    expect(
      (await registrarAndamento(a.repo, a.planejamento, a.consulta, a.obras, usuario, "A", dados))
        .tipo,
    ).toBe("Registrado");
    expect(a.recebidos).toBe(1);
    expect(
      (
        await registrarAndamento(a.repo, a.planejamento, a.consulta, a.obras, usuario, "A", {
          ...dados,
          observacao: "outro",
        })
      ).tipo,
    ).toBe("ChaveReutilizada");
  });
  it("nega Gestor sem papel operacional e integrante que não é responsável", async () => {
    for (const a of [ambiente(["Gestor da obra"]), ambiente(["Integrante da equipe"], "outro")]) {
      expect(
        (await registrarAndamento(a.repo, a.planejamento, a.consulta, a.obras, usuario, "A", dados))
          .tipo,
      ).toBe("AcessoNegado");
      expect(a.gravado).toBeUndefined();
    }
  });
  it("reverte o fato quando Planejamento recusa versão desatualizada", async () => {
    const a = ambiente();
    a.planejamento.receber = async () => {
      throw new Error("Conflito", { cause: { tipo: "Conflito" } });
    };
    expect(
      (await registrarAndamento(a.repo, a.planejamento, a.consulta, a.obras, usuario, "A", dados))
        .tipo,
    ).toBe("Conflito");
    expect(a.gravado).toBeUndefined();
  });
});
