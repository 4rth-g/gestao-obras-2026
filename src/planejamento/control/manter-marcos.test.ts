import { describe, it, expect } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ContextoObraPlanejamento } from "../../obras/api.ts";
import type { MarcoPersistido } from "../entity/esquema-marco.ts";
import { esquemaDadosMarco } from "../entity/esquema-marco.ts";
import type { DependenciasMarcos, TransacaoMarcos } from "./repositorio-marcos.ts";
import {
  manterMarco,
  listarMarcos,
  listarObrasMarcos,
  listarApoiosMarcos,
} from "./manter-marcos.ts";
const id = () => crypto.randomUUID();
const etapaId = id(),
  atividadeId = id(),
  marcoId = id();
const usuario: UsuarioAutenticado = { id: id(), nome: "Gestor", email: null, perfis: ["gestor"] };
const dados = {
  nome: "Entrega da fundação",
  data: "2027-01-09",
  natureza: "Entrega" as const,
  etapaId,
};
const original: MarcoPersistido = { ...dados, id: marcoId, versao: 1, cancelado: false };
function ambiente() {
  let estado: {
    marcos: MarcoPersistido[];
    refs: { origem: string; chave: string; etapaId: string }[];
    historico: unknown[];
  } = {
    marcos: [{ ...original }],
    refs: [
      { origem: "Marco", chave: `marco:${marcoId}`, etapaId },
      { origem: "LinhaBase", chave: "base-1", etapaId },
    ],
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
    falhar: false,
    cas: false,
    falharRefs: false,
  };
  let dentro = false;
  const deps: DependenciasMarcos = {
    gerarId: id,
    agora: () => "2026-11-20T03:00:00Z",
    obras: {
      consultarContexto: async (obra, _u, bloquear) => {
        expect(dentro).toBe(true);
        if (bloquear) expect(obra).toBe("OBR-1");
        return op.contexto;
      },
      listarContextos: async () => (op.contexto ? [op.contexto] : []),
    },
    repositorio: {
      async transacionar<T>(f: (tx: TransacaoMarcos) => Promise<T>): Promise<T> {
        const antes = structuredClone(estado);
        dentro = true;
        try {
          return await f({
            consultar: async (obra, id) =>
              obra === "OBR-1" ? estado.marcos.find((m) => m.id === id) : undefined,
            listar: async () => [...estado.marcos],
            apoios: async () => ({
              etapas: [{ id: etapaId, nome: "Etapa", codigo: "PEX-ETA-001" }],
              atividades: [
                { id: atividadeId, nome: "Atividade", codigo: "PEX-ATI-0001", cancelada: true },
              ],
            }),
            temEtapa: async (obra, id) => obra === "OBR-1" && id === etapaId,
            temAtividade: async (obra, id) => obra === "OBR-1" && id === atividadeId,
            inserir: async (_obra, m) => {
              estado.marcos.push(m);
            },
            alterar: async (_obra, antes, depois) => {
              if (op.cas) return false;
              estado.marcos = estado.marcos.map((m) => (m.id === antes.id ? depois : m));
              return true;
            },
            sincronizarReferencia: async (_obra, marco, etapa) => {
              estado.refs = estado.refs.filter(
                (r) => !(r.origem === "Marco" && r.chave === `marco:${marco}`),
              );
              if (op.falharRefs) throw new Error("Referência indisponível");
              if (etapa)
                estado.refs.push({ origem: "Marco", chave: `marco:${marco}`, etapaId: etapa });
            },
            registrarHistorico: async (r) => {
              if (op.falhar) throw new Error("Falha de histórico");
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
describe("RF-PEX-16: cadastro e manutenção de Marcos", () => {
  it("cadastra evento de duração zero inclusive no sábado e registra autoria", async () => {
    const t = ambiente();
    const r = await manterMarco(t.deps, usuario, "OBR-1", "cadastrar", dados);
    expect(r.tipo).toBe("Cadastrado");
    if (r.tipo !== "Cadastrado") return;
    expect(r.marco).toMatchObject({ ...dados, versao: 1, cancelado: false });
    expect(t.estado.historico[0]).toMatchObject({
      autorId: usuario.id,
      acao: "Marco cadastrado",
      depois: r.marco,
    });
  });
  it("permite Marco somente na Obra, sem vínculos", async () => {
    const t = ambiente();
    expect(
      (
        await manterMarco(t.deps, usuario, "OBR-1", "cadastrar", {
          nome: dados.nome,
          data: dados.data,
          natureza: dados.natureza,
        })
      ).tipo,
    ).toBe("Cadastrado");
  });
  it("permite nomes repetidos, sem inventar código sequencial de Marco", async () => {
    const t = ambiente();
    const r = await manterMarco(t.deps, usuario, "OBR-1", "cadastrar", dados);
    expect(r.tipo).toBe("Cadastrado");
    if (r.tipo === "Cadastrado") expect("codigo" in r.marco).toBe(false);
  });
  it("troca Etapa por Atividade, removendo vínculo antigo e mantendo referência de linha de base", async () => {
    const t = ambiente();
    const r = await manterMarco(
      t.deps,
      usuario,
      "OBR-1",
      "editar",
      { versao: 1, nome: "Marco revisado", data: dados.data, natureza: "Controle", atividadeId },
      marcoId,
    );
    expect(r.tipo).toBe("Alterado");
    expect(t.estado.marcos[0]).toMatchObject({ id: marcoId, versao: 2, atividadeId });
    expect(t.estado.marcos[0]?.etapaId).toBeUndefined();
    expect(t.estado.refs).toEqual([{ origem: "LinhaBase", chave: "base-1", etapaId }]);
  });
  it("remove vínculo ao selecionar somente a Obra", async () => {
    const t = ambiente();
    await manterMarco(
      t.deps,
      usuario,
      "OBR-1",
      "editar",
      { versao: 1, nome: dados.nome, data: dados.data, natureza: dados.natureza },
      marcoId,
    );
    expect(t.estado.marcos[0]?.etapaId).toBeUndefined();
    expect(t.estado.refs).toHaveLength(1);
  });
  it("volta de Atividade para Etapa sem conservar dois vínculos", async () => {
    const t = ambiente();
    t.estado.marcos[0] = {
      id: marcoId,
      versao: 1,
      nome: dados.nome,
      data: dados.data,
      natureza: "Entrega",
      atividadeId,
      cancelado: false,
    };
    await manterMarco(t.deps, usuario, "OBR-1", "editar", { ...dados, versao: 1 }, marcoId);
    expect(t.estado.marcos[0]?.atividadeId).toBeUndefined();
    expect(t.estado.marcos[0]?.etapaId).toBe(etapaId);
  });
  for (const data of ["2026-12-31", "2028-01-01"])
    it(`recusa data ${data} fora da Obra`, async () => {
      const t = ambiente();
      expect(
        (await manterMarco(t.deps, usuario, "OBR-1", "cadastrar", { ...dados, data })).tipo,
      ).toBe("CamposInvalidos");
      expect(t.estado.historico).toHaveLength(0);
    });
  for (const campo of ["etapaId", "atividadeId"] as const)
    it(`recusa ${campo} de outra Obra ou inexistente`, async () => {
      const t = ambiente();
      expect(
        (
          await manterMarco(t.deps, usuario, "OBR-1", "cadastrar", {
            nome: dados.nome,
            data: dados.data,
            natureza: dados.natureza,
            [campo]: id(),
          })
        ).tipo,
      ).toBe("CamposInvalidos");
    });
  it("aceita referência a Atividade cancelada: a P1 exige pertencimento, não atividade vigente", async () => {
    const t = ambiente();
    expect(
      (
        await manterMarco(t.deps, usuario, "OBR-1", "cadastrar", {
          nome: dados.nome,
          data: dados.data,
          natureza: dados.natureza,
          atividadeId,
        })
      ).tipo,
    ).toBe("Cadastrado");
  });
  it("cancela sem excluir e preserva os vínculos, sem exigir justificativa não prevista na P1", async () => {
    const t = ambiente();
    const refs = structuredClone(t.estado.refs);
    expect(
      (await manterMarco(t.deps, usuario, "OBR-1", "cancelar", { versao: 1 }, marcoId)).tipo,
    ).toBe("Cancelado");
    expect(t.estado.marcos[0]).toEqual({ ...original, versao: 2, cancelado: true });
    expect(t.estado.refs).toEqual(refs);
  });
  it("repetir cancelamento da versão atual não duplica histórico", async () => {
    const t = ambiente();
    await manterMarco(t.deps, usuario, "OBR-1", "cancelar", { versao: 1 }, marcoId);
    expect(
      (await manterMarco(t.deps, usuario, "OBR-1", "cancelar", { versao: 2 }, marcoId)).tipo,
    ).toBe("JaCancelado");
    expect(t.estado.historico).toHaveLength(1);
  });
  it("Marco cancelado não é reativado pela edição", async () => {
    const t = ambiente();
    t.estado.marcos[0] = { ...original, cancelado: true };
    expect(
      (await manterMarco(t.deps, usuario, "OBR-1", "editar", { ...dados, versao: 1 }, marcoId))
        .tipo,
    ).toBe("MarcoCancelado");
  });
  it("falha ao sincronizar referência desfaz o cadastro inteiro", async () => {
    const t = ambiente();
    const antes = structuredClone(t.estado);
    t.op.falharRefs = true;
    expect((await manterMarco(t.deps, usuario, "OBR-1", "cadastrar", dados)).tipo).toBe(
      "FalhaAoGravar",
    );
    expect(t.estado).toEqual(antes);
  });
});
for (const acao of ["cadastrar", "editar", "cancelar"] as const)
  describe(`Marco: ${acao}`, () => {
    const entrada =
      acao === "cancelar" ? { versao: 1 } : acao === "editar" ? { ...dados, versao: 1 } : dados;
    it("exige identidade", async () => {
      const t = ambiente();
      expect((await manterMarco(t.deps, undefined, "OBR-1", acao, entrada, marcoId)).tipo).toBe(
        "NaoAutenticado",
      );
    });
    for (const papeis of [
      [],
      ["Cliente"],
      ["Responsável técnico"],
      ["Integrante da equipe"],
    ] as const)
      it(`nega manutenção a ${papeis.join() || "sem papel"}`, async () => {
        const t = ambiente();
        t.op.contexto = { ...t.contexto, papeis };
        expect((await manterMarco(t.deps, usuario, "OBR-1", acao, entrada, marcoId)).tipo).toBe(
          "AcessoNegado",
        );
      });
    it("nega conta inativa", async () => {
      const t = ambiente();
      t.op.contexto = { ...t.contexto, usuario: { ...t.contexto.usuario, ativo: false } };
      expect((await manterMarco(t.deps, usuario, "OBR-1", acao, entrada, marcoId)).tipo).toBe(
        "AcessoNegado",
      );
    });
    it("permite Administrador sem papel por Obra", async () => {
      const t = ambiente();
      t.op.contexto = {
        ...t.contexto,
        papeis: [],
        usuario: { ...t.contexto.usuario, administrador: true, gestor: false },
      };
      expect(["Cadastrado", "Alterado", "Cancelado"]).toContain(
        (await manterMarco(t.deps, usuario, "OBR-1", acao, entrada, marcoId)).tipo,
      );
    });
    for (const situacao of ["Concluída", "Cancelada"] as const)
      it(`bloqueia Obra ${situacao}`, async () => {
        const t = ambiente();
        t.op.contexto = { ...t.contexto, situacao };
        expect((await manterMarco(t.deps, usuario, "OBR-1", acao, entrada, marcoId)).tipo).toBe(
          "ObraEncerrada",
        );
      });
    it("falha no histórico reverte estado e referências", async () => {
      const t = ambiente();
      const antes = structuredClone(t.estado);
      t.op.falhar = true;
      expect((await manterMarco(t.deps, usuario, "OBR-1", acao, entrada, marcoId)).tipo).toBe(
        "FalhaAoGravar",
      );
      expect(t.estado).toEqual(antes);
    });
    if (acao !== "cadastrar") {
      it("recusa versão antiga sem criar histórico", async () => {
        const t = ambiente();
        expect(
          (await manterMarco(t.deps, usuario, "OBR-1", acao, { ...entrada, versao: 2 }, marcoId))
            .tipo,
        ).toBe("Conflito");
        expect(t.estado.historico).toHaveLength(0);
      });
      it("protege o compare-and-swap na gravação", async () => {
        const t = ambiente();
        t.op.cas = true;
        expect((await manterMarco(t.deps, usuario, "OBR-1", acao, entrada, marcoId)).tipo).toBe(
          "Conflito",
        );
        expect(t.estado.historico).toHaveLength(0);
      });
      it("recusa id de Marco fora da Obra", async () => {
        const t = ambiente();
        expect((await manterMarco(t.deps, usuario, "OBR-1", acao, entrada, id())).tipo).toBe(
          "NaoEncontrado",
        );
      });
    }
  });
describe("Resumo de Marcos e privacidade do Cliente", () => {
  it("Cliente consulta Marcos sem identificadores de Etapas ou Atividades", async () => {
    const t = ambiente();
    t.op.contexto = { ...t.contexto, papeis: ["Cliente"] };
    const r = await listarMarcos(t.deps, usuario, "OBR-1");
    expect(r.tipo).toBe("Listados");
    if (r.tipo !== "Listados") return;
    expect(r.marcos[0]).toMatchObject({ nome: dados.nome, data: dados.data });
    expect(r.marcos[0]?.etapaId).toBeUndefined();
    expect(r.marcos[0]?.atividadeId).toBeUndefined();
  });
  it("Cliente recebe sua Obra na consulta de Marcos sem poder manter", async () => {
    const t = ambiente();
    t.op.contexto = { ...t.contexto, papeis: ["Cliente"] };
    expect(await listarObrasMarcos(t.deps, usuario)).toMatchObject({
      tipo: "ObrasListadas",
      obras: [{ codigo: "OBR-1", podeCadastrar: false }],
    });
  });
  it("Cliente não consulta apoios com estrutura detalhada", async () => {
    const t = ambiente();
    t.op.contexto = { ...t.contexto, papeis: ["Cliente"] };
    expect((await listarApoiosMarcos(t.deps, usuario, "OBR-1")).tipo).toBe("AcessoNegado");
  });
  it("financeiro sem outro papel não recebe resumo de Marcos", async () => {
    const t = ambiente();
    t.op.contexto = { ...t.contexto, papeis: ["Responsável financeiro"] };
    expect(await listarObrasMarcos(t.deps, usuario)).toEqual({ tipo: "ObrasListadas", obras: [] });
  });
  it("Gestor consulta vínculos para editar", async () => {
    const t = ambiente();
    expect((await listarApoiosMarcos(t.deps, usuario, "OBR-1")).tipo).toBe("ApoiosListados");
  });
  it("Obra encerrada e Marcos cancelados continuam na consulta", async () => {
    const t = ambiente();
    t.op.contexto = { ...t.contexto, situacao: "Concluída" };
    t.estado.marcos[0] = { ...original, cancelado: true };
    expect(await listarMarcos(t.deps, usuario, "OBR-1")).toMatchObject({
      tipo: "Listados",
      marcos: [{ cancelado: true }],
    });
  });
});
describe("Campos desconhecidos de Marco", () => {
  for (const [campo, valor] of [
    ["nome", "ab"],
    ["nome", "a".repeat(161)],
    ["data", "2027-02-30"],
    ["natureza", "Fase"],
    ["etapaId", "inválida"],
  ] as const)
    it(`rejeita ${campo} inválido`, () =>
      expect(esquemaDadosMarco.safeParse({ ...dados, [campo]: valor }).success).toBe(false));
  for (const campo of ["id", "codigo", "versao", "cancelado", "autorId"])
    it(`não aceita ${campo} no cadastro`, () =>
      expect(esquemaDadosMarco.safeParse({ ...dados, [campo]: "forjado" }).success).toBe(false));
  it("recusa Etapa e Atividade simultâneas", () =>
    expect(esquemaDadosMarco.safeParse({ ...dados, atividadeId }).success).toBe(false));
});
