import { describe, it, expect } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ContextoObraPlanejamento } from "../../obras/api.ts";
import type { PlanoExecucao } from "../entity/tipos.ts";
import type {
  ServicosIntegracao,
  TransacaoIntegracao,
  FonteDisponibilidade,
} from "./contratos-integracao.ts";
import type {
  ConfirmacaoEvento,
  ImpedimentoControle,
  EventoControle,
} from "../entity/esquema-integracao.ts";
import { receberControle } from "./receber-controle.ts";
import { consultarImpedimentos } from "./consultar-impedimentos.ts";
const id = (): string => crypto.randomUUID();
function ambiente() {
  const u: UsuarioAutenticado = { id: id(), nome: "Gestor", email: null, perfis: ["gestor"] };
  const atividadeId = id(),
    etapaId = id();
  let plano: PlanoExecucao = {
    codigoObra: "OBR-1",
    etapas: [
      {
        id: etapaId,
        codigo: "PEX-ETA-001",
        nome: "Etapa",
        ordem: 1,
        peso: 1,
        inicioPlanejado: "2027-01-04",
        terminoPlanejado: "2027-02-26",
      },
    ],
    atividades: [
      {
        id: atividadeId,
        versao: 1,
        etapaId,
        codigo: "PEX-ATI-0001",
        nome: "Atividade",
        peso: 1,
        prioridade: "Normal",
        responsavelId: u.id,
        progresso: 0,
        cancelada: false,
        inicioPlanejado: "2027-01-04",
        terminoPlanejado: "2027-01-08",
      },
    ],
    marcos: [],
    dependencias: [],
  };
  const c: ContextoObraPlanejamento = {
    codigo: "OBR-1",
    nome: "Obra",
    inicioPrevisto: "2027-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    usuario: { id: u.id, ativo: true, administrador: false, gestor: true },
    papeis: ["Gestor da obra"],
  };
  let recebidos = new Map<string, { impressao: string; resultado: ConfirmacaoEvento }>();
  let impedimentos: ImpedimentoControle[] = [];
  let historico: string[] = [];
  let dentro = false;
  const op = {
    contexto: c as ContextoObraPlanejamento | undefined,
    falhar: false,
    cas: false,
    leiturasPlano: 0,
  };
  const deps: ServicosIntegracao = {
    obras: {
      consultarContexto: async (_obra, _u, b) => {
        expect(dentro).toBe(true);
        expect(b).toBe(true);
        return op.contexto;
      },
      listarContextos: async () => [c],
    },
    gerarId: id,
    agora: () => "2026-11-20T18:00:00Z",
    imprimir: (e, autorId) => JSON.stringify({ e, autorId }),
    repositorio: {
      async transacionar<T>(f: (tx: TransacaoIntegracao) => Promise<T>) {
        const antes = structuredClone({ plano, recebidos, impedimentos, historico });
        dentro = true;
        try {
          return await f({
            plano: async () => {
              op.leiturasPlano++;
              return plano;
            },
            recebido: async (t, k) => recebidos.get(`${t}:${k}`),
            guardar: async (e, impressao, resultado) => {
              if (op.falhar) throw new Error("Falha no registro de integração");
              recebidos.set(`${e.tipo}:${e.chaveOrigem}`, {
                impressao,
                resultado: structuredClone(resultado),
              });
            },
            gravarProgresso: async (_obra, a, depois) => {
              if (op.cas) return false;
              plano = {
                ...plano,
                atividades: plano.atividades.map((x) => (x.id === a.id ? depois : x)),
              };
              historico.push("progresso");
              return true;
            },
            gravarImpedimento: async (i) => {
              impedimentos.push(i);
              historico.push("impedimento");
            },
            listarImpedimentos: async () => impedimentos,
          });
        } catch (e) {
          plano = antes.plano;
          recebidos = antes.recebidos;
          impedimentos = antes.impedimentos;
          historico = antes.historico;
          throw e;
        } finally {
          dentro = false;
        }
      },
    },
  };
  const evento: EventoControle = {
    tipo: "AndamentoRegistrado",
    obra: "OBR-1",
    atividadeId,
    chaveOrigem: "AND-001",
    progresso: { versao: 1, novoProgresso: 50, dataReferencia: "2027-01-04" },
  };
  return {
    deps,
    u,
    c,
    op,
    evento,
    atividadeId,
    receber: (e: unknown = evento) => receberControle(deps, u, e),
    get plano() {
      return plano;
    },
    set plano(p: PlanoExecucao) {
      plano = p;
    },
    get recebidos() {
      return recebidos;
    },
    get impedimentos() {
      return impedimentos;
    },
    get historico() {
      return historico;
    },
    estaNaTransacao: () => dentro,
  };
}
describe("Recebimento síncrono de Controle", () => {
  it("registra progresso com origem oficial e reenvio devolve resultado original", async () => {
    const t = ambiente();
    const r = await t.receber();
    expect(r.tipo).toBe("Recebido");
    if (r.tipo !== "Recebido") throw new Error(r.tipo);
    expect(r.resultado).toMatchObject({
      tipo: "AndamentoRecebido",
      atualizacao: {
        origem: "Controle Operacional da Obra",
        chaveOrigem: "AND-001",
        autorId: t.u.id,
      },
    });
    const repetido = await t.receber();
    expect(repetido).toEqual({ tipo: "Repetido", resultado: r.resultado });
    expect(t.plano.atividades[0]).toMatchObject({
      versao: 2,
      progresso: 50,
      inicioReal: "2027-01-04",
    });
    expect(t.historico).toHaveLength(1);
  });
  it("não reaplica evento antigo depois de medição posterior ou encerramento", async () => {
    const t = ambiente();
    const r = await t.receber();
    t.plano = {
      ...t.plano,
      atividades: t.plano.atividades.map((a) => ({ ...a, versao: 3, progresso: 70 })),
    };
    t.op.contexto = { ...t.c, situacao: "Concluída" };
    const replay = await t.receber();
    expect(replay.tipo).toBe("Repetido");
    if (r.tipo !== "Recebido" || replay.tipo !== "Repetido") throw new Error("Falha");
    expect(replay.resultado).toEqual(r.resultado);
    expect(t.plano.atividades[0]!.progresso).toBe(70);
  });
  it("mesma chave com outro conteúdo é rejeitada sem substituir histórico", async () => {
    const t = ambiente();
    await t.receber();
    expect(
      await t.receber({ ...t.evento, progresso: { ...t.evento.progresso, novoProgresso: 60 } }),
    ).toEqual({ tipo: "ChaveReutilizada" });
    expect(t.plano.atividades[0]!.progresso).toBe(50);
  });
  it.each(["OcorrenciaPrazo", "MedicaoReprovada"] as const)(
    "%s registra impedimento sem mudar datas nem progresso",
    async (tipo) => {
      const t = ambiente();
      const antes = structuredClone(t.plano);
      const e = {
        tipo,
        obra: "OBR-1",
        atividadeId: t.atividadeId,
        chaveOrigem: "CTL-01",
        descricao: "Impedimento informado pela origem",
        inicio: "2027-01-04",
        termino: "2027-01-08",
      };
      expect((await t.receber(e)).tipo).toBe("Recebido");
      expect((await t.receber(e)).tipo).toBe("Repetido");
      expect(t.plano).toEqual(antes);
      expect(t.impedimentos).toHaveLength(1);
      expect(t.historico).toHaveLength(1);
    },
  );
  it("tipos diferentes têm espaço de chaves independente", async () => {
    const t = ambiente();
    for (const tipo of ["OcorrenciaPrazo", "MedicaoReprovada"]) {
      expect(
        (
          await t.receber({
            tipo,
            obra: "OBR-1",
            atividadeId: t.atividadeId,
            chaveOrigem: "mesma",
            descricao: "Descrição",
            inicio: "2027-01-04",
            termino: "2027-01-04",
          })
        ).tipo,
      ).toBe("Recebido");
    }
    expect(t.recebidos.size).toBe(2);
  });
  it.each(["AndamentoRegistrado", "OcorrenciaPrazo"])(
    "falha após efeito %s propaga e desfaz tudo",
    async (tipo) => {
      const t = ambiente();
      t.op.falhar = true;
      const e =
        tipo === "AndamentoRegistrado"
          ? t.evento
          : {
              tipo,
              obra: "OBR-1",
              atividadeId: t.atividadeId,
              chaveOrigem: "OC-01",
              descricao: "Descrição",
              inicio: "2027-01-04",
              termino: "2027-01-08",
            };
      await expect(t.receber(e)).rejects.toThrow("Falha no registro");
      expect(t.recebidos.size).toBe(0);
      expect(t.impedimentos).toEqual([]);
      expect(t.historico).toEqual([]);
      expect(t.plano.atividades[0]).toMatchObject({ versao: 1, progresso: 0 });
    },
  );
  it("reutiliza validação de redução e conclusão sem consumir chave rejeitada", async () => {
    const t = ambiente();
    expect(
      (await t.receber({ ...t.evento, progresso: { ...t.evento.progresso, novoProgresso: 100 } }))
        .tipo,
    ).toBe("ProgressoInvalido");
    expect(t.recebidos.size).toBe(0);
    await t.receber();
    expect(
      (
        await t.receber({
          ...t.evento,
          chaveOrigem: "AND-002",
          progresso: { versao: 2, novoProgresso: 10, dataReferencia: "2027-01-05" },
        })
      ).tipo,
    ).toBe("ProgressoInvalido");
    expect(t.recebidos.size).toBe(1);
  });
  it("rejeita responsável diferente, versão antiga e CAS perdido", async () => {
    const t = ambiente();
    t.op.contexto = {
      ...t.c,
      usuario: { ...t.c.usuario, gestor: false },
      papeis: ["Integrante da equipe"],
    };
    t.plano = {
      ...t.plano,
      atividades: t.plano.atividades.map((a) => ({ ...a, responsavelId: id() })),
    };
    expect((await t.receber()).tipo).toBe("AcessoNegado");
    t.op.contexto = t.c;
    t.plano = { ...t.plano, atividades: t.plano.atividades.map((a) => ({ ...a, versao: 2 })) };
    expect((await t.receber()).tipo).toBe("Conflito");
    t.plano = { ...t.plano, atividades: t.plano.atividades.map((a) => ({ ...a, versao: 1 })) };
    t.op.cas = true;
    expect((await t.receber()).tipo).toBe("Conflito");
    expect(t.recebidos.size).toBe(0);
  });
  it.each(["Concluída", "Cancelada"] as const)("Obra %s rejeita novo evento", async (situacao) => {
    const t = ambiente();
    t.op.contexto = { ...t.c, situacao };
    expect((await t.receber()).tipo).toBe("ObraEncerrada");
  });
  it("Atividade cancelada ou de outra Obra não recebe evento", async () => {
    const t = ambiente();
    t.plano = {
      ...t.plano,
      atividades: t.plano.atividades.map((a) => ({ ...a, cancelada: true })),
    };
    expect((await t.receber()).tipo).toBe("AtividadeCancelada");
    expect((await t.receber({ ...t.evento, atividadeId: id() })).tipo).toBe("NaoEncontrada");
  });
  it("não aceita ator forjado nem evento sem identidade", async () => {
    const t = ambiente();
    expect((await t.receber({ ...t.evento, autorId: id() })).tipo).toBe("EventoInvalido");
    expect((await receberControle(t.deps, undefined, t.evento)).tipo).toBe("NaoAutenticado");
  });
  it("Cliente e vínculo revogado não consultam nem recebem eventos", async () => {
    const t = ambiente();
    t.op.contexto = { ...t.c, usuario: { ...t.c.usuario, gestor: false }, papeis: ["Cliente"] };
    expect((await t.receber()).tipo).toBe("AcessoNegado");
    expect((await consultarImpedimentos(t.deps, t.u, "OBR-1", [])).tipo).toBe("AcessoNegado");
    t.op.contexto = undefined;
    expect((await t.receber()).tipo).toBe("AcessoNegado");
  });
});
describe("Consulta parcial de disponibilidade", () => {
  it("sem fornecedores conectados marca todas as fontes como indisponíveis", async () => {
    const t = ambiente();
    const r = await consultarImpedimentos(t.deps, t.u, "OBR-1", []);
    if (r.tipo !== "ImpedimentosConsultados") throw new Error(r.tipo);
    expect(t.op.leiturasPlano).toBe(0);
    expect(r.fontes).toHaveLength(3);
    expect(r.fontes.every((f) => f.situacao === "Indisponivel")).toBe(true);
  });
  it("consulta em paralelo, fora da transação; falha de uma fonte preserva outra", async () => {
    const t = ambiente();
    let iniciadas = 0;
    let liberar: () => void = () => {};
    const barreira = new Promise<void>((r) => {
      liberar = r;
    });
    const fontes: FonteDisponibilidade[] = ["Pessoas e Equipes", "Materiais e Estoque"].map(
      (origem, i) => ({
        origem: origem as FonteDisponibilidade["origem"],
        consultar: async () => {
          expect(t.estaNaTransacao()).toBe(false);
          iniciadas++;
          if (iniciadas === 2) liberar();
          await barreira;
          if (i === 1) throw new Error("Indisponível");
          return { tipo: "Consultada", impedimentos: [] };
        },
      }),
    );
    const r = await consultarImpedimentos(t.deps, t.u, "OBR-1", fontes);
    if (r.tipo !== "ImpedimentosConsultados") throw new Error(r.tipo);
    expect(r.fontes[0]!.situacao).toBe("Disponivel");
    expect(r.fontes[1]!.situacao).toBe("Indisponivel");
  });
  it("timeout cancela o sinal sem impedir as outras fontes", async () => {
    const t = ambiente();
    let cancelado = false;
    const r = await consultarImpedimentos(
      t.deps,
      t.u,
      "OBR-1",
      [
        {
          origem: "Pessoas e Equipes",
          consultar: async (_p, s) => {
            s.addEventListener("abort", () => {
              cancelado = true;
            });
            return new Promise(() => {});
          },
        },
      ],
      10,
    );
    if (r.tipo !== "ImpedimentosConsultados") throw new Error(r.tipo);
    expect(cancelado).toBe(true);
    expect(r.fontes[0]).toMatchObject({
      situacao: "Indisponivel",
      motivo: "Limite de consulta excedido.",
    });
  });
  it.each(["invalida", "outraAtividade", "duplicada"])(
    "rejeita resposta %s sem ocultar eventos persistidos",
    async (caso) => {
      const t = ambiente();
      await t.receber({
        tipo: "OcorrenciaPrazo",
        obra: "OBR-1",
        atividadeId: t.atividadeId,
        chaveOrigem: "OC-1",
        descricao: "Descrição",
        inicio: "2027-01-04",
        termino: "2027-01-04",
      });
      const item = {
        chaveOrigem: "PES-01",
        atividadeId: caso === "outraAtividade" ? id() : t.atividadeId,
        recurso: { id: "P-1", nome: "Pessoa" },
        tipo: "Conflito",
        descricao: "Sobreposição",
        inicio: "2027-01-04",
        termino: "2027-01-08",
      };
      const r = await consultarImpedimentos(t.deps, t.u, "OBR-1", [
        {
          origem: "Pessoas e Equipes",
          consultar: async () =>
            caso === "invalida"
              ? {}
              : { tipo: "Consultada", impedimentos: caso === "duplicada" ? [item, item] : [item] },
        },
      ]);
      if (r.tipo !== "ImpedimentosConsultados") throw new Error(r.tipo);
      expect(r.fontes[0]!.situacao).toBe("Indisponivel");
      expect(r.eventos).toHaveLength(1);
    },
  );
  it("exibe recurso, período e origem retornados pela fonte oficial", async () => {
    const t = ambiente();
    const r = await consultarImpedimentos(t.deps, t.u, "OBR-1", [
      {
        origem: "Materiais e Estoque",
        consultar: async () => ({
          tipo: "Consultada",
          impedimentos: [
            {
              chaveOrigem: "MAT-1",
              atividadeId: t.atividadeId,
              recurso: { id: "M-1", nome: "Cimento" },
              tipo: "Indisponibilidade",
              descricao: "Sem quantidade disponível",
              inicio: "2027-01-04",
              termino: "2027-01-08",
            },
          ],
        }),
      },
    ]);
    if (r.tipo !== "ImpedimentosConsultados") throw new Error(r.tipo);
    expect(r.fontes[1]).toMatchObject({
      situacao: "Disponivel",
      impedimentos: [{ recurso: { nome: "Cimento" } }],
    });
  });
});

it("consulta de recursos exclui Atividade cancelada antes de chamar fontes oficiais", async () => {
  const t = ambiente();
  t.plano = { ...t.plano, atividades: t.plano.atividades.map((a) => ({ ...a, cancelada: true })) };
  const pedidos: unknown[] = [];
  const fonte: FonteDisponibilidade = {
    origem: "Materiais e Estoque",
    consultar: async (p) => {
      pedidos.push(p);
      return { tipo: "Consultada", impedimentos: [] };
    },
  };
  const r = await consultarImpedimentos(t.deps, t.u, "OBR-1", [fonte]);
  expect(r.tipo).toBe("ImpedimentosConsultados");
  expect(pedidos).toEqual([{ obra: "OBR-1", atividades: [] }]);
});
