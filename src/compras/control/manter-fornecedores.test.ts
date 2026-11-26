import { describe, expect, it } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { Fornecedor } from "../entity/esquema-fornecedor.ts";
import {
  alterarFornecedor,
  cadastrarFornecedor,
  consultarHistoricoPedidosFornecedor,
} from "./manter-fornecedores.ts";
import type {
  RepositorioFornecedores,
  ResumoPedidoFornecedor,
} from "./repositorio-fornecedores.ts";

function criarRepositorioEmMemoria(
  pedidosIniciais: ResumoPedidoFornecedor[] = [],
): RepositorioFornecedores {
  const itens: Fornecedor[] = [];

  return {
    existeComDocumento: async (documento) => itens.some((f) => f.documento === documento),
    cadastrar: async (dados) => {
      const novo: Fornecedor = {
        id: `forn-${itens.length + 1}`,
        nome: dados.nome,
        tipoPessoa: dados.tipoPessoa,
        documento: dados.documento,
        telefone: dados.telefone,
        email: dados.email,
        ativo: true,
        criadoEm: "2026-11-25T10:00:00.000Z",
      };
      itens.push(novo);
      return novo;
    },
    buscarPorId: async (id) => itens.find((f) => f.id === id) ?? null,
    alterar: async (id, dados) => {
      const idx = itens.findIndex((f) => f.id === id);
      const atual = itens[idx];
      if (!atual) {
        throw new Error(`Fornecedor ${id} não encontrado`);
      }
      const atualizado: Fornecedor = {
        ...atual,
        nome: dados.nome,
        telefone: dados.telefone,
        email: dados.email,
        ativo: dados.ativo,
      };
      itens[idx] = atualizado;
      return atualizado;
    },
    listar: async () => [...itens],
    listarPedidosDoFornecedor: async () => pedidosIniciais,
  };
}

const gestorAtivo: UsuarioAutenticado = {
  id: "usr-1",
  nome: "João Vitor",
  email: "joao@obra.test",
  perfis: ["gestor"],
};

const usuarioPadrao: UsuarioAutenticado = {
  id: "usr-2",
  nome: "Engenheiro Obra",
  email: "eng@obra.test",
  perfis: ["padrao"],
};

describe("UC-COM-03 Manter Fornecedores", () => {
  it("cadastra fornecedor válido com situação ativa", async () => {
    const repo = criarRepositorioEmMemoria();

    const resultado = await cadastrarFornecedor(repo, gestorAtivo, {
      nome: "Construmax Materiais Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11.222.333/0001-81",
      email: "contato@construmax.com.br",
    });

    expect(resultado.tipo).toBe("Sucesso");
    if (resultado.tipo === "Sucesso") {
      expect(resultado.fornecedor.ativo).toBe(true);
      expect(resultado.fornecedor.documento).toBe("11222333000181");
    }
  });

  it("rejeita cadastro de usuário sem perfil Gestor ou Administrador", async () => {
    const repo = criarRepositorioEmMemoria();

    const resultado = await cadastrarFornecedor(repo, usuarioPadrao, {
      nome: "Construmax Materiais Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11.222.333/0001-81",
    });

    expect(resultado).toEqual({ tipo: "SemPermissao" });
  });

  it("rejeita documento já cadastrado (mesmo se enviado com máscara diferente)", async () => {
    const repo = criarRepositorioEmMemoria();

    await cadastrarFornecedor(repo, gestorAtivo, {
      nome: "Fornecedor Original",
      tipoPessoa: "JURIDICA",
      documento: "11.222.333/0001-81",
    });

    const duplicado = await cadastrarFornecedor(repo, gestorAtivo, {
      nome: "Outro Nome",
      tipoPessoa: "JURIDICA",
      documento: "11222333000181",
    });

    expect(duplicado).toEqual({
      tipo: "DocumentoJaCadastrado",
      documento: "11222333000181",
    });
  });

  it("altera dados cadastrais e inativa fornecedor mantendo documento original", async () => {
    const repo = criarRepositorioEmMemoria();
    const criado = await cadastrarFornecedor(repo, gestorAtivo, {
      nome: "Areia & Brita SE",
      tipoPessoa: "JURIDICA",
      documento: "11222333000181",
    });

    expect(criado.tipo).toBe("Sucesso");
    if (criado.tipo !== "Sucesso") return;

    const alterado = await alterarFornecedor(repo, gestorAtivo, criado.fornecedor.id, {
      nome: "Areia & Brita Sergipe Ltda",
      telefone: "(79) 3222-1111",
      ativo: false,
    });

    expect(alterado.tipo).toBe("Sucesso");
    if (alterado.tipo === "Sucesso") {
      expect(alterado.fornecedor.nome).toBe("Areia & Brita Sergipe Ltda");
      expect(alterado.fornecedor.ativo).toBe(false);
      expect(alterado.fornecedor.documento).toBe("11222333000181");
    }
  });

  it("retorna o histórico de pedidos do fornecedor", async () => {
    const pedidos: ResumoPedidoFornecedor[] = [
      {
        id: "ped-1",
        codigo: "PC-2026-000001",
        obraId: "obra-1",
        situacao: "APROVADO",
        dataEmissao: "2026-11-20",
        prazoEntrega: "2026-11-30",
        valorTotalCentavos: 150000,
      },
    ];
    const repo = criarRepositorioEmMemoria(pedidos);
    const criado = await cadastrarFornecedor(repo, gestorAtivo, {
      nome: "Ferragens Aracaju",
      tipoPessoa: "JURIDICA",
      documento: "11222333000181",
    });

    if (criado.tipo !== "Sucesso") throw new Error("Falha inesperada");

    const historico = await consultarHistoricoPedidosFornecedor(repo, criado.fornecedor.id);

    expect(historico.tipo).toBe("Sucesso");
    if (historico.tipo === "Sucesso") {
      expect(historico.pedidos).toHaveLength(1);
      expect(historico.pedidos[0]?.codigo).toBe("PC-2026-000001");
    }
  });
});
