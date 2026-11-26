import { describe, expect, it } from "@jest/globals";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import type { RepositorioFornecedores } from "../../control/repositorio-fornecedores.ts";
import type { Fornecedor } from "../../entity/esquema-fornecedor.ts";
import { FornecedoresController } from "./fornecedores.controller.ts";

function criarRepositorio(): RepositorioFornecedores {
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
        criadoEm: "2026-11-26T00:00:00.000Z",
      };
      itens.push(novo);
      return novo;
    },
    buscarPorId: async (id) => itens.find((f) => f.id === id) ?? null,
    alterar: async (id, dados) => {
      const idx = itens.findIndex((f) => f.id === id);
      const atual = itens[idx];
      if (!atual) throw new Error("Não encontrado");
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
    listarPedidosDoFornecedor: async () => [],
  };
}

const gestor: UsuarioAutenticado = {
  id: "usr-1",
  nome: "João Vitor",
  email: "joao@obra.test",
  perfis: ["gestor"],
};

const padrao: UsuarioAutenticado = {
  id: "usr-2",
  nome: "Integrante",
  email: "eq@obra.test",
  perfis: ["padrao"],
};

describe("FornecedoresController", () => {
  it("cadastra e lista fornecedor", async () => {
    const controller = new FornecedoresController(criarRepositorio());

    const resposta = await controller.cadastrar(gestor, {
      nome: "Construmax Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11.222.333/0001-81",
    });

    expect(resposta.tipo).toBe("Sucesso");
    const lista = await controller.listar();
    expect(lista).toHaveLength(1);
  });

  it("retorna 400 para campos inválidos", async () => {
    const controller = new FornecedoresController(criarRepositorio());

    await expect(
      controller.cadastrar(gestor, {
        nome: "A",
        tipoPessoa: "FISICA",
        documento: "123",
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("retorna 409 para documento já cadastrado", async () => {
    const controller = new FornecedoresController(criarRepositorio());
    const corpo = {
      nome: "Construmax Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11222333000181",
    };

    await controller.cadastrar(gestor, corpo);
    await expect(controller.cadastrar(gestor, corpo)).rejects.toBeInstanceOf(ConflictException);
  });

  it("retorna 403 para usuário sem perfil gestor ou administrador", async () => {
    const controller = new FornecedoresController(criarRepositorio());

    await expect(
      controller.cadastrar(padrao, {
        nome: "Construmax Ltda",
        tipoPessoa: "JURIDICA",
        documento: "11222333000181",
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("retorna 404 ao alterar ou consultar histórico de fornecedor inexistente", async () => {
    const controller = new FornecedoresController(criarRepositorio());

    await expect(
      controller.alterar("id-inexistente", gestor, {
        nome: "Novo Nome",
        ativo: true,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    await expect(controller.historicoPedidos("id-inexistente")).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
