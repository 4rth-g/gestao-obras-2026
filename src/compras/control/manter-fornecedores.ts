import { paraErrosDeCampo, type ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import {
  esquemaAlteracaoFornecedor,
  esquemaCadastroFornecedor,
  type Fornecedor,
} from "../entity/esquema-fornecedor.ts";
import type {
  RepositorioFornecedores,
  ResumoPedidoFornecedor,
} from "./repositorio-fornecedores.ts";

export type ResultadoFornecedor =
  | { readonly tipo: "Sucesso"; readonly fornecedor: Fornecedor }
  | { readonly tipo: "SemPermissao" }
  | { readonly tipo: "CamposInvalidos"; readonly erros: ErrosDeCampo }
  | { readonly tipo: "DocumentoJaCadastrado"; readonly documento: string }
  | { readonly tipo: "NaoEncontrado" }
  | { readonly tipo: "FalhaAoGravar" };

export type ResultadoHistoricoFornecedor =
  | {
      readonly tipo: "Sucesso";
      readonly fornecedor: Fornecedor;
      readonly pedidos: readonly ResumoPedidoFornecedor[];
    }
  | { readonly tipo: "NaoEncontrado" };

function podeGerenciarFornecedores(usuario: UsuarioAutenticado): boolean {
  return usuario.perfis.includes("administrador") || usuario.perfis.includes("gestor");
}

export async function cadastrarFornecedor(
  repositorio: RepositorioFornecedores,
  usuario: UsuarioAutenticado,
  entrada: unknown,
): Promise<ResultadoFornecedor> {
  if (!podeGerenciarFornecedores(usuario)) {
    return { tipo: "SemPermissao" };
  }

  const validacao = esquemaCadastroFornecedor.safeParse(entrada);
  if (!validacao.success) {
    return {
      tipo: "CamposInvalidos",
      erros: paraErrosDeCampo(validacao.error),
    };
  }

  const dados = validacao.data;
  if (await repositorio.existeComDocumento(dados.documento)) {
    return { tipo: "DocumentoJaCadastrado", documento: dados.documento };
  }

  try {
    const fornecedor = await repositorio.cadastrar(dados);
    return { tipo: "Sucesso", fornecedor };
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}

export async function alterarFornecedor(
  repositorio: RepositorioFornecedores,
  usuario: UsuarioAutenticado,
  id: string,
  entrada: unknown,
): Promise<ResultadoFornecedor> {
  if (!podeGerenciarFornecedores(usuario)) {
    return { tipo: "SemPermissao" };
  }

  const existente = await repositorio.buscarPorId(id);
  if (!existente) {
    return { tipo: "NaoEncontrado" };
  }

  const validacao = esquemaAlteracaoFornecedor.safeParse(entrada);
  if (!validacao.success) {
    return {
      tipo: "CamposInvalidos",
      erros: paraErrosDeCampo(validacao.error),
    };
  }

  try {
    const fornecedor = await repositorio.alterar(id, validacao.data);
    return { tipo: "Sucesso", fornecedor };
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}

export async function listarFornecedores(
  repositorio: RepositorioFornecedores,
): Promise<Fornecedor[]> {
  return repositorio.listar();
}

export async function consultarHistoricoPedidosFornecedor(
  repositorio: RepositorioFornecedores,
  fornecedorId: string,
): Promise<ResultadoHistoricoFornecedor> {
  const fornecedor = await repositorio.buscarPorId(fornecedorId);
  if (!fornecedor) {
    return { tipo: "NaoEncontrado" };
  }

  const pedidos = await repositorio.listarPedidosDoFornecedor(fornecedorId);
  return { tipo: "Sucesso", fornecedor, pedidos };
}
