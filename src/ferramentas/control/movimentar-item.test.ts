import { describe, expect, test } from "@jest/globals";
import { movimentarItem, bloquearItem } from "./movimentar-item.ts";
import type { ServicosAgendaItens } from "./manter-agenda.ts";
import type { OperacaoAgendaItem, ItemParaAgenda } from "../entity/agenda-item.ts";
const id = "11111111-1111-4111-8111-111111111111",
  chave = "22222222-2222-4222-8222-222222222222",
  outra = "33333333-3333-4333-8333-333333333333";
const u = { id, nome: "Integrante", email: null, perfis: ["padrao" as const] };
const dados = (versao = 1, chaveComando = chave) => ({ versao, chaveComando });
function preparar() {
  let agenda: OperacaoAgendaItem[] = [
    {
      id,
      codigo: "AFI-2027-000001",
      itemId: id,
      obraCodigo: "OBRA",
      atividadeId: id,
      tipo: "Alocação",
      situacao: "Ativa",
      inicio: "2027-01-04",
      fim: "2027-01-08",
      operadorId: null,
      diariaCentavos: 1000,
      origemItem: "proprio",
      chaveComando: id,
      impressao: "original",
      autorId: id,
      versao: 1,
      motivo: null,
      retiradaEm: null,
      devolvidaEm: null,
    },
  ];
  let comandos: { chave: string; agendaId: string; autorId: string; impressao: string }[] = [],
    custos: number[] = [];
  const c = {
    codigo: "OBRA",
    nome: "Obra",
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução" as "Em execução" | "Cancelada",
    usuario: { id, ativo: true, administrador: false, gestor: false },
    papeis: ["Integrante da equipe"] as ("Integrante da equipe" | "Cliente")[],
  };
  const item: ItemParaAgenda = {
    id,
    codigo: "FER-2027-00001",
    descricao: "Item",
    categoria: "Obra",
    tipo: "equipamento",
    origem: "proprio",
    ativo: true,
    diariaCentavos: 1000,
    qualificacoes: [],
  };
  const atividade = {
    id,
    codigo: "PEX-ATI-0001",
    etapaId: outra,
    nome: "Atividade",
    inicioPlanejado: "2027-01-04",
    terminoPlanejado: "2027-01-08",
    peso: 1,
    prioridade: "Normal" as const,
    responsavelId: id,
    progresso: 0,
    cancelada: false,
  };
  const s: ServicosAgendaItens = {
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
          dependencias: [],
          marcos: [],
        },
      }),
    },
    disponibilidade: { consultar: async () => ({ tipo: "AcessoNegado" }) },
    operadores: { listar: async () => [] },
    referencias: { registrar: async () => {} },
    custos: {
      comprometer: async () => {},
      realizarRecebimento: async () => crypto.randomUUID(),
      realizarAlocacao: async (e) => {
        custos.push(e.dias * e.diariaCentavos);
      },
    },
    repo: {
      transacionar: async (f) => {
        const antes = structuredClone({ agenda, comandos, custos });
        try {
          return await f();
        } catch (e) {
          ({ agenda, comandos, custos } = antes);
          throw e;
        }
      },
      hoje: () => "2027-01-05",
      imprimir: (d) => JSON.stringify(d),
      item: async () => item,
      itens: async () => [item],
      agenda: async () => agenda,
      agendaTodos: async () => agenda,
      historico: async () => [],
      buscar: async (obra, agendaId) =>
        agenda.find((a) => a.id === agendaId && (a.obraCodigo === obra || a.tipo === "Bloqueio")),
      comando: async (k) => agenda.find((a) => a.chaveComando === k),
      comandoMovimento: async (k) => comandos.find((c) => c.chave === k),
      substituir: async () => {},
      inserir: async () => {
        throw new Error("Não usado");
      },
      movimentar: async (a, operacao, autorId, chave, impressao, dias) => {
        a.versao++;
        if (operacao === "Retirada") a.retiradaEm = "2027-01-05T10:00:00Z";
        else if (operacao === "Devolução") {
          a.devolvidaEm = "2027-01-05T11:00:00Z";
          a.situacao = "Concluída";
          a.diasCobrados = dias;
        } else {
          a.encerradoEm = "2027-01-05T11:00:00Z";
          a.situacao = "Concluída";
        }
        comandos.push({ chave, agendaId: a.id, autorId, impressao });
        return a;
      },
      bloquear: async (autorId, d, i, impressao) => {
        const a: OperacaoAgendaItem = {
          ...agenda[0]!,
          id: d.chaveComando,
          codigo: "BFI-2027-000001",
          itemId: i.id,
          tipo: "Bloqueio",
          obraCodigo: null,
          atividadeId: null,
          inicio: d.inicio,
          fim: d.fim,
          motivo: d.motivo,
          naturezaBloqueio: d.natureza,
          chaveComando: d.chaveComando,
          impressao,
          autorId,
          retiradaEm: null,
          devolvidaEm: null,
        };
        agenda.push(a);
        return a;
      },
    },
  };
  return { s, c, item, agenda: () => agenda, custos: () => custos, comandos: () => comandos };
}
describe("UC-FER-04/05/06", () => {
  test("retira, devolve e registra custo uma vez com diária congelada e dias inclusivos", async () => {
    const t = preparar();
    expect((await movimentarItem(t.s, u, "OBRA", id, "Retirada", dados())).tipo).toBe("Sucesso");
    expect((await movimentarItem(t.s, u, "OBRA", id, "Retirada", dados())).tipo).toBe("Sucesso");
    expect(t.comandos()).toHaveLength(1);
    t.item.diariaCentavos = 9999;
    expect((await movimentarItem(t.s, u, "OBRA", id, "Devolução", dados(2, outra))).tipo).toBe(
      "Sucesso",
    );
    expect(t.custos()).toEqual([2000]);
    expect(t.agenda()[0]!.situacao).toBe("Concluída");
    expect(t.agenda()[0]!.diasCobrados).toBe(2);
    expect((await movimentarItem(t.s, u, "OBRA", id, "Devolução", dados(2, outra))).tipo).toBe(
      "Sucesso",
    );
    expect(t.custos()).toHaveLength(1);
  });
  test("item locado devolve sem cobrar novamente em Orçamento", async () => {
    const t = preparar();
    t.agenda()[0]!.origemItem = "locado";
    t.agenda()[0]!.diariaCentavos = null;
    await movimentarItem(t.s, u, "OBRA", id, "Retirada", dados());
    expect((await movimentarItem(t.s, u, "OBRA", id, "Devolução", dados(2, outra))).tipo).toBe(
      "Sucesso",
    );
    expect(t.custos()).toHaveLength(0);
  });
  test("falha financeira reverte devolução, comando e situação", async () => {
    const t = preparar();
    await movimentarItem(t.s, u, "OBRA", id, "Retirada", dados());
    t.s.custos.realizarAlocacao = async () => {
      throw new Error("Destino recusou");
    };
    expect((await movimentarItem(t.s, u, "OBRA", id, "Devolução", dados(2, outra))).tipo).toBe(
      "FalhaAoGravar",
    );
    expect(t.agenda()[0]!.devolvidaEm).toBeNull();
    expect(t.agenda()[0]!.versao).toBe(2);
    expect(t.comandos()).toHaveLength(1);
  });
  test("retirada fora do intervalo e devolução antes de retirar são recusadas", async () => {
    const t = preparar();
    expect((await movimentarItem(t.s, u, "OBRA", id, "Devolução", dados())).tipo).toBe(
      "ConflitoAgenda",
    );
    t.s.repo.hoje = () => "2027-01-09";
    expect((await movimentarItem(t.s, u, "OBRA", id, "Retirada", dados())).tipo).toBe(
      "ConflitoAgenda",
    );
  });
  test("versão antiga ou chave divergente não executam movimento", async () => {
    const t = preparar();
    expect((await movimentarItem(t.s, u, "OBRA", id, "Retirada", dados(4))).tipo).toBe(
      "ConflitoAgenda",
    );
    await movimentarItem(t.s, u, "OBRA", id, "Retirada", dados());
    expect((await movimentarItem(t.s, u, "OBRA", id, "Devolução", dados(2))).tipo).toBe(
      "ChaveReutilizada",
    );
  });
  test("Cliente, conta inativa e obra encerrada não movimentam", async () => {
    const t = preparar();
    t.c.papeis = ["Cliente"];
    expect((await movimentarItem(t.s, u, "OBRA", id, "Retirada", dados())).tipo).toBe(
      "SemPermissao",
    );
    t.c.papeis = ["Integrante da equipe"];
    t.c.usuario.ativo = false;
    expect((await movimentarItem(t.s, u, "OBRA", id, "Retirada", dados())).tipo).toBe(
      "SemPermissao",
    );
    t.c.usuario.ativo = true;
    t.c.situacao = "Cancelada";
    expect((await movimentarItem(t.s, u, "OBRA", id, "Retirada", dados())).tipo).toBe(
      "ObraEncerrada",
    );
  });
  test("só Gestor/Administrador bloqueiam e motivo é obrigatório no bloqueio por outro motivo", async () => {
    const t = preparar(),
      d = {
        chaveComando: outra,
        itemId: id,
        inicio: "2027-01-05",
        fim: "2027-01-06",
        natureza: "Outro motivo",
        motivo: "",
      };
    expect((await bloquearItem(t.s, u, "OBRA", d)).tipo).toBe("SemPermissao");
    t.c.usuario.gestor = true;
    expect((await bloquearItem(t.s, u, "OBRA", d)).tipo).toBe("CamposInvalidos");
    d.motivo = "Interdição";
    expect((await bloquearItem(t.s, u, "OBRA", d)).tipo).toBe("Sucesso");
    expect((await bloquearItem(t.s, u, "OBRA", d)).tipo).toBe("Sucesso");
    expect(t.agenda()).toHaveLength(2);
  });
  test("bloqueio impede retirada e encerramento não apaga histórico nem exige vínculo Gestor da obra", async () => {
    const t = preparar();
    t.c.usuario.gestor = true;
    await bloquearItem(t.s, u, "OBRA", {
      chaveComando: outra,
      itemId: id,
      inicio: "2027-01-05",
      fim: "2027-01-06",
      natureza: "Manutenção",
    });
    expect((await movimentarItem(t.s, u, "OBRA", id, "Retirada", dados())).tipo).toBe(
      "ConflitoAgenda",
    );
    expect(
      (await movimentarItem(t.s, u, "OBRA", outra, "Encerramento de bloqueio", dados())).tipo,
    ).toBe("Sucesso");
    expect(t.agenda()).toHaveLength(2);
    expect(t.agenda()[1]!.situacao).toBe("Concluída");
  });
});
