import { describe, expect, test } from "@jest/globals";
import { emitirPedido, aprovarPedido, type ServicosPedidos } from "./manter-pedidos.ts";
import type { ContextoObraPlanejamento } from "./contratos-pedidos.ts";
import type { Pedido } from "../entity/pedido.ts";
import { esquemaEmitirPedido } from "../entity/pedido.ts";
import { totalItemCentavos } from "../../compartilhado/decimal-exato.ts";
const id = "11111111-1111-4111-8111-111111111111";
const fornecedor = "22222222-2222-4222-8222-222222222222";
const usuario = { id, nome: "Gestor", email: "gestor@example.test", perfis: ["gestor" as const] };
const entrada = () => ({
  chaveComando: id,
  fornecedorId: fornecedor,
  categoria: "Serviços",
  prazoEntrega: "2027-01-01",
  itens: [
    { descricaoServico: "Escavação", unidade: "m3", quantidade: "2.125", precoUnitario: "12.3456" },
  ],
});
function preparar() {
  let pedidos: Pedido[] = [],
    custos = 0;
  const c: { -readonly [K in keyof ContextoObraPlanejamento]: ContextoObraPlanejamento[K] } = {
    codigo: "OBRA",
    nome: "Obra",
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    usuario: { id, ativo: true, administrador: false, gestor: true },
    papeis: ["Gestor da obra"],
  };
  const s: ServicosPedidos = {
    obras: { consultarContexto: async () => c, listarContextos: async () => [c] },
    catalogo: {
      material: async (materialId) => ({ id: materialId, ativo: true, unidade: "kg" }),
      deposito: async () => true,
    },
    custos: {
      realizarAlocacao: async () => {},
      realizarRecebimento: async () => crypto.randomUUID(),
      comprometer: async () => {
        custos += 1;
      },
    },
    repo: {
      recebimentoComando: async () => undefined,
      receber: async () => {
        throw new Error("Não usado em emissão/aprovação");
      },
      transacionar: async (f) => {
        const antes = structuredClone(pedidos),
          qtd = custos;
        try {
          return await f();
        } catch (erro) {
          pedidos = antes;
          custos = qtd;
          throw erro;
        }
      },
      hoje: () => "2026-11-26",
      imprimir: (d) => JSON.stringify(d),
      comando: async (chave) => pedidos.find((p) => p.chaveComando === chave),
      buscar: async (obra, pedidoId) =>
        pedidos.find((p) => p.obraCodigo === obra && p.id === pedidoId),
      listar: async () => pedidos,
      fornecedorAtivo: async () => true,
      emitir: async (obra, autor, d, impressao) => {
        const p: Pedido = {
          id,
          codigo: "PC-2026-000001",
          obraCodigo: obra,
          fornecedorId: d.fornecedorId,
          depositoId: d.depositoId ?? null,
          categoria: d.categoria,
          situacao: "Pendente",
          dataEmissao: "2026-11-26",
          prazoEntrega: d.prazoEntrega,
          versao: 1,
          chaveComando: d.chaveComando,
          impressao,
          autorId: autor,
          itens: d.itens.map((i) => ({ ...i, id, quantidadeRecebida: "0" })),
          valorTotalCentavos: 2623,
        };
        pedidos.push(p);
        return p;
      },
      aprovar: async (p) => {
        p.situacao = "Aprovado";
        p.versao += 1;
        return p;
      },
    },
  };
  return { s, c, pedidos: () => pedidos, custos: () => custos };
}
describe("UC-COM-01", () => {
  test("emite pendente sem custo, repete a emissão e aprova sem duplicar compromisso", async () => {
    const t = preparar();
    expect((await emitirPedido(t.s, usuario, "OBRA", entrada())).tipo).toBe("Sucesso");
    expect(t.custos()).toBe(0);
    expect((await emitirPedido(t.s, usuario, "OBRA", entrada())).tipo).toBe("Sucesso");
    expect(t.pedidos()).toHaveLength(1);
    expect((await aprovarPedido(t.s, usuario, "OBRA", id, { versao: 1 })).tipo).toBe("Sucesso");
    expect((await aprovarPedido(t.s, usuario, "OBRA", id, { versao: 1 })).tipo).toBe("Sucesso");
    expect(t.custos()).toBe(1);
  });
  test("recusa reutilização da chave com conteúdo diferente", async () => {
    const t = preparar();
    await emitirPedido(t.s, usuario, "OBRA", entrada());
    expect(
      (await emitirPedido(t.s, usuario, "OBRA", { ...entrada(), prazoEntrega: "2027-02-01" })).tipo,
    ).toBe("Conflito");
  });
  test("falha no destino deixa pedido pendente e sem custo", async () => {
    const t = preparar();
    await emitirPedido(t.s, usuario, "OBRA", entrada());
    t.s.custos.comprometer = async () => {
      throw new Error("Orçamento indisponível");
    };
    expect((await aprovarPedido(t.s, usuario, "OBRA", id, { versao: 1 })).tipo).toBe(
      "FalhaAoGravar",
    );
    expect(t.pedidos()[0]?.situacao).toBe("Pendente");
    expect(t.custos()).toBe(0);
  });
  test("falha depois do custo também reverte o destino", async () => {
    const t = preparar();
    await emitirPedido(t.s, usuario, "OBRA", entrada());
    t.s.repo.aprovar = async () => {
      throw new Error("Persistência indisponível");
    };
    expect((await aprovarPedido(t.s, usuario, "OBRA", id, { versao: 1 })).tipo).toBe(
      "FalhaAoGravar",
    );
    expect(t.custos()).toBe(0);
    expect(t.pedidos()[0]?.situacao).toBe("Pendente");
  });
  test.each([
    "Cliente",
    "Integrante da equipe",
    "Responsável técnico",
    "Responsável financeiro",
  ] as const)("papel %s não emite pedidos", async (papel) => {
    const t = preparar();
    t.c.papeis = [papel];
    expect((await emitirPedido(t.s, usuario, "OBRA", entrada())).tipo).toBe("SemPermissao");
    expect(t.pedidos()).toHaveLength(0);
  });
  test("Gestor da obra exige perfil Gestor e conta ativa", async () => {
    const t = preparar();
    t.c.usuario = { ...t.c.usuario, gestor: false };
    expect((await emitirPedido(t.s, usuario, "OBRA", entrada())).tipo).toBe("SemPermissao");
    t.c.usuario = { ...t.c.usuario, gestor: true, ativo: false };
    expect((await emitirPedido(t.s, usuario, "OBRA", entrada())).tipo).toBe("SemPermissao");
  });
  test("Administrador opera sem vínculo, mas não em obra encerrada", async () => {
    const t = preparar();
    t.c.usuario = { ...t.c.usuario, administrador: true };
    t.c.papeis = [];
    expect((await emitirPedido(t.s, usuario, "OBRA", entrada())).tipo).toBe("Sucesso");
    t.c.situacao = "Concluída";
    expect((await aprovarPedido(t.s, usuario, "OBRA", id, { versao: 1 })).tipo).toBe(
      "ObraEncerrada",
    );
  });
  test("fornecedor inativo e prazo anterior são recusados", async () => {
    const t = preparar();
    t.s.repo.fornecedorAtivo = async () => false;
    expect((await emitirPedido(t.s, usuario, "OBRA", entrada())).tipo).toBe("RegraNegocio");
    expect(
      (await emitirPedido(t.s, usuario, "OBRA", { ...entrada(), prazoEntrega: "2026-11-25" })).tipo,
    ).toBe("CamposInvalidos");
  });
  test("depósito de outra obra e unidade divergente são recusados", async () => {
    const t = preparar();
    const e = {
      ...entrada(),
      depositoId: id,
      itens: [{ materialId: id, unidade: "kg", quantidade: "1", precoUnitario: "1" }],
    };
    t.s.catalogo.deposito = async () => false;
    expect((await emitirPedido(t.s, usuario, "OBRA", e)).tipo).toBe("RegraNegocio");
    t.s.catalogo.deposito = async () => true;
    e.itens[0]!.unidade = "un";
    expect((await emitirPedido(t.s, usuario, "OBRA", e)).tipo).toBe("RegraNegocio");
  });
  test("versão desatualizada não aprova", async () => {
    const t = preparar();
    await emitirPedido(t.s, usuario, "OBRA", entrada());
    expect((await aprovarPedido(t.s, usuario, "OBRA", id, { versao: 7 })).tipo).toBe("Conflito");
    expect(t.custos()).toBe(0);
  });
  test("schema rejeita itens ambíguos, números sem precisão e ausência de depósito", () => {
    expect(
      esquemaEmitirPedido.safeParse({
        ...entrada(),
        itens: [{ ...entrada().itens[0], materialId: id }],
      }).success,
    ).toBe(false);
    expect(
      esquemaEmitirPedido.safeParse({
        ...entrada(),
        itens: [{ materialId: id, unidade: "kg", quantidade: "1", precoUnitario: "1" }],
      }).success,
    ).toBe(false);
    expect(
      esquemaEmitirPedido.safeParse({
        ...entrada(),
        itens: [{ ...entrada().itens[0], quantidade: "0.00001" }],
      }).success,
    ).toBe(false);
  });
  test("multiplicação decimal e arredondamento são exatos", () => {
    expect(totalItemCentavos("2.125", "12.3456")).toBe(2623);
    expect(totalItemCentavos("0.0001", "50")).toBe(1);
    expect(totalItemCentavos("1", "80000000000000.10")).toBe(8000000000000010);
    expect(() => totalItemCentavos("99999999999999", "99999999999999")).toThrow();
  });
});
