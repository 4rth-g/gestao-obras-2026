import { paraErrosDeCampo, type ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import {
  esquemaAlteracaoFornecedor,
  esquemaCadastroFornecedor,
  type Fornecedor,
} from "../entity/esquema-fornecedor.ts";
import {
  ErroDocumentoJaCadastrado,
  type ConsultaObrasPlanejamento,
  type RepositorioFornecedores,
  type ResumoPedidoFornecedor,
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
  | { readonly tipo: "SemPermissao" }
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
  } catch (erro) {
    if (erro instanceof ErroDocumentoJaCadastrado) {
      return { tipo: "DocumentoJaCadastrado", documento: erro.documento };
    }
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
  consultaObras: ConsultaObrasPlanejamento,
  usuario: UsuarioAutenticado,
  fornecedorId: string,
): Promise<ResultadoHistoricoFornecedor> {
  let obrasPermitidas: readonly string[] | undefined;

  if (!podeGerenciarFornecedores(usuario)) {
    const contextos = await consultaObras.listarContextos(usuario);
    const obrasComoGestor = contextos
      .filter((contexto) => contexto.papeis.includes("Gestor da obra"))
      .map((contexto) => contexto.codigo);

    if (obrasComoGestor.length === 0) {
      return { tipo: "SemPermissao" };
    }
    obrasPermitidas = obrasComoGestor;
  }

  const fornecedor = await repositorio.buscarPorId(fornecedorId);
  if (!fornecedor) {
    return { tipo: "NaoEncontrado" };
  }

  const pedidos = await repositorio.listarPedidosDoFornecedor(fornecedorId, obrasPermitidas);
  return { tipo: "Sucesso", fornecedor, pedidos };
}
