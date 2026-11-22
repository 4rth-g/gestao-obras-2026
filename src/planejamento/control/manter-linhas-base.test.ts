import { describe, it, expect } from "@jest/globals";
const randomUUID = () => crypto.randomUUID();
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ContextoObraPlanejamento } from "../../obras/api.ts";
import type { PlanoExecucao, LinhaBase } from "../entity/tipos.ts";
import type { ServicosLinhasBase, TransacaoLinhasBase } from "./repositorio-linhas-base.ts";
import { operarLinhasBase } from "./manter-linhas-base.ts";
import { esquemaResultadoLinhasBase } from "../entity/esquema-linha-base.ts";
const usuario: UsuarioAutenticado = {
  id: randomUUID(),
  nome: "Gestor",
  email: null,
  perfis: ["gestor"],
};
function ambiente() {
  const etapa = randomUUID(),
    a = randomUUID(),
    b = randomUUID();
  let plano: PlanoExecucao = {
    codigoObra: "OBR-1",
    etapas: [
      {
        id: etapa,
        codigo: "PEX-ETA-001",
        nome: "Fundação",
        ordem: 1,
        peso: 1,
        inicioPlanejado: "2027-01-04",
        terminoPlanejado: "2027-02-26",
      },
    ],
    atividades: [
      {
        id: a,
        etapaId: etapa,
        codigo: "PEX-ATI-0001",
        nome: "Escavação",
        peso: 1,
        prioridade: "Normal",
        responsavelId: usuario.id,
        progresso: 0,
        cancelada: false,
        inicioPlanejado: "2027-01-04",
        terminoPlanejado: "2027-01-08",
      },
      {
        id: b,
        etapaId: etapa,
        codigo: "PEX-ATI-0002",
        nome: "Fundação",
        peso: 1,
        prioridade: "Normal",
        responsavelId: usuario.id,
        progresso: 0,
        cancelada: false,
        inicioPlanejado: "2027-01-11",
        terminoPlanejado: "2027-01-15",
      },
    ],
    dependencias: [],
    marcos: [],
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
  let linhas: LinhaBase[] = [];
  let historico: string[] = [];
  const op = {
    contexto: contexto as ContextoObraPlanejamento | undefined,
    ativos: [usuario.id],
    falhar: false,
    bloqueou: false,
  };
  let dentro = false;
  const revisoes = new Map<string, string>();
  const deps: ServicosLinhasBase = {
    gerarId: randomUUID,
    agora: () => "2026-11-20T15:00:00Z",
    revisar: (estado, c) => {
      const chave = JSON.stringify({ estado, contexto: c });
      if (!revisoes.has(chave)) revisoes.set(chave, String(revisoes.size + 1).padStart(64, "0"));
      return revisoes.get(chave)!;
    },
    obras: {
      consultarContexto: async (_c, _u, bloquear) => {
        expect(dentro).toBe(true);
        op.bloqueou = bloquear;
        return op.contexto;
      },
      listarContextos: async () => [contexto],
      listarResponsaveis: async (_c, bloquear) => {
        expect(dentro).toBe(true);
        expect(bloquear).toBe(true);
        return op.ativos.map((id) => ({ id, papeis: ["Integrante da equipe" as const] }));
      },
    },
    repositorio: {
      async transacionar<T>(f: (tx: TransacaoLinhasBase) => Promise<T>) {
        const antes = structuredClone({ linhas, historico });
        dentro = true;
        try {
          return await f({
            estado: async () => ({ plano, ultimoNumero: linhas.at(-1)?.numero ?? 0 }),
            listar: async () =>
              linhas.map((l) => ({
                id: l.id,
                numero: l.numero,
                nome: l.nome,
                autorId: l.autorId,
                instante: l.instante,
              })),
            consultar: async (obra, id) =>
              obra === "OBR-1" ? linhas.find((l) => l.id === id) : undefined,
            inserir: async (_obra, l, h) => {
              linhas.push(structuredClone(l));
              if (op.falhar) throw new Error("Falha no histórico");
              historico.push(h);
            },
          });
        } catch (e) {
          linhas = antes.linhas;
          historico = antes.historico;
          throw e;
        } finally {
          dentro = false;
        }
      },
    },
  };
  async function previa() {
    const r = await operarLinhasBase(deps, usuario, "OBR-1", "previa");
    if (r.tipo !== "Previa") throw new Error(r.tipo);
    return r;
  }
  async function aprovar() {
    const p = await previa();
    return operarLinhasBase(deps, usuario, "OBR-1", "aprovar", {
      nome: "Plano inicial",
      revisao: p.revisao,
    });
  }
  return {
    deps,
    op,
    contexto,
    previa,
    aprovar,
    get plano() {
      return plano;
    },
    set plano(p: PlanoExecucao) {
      plano = p;
    },
    get linhas() {
      return linhas;
    },
    get historico() {
      return historico;
    },
  };
}
describe("Aprovação de linhas de base", () => {
  it("valida prévia, copia, numera e registra autoria e histórico", async () => {
    const t = ambiente();
    const p = await t.previa();
    expect(p.problemas).toEqual([]);
    expect(t.linhas).toHaveLength(0);
    const r = await t.aprovar();
    expect(r.tipo).toBe("Aprovada");
    if (r.tipo !== "Aprovada") return;
    expect(r.linhaBase).toMatchObject({
      numero: 1,
      nome: "Plano inicial",
      autorId: usuario.id,
      instante: "2026-11-20T15:00:00Z",
    });
    expect(t.historico).toHaveLength(1);
    expect(t.op.bloqueou).toBe(true);
    expect(esquemaResultadoLinhasBase.safeParse(r).success).toBe(true);
    expect((await t.aprovar()).tipo).toBe("Aprovada");
    expect(t.linhas.map((l) => l.numero)).toEqual([1, 2]);
  });
  it("cópia aprovada permanece intacta após edição do vigente", async () => {
    const t = ambiente();
    await t.aprovar();
    t.plano = { ...t.plano, etapas: t.plano.etapas.map((e) => ({ ...e, nome: "Novo nome" })) };
    expect(t.linhas[0]!.plano.etapas[0]!.nome).toBe("Fundação");
    const r = await operarLinhasBase(
      t.deps,
      usuario,
      "OBR-1",
      "comparar",
      undefined,
      t.linhas[0]!.id,
    );
    expect(r).toMatchObject({
      tipo: "Comparacao",
      diferencas: [{ entidade: "Etapa", alteracao: "Alterado", campos: ["nome"] }],
    });
  });
  it("progressos e datas reais não são diferenças de planejamento", async () => {
    const t = ambiente();
    await t.aprovar();
    t.plano = {
      ...t.plano,
      atividades: t.plano.atividades.map((a) => ({
        ...a,
        progresso: 40,
        inicioReal: "2027-01-04",
      })),
    };
    const r = await operarLinhasBase(
      t.deps,
      usuario,
      "OBR-1",
      "comparar",
      undefined,
      t.linhas[0]!.id,
    );
    expect(r).toMatchObject({ tipo: "Comparacao", diferencas: [] });
  });
  it("falha de histórico desfaz cópia e não consome número", async () => {
    const t = ambiente();
    t.op.falhar = true;
    expect(await t.aprovar()).toEqual({ tipo: "FalhaAoGravar" });
    expect(t.linhas).toEqual([]);
    expect(t.historico).toEqual([]);
    t.op.falhar = false;
    await t.aprovar();
    expect(t.linhas[0]!.numero).toBe(1);
  });
  it.each(["nome", "datas", "responsavel", "dependencia", "numero"])(
    "rejeita prévia desatualizada por mudança em %s",
    async (campo) => {
      const t = ambiente();
      const p = await t.previa();
      if (campo === "nome")
        t.plano = { ...t.plano, etapas: t.plano.etapas.map((e) => ({ ...e, nome: "Mudança" })) };
      if (campo === "datas") t.op.contexto = { ...t.contexto, terminoPrevisto: "2027-12-30" };
      if (campo === "responsavel") t.op.ativos = [];
      if (campo === "dependencia")
        t.plano = {
          ...t.plano,
          dependencias: [
            {
              id: randomUUID(),
              predecessoraId: t.plano.atividades[0]!.id,
              sucessoraId: t.plano.atividades[1]!.id,
              tipo: "Início-Início",
              defasagem: 0,
            },
          ],
        };
      if (campo === "numero") await t.aprovar();
      expect(
        await operarLinhasBase(t.deps, usuario, "OBR-1", "aprovar", {
          nome: "Plano novo",
          revisao: p.revisao,
        }),
      ).toEqual({ tipo: "Conflito" });
    },
  );
  it.each(["vazio", "responsavel", "datas", "ciclo", "conflito", "nome-etapa"])(
    "bloqueia plano inválido: %s",
    async (caso) => {
      const t = ambiente();
      if (caso === "vazio") t.plano = { ...t.plano, atividades: [] };
      if (caso === "responsavel") t.op.ativos = [];
      if (caso === "datas")
        t.plano = {
          ...t.plano,
          atividades: t.plano.atividades.map((a) => ({ ...a, terminoPlanejado: "2027-03-01" })),
        };
      if (caso === "nome-etapa")
        t.plano = { ...t.plano, etapas: t.plano.etapas.map((e) => ({ ...e, nome: "" })) };
      if (caso === "ciclo" || caso === "conflito") {
        const a = t.plano.atividades[0]!,
          b = t.plano.atividades[1]!;
        const d = {
          id: randomUUID(),
          predecessoraId: b.id,
          sucessoraId: a.id,
          tipo: "Término-Início" as const,
          defasagem: 0,
        };
        t.plano = {
          ...t.plano,
          dependencias:
            caso === "ciclo"
              ? [d, { ...d, id: randomUUID(), predecessoraId: a.id, sucessoraId: b.id }]
              : [d],
        };
      }
      const p = await t.previa();
      expect(p.problemas.length).toBeGreaterThan(0);
      expect(esquemaResultadoLinhasBase.safeParse(p).success).toBe(true);
      expect((await t.aprovar()).tipo).toBe("PlanoInvalido");
      expect(t.linhas).toEqual([]);
    },
  );
  it.each(["ab", "x".repeat(81), ""])("rejeita nome fora do intervalo: %s", async (nome) => {
    const t = ambiente();
    const p = await t.previa();
    expect(
      await operarLinhasBase(t.deps, usuario, "OBR-1", "aprovar", { nome, revisao: p.revisao }),
    ).toMatchObject({ tipo: "CamposInvalidos" });
  });
  it.each(["abc", "x".repeat(80)])("aceita nome no limite: %s", async (nome) => {
    const t = ambiente();
    const p = await t.previa();
    expect(
      (await operarLinhasBase(t.deps, usuario, "OBR-1", "aprovar", { nome, revisao: p.revisao }))
        .tipo,
    ).toBe("Aprovada");
  });
  it("não aceita snapshot nem autor fornecidos pelo cliente", async () => {
    const t = ambiente();
    const p = await t.previa();
    expect(
      (
        await operarLinhasBase(t.deps, usuario, "OBR-1", "aprovar", {
          nome: "Inicial",
          revisao: p.revisao,
          plano: t.plano,
          autorId: usuario.id,
        })
      ).tipo,
    ).toBe("CamposInvalidos");
  });
  it("não autentica identidade ausente", async () => {
    const t = ambiente();
    expect(await operarLinhasBase(t.deps, undefined, "OBR-1", "previa")).toEqual({
      tipo: "NaoAutenticado",
    });
  });
  it.each(["Cliente", "Integrante da equipe", "Responsável técnico"] as const)(
    "%s não aprova",
    async (papel) => {
      const t = ambiente();
      t.op.contexto = {
        ...t.contexto,
        usuario: { ...t.contexto.usuario, gestor: false },
        papeis: [papel],
      };
      expect((await operarLinhasBase(t.deps, usuario, "OBR-1", "aprovar", {})).tipo).toBe(
        "AcessoNegado",
      );
    },
  );
  it.each(["Concluída", "Cancelada"] as const)(
    "Obra %s bloqueia aprovação e mantém consulta",
    async (situacao) => {
      const t = ambiente();
      t.op.contexto = { ...t.contexto, situacao };
      expect((await operarLinhasBase(t.deps, usuario, "OBR-1", "aprovar", {})).tipo).toBe(
        "ObraEncerrada",
      );
      expect((await operarLinhasBase(t.deps, usuario, "OBR-1", "listar")).tipo).toBe(
        "LinhasListadas",
      );
    },
  );
  it("consulta detalhada permitida ao Integrante, não ao Cliente", async () => {
    const t = ambiente();
    await t.aprovar();
    for (const papel of ["Integrante da equipe", "Cliente"] as const) {
      t.op.contexto = {
        ...t.contexto,
        usuario: { ...t.contexto.usuario, gestor: false },
        papeis: [papel],
      };
      expect((await operarLinhasBase(t.deps, usuario, "OBR-1", "listar")).tipo).toBe(
        papel === "Cliente" ? "AcessoNegado" : "LinhasListadas",
      );
    }
  });
  it("não revela outra Obra e trata identificador inválido", async () => {
    const t = ambiente();
    t.op.contexto = undefined;
    expect((await operarLinhasBase(t.deps, usuario, "OUTRA", "listar")).tipo).toBe("AcessoNegado");
    expect(
      (await operarLinhasBase(t.deps, usuario, "OBR-1", "comparar", undefined, "inválido")).tipo,
    ).toBe("NaoEncontrada");
  });
  it("linha inexistente retorna não encontrada", async () => {
    const t = ambiente();
    expect(
      (await operarLinhasBase(t.deps, usuario, "OBR-1", "comparar", undefined, randomUUID())).tipo,
    ).toBe("NaoEncontrada");
  });
});
