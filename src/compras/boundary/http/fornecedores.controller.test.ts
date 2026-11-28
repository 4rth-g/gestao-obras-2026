import { describe, expect, it } from "@jest/globals";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import type {
  ConsultaObrasPlanejamento,
  RepositorioFornecedores,
  ResumoPedidoFornecedor,
} from "../../control/repositorio-fornecedores.ts";
import type { Fornecedor } from "../../entity/esquema-fornecedor.ts";
import { FornecedoresController } from "./fornecedores.controller.ts";

const pedidosExemplo: ResumoPedidoFornecedor[] = [
  {
    id: "ped-1",
    codigo: "PC-2026-000001",
    obraId: "OBR-00001",
    situacao: "APROVADO",
    dataEmissao: "2026-11-20",
    prazoEntrega: "2026-11-30",
    valorTotalCentavos: 150000,
  },
  {
    id: "ped-2",
    codigo: "PC-2026-000002",
    obraId: "OBR-00002",
    situacao: "PENDENTE",
    dataEmissao: "2026-11-21",
    prazoEntrega: "2026-12-05",
    valorTotalCentavos: 200000,
  },
];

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
    listarPedidosDoFornecedor: async (_fornecedorId, obrasPermitidas) =>
      obrasPermitidas
        ? pedidosExemplo.filter((p) => obrasPermitidas.includes(p.obraId))
        : [...pedidosExemplo],
  };
}

function criarConsultaObras(
  vinculosPorUsuario: Record<
    string,
    readonly { codigo: string; papeis: readonly ("Gestor da obra" | "Cliente")[] }[]
  > = {},
): ConsultaObrasPlanejamento {
  return {
    consultarContexto: async () => undefined,
    listarContextos: async (usuario) =>
      (vinculosPorUsuario[usuario.id] ?? []).map((v) => ({
        codigo: v.codigo,
        nome: `Obra ${v.codigo}`,
        inicioPrevisto: "2026-01-01",
        terminoPrevisto: "2026-12-31",
        situacao: "Em execução" as const,
        usuario: {
          id: usuario.id,
          ativo: true,
          administrador: usuario.perfis.includes("administrador"),
          gestor: usuario.perfis.includes("gestor"),
        },
        papeis: v.papeis,
      })),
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

const cliente: UsuarioAutenticado = {
  id: "usr-3",
  nome: "Cliente",
  email: "cli@obra.test",
  perfis: ["padrao"],
};

const gestorDeObra: UsuarioAutenticado = {
  id: "usr-4",
  nome: "Gestor da Obra 1",
  email: "g1@obra.test",
  perfis: ["padrao"],
};

describe("FornecedoresController", () => {
  it("cadastra e lista fornecedor", async () => {
    const controller = new FornecedoresController(criarRepositorio(), criarConsultaObras());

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
    const controller = new FornecedoresController(criarRepositorio(), criarConsultaObras());

    await expect(
      controller.cadastrar(gestor, {
        nome: "A",
        tipoPessoa: "FISICA",
        documento: "123",
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("retorna 409 para documento já cadastrado", async () => {
    const controller = new FornecedoresController(criarRepositorio(), criarConsultaObras());
    const corpo = {
      nome: "Construmax Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11222333000181",
    };

    await controller.cadastrar(gestor, corpo);
    await expect(controller.cadastrar(gestor, corpo)).rejects.toBeInstanceOf(ConflictException);
  });

  it("retorna 403 para usuário sem perfil gestor ou administrador", async () => {
    const controller = new FornecedoresController(criarRepositorio(), criarConsultaObras());

    await expect(
      controller.cadastrar(padrao, {
        nome: "Construmax Ltda",
        tipoPessoa: "JURIDICA",
        documento: "11222333000181",
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("retorna 404 ao alterar ou consultar histórico de fornecedor inexistente", async () => {
    const controller = new FornecedoresController(criarRepositorio(), criarConsultaObras());

    await expect(
      controller.alterar("id-inexistente", gestor, {
        nome: "Novo Nome",
        ativo: true,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    await expect(controller.historicoPedidos("id-inexistente", gestor)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it("autoriza histórico conforme Tabela 91 (recusa Padrão/Cliente, filtra Gestor da obra e libera Gestor)", async () => {
    const consultaObras = criarConsultaObras({
      [cliente.id]: [{ codigo: "OBR-00001", papeis: ["Cliente"] }],
      [gestorDeObra.id]: [{ codigo: "OBR-00001", papeis: ["Gestor da obra"] }],
    });
    const controller = new FornecedoresController(criarRepositorio(), consultaObras);

    await controller.cadastrar(gestor, {
      nome: "Construmax Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11222333000181",
    });

    await expect(controller.historicoPedidos("forn-1", padrao)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(controller.historicoPedidos("forn-1", cliente)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    const visaoGestorObra = await controller.historicoPedidos("forn-1", gestorDeObra);
    expect(visaoGestorObra.pedidos).toHaveLength(1);
    expect(visaoGestorObra.pedidos[0]?.obraId).toBe("OBR-00001");

    const visaoGestorGlobal = await controller.historicoPedidos("forn-1", gestor);
    expect(visaoGestorGlobal.pedidos).toHaveLength(2);
  });
});
