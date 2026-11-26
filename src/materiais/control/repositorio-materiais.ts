import type {
  DadosConfirmarTransferencia,
  DadosEntradaMaterial,
  DadosTransferenciaMaterial,
} from "../entity/esquema-movimentacao.ts";

export type ResumoMaterial = Readonly<{
  id: string;
  codigoInterno: string;
  descricaoPadronizada: string;
  unidadeEstoque: string;
  situacao: string;
}>;

export type ResumoDeposito = Readonly<{
  id: string;
  obraCodigo: string;
  nome: string;
  ativo: boolean;
}>;

export type TransferenciaPendente = Readonly<{
  id: string;
  obraCodigo: string;
  materialId: string;
  materialDescricao: string;
  unidadeEstoque: string;
  depositoOrigemId: string;
  depositoOrigemNome: string;
  depositoDestinoId: string;
  depositoDestinoNome: string;
  quantidade: number;
  responsavelId: string;
  registradaEm: string;
}>;

export interface RepositorioMateriais {
  transacionar<T>(operacao: () => Promise<T>): Promise<T>;
  listarMateriaisAtivos(): Promise<readonly ResumoMaterial[]>;
  listarDepositosDaObra(obraCodigo: string): Promise<readonly ResumoDeposito[]>;
  listarTransferenciasPendentes(obraCodigo: string): Promise<readonly TransferenciaPendente[]>;
  buscarMaterialPorId(id: string): Promise<ResumoMaterial | undefined>;
  buscarDepositoPorId(id: string): Promise<ResumoDeposito | undefined>;
  consultarSaldoDisponivel(depositoId: string, materialId: string): Promise<number>;
  gravarEntrada(dados: DadosEntradaMaterial, responsavelId: string): Promise<{ id: string }>;
  gravarTransferenciaEnvio(
    dados: DadosTransferenciaMaterial,
    responsavelId: string,
  ): Promise<{ id: string }>;
  confirmarRecebimentoTransferencia(
    obraCodigo: string,
    dados: DadosConfirmarTransferencia,
    confirmadaPorId: string,
  ): Promise<{ ok: true } | { erro: "NaoEncontrada" | "OutraObra" | "JaConfirmada" }>;
}

export const REPOSITORIO_MATERIAIS = Symbol("RepositorioMateriais");
