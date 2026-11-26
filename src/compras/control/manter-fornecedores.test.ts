import { describe, expect, it } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { Fornecedor } from "../entity/esquema-fornecedor.ts";
import {
  alterarFornecedor,
  cadastrarFornecedor,
  consultarHistoricoPedidosFornecedor,
  listarFornecedores,
} from "./manter-fornecedores.ts";
import {
  ErroDocumentoJaCadastrado,
  type ConsultaObrasPlanejamento,
  type RepositorioFornecedores,
  type ResumoPedidoFornecedor,
} from "./repositorio-fornecedores.ts";

function criarRepositorio(
  pedidosIniciais: readonly ResumoPedidoFornecedor[] = [],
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
        ...(dados.telefone ? { telefone: dados.telefone } : {}),
        ...(dados.email ? { email: dados.email } : {}),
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
      if (!atual) throw new Error("Fornecedor não encontrado");
      const atualizado: Fornecedor = {
        id: atual.id,
        nome: dados.nome,
        tipoPessoa: atual.tipoPessoa,
        documento: atual.documento,
        ...(dados.telefone ? { telefone: dados.telefone } : {}),
        ...(dados.email ? { email: dados.email } : {}),
        ativo: dados.ativo,
        criadoEm: atual.criadoEm,
      };
      itens[idx] = atualizado;
      return atualizado;
    },
    listar: async () => [...itens],
    listarPedidosDoFornecedor: async (_fornecedorId, obrasPermitidas) =>
      obrasPermitidas
        ? pedidosIniciais.filter((p) => obrasPermitidas.includes(p.obraId))
        : [...pedidosIniciais],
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
  id: "usr-gestor",
  nome: "João Vitor",
  email: "gestor@obra.test",
  perfis: ["gestor"],
};

const administrador: UsuarioAutenticado = {
  id: "usr-admin",
  nome: "Admin",
  email: "admin@obra.test",
  perfis: ["administrador"],
};

const padrao: UsuarioAutenticado = {
  id: "usr-padrao",
  nome: "Integrante",
  email: "padrao@obra.test",
  perfis: ["padrao"],
};

describe("manter-fornecedores (UC-COM-03)", () => {
  it("cadastra fornecedor ativo com documento normalizado e lista", async () => {
    const repo = criarRepositorio();

    const resultado = await cadastrarFornecedor(repo, gestor, {
      nome: "Construmax Materiais Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11.222.333/0001-81",
      telefone: "(79) 99999-0000",
      email: "contato@construmax.test",
    });

    expect(resultado.tipo).toBe("Sucesso");
    if (resultado.tipo === "Sucesso") {
      expect(resultado.fornecedor.documento).toBe("11222333000181");
      expect(resultado.fornecedor.ativo).toBe(true);
    }

    const lista = await listarFornecedores(repo);
    expect(lista).toHaveLength(1);
  });

  it("rejeita cadastro ou alteração para perfil sem permissão", async () => {
    const repo = criarRepositorio();

    const cadastro = await cadastrarFornecedor(repo, padrao, {
      nome: "Construmax Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11222333000181",
    });
    expect(cadastro).toEqual({ tipo: "SemPermissao" });

    const alteracao = await alterarFornecedor(repo, padrao, "forn-1", {
      nome: "Novo Nome",
      ativo: false,
    });
    expect(alteracao).toEqual({ tipo: "SemPermissao" });
  });

  it("rejeita campos inválidos no cadastro", async () => {
    const repo = criarRepositorio();

    const resultado = await cadastrarFornecedor(repo, gestor, {
      nome: "A",
      tipoPessoa: "FISICA",
      documento: "123",
    });

    expect(resultado.tipo).toBe("CamposInvalidos");
  });

  it("rejeita documento já cadastrado na verificação inicial", async () => {
    const repo = criarRepositorio();
    const dados = {
      nome: "Construmax Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11.222.333/0001-81",
    };

    await cadastrarFornecedor(repo, gestor, dados);
    const duplicado = await cadastrarFornecedor(repo, administrador, dados);

    expect(duplicado).toEqual({
      tipo: "DocumentoJaCadastrado",
      documento: "11222333000181",
    });
  });

  it("trata violação concorrente de unicidade (ErroDocumentoJaCadastrado) como DocumentoJaCadastrado", async () => {
    const repo = criarRepositorio();
    repo.cadastrar = async (dados) => {
      throw new ErroDocumentoJaCadastrado(dados.documento);
    };

    const resultado = await cadastrarFornecedor(repo, gestor, {
      nome: "Construmax Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11.222.333/0001-81",
    });

    expect(resultado).toEqual({
      tipo: "DocumentoJaCadastrado",
      documento: "11222333000181",
    });
  });

  it("altera e inativa fornecedor preservando o documento", async () => {
    const repo = criarRepositorio();
    const cadastro = await cadastrarFornecedor(repo, gestor, {
      nome: "Construmax Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11.222.333/0001-81",
    });
    if (cadastro.tipo !== "Sucesso") throw new Error("Falha ao preparar fornecedor");

    const alterado = await alterarFornecedor(repo, administrador, cadastro.fornecedor.id, {
      nome: "Construmax Materiais S/A",
      telefone: "(79) 98888-1111",
      ativo: false,
    });

    expect(alterado.tipo).toBe("Sucesso");
    if (alterado.tipo === "Sucesso") {
      expect(alterado.fornecedor.nome).toBe("Construmax Materiais S/A");
      expect(alterado.fornecedor.ativo).toBe(false);
      expect(alterado.fornecedor.documento).toBe("11222333000181");
    }
  });

  it("retorna NaoEncontrado ao alterar ou consultar histórico de fornecedor inexistente", async () => {
    const repo = criarRepositorio();

    expect(
      await alterarFornecedor(repo, gestor, "id-inexistente", {
        nome: "Outro Nome",
        ativo: true,
      }),
    ).toEqual({ tipo: "NaoEncontrado" });

    expect(
      await consultarHistoricoPedidosFornecedor(
        repo,
        criarConsultaObras(),
        gestor,
        "id-inexistente",
      ),
    ).toEqual({ tipo: "NaoEncontrado" });
  });

  it("autoriza histórico de pedidos conforme Tabela 91 (recusa Padrão/Cliente, filtra Gestor da obra e libera Gestor/Administrador)", async () => {
    const pedidos: ResumoPedidoFornecedor[] = [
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

    const repo = criarRepositorio(pedidos);
    const cadastro = await cadastrarFornecedor(repo, gestor, {
      nome: "Construmax Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11.222.333/0001-81",
    });
    if (cadastro.tipo !== "Sucesso") throw new Error("Falha ao preparar fornecedor");

    const cliente: UsuarioAutenticado = {
      id: "usr-cliente",
      nome: "Cliente",
      email: "cliente@obra.test",
      perfis: ["padrao"],
    };
    const gestorDaObra: UsuarioAutenticado = {
      id: "usr-gestor-obra",
      nome: "Gestor da Obra 1",
      email: "gestor1@obra.test",
      perfis: ["padrao"],
    };

    const consultaObras = criarConsultaObras({
      [cliente.id]: [{ codigo: "OBR-00001", papeis: ["Cliente"] }],
      [gestorDaObra.id]: [{ codigo: "OBR-00001", papeis: ["Gestor da obra"] }],
    });

    expect(
      await consultarHistoricoPedidosFornecedor(
        repo,
        consultaObras,
        padrao,
        cadastro.fornecedor.id,
      ),
    ).toEqual({ tipo: "SemPermissao" });

    expect(
      await consultarHistoricoPedidosFornecedor(
        repo,
        consultaObras,
        cliente,
        cadastro.fornecedor.id,
      ),
    ).toEqual({ tipo: "SemPermissao" });

    const visaoGestorObra = await consultarHistoricoPedidosFornecedor(
      repo,
      consultaObras,
      gestorDaObra,
      cadastro.fornecedor.id,
    );
    expect(visaoGestorObra.tipo).toBe("Sucesso");
    if (visaoGestorObra.tipo === "Sucesso") {
      expect(visaoGestorObra.pedidos).toHaveLength(1);
      expect(visaoGestorObra.pedidos[0]?.obraId).toBe("OBR-00001");
    }

    const visaoGestorGlobal = await consultarHistoricoPedidosFornecedor(
      repo,
      consultaObras,
      gestor,
      cadastro.fornecedor.id,
    );
    expect(visaoGestorGlobal.tipo).toBe("Sucesso");
    if (visaoGestorGlobal.tipo === "Sucesso") {
      expect(visaoGestorGlobal.pedidos).toHaveLength(2);
    }

    const visaoAdmin = await consultarHistoricoPedidosFornecedor(
      repo,
      consultaObras,
      administrador,
      cadastro.fornecedor.id,
    );
    expect(visaoAdmin.tipo).toBe("Sucesso");
    if (visaoAdmin.tipo === "Sucesso") {
      expect(visaoAdmin.pedidos).toHaveLength(2);
    }
  });
});
