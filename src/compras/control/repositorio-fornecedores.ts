//Define o contrato de persistência, o token de injeção de dependência (Symbol) e o resumo de pedidos do fornecedor exigido pelo RF-COM-02
import type {
  DadosAlteracaoFornecedor,
  DadosCadastroFornecedor,
  Fornecedor,
} from "../entity/esquema-fornecedor.ts";

export { CONSULTA_OBRAS_PLANEJAMENTO, type ConsultaObrasPlanejamento } from "../../obras/api.ts";

export type ResumoPedidoFornecedor = {
  readonly id: string;
  readonly codigo: string;
  readonly obraId: string;
  readonly situacao: string;
  readonly dataEmissao: string;
  readonly prazoEntrega: string;
  readonly valorTotalCentavos: number;
};

export class ErroDocumentoJaCadastrado extends Error {
  constructor(readonly documento: string) {
    super(`Documento já cadastrado: ${documento}`);
  }
}

export const REPOSITORIO_FORNECEDORES = Symbol("RepositorioFornecedores");

export interface RepositorioFornecedores {
  existeComDocumento(documento: string): Promise<boolean>;
  cadastrar(dados: DadosCadastroFornecedor): Promise<Fornecedor>;
  buscarPorId(id: string): Promise<Fornecedor | null>;
  alterar(id: string, dados: DadosAlteracaoFornecedor): Promise<Fornecedor>;
  listar(): Promise<Fornecedor[]>;
  listarPedidosDoFornecedor(
    fornecedorId: string,
    obrasPermitidas?: readonly string[],
  ): Promise<ResumoPedidoFornecedor[]>;
}
