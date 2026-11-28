import { describe, expect, test } from "@jest/globals";
import { registrarRecebimento } from "./registrar-recebimento.ts";
import type { ServicosPedidos } from "./manter-pedidos.ts";
import type { EntradaRecebimentoCompras, ContextoObraPlanejamento } from "./contratos-pedidos.ts";
import type { Pedido } from "../entity/pedido.ts";
import type { Recebimento } from "../entity/recebimento.ts";
import { decimal4, unidades4 } from "../../compartilhado/decimal-exato.ts";
const id = "11111111-1111-4111-8111-111111111111",
  itemId = "22222222-2222-4222-8222-222222222222";
const usuario = { id, nome: "Gestor", email: "gestor@example.test", perfis: ["gestor" as const] };
function preparar() {
  let pedido: Pedido = {
    id,
    codigo: "PC-2026-000001",
    obraCodigo: "OBRA",
    fornecedorId: id,
    depositoId: id,
    categoria: "Materiais",
    situacao: "Aprovado",
    dataEmissao: "2026-11-26",
    prazoEntrega: "2027-01-01",
    versao: 2,
    chaveComando: null,
    impressao: null,
    autorId: id,
    valorTotalCentavos: 2,
    itens: [
      {
        id: itemId,
        materialId: id,
        unidade: "kg",
        quantidade: "3",
        quantidadeRecebida: "0",
        precoUnitario: "0.005",
      },
    ],
  };
  let recebimentos: Recebimento[] = [],
    saldo = 0n,
    valores: number[] = [];
  const c: { -readonly [K in keyof ContextoObraPlanejamento]: ContextoObraPlanejamento[K] } = {
    codigo: "OBRA",
    nome: "Obra",
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    usuario: { id, ativo: true, administrador: false, gestor: true },
    papeis: ["Gestor da obra"],
  };
  const s: ServicosPedidos & { estoque: EntradaRecebimentoCompras } = {
    obras: { consultarContexto: async () => c, listarContextos: async () => [c] },
    catalogo: { material: async () => undefined, deposito: async () => true },
    custos: {
      realizarAlocacao: async () => {},
      comprometer: async () => {},
      realizarRecebimento: async (e) => {
        valores.push(e.valorCentavos);
        return e.recebimentoId;
      },
    },
    estoque: {
      receber: async (e) => {
        expect(e.custoId).toBe(recebimentos.at(-1)?.id);
        expect(e.itens.reduce((n, i) => n + i.valorCentavos, 0)).toBe(valores.at(-1));
        saldo += e.itens.reduce((n, i) => n + unidades4(i.quantidade), 0n);
      },
    },
    repo: {
      hoje: () => "2026-11-26",
      imprimir: (d) => JSON.stringify(d),
      fornecedorAtivo: async () => true,
      emitir: async () => {
        throw new Error("Não usado");
      },
      aprovar: async () => pedido,
      buscar: async (obra, pedidoId) => (obra === "OBRA" && pedidoId === id ? pedido : undefined),
      comando: async () => undefined,
      listar: async () => [pedido],
      recebimentoComando: async (chave) => recebimentos.find((r) => r.chaveComando === chave),
      transacionar: async (f) => {
        const antes = structuredClone({ pedido, recebimentos, saldo, valores });
        try {
          return await f();
        } catch (erro) {
          ({ pedido, recebimentos, saldo, valores } = antes);
          throw erro;
        }
      },
      receber: async (_p, autorId, d, impressao) => {
        const r = {
          id: d.chaveComando,
          codigo: `RC-2026-${recebimentos.length + 1}`,
          pedidoId: id,
          autorId,
          impressao,
          chaveComando: d.chaveComando,
        };
        recebimentos.push(r);
        for (const i of d.itens) {
          const item = pedido.itens.find((j) => j.id === i.itemId)!;
          item.quantidadeRecebida = decimal4(
            unidades4(item.quantidadeRecebida) + unidades4(i.quantidade),
          );
        }
        pedido.versao += 1;
        pedido.situacao = pedido.itens
          .filter((i) => i.materialId)
          .every((i) => unidades4(i.quantidade) === unidades4(i.quantidadeRecebida))
          ? "Recebido"
          : "Recebido parcialmente";
        return r;
      },
    },
  };
  return {
    s,
    c,
    pedido: () => pedido,
    recebimentos: () => recebimentos,
    saldo: () => saldo,
    valores: () => valores,
  };
}
const entrada = (versao = 2, chaveComando = id, quantidade = "1") => ({
  chaveComando,
  versao,
  itens: [{ itemId, quantidade }],
});
describe("UC-COM-02", () => {
  test("recebe parcialmente e repete o comando sem duplicar estoque ou custo", async () => {
    const t = preparar();
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada())).tipo).toBe("Sucesso");
    expect(t.pedido().situacao).toBe("Recebido parcialmente");
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada())).tipo).toBe("Sucesso");
    expect(t.saldo()).toBe(10000n);
    expect(t.valores()).toEqual([1]);
    expect(t.recebimentos()).toHaveLength(1);
  });
  test("fracionamento preserva o total monetário com arredondamento cumulativo", async () => {
    const t = preparar();
    const chaves = [id, itemId, "33333333-3333-4333-8333-333333333333"];
    for (let i = 0; i < 3; i += 1)
      expect(
        (await registrarRecebimento(t.s, usuario, "OBRA", id, entrada(2 + i, chaves[i]))).tipo,
      ).toBe("Sucesso");
    expect(t.pedido().situacao).toBe("Recebido");
    expect(t.valores()).toEqual([1, 0, 1]);
    expect(t.saldo()).toBe(30000n);
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada(4, chaves[2]))).tipo).toBe(
      "Sucesso",
    );
    expect(t.valores()).toHaveLength(3);
  });
  test("recusa excesso, item de outro pedido, repetido e decimal inválido", async () => {
    const t = preparar();
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada(2, id, "4"))).tipo).toBe(
      "RegraNegocio",
    );
    expect(
      (
        await registrarRecebimento(t.s, usuario, "OBRA", id, {
          ...entrada(),
          itens: [{ itemId: id, quantidade: "1" }],
        })
      ).tipo,
    ).toBe("RegraNegocio");
    expect(
      (
        await registrarRecebimento(t.s, usuario, "OBRA", id, {
          ...entrada(),
          itens: [entrada().itens[0], entrada().itens[0]],
        })
      ).tipo,
    ).toBe("CamposInvalidos");
    expect(
      (await registrarRecebimento(t.s, usuario, "OBRA", id, entrada(2, id, "0.00001"))).tipo,
    ).toBe("CamposInvalidos");
    expect(t.recebimentos()).toHaveLength(0);
  });
  test("serviços são concluídos por medição, sem entrada de estoque", async () => {
    const t = preparar();
    delete t.pedido().itens[0]!.materialId;
    t.pedido().itens[0]!.descricaoServico = "Serviço";
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada())).tipo).toBe(
      "RegraNegocio",
    );
    expect(t.saldo()).toBe(0n);
  });
  test.each(["Pendente", "Recebido"])("recusa novo recebimento em %s", async (situacao) => {
    const t = preparar();
    t.pedido().situacao = situacao;
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada())).tipo).toBe("Conflito");
  });
  test("versão antiga e chave com conteúdo divergente são recusadas", async () => {
    const t = preparar();
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada(1))).tipo).toBe(
      "Conflito",
    );
    await registrarRecebimento(t.s, usuario, "OBRA", id, entrada());
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada(3))).tipo).toBe(
      "Conflito",
    );
  });
  test("falha financeira reverte recebimento, saldo, quantidade e situação", async () => {
    const t = preparar();
    t.s.custos.realizarRecebimento = async () => {
      throw new Error("Destino recusou");
    };
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada())).tipo).toBe(
      "FalhaAoGravar",
    );
    expect(t.recebimentos()).toHaveLength(0);
    expect(t.saldo()).toBe(0n);
    expect(t.pedido().situacao).toBe("Aprovado");
    expect(t.pedido().versao).toBe(2);
  });
  test("falha de estoque reverte a origem", async () => {
    const t = preparar();
    t.s.estoque.receber = async () => {
      throw new Error("Destino recusou");
    };
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada())).tipo).toBe(
      "FalhaAoGravar",
    );
    expect(t.recebimentos()).toHaveLength(0);
    expect(t.valores()).toHaveLength(0);
    expect(t.pedido().itens[0]!.quantidadeRecebida).toBe("0");
  });
  test("vínculo revogado, conta inativa e obra encerrada impedem recebimento", async () => {
    const t = preparar();
    t.c.papeis = [];
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada())).tipo).toBe(
      "SemPermissao",
    );
    t.c.papeis = ["Gestor da obra"];
    t.c.usuario = { ...t.c.usuario, ativo: false };
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada())).tipo).toBe(
      "SemPermissao",
    );
    t.c.usuario = { ...t.c.usuario, ativo: true };
    t.c.situacao = "Cancelada";
    expect((await registrarRecebimento(t.s, usuario, "OBRA", id, entrada())).tipo).toBe(
      "ObraEncerrada",
    );
  });
});
