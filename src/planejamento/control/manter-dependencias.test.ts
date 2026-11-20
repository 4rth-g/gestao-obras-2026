import { describe, it, expect } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ContextoObraPlanejamento } from "../../obras/api.ts";
import { TIPOS_DEPENDENCIA, type Atividade } from "../entity/tipos.ts";
import {
  esquemaDadosDependencia,
  type DependenciaPersistida,
} from "../entity/esquema-dependencia.ts";
import { avaliarCoerenciaDependencias } from "../entity/coerencia-dependencias.ts";
import { manterDependencia, listarDependencias } from "./manter-dependencias.ts";
import type { ServicosDependencias, TransacaoDependencias } from "./repositorio-dependencias.ts";
const id = () => crypto.randomUUID();
const usuario: UsuarioAutenticado = { id: id(), nome: "Gestor", email: null, perfis: ["gestor"] };
const a: Atividade = {
  id: id(),
  codigo: "PEX-ATI-0001",
  versao: 1,
  etapaId: id(),
  nome: "Escavação",
  peso: 1,
  prioridade: "Normal",
  responsavelId: usuario.id,
  progresso: 0,
  cancelada: false,
  inicioPlanejado: "2027-01-04",
  terminoPlanejado: "2027-01-08",
};
const b: Atividade = { ...a, id: id(), codigo: "PEX-ATI-0002", nome: "Fundação" };
const c: Atividade = {
  ...a,
  id: id(),
  codigo: "PEX-ATI-0003",
  nome: "Alvenaria",
  inicioPlanejado: "2027-01-11",
  terminoPlanejado: "2027-01-15",
};
const dados = {
  predecessoraId: a.id,
  sucessoraId: b.id,
  tipo: "Término-Início" as const,
  defasagem: 0,
};
const existente: DependenciaPersistida = { ...dados, id: id(), versao: 1 };
function ambiente() {
  let estado: {
    atividades: Atividade[];
    dependencias: DependenciaPersistida[];
    historico: unknown[];
  } = { atividades: [{ ...a }, { ...b }, { ...c }], dependencias: [], historico: [] };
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
    bloqueou: false,
  };
  let dentro = false;
  const deps: ServicosDependencias = {
    gerarId: id,
    agora: () => "2026-11-20T03:00:00Z",
    obras: {
      consultarContexto: async (_obra, _u, bloquear) => {
        expect(dentro).toBe(true);
        op.bloqueou = bloquear;
        return op.contexto;
      },
      listarContextos: async () => [contexto],
    },
    repositorio: {
      async transacionar<T>(f: (tx: TransacaoDependencias) => Promise<T>): Promise<T> {
        const antes = structuredClone(estado);
        dentro = true;
        try {
          return await f({
            plano: async () => {
              expect(dentro).toBe(true);
              return { atividades: estado.atividades, dependencias: estado.dependencias };
            },
            inserir: async (_obra, d) => {
              estado.dependencias.push(d);
            },
            alterar: async (_obra, antes, depois) => {
              if (op.cas) return false;
              estado.dependencias = estado.dependencias.map((d) =>
                d.id === antes.id ? depois : d,
              );
              return true;
            },
            excluir: async (_obra, antes) => {
              if (op.cas) return false;
              estado.dependencias = estado.dependencias.filter((d) => d.id !== antes.id);
              return true;
            },
            registrarHistorico: async (r) => {
              if (op.falhar) throw new Error("Histórico indisponível");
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
    criar: (entrada: unknown = dados) =>
      manterDependencia(deps, usuario, "OBR-1", "cadastrar", entrada),
  };
}
describe("UC-PEX-02: manutenção de Dependências", () => {
  for (const tipo of TIPOS_DEPENDENCIA)
    it(`cadastra ${tipo} sem alterar datas`, async () => {
      const t = ambiente();
      const antes = structuredClone(t.estado.atividades);
      const r = await t.criar({ ...dados, tipo });
      expect(r.tipo).toBe("Cadastrada");
      expect(t.estado.atividades).toEqual(antes);
      expect(t.op.bloqueou).toBe(true);
      expect(t.estado.historico[0]).toMatchObject({
        autorId: usuario.id,
        acao: "Dependência cadastrada",
        depois: { tipo, versao: 1 },
      });
    });
  for (const defasagem of [-3, 0, 4])
    it(`aceita defasagem inteira ${defasagem}`, async () => {
      const t = ambiente();
      expect((await t.criar({ ...dados, defasagem })).tipo).toBe("Cadastrada");
    });
  it("registra conflito temporal para correção, sem rejeitar a relação ou reprogramar", async () => {
    const t = ambiente();
    await t.criar();
    const r = await listarDependencias(t.deps, usuario, "OBR-1");
    expect(r.tipo).toBe("Listadas");
    if (r.tipo !== "Listadas") return;
    expect(r.coerencia.conflitos[0]).toMatchObject({
      predecessoraId: a.id,
      sucessoraId: b.id,
      campo: "inicioPlanejado",
      dataMinima: "2027-01-11",
      dataInformada: "2027-01-04",
      diferencaDiasUteis: 5,
    });
    expect(t.estado.atividades[1]?.inicioPlanejado).toBe("2027-01-04");
  });
  it("rejeita ciclo direto sem gravar a segunda relação", async () => {
    const t = ambiente();
    await t.criar();
    expect(await t.criar({ ...dados, predecessoraId: b.id, sucessoraId: a.id })).toMatchObject({
      tipo: "Ciclo",
      atividadeIds: expect.arrayContaining([a.id, b.id]),
    });
    expect(t.estado.dependencias).toHaveLength(1);
    expect(t.estado.historico).toHaveLength(1);
  });
  it("rejeita ciclo indireto", async () => {
    const t = ambiente();
    await t.criar();
    await t.criar({ ...dados, predecessoraId: b.id, sucessoraId: c.id });
    expect((await t.criar({ ...dados, predecessoraId: c.id, sucessoraId: a.id })).tipo).toBe(
      "Ciclo",
    );
    expect(t.estado.dependencias).toHaveLength(2);
  });
  it("rejeita ciclo produzido pela edição", async () => {
    const t = ambiente();
    await t.criar();
    await t.criar({ ...dados, predecessoraId: b.id, sucessoraId: c.id });
    const primeiro = t.estado.dependencias[0]!;
    expect(
      (
        await manterDependencia(
          t.deps,
          usuario,
          "OBR-1",
          "editar",
          { ...dados, versao: 1, predecessoraId: c.id, sucessoraId: b.id },
          primeiro.id,
        )
      ).tipo,
    ).toBe("Ciclo");
    expect(t.estado.dependencias[0]).toEqual(primeiro);
    expect(t.estado.historico).toHaveLength(2);
  });
  it("retira a própria relação do grafo antes de validar a edição", async () => {
    const t = ambiente();
    await t.criar();
    await t.criar({ ...dados, predecessoraId: b.id, sucessoraId: c.id });
    const primeiro = t.estado.dependencias[0]!;
    expect(
      (
        await manterDependencia(
          t.deps,
          usuario,
          "OBR-1",
          "editar",
          { ...dados, versao: 1, predecessoraId: c.id, sucessoraId: a.id },
          primeiro.id,
        )
      ).tipo,
    ).toBe("Alterada");
    expect(t.estado.dependencias[0]).toMatchObject({
      id: primeiro.id,
      versao: 2,
      predecessoraId: c.id,
      sucessoraId: a.id,
    });
  });
  it("não inventa unicidade por par: permite restrições paralelas", async () => {
    const t = ambiente();
    await t.criar({ ...dados, tipo: "Início-Início" });
    expect((await t.criar({ ...dados, tipo: "Término-Término" })).tipo).toBe("Cadastrada");
  });
  it("exclui relação sem excluir ou modificar suas Atividades", async () => {
    const t = ambiente();
    await t.criar();
    const dep = t.estado.dependencias[0]!;
    const antes = structuredClone(t.estado.atividades);
    expect(
      (await manterDependencia(t.deps, usuario, "OBR-1", "excluir", { versao: 1 }, dep.id)).tipo,
    ).toBe("Excluida");
    expect(t.estado.dependencias).toHaveLength(0);
    expect(t.estado.atividades).toEqual(antes);
    expect(t.estado.historico[1]).toMatchObject({ acao: "Dependência excluída", antes: dep });
  });
  it("recalcula conflitos após alteração das datas vigentes", async () => {
    const t = ambiente();
    await t.criar();
    t.estado.atividades[1] = {
      ...b,
      inicioPlanejado: "2027-01-11",
      terminoPlanejado: "2027-01-15",
    };
    const r = await listarDependencias(t.deps, usuario, "OBR-1");
    if (r.tipo !== "Listadas") throw new Error("Consulta deveria ser permitida");
    expect(r.coerencia.conflitos).toEqual([]);
  });
  it("Atividade cancelada não gera conflito de datas, mas continua participando dos ciclos", async () => {
    const t = ambiente();
    t.estado.atividades[1] = { ...b, cancelada: true };
    await t.criar();
    const r = await listarDependencias(t.deps, usuario, "OBR-1");
    expect(r).toMatchObject({ tipo: "Listadas", coerencia: { conflitos: [] } });
    expect((await t.criar({ ...dados, predecessoraId: b.id, sucessoraId: a.id })).tipo).toBe(
      "Ciclo",
    );
  });
  it("recusa defasagem que ultrapassa o calendário suportado", async () => {
    const t = ambiente();
    expect(await t.criar({ ...dados, defasagem: 2147483647 })).toMatchObject({
      tipo: "CamposInvalidos",
      erros: { defasagem: expect.any(String) },
    });
    expect(t.estado.historico).toHaveLength(0);
  });
  it("consulta identifica defasagem legada inválida sem ocultar outros conflitos", async () => {
    const t = ambiente();
    t.estado.dependencias.push(existente, { ...existente, id: id(), defasagem: 2147483647 });
    const r = await listarDependencias(t.deps, usuario, "OBR-1");
    if (r.tipo !== "Listadas") throw new Error("Consulta não deveria falhar");
    expect(r.coerencia.foraCalendario).toHaveLength(1);
    expect(r.coerencia.conflitos).toHaveLength(1);
  });
  it("permite remover uma aresta para reparar ciclo importado fora da API", async () => {
    const t = ambiente();
    t.estado.dependencias.push(existente, {
      ...existente,
      id: id(),
      predecessoraId: b.id,
      sucessoraId: a.id,
    });
    expect(
      avaliarCoerenciaDependencias(t.estado.atividades, t.estado.dependencias).ciclo,
    ).toHaveLength(2);
    expect(
      (await manterDependencia(t.deps, usuario, "OBR-1", "excluir", { versao: 1 }, existente.id))
        .tipo,
    ).toBe("Excluida");
    expect(
      avaliarCoerenciaDependencias(t.estado.atividades, t.estado.dependencias).ciclo,
    ).toHaveLength(0);
  });
  for (const campo of ["predecessoraId", "sucessoraId"] as const)
    it(`recusa ${campo} de outra Obra`, async () => {
      const t = ambiente();
      expect(await t.criar({ ...dados, [campo]: id() })).toMatchObject({
        tipo: "CamposInvalidos",
        erros: { [campo]: expect.any(String) },
      });
    });
});
for (const acao of ["cadastrar", "editar", "excluir"] as const)
  describe(`Dependência: ${acao}`, () => {
    const entrada =
      acao === "excluir" ? { versao: 1 } : acao === "editar" ? { ...dados, versao: 1 } : dados;
    function preparar() {
      const t = ambiente();
      if (acao !== "cadastrar") t.estado.dependencias.push({ ...existente });
      return t;
    }
    it("exige identidade", async () => {
      const t = preparar();
      expect(
        (await manterDependencia(t.deps, undefined, "OBR-1", acao, entrada, existente.id)).tipo,
      ).toBe("NaoAutenticado");
    });
    for (const papeis of [
      [],
      ["Cliente"],
      ["Integrante da equipe"],
      ["Responsável técnico"],
      ["Responsável financeiro"],
    ] as const)
      it(`nega manutenção a ${papeis.join() || "sem papel"}`, async () => {
        const t = preparar();
        t.op.contexto = { ...t.contexto, papeis };
        expect(
          (await manterDependencia(t.deps, usuario, "OBR-1", acao, entrada, existente.id)).tipo,
        ).toBe("AcessoNegado");
      });
    it("nega conta inativa", async () => {
      const t = preparar();
      t.op.contexto = { ...t.contexto, usuario: { ...t.contexto.usuario, ativo: false } };
      expect(
        (await manterDependencia(t.deps, usuario, "OBR-1", acao, entrada, existente.id)).tipo,
      ).toBe("AcessoNegado");
    });
    it("nega papel Gestor da obra sem perfil global Gestor", async () => {
      const t = preparar();
      t.op.contexto = { ...t.contexto, usuario: { ...t.contexto.usuario, gestor: false } };
      expect(
        (await manterDependencia(t.deps, usuario, "OBR-1", acao, entrada, existente.id)).tipo,
      ).toBe("AcessoNegado");
    });
    it("permite Administrador sem vínculo de Gestor", async () => {
      const t = preparar();
      t.op.contexto = {
        ...t.contexto,
        papeis: [],
        usuario: { ...t.contexto.usuario, administrador: true },
      };
      expect(["Cadastrada", "Alterada", "Excluida"]).toContain(
        (await manterDependencia(t.deps, usuario, "OBR-1", acao, entrada, existente.id)).tipo,
      );
    });
    for (const situacao of ["Concluída", "Cancelada"] as const)
      it(`bloqueia Obra ${situacao}`, async () => {
        const t = preparar();
        t.op.contexto = { ...t.contexto, situacao };
        expect(
          (await manterDependencia(t.deps, usuario, "OBR-1", acao, entrada, existente.id)).tipo,
        ).toBe("ObraEncerrada");
      });
    it("reverte relação e versão quando o histórico falha", async () => {
      const t = preparar();
      const antes = structuredClone(t.estado);
      t.op.falhar = true;
      expect(
        (await manterDependencia(t.deps, usuario, "OBR-1", acao, entrada, existente.id)).tipo,
      ).toBe("FalhaAoGravar");
      expect(t.estado).toEqual(antes);
    });
    it("recusa campos controlados pelo servidor", async () => {
      const t = preparar();
      expect(
        (
          await manterDependencia(
            t.deps,
            usuario,
            "OBR-1",
            acao,
            { ...entrada, autorId: "forjado" },
            existente.id,
          )
        ).tipo,
      ).toBe("CamposInvalidos");
    });
    if (acao !== "cadastrar") {
      it("recusa versão antiga", async () => {
        const t = preparar();
        expect(
          (
            await manterDependencia(
              t.deps,
              usuario,
              "OBR-1",
              acao,
              { ...entrada, versao: 2 },
              existente.id,
            )
          ).tipo,
        ).toBe("Conflito");
        expect(t.estado.historico).toHaveLength(0);
      });
      it("recusa conflito detectado na gravação condicional", async () => {
        const t = preparar();
        t.op.cas = true;
        expect(
          (await manterDependencia(t.deps, usuario, "OBR-1", acao, entrada, existente.id)).tipo,
        ).toBe("Conflito");
        expect(t.estado.historico).toHaveLength(0);
      });
      it("não altera relação ausente da Obra", async () => {
        const t = preparar();
        expect((await manterDependencia(t.deps, usuario, "OBR-1", acao, entrada, id())).tipo).toBe(
          "NaoEncontrada",
        );
      });
    }
  });
describe("Consulta e campos de Dependências", () => {
  for (const papeis of [["Cliente"], ["Responsável financeiro"]] as const)
    it(`nega consulta detalhada a ${papeis[0]}`, async () => {
      const t = ambiente();
      t.op.contexto = { ...t.contexto, papeis };
      expect((await listarDependencias(t.deps, usuario, "OBR-1")).tipo).toBe("AcessoNegado");
    });
  for (const papeis of [["Responsável técnico"], ["Integrante da equipe"]] as const)
    it(`permite consulta a ${papeis[0]}`, async () => {
      const t = ambiente();
      t.op.contexto = { ...t.contexto, papeis, situacao: "Concluída" };
      expect((await listarDependencias(t.deps, usuario, "OBR-1")).tipo).toBe("Listadas");
    });
  it("recusa autorreferência", () =>
    expect(esquemaDadosDependencia.safeParse({ ...dados, sucessoraId: a.id }).success).toBe(false));
  for (const defasagem of [0.5, NaN, Infinity, 2147483648, -2147483649, "0"])
    it(`recusa defasagem ${String(defasagem)}`, () =>
      expect(esquemaDadosDependencia.safeParse({ ...dados, defasagem }).success).toBe(false));
  for (const campo of ["id", "versao", "codigo", "cancelada"])
    it(`não aceita ${campo} no cadastro`, () =>
      expect(esquemaDadosDependencia.safeParse({ ...dados, [campo]: "forjado" }).success).toBe(
        false,
      ));
  it("recusa tipo desconhecido", () =>
    expect(esquemaDadosDependencia.safeParse({ ...dados, tipo: "Outra relação" }).success).toBe(
      false,
    ));
});
