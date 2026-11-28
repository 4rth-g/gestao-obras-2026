import { describe, expect, test } from "@jest/globals";
import {
  registrarAgendaItem,
  consultarAgendaItens,
  type ServicosAgendaItens,
} from "./manter-agenda.ts";
import {
  situacaoAtualItem,
  type OperacaoAgendaItem,
  type ItemParaAgenda,
} from "../entity/agenda-item.ts";
const id = "11111111-1111-4111-8111-111111111111",
  outro = "22222222-2222-4222-8222-222222222222";
const u = { id, nome: "Gestor", email: null, perfis: ["gestor" as const] };
const entrada = () => ({
  chaveComando: id,
  itemId: id,
  atividadeId: id,
  inicio: "2027-01-04",
  fim: "2027-01-08",
});
function preparar() {
  let agenda: OperacaoAgendaItem[] = [],
    referencias = 0;
  const item: ItemParaAgenda = {
    id,
    codigo: "FER-2026-00001",
    descricao: "Equipamento",
    categoria: "Obra",
    tipo: "equipamento",
    origem: "proprio",
    ativo: true,
    diariaCentavos: 1000,
    qualificacoes: ["NR-10"],
  };
  const c = {
    codigo: "OBRA",
    nome: "Obra",
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução" as "Em execução" | "Cancelada",
    usuario: { id, ativo: true, administrador: false, gestor: true },
    papeis: ["Gestor da obra"] as ("Gestor da obra" | "Integrante da equipe" | "Cliente")[],
  };
  const atividade = {
    id,
    codigo: "PEX-ATI-0001",
    etapaId: outro,
    nome: "Atividade",
    inicioPlanejado: "2027-01-04",
    terminoPlanejado: "2027-01-08",
    peso: 1,
    prioridade: "Normal" as const,
    responsavelId: id,
    progresso: 0,
    cancelada: false,
  };
  const pessoa = {
    tipo: "DisponibilidadeConsultada" as const,
    pessoaId: outro,
    ativa: true,
    disponivel: true,
    qualificacoes: [{ tipo: "NR-10", validade: "2027-01-08" as string | null }],
    conflitos: [] as { atividadeId: string; inicio: string; fim: string }[],
  };
  const s: ServicosAgendaItens = {
    custos: {
      comprometer: async () => {},
      realizarRecebimento: async () => crypto.randomUUID(),
      realizarAlocacao: async () => {},
    },
    obras: { consultarContexto: async () => c, listarContextos: async () => [c] },
    plano: {
      consultarReferenciasEap: async () => ({ tipo: "AcessoNegado" }),
      consultarIndicadores: async () => ({ tipo: "AcessoNegado" }),
      consultarPlano: async () => ({
        tipo: "PlanoDisponibilizado",
        plano: {
          codigoObra: "OBRA",
          etapas: [],
          atividades: [atividade],
          marcos: [],
          dependencias: [],
        },
      }),
    },
    disponibilidade: { consultar: async () => pessoa },
    operadores: { listar: async () => [{ id: outro, nome: "Operador" }] },
    referencias: {
      registrar: async () => {
        referencias++;
      },
    },
    repo: {
      buscar: async (obra, id) =>
        agenda.find((a) => (a.obraCodigo === obra || a.tipo === "Bloqueio") && a.id === id),
      comandoMovimento: async () => undefined,
      movimentar: async () => {
        throw new Error("Não usado");
      },
      bloquear: async () => {
        throw new Error("Não usado");
      },
      transacionar: async (f) => {
        const antes = structuredClone(agenda),
          ref = referencias;
        try {
          return await f();
        } catch (erro) {
          agenda = antes;
          referencias = ref;
          throw erro;
        }
      },
      hoje: () => "2027-01-05",
      imprimir: (d) => JSON.stringify(d),
      item: async (itemId) => (itemId === id ? item : undefined),
      itens: async () => [item],
      agenda: async () => agenda,
      agendaTodos: async () => agenda,
      historico: async () => [],
      comando: async (chave) => agenda.find((a) => a.chaveComando === chave),
      substituir: async (reserva) => {
        agenda.find((a) => a.id === reserva)!.situacao = "Substituída";
      },
      inserir: async (tipo, obraCodigo, autorId, d, i, impressao) => {
        const a: OperacaoAgendaItem = {
          id: d.chaveComando,
          codigo: `${tipo}-${agenda.length + 1}`,
          itemId: i.id,
          obraCodigo,
          autorId,
          atividadeId: d.atividadeId,
          tipo,
          situacao: "Ativa",
          inicio: d.inicio,
          fim: d.fim,
          operadorId: d.operadorId,
          diariaCentavos: tipo === "Alocação" ? i.diariaCentavos : null,
          origemItem: i.origem,
          chaveComando: d.chaveComando,
          impressao,
          versao: 1,
          motivo: null,
          retiradaEm: null,
          devolvidaEm: null,
        };
        agenda.push(a);
        return a;
      },
    },
  };
  return { s, c, item, pessoa, atividade, agenda: () => agenda, referencias: () => referencias };
}
describe("UC-FER-02/03", () => {
  test("reserva, repete o comando e substitui por alocação exata sem apagar original", async () => {
    const t = preparar();
    expect((await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada())).tipo).toBe("Sucesso");
    expect((await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada())).tipo).toBe("Sucesso");
    expect(t.agenda()).toHaveLength(1);
    const r = await registrarAgendaItem(t.s, u, "OBRA", "Alocação", {
      ...entrada(),
      chaveComando: outro,
    });
    expect(r.tipo).toBe("Sucesso");
    expect(t.agenda()[0]!.situacao).toBe("Substituída");
    expect(t.agenda()[1]!.situacao).toBe("Ativa");
    expect(t.referencias()).toBe(2);
  });
  test("reserva de outra obra, atividade ou intervalo não é substituída", async () => {
    for (const dados of [
      { obraCodigo: "OUTRA" },
      { atividadeId: outro },
      { inicio: "2027-01-03" },
    ]) {
      const t = preparar();
      await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada());
      Object.assign(t.agenda()[0]!, dados);
      expect(
        (
          await registrarAgendaItem(t.s, u, "OBRA", "Alocação", {
            ...entrada(),
            chaveComando: outro,
          })
        ).tipo,
      ).toBe("ConflitoAgenda");
      expect(t.agenda()[0]!.situacao).toBe("Ativa");
    }
  });
  test("intervalos são inclusivos: mesmo dia conflita e dia seguinte não", async () => {
    const t = preparar();
    await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada());
    expect(
      (
        await registrarAgendaItem(t.s, u, "OBRA", "Reserva", {
          ...entrada(),
          chaveComando: outro,
          inicio: "2027-01-08",
          fim: "2027-01-09",
        })
      ).tipo,
    ).toBe("ConflitoAgenda");
    expect(
      (
        await registrarAgendaItem(t.s, u, "OBRA", "Reserva", {
          ...entrada(),
          chaveComando: outro,
          inicio: "2027-01-09",
          fim: "2027-01-10",
        })
      ).tipo,
    ).toBe("Sucesso");
  });
  test("bloqueio impede reserva e alocação", async () => {
    const t = preparar();
    await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada());
    t.agenda()[0]!.tipo = "Bloqueio";
    expect(
      (await registrarAgendaItem(t.s, u, "OBRA", "Alocação", { ...entrada(), chaveComando: outro }))
        .tipo,
    ).toBe("ConflitoAgenda");
    expect(
      (await registrarAgendaItem(t.s, u, "OBRA", "Reserva", { ...entrada(), chaveComando: outro }))
        .tipo,
    ).toBe("ConflitoAgenda");
  });
  test("Integrante reserva mas não aloca; Cliente não consulta agenda", async () => {
    const t = preparar();
    t.c.usuario.gestor = false;
    t.c.papeis = ["Integrante da equipe"];
    expect((await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada())).tipo).toBe("Sucesso");
    expect(
      (await registrarAgendaItem(t.s, u, "OBRA", "Alocação", { ...entrada(), chaveComando: outro }))
        .tipo,
    ).toBe("SemPermissao");
    t.c.papeis = ["Cliente"];
    expect((await consultarAgendaItens(t.s, u, "OBRA")).tipo).toBe("SemPermissao");
  });
  test("perfil, vínculo ativo e obra aberta são conferidos antes da escrita", async () => {
    const t = preparar();
    t.c.usuario.gestor = false;
    expect((await registrarAgendaItem(t.s, u, "OBRA", "Alocação", entrada())).tipo).toBe(
      "SemPermissao",
    );
    t.c.usuario.gestor = true;
    t.c.usuario.ativo = false;
    expect((await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada())).tipo).toBe(
      "SemPermissao",
    );
    t.c.usuario.ativo = true;
    t.c.situacao = "Cancelada";
    expect((await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada())).tipo).toBe(
      "ObraEncerrada",
    );
  });
  test("operador precisa de qualificação válida até o fim e agenda compatível", async () => {
    const t = preparar(),
      dados = { ...entrada(), operadorId: outro };
    t.pessoa.qualificacoes[0]!.validade = "2027-01-07";
    expect((await registrarAgendaItem(t.s, u, "OBRA", "Alocação", dados)).tipo).toBe(
      "QualificacoesAusentes",
    );
    t.pessoa.qualificacoes[0]!.validade = "2027-01-08";
    t.pessoa.conflitos = [{ atividadeId: outro, inicio: dados.inicio, fim: dados.fim }];
    expect((await registrarAgendaItem(t.s, u, "OBRA", "Alocação", dados)).tipo).toBe(
      "OperadorIndisponivel",
    );
    t.pessoa.conflitos = [{ atividadeId: id, inicio: dados.inicio, fim: dados.fim }];
    expect((await registrarAgendaItem(t.s, u, "OBRA", "Alocação", dados)).tipo).toBe("Sucesso");
  });
  test("sem operador não exige qualificação; ferramenta não recebe operador", async () => {
    const t = preparar();
    t.item.qualificacoes = ["Qualificação ausente"];
    expect((await registrarAgendaItem(t.s, u, "OBRA", "Alocação", entrada())).tipo).toBe("Sucesso");
    const f = preparar();
    f.item.tipo = "ferramenta";
    expect(
      (await registrarAgendaItem(f.s, u, "OBRA", "Alocação", { ...entrada(), operadorId: outro }))
        .tipo,
    ).toBe("ItemInvalido");
  });
  test("item inativo, atividade cancelada e período invertido são recusados", async () => {
    const t = preparar();
    t.item.ativo = false;
    expect((await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada())).tipo).toBe(
      "ItemInvalido",
    );
    t.item.ativo = true;
    t.atividade.cancelada = true;
    expect((await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada())).tipo).toBe(
      "AtividadeInvalida",
    );
    expect(
      (await registrarAgendaItem(t.s, u, "OBRA", "Reserva", { ...entrada(), fim: "2027-01-01" }))
        .tipo,
    ).toBe("CamposInvalidos");
  });
  test("falha após substituir reserva reverte substituição e alocação", async () => {
    const t = preparar();
    await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada());
    t.s.referencias.registrar = async () => {
      throw new Error("Falha de destino");
    };
    expect(
      (await registrarAgendaItem(t.s, u, "OBRA", "Alocação", { ...entrada(), chaveComando: outro }))
        .tipo,
    ).toBe("FalhaAoGravar");
    expect(t.agenda()).toHaveLength(1);
    expect(t.agenda()[0]!.situacao).toBe("Ativa");
  });
  test("reuso de chave com dados diferentes é recusado", async () => {
    const t = preparar();
    await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada());
    expect(
      (await registrarAgendaItem(t.s, u, "OBRA", "Reserva", { ...entrada(), fim: "2027-01-09" }))
        .tipo,
    ).toBe("ChaveReutilizada");
  });
  test("situação respeita precedência de manutenção, bloqueio, retirada e agenda", async () => {
    const t = preparar();
    await registrarAgendaItem(t.s, u, "OBRA", "Reserva", entrada());
    const a = t.agenda()[0]!;
    expect(situacaoAtualItem([a], "2027-01-05")).toBe("Reservado");
    a.tipo = "Alocação";
    expect(situacaoAtualItem([a], "2027-01-05")).toBe("Alocado");
    a.retiradaEm = "2027-01-05T00:00:00Z";
    expect(situacaoAtualItem([a], "2027-01-20")).toBe("Retirado");
    const bloqueio = { ...a, tipo: "Bloqueio" as const, motivo: "Outro motivo", retiradaEm: null };
    expect(situacaoAtualItem([a, bloqueio], "2027-01-05")).toBe("Bloqueado");
    bloqueio.motivo = "Manutenção";
    expect(situacaoAtualItem([a, bloqueio], "2027-01-05")).toBe("Em manutenção");
    expect(situacaoAtualItem([], "2027-01-05")).toBe("Disponível");
  });
});
