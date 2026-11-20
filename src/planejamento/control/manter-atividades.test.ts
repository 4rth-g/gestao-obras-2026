import { describe, it, expect } from "@jest/globals";
const randomUUID = () => crypto.randomUUID();
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ContextoObraPlanejamento } from "../../obras/api.ts";
import type { Atividade, Etapa } from "../entity/tipos.ts";
import { esquemaDadosAtividade } from "../entity/esquema-atividade.ts";
import {
  cadastrarAtividade,
  consultarAtividades,
  consultarResponsaveis,
} from "./manter-atividades.ts";
import type {
  DependenciasAtividades,
  HistoricoCadastroAtividade,
  TransacaoAtividades,
} from "./repositorio-atividades.ts";

const usuario: UsuarioAutenticado = {
  id: randomUUID(),
  nome: "Gestor",
  email: null,
  perfis: ["gestor"],
};
const etapa: Etapa = {
  id: randomUUID(),
  codigo: "PEX-ETA-001",
  nome: "Fundação",
  ordem: 1,
  peso: 1,
  inicioPlanejado: "2027-01-04",
  terminoPlanejado: "2027-02-26",
};
const responsavelId = randomUUID();
const dados = {
  etapaId: etapa.id,
  nome: "Escavação",
  inicioPlanejado: "2027-01-04",
  terminoPlanejado: "2027-01-08",
  peso: 1,
  prioridade: "Normal",
  responsavelId,
};
function ambiente() {
  let estado: {
    atividades: Atividade[];
    historico: HistoricoCadastroAtividade[];
    sequencia: number;
  } = { atividades: [], historico: [], sequencia: 0 };
  const contexto: ContextoObraPlanejamento = {
    codigo: "OBR-00001",
    nome: "Obra",
    inicioPrevisto: "2027-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    usuario: { id: usuario.id, ativo: true, administrador: false, gestor: true },
    papeis: ["Gestor da obra"],
  };
  const opcoes = {
    contexto: contexto as ContextoObraPlanejamento | undefined,
    etapa: etapa as Etapa | undefined,
    responsaveis: [responsavelId],
    falharHistorico: false,
    bloqueouResponsaveis: false,
  };
  let transacionando = false;
  const deps: DependenciasAtividades = {
    gerarId: randomUUID,
    agora: () => "2026-11-20T03:00:00Z",
    obras: {
      consultarContexto: async () => {
        expect(transacionando).toBe(true);
        return opcoes.contexto;
      },
      listarContextos: async () => (opcoes.contexto ? [opcoes.contexto] : []),
      listarResponsaveis: async (_codigo, bloquear) => {
        expect(transacionando).toBe(true);
        opcoes.bloqueouResponsaveis = bloquear;
        return opcoes.responsaveis.map((id) => ({ id, papeis: ["Integrante da equipe"] }));
      },
    },
    repositorio: {
      async transacionar<T>(operacao: (tx: TransacaoAtividades) => Promise<T>): Promise<T> {
        const antes = structuredClone(estado);
        transacionando = true;
        try {
          return await operacao({
            consultarEtapa: async () => opcoes.etapa,
            proximoSequencial: async () => ++estado.sequencia,
            inserir: async (_codigo, a) => {
              estado.atividades.push(a);
            },
            registrarHistorico: async (registro) => {
              if (opcoes.falharHistorico) throw new Error("Falha simulada");
              estado.historico.push(registro);
            },
            listar: async () => [...estado.atividades],
          });
        } catch (erro) {
          estado = antes;
          throw erro;
        } finally {
          transacionando = false;
        }
      },
    },
  };
  return {
    deps,
    opcoes,
    contexto,
    get estado() {
      return estado;
    },
    cadastrar: (entrada: unknown = dados, identidade: UsuarioAutenticado | undefined = usuario) =>
      cadastrarAtividade(deps, identidade, contexto.codigo, entrada),
  };
}
describe("Cadastro de Atividade", () => {
  it("grava dados iniciais, sequência e histórico com autoria do servidor", async () => {
    const a = ambiente();
    const r = await a.cadastrar();
    expect(r.tipo).toBe("Cadastrada");
    if (r.tipo !== "Cadastrada") return;
    expect(r.atividade).toMatchObject({ codigo: "PEX-ATI-0001", progresso: 0, cancelada: false });
    expect(a.estado.historico[0]).toMatchObject({ autorId: usuario.id, atividade: r.atividade });
    expect(a.opcoes.bloqueouResponsaveis).toBe(true);
  });
  it("não grava nem consome sequência para usuário sem identidade", async () => {
    const a = ambiente();
    expect((await cadastrarAtividade(a.deps, undefined, a.contexto.codigo, dados)).tipo).toBe(
      "NaoAutenticado",
    );
    expect(a.estado.sequencia).toBe(0);
  });
  for (const situacao of ["Concluída", "Cancelada"] as const)
    it(`nega gravação em Obra ${situacao}`, async () => {
      const a = ambiente();
      a.opcoes.contexto = { ...a.contexto, situacao };
      expect((await a.cadastrar()).tipo).toBe("ObraEncerrada");
      expect(a.estado.atividades).toHaveLength(0);
    });
  it("não revela uma Obra invisível", async () => {
    const a = ambiente();
    a.opcoes.contexto = undefined;
    expect((await a.cadastrar()).tipo).toBe("AcessoNegado");
  });
  for (const papeis of [[], ["Responsável técnico"], ["Cliente"]] as const)
    it(`nega cadastro com papéis ${papeis.join() || "ausentes"}`, async () => {
      const a = ambiente();
      a.opcoes.contexto = { ...a.contexto, papeis };
      expect((await a.cadastrar()).tipo).toBe("AcessoNegado");
    });
  it("Administrador pode manter sem vínculo, mas precisa de responsável vinculado", async () => {
    const a = ambiente();
    a.opcoes.contexto = {
      ...a.contexto,
      papeis: [],
      usuario: { ...a.contexto.usuario, administrador: true },
    };
    expect((await a.cadastrar()).tipo).toBe("Cadastrada");
  });
  it("nega perfil Gestor ausente apesar de papel por obra", async () => {
    const a = ambiente();
    a.opcoes.contexto = { ...a.contexto, usuario: { ...a.contexto.usuario, gestor: false } };
    expect((await a.cadastrar()).tipo).toBe("AcessoNegado");
  });
  it("recusa Etapa inexistente ou de outra Obra", async () => {
    const a = ambiente();
    a.opcoes.etapa = undefined;
    expect(await a.cadastrar()).toMatchObject({
      tipo: "CamposInvalidos",
      erros: { etapaId: expect.any(String) },
    });
    expect(a.estado.sequencia).toBe(0);
  });
  for (const [campo, valor] of [
    ["inicioPlanejado", "2027-01-01"],
    ["terminoPlanejado", "2027-03-01"],
    ["responsavelId", randomUUID()],
  ] as const)
    it(`recusa ${campo} fora do contexto`, async () => {
      const a = ambiente();
      const r = await a.cadastrar({ ...dados, [campo]: valor });
      expect(r).toMatchObject({ tipo: "CamposInvalidos", erros: { [campo]: expect.any(String) } });
      expect(a.estado.sequencia).toBe(0);
    });
  it("revalida um responsável cujo vínculo foi revogado", async () => {
    const a = ambiente();
    a.opcoes.responsaveis = [];
    expect(await a.cadastrar()).toMatchObject({
      tipo: "CamposInvalidos",
      erros: { responsavelId: expect.any(String) },
    });
  });
  it("falha no histórico desfaz Atividade e sequência no contrato", async () => {
    const a = ambiente();
    a.opcoes.falharHistorico = true;
    expect((await a.cadastrar()).tipo).toBe("FalhaAoGravar");
    expect(a.estado).toEqual({ atividades: [], historico: [], sequencia: 0 });
  });
  it("permite nomes repetidos e numera por Obra, independentemente da Etapa", async () => {
    const a = ambiente();
    await a.cadastrar();
    const r = await a.cadastrar();
    expect(r).toMatchObject({ tipo: "Cadastrada", atividade: { codigo: "PEX-ATI-0002" } });
  });
  it("técnico consulta atividades sem poder manter ou listar candidatos", async () => {
    const a = ambiente();
    a.opcoes.contexto = { ...a.contexto, papeis: ["Responsável técnico"] };
    expect(await consultarAtividades(a.deps, usuario, a.contexto.codigo)).toEqual({
      tipo: "Listadas",
      atividades: [],
    });
    expect((await consultarResponsaveis(a.deps, usuario, a.contexto.codigo)).tipo).toBe(
      "AcessoNegado",
    );
  });
  it("Cliente não recebe estrutura detalhada", async () => {
    const a = ambiente();
    a.opcoes.contexto = { ...a.contexto, papeis: ["Cliente"] };
    expect((await consultarAtividades(a.deps, usuario, a.contexto.codigo)).tipo).toBe(
      "AcessoNegado",
    );
  });
  it("consulta permanece disponível na Obra encerrada", async () => {
    const a = ambiente();
    a.opcoes.contexto = { ...a.contexto, situacao: "Concluída" };
    expect((await consultarAtividades(a.deps, usuario, a.contexto.codigo)).tipo).toBe("Listadas");
  });
});
describe("Entradas desconhecidas de Atividade", () => {
  for (const [campo, valor] of [
    ["nome", "ab"],
    ["nome", "a".repeat(161)],
    ["descricao", "a".repeat(2001)],
    ["peso", 0],
    ["peso", Infinity],
    ["peso", 0.00001],
    ["prioridade", "urgente"],
    ["responsavelId", "inexistente"],
    ["etapaId", "inválida"],
    ["inicioPlanejado", "2027-02-30"],
    ["terminoPlanejado", "2027-01-03"],
  ] as const)
    it(`recusa campo ${campo}: ${String(valor).slice(0, 20)}`, () =>
      expect(esquemaDadosAtividade.safeParse({ ...dados, [campo]: valor }).success).toBe(false));
  for (const campo of ["id", "codigo", "progresso", "cancelada", "autorId", "inicioReal"])
    it(`não aceita ${campo} fornecido pelo cliente`, () =>
      expect(esquemaDadosAtividade.safeParse({ ...dados, [campo]: "forjado" }).success).toBe(
        false,
      ));
  it("recusa intervalo somente de fim de semana", () =>
    expect(
      esquemaDadosAtividade.safeParse({
        ...dados,
        inicioPlanejado: "2027-01-09",
        terminoPlanejado: "2027-01-10",
      }).success,
    ).toBe(false));
  it("aceita um único dia útil", () =>
    expect(
      esquemaDadosAtividade.safeParse({ ...dados, terminoPlanejado: dados.inicioPlanejado })
        .success,
    ).toBe(true));
});
