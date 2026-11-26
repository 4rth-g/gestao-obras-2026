import { describe, expect, test } from "@jest/globals";
import { centavos } from "../../compartilhado/dinheiro.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type {
  ConsultaObrasPlanejamento,
  ContextoObraPlanejamento,
  PapelObra,
  SituacaoObra,
} from "../../obras/api.ts";
import type { ConsultaPlanejamento } from "../../planejamento/api.ts";
import {
  formatarCodigoCusto,
  type AlertaFinanceiro,
  type Apropriacao,
  type Custo,
  type OrigemCusto,
} from "../entity/esquema-custo.ts";
import { consultarLivroRazao, estornarCusto, receberEventoFinanceiro } from "./gerenciar-custos.ts";
import type {
  ComandoCriarAlertaFinanceiro,
  ComandoCriarApropriacao,
  ComandoCriarCusto,
  RepositorioCustos,
} from "./repositorio-custos.ts";

function criarUsuario(
  id = "11111111-1111-4111-8111-111111111111",
  perfis: UsuarioAutenticado["perfis"] = ["padrao"],
): UsuarioAutenticado {
  return {
    id,
    nome: "Usuário Teste",
    email: "teste@exemplo.com",
    perfis,
  };
}

function criarContexto(
  usuario: UsuarioAutenticado,
  papeis: readonly PapelObra[],
  situacao: SituacaoObra = "Em execução",
): ContextoObraPlanejamento {
  return {
    codigo: "OBR-2026-001",
    nome: "Obra Teste",
    situacao,
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2026-12-31",
    usuario: {
      id: usuario.id,
      ativo: true,
      administrador: usuario.perfis.includes("administrador"),
      gestor: usuario.perfis.includes("gestor"),
    },
    papeis,
  };
}

class RepositorioCustosMemoria implements RepositorioCustos {
  readonly custos: Custo[] = [];
  readonly apropriacoes: Apropriacao[] = [];
  readonly alertas: AlertaFinanceiro[] = [];

  async listarPorObra(obraCodigo: string): Promise<readonly Custo[]> {
    return this.custos.filter((c) => c.obraCodigo === obraCodigo);
  }

  async obterPorId(obraCodigo: string, custoId: string): Promise<Custo | undefined> {
    return this.custos.find((c) => c.obraCodigo === obraCodigo && c.id === custoId);
  }

  async obterPorOrigemChave(origem: OrigemCusto, chave: string): Promise<Custo | undefined> {
    return this.custos.find((c) => c.origem === origem && c.chave === chave);
  }

  async obterApropriacaoPorOrigemChave(
    origem: OrigemCusto,
    chave: string,
  ): Promise<Apropriacao | undefined> {
    return this.apropriacoes.find((a) => a.origem === origem && a.chave === chave);
  }

  async obterAlertaPorOrigemChave(
    origem: OrigemCusto,
    chave: string,
  ): Promise<AlertaFinanceiro | undefined> {
    return this.alertas.find((a) => a.origem === origem && a.chave === chave);
  }

  async listarApropriacoesPorCusto(custoId: string): Promise<readonly Apropriacao[]> {
    return this.apropriacoes.filter((a) => a.custoId === custoId);
  }

  async listarApropriacoesPorObra(obraCodigo: string): Promise<readonly Apropriacao[]> {
    return this.apropriacoes.filter((a) => a.obraCodigo === obraCodigo);
  }

  async listarAlertasPorObra(obraCodigo: string): Promise<readonly AlertaFinanceiro[]> {
    return this.alertas.filter((a) => a.obraCodigo === obraCodigo);
  }

  async criarCusto(comando: ComandoCriarCusto): Promise<Custo> {
    const novo: Custo = {
      id: crypto.randomUUID(),
      codigo: formatarCodigoCusto(2026, this.custos.length + 1),
      obraCodigo: comando.obraCodigo,
      categoria: comando.categoria,
      etapaId: comando.etapaId,
      atividadeId: comando.atividadeId,
      dataFato: comando.dataFato,
      origem: comando.origem,
      chave: comando.chave,
      situacao: comando.situacao,
      valorCentavos: comando.valorCentavos,
      pedidoReferencia: comando.pedidoReferencia,
      estornadoId: comando.estornadoId,
      justificativa: comando.justificativa,
      autorId: comando.autorId,
      criadoEm: new Date().toISOString(),
    };
    this.custos.push(novo);
    return novo;
  }

  async criarApropriacao(comando: ComandoCriarApropriacao): Promise<Apropriacao> {
    const nova: Apropriacao = {
      id: crypto.randomUUID(),
      obraCodigo: comando.obraCodigo,
      custoId: comando.custoId,
      etapaId: comando.etapaId,
      atividadeId: comando.atividadeId,
      valorCentavos: comando.valorCentavos,
      origem: comando.origem,
      chave: comando.chave,
      reversaoId: null,
      criadoEm: new Date().toISOString(),
    };
    this.apropriacoes.push(nova);
    return nova;
  }

  async criarAlertaFinanceiro(comando: ComandoCriarAlertaFinanceiro): Promise<AlertaFinanceiro> {
    const novo: AlertaFinanceiro = {
      id: crypto.randomUUID(),
      obraCodigo: comando.obraCodigo,
      etapaId: comando.etapaId,
      atividadeId: comando.atividadeId,
      origem: comando.origem,
      chave: comando.chave,
      estimativaCentavos: comando.estimativaCentavos,
      mensagem: comando.mensagem,
      criadoEm: new Date().toISOString(),
    };
    this.alertas.push(novo);
    return novo;
  }
}

const planejamentoStub = {
  consultarReferenciasEap: async () => ({
    tipo: "ReferenciasDisponibilizadas" as const,
    etapas: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        codigo: "PEX-ETA-001",
        nome: "Fundação",
        ordem: 1,
      },
    ],
    atividades: [
      {
        id: "33333333-3333-4333-8333-333333333333",
        codigo: "PEX-ATI-0001",
        etapaId: "22222222-2222-4222-8222-222222222222",
        nome: "Escavação",
        cancelada: false,
      },
    ],
  }),
} as unknown as ConsultaPlanejamento;

describe("UC-ORC-02 — Estornar custos e eventos financeiros", () => {
  test("recebe pedido aprovado, baixa comprometido no recebimento e registra estorno parcial pelo Responsável financeiro", async () => {
    const repo = new RepositorioCustosMemoria();
    const financeiro = criarUsuario("11111111-1111-4111-8111-111111111111", ["padrao"]);
    const gestorObra = criarUsuario("44444444-4444-4444-8444-444444444444", ["gestor"]);
    const cliente = criarUsuario("55555555-5555-4555-8555-555555555555", ["padrao"]);

    const obras = {
      consultarContexto: async (_codigo: string, u: UsuarioAutenticado) => {
        if (u.id === financeiro.id) return criarContexto(u, ["Responsável financeiro"]);
        if (u.id === gestorObra.id) return criarContexto(u, ["Gestor da obra"]);
        return criarContexto(u, ["Cliente"]);
      },
      listarContextos: async () => [],
    } as unknown as ConsultaObrasPlanejamento;

    const pedido = await receberEventoFinanceiro(
      { obras, custos: repo, planejamento: planejamentoStub },
      financeiro,
      {
        tipo: "PedidoAprovado",
        obraCodigo: "OBR-2026-001",
        chaveOrigem: "PC-2026-000001",
        categoria: "Materiais",
        dataFato: "2026-11-20",
        valorCentavos: 100000,
      },
    );
    expect(pedido.tipo).toBe("Processado");

    const repetido = await receberEventoFinanceiro(
      { obras, custos: repo, planejamento: planejamentoStub },
      financeiro,
      {
        tipo: "PedidoAprovado",
        obraCodigo: "OBR-2026-001",
        chaveOrigem: "PC-2026-000001",
        categoria: "Materiais",
        dataFato: "2026-11-20",
        valorCentavos: 100000,
      },
    );
    expect(repetido.tipo === "Processado" && repetido.repetido).toBe(true);

    const recebimento = await receberEventoFinanceiro(
      { obras, custos: repo, planejamento: planejamentoStub },
      financeiro,
      {
        tipo: "RecebimentoRegistrado",
        origem: "COM",
        obraCodigo: "OBR-2026-001",
        chaveOrigem: "REC-2026-000001",
        categoria: "Materiais",
        dataFato: "2026-11-22",
        valorCentavos: 60000,
        pedidoReferencia: "PC-2026-000001",
      },
    );
    expect(recebimento.tipo).toBe("Processado");
    const custoRealizadoId = recebimento.tipo === "Processado" ? recebimento.custo!.id : "";

    const tentativaGestor = await estornarCusto(
      { obras, custos: repo },
      gestorObra,
      "OBR-2026-001",
      custoRealizadoId,
      { valorCentavos: 10000, justificativa: "Tentativa indevida" },
    );
    expect(tentativaGestor.tipo).toBe("SemPermissao");

    const tentativaCliente = await consultarLivroRazao(
      { obras, custos: repo },
      cliente,
      "OBR-2026-001",
    );
    expect(tentativaCliente.tipo).toBe("SemPermissao");

    const estorno1 = await estornarCusto(
      { obras, custos: repo },
      financeiro,
      "OBR-2026-001",
      custoRealizadoId,
      { valorCentavos: 25000, justificativa: "Devolução parcial de cimento avariado" },
    );
    expect(estorno1).toMatchObject({
      tipo: "Estornado",
      saldoRestanteCentavos: centavos(35000),
    });

    const estornoExcedente = await estornarCusto(
      { obras, custos: repo },
      financeiro,
      "OBR-2026-001",
      custoRealizadoId,
      { valorCentavos: 35001, justificativa: "Valor maior que o saldo" },
    );
    expect(estornoExcedente).toEqual({
      tipo: "SaldoInsuficiente",
      saldoDisponivelCentavos: centavos(35000),
    });

    const livro = await consultarLivroRazao({ obras, custos: repo }, financeiro, "OBR-2026-001");
    expect(livro.tipo).toBe("Consultado");
    if (livro.tipo === "Consultado") {
      expect(livro.totais.comprometidoObra).toBe(centavos(40000));
      expect(livro.totais.realizadoObra).toBe(centavos(35000));
    }
  });

  test("apropria saída de material à atividade sem alterar o realizado total da obra (RF-ORC-06)", async () => {
    const repo = new RepositorioCustosMemoria();
    const financeiro = criarUsuario();
    const obras = {
      consultarContexto: async (_codigo: string, u: UsuarioAutenticado) =>
        criarContexto(u, ["Responsável financeiro"]),
      listarContextos: async () => [],
    } as unknown as ConsultaObrasPlanejamento;

    const rec = await receberEventoFinanceiro(
      { obras, custos: repo, planejamento: planejamentoStub },
      financeiro,
      {
        tipo: "RecebimentoRegistrado",
        origem: "COM",
        obraCodigo: "OBR-2026-001",
        chaveOrigem: "REC-2026-000099",
        categoria: "Materiais",
        dataFato: "2026-11-23",
        valorCentavos: 50000,
      },
    );
    const custoId = rec.tipo === "Processado" ? rec.custo!.id : "";

    const saida = await receberEventoFinanceiro(
      { obras, custos: repo, planejamento: planejamentoStub },
      financeiro,
      {
        tipo: "SaidaMaterialRegistrada",
        obraCodigo: "OBR-2026-001",
        chaveOrigem: "MOV-2026-000010",
        custoId,
        atividadeId: "33333333-3333-4333-8333-333333333333",
        valorCentavos: 20000,
      },
    );
    expect(saida.tipo).toBe("Processado");

    const livro = await consultarLivroRazao({ obras, custos: repo }, financeiro, "OBR-2026-001");
    if (livro.tipo === "Consultado") {
      expect(livro.totais.realizadoObra).toBe(centavos(50000));
      expect(livro.totais.porAtividadeRealizado["33333333-3333-4333-8333-333333333333"]).toBe(
        centavos(20000),
      );
    }
  });
});
