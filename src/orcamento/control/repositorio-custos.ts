import type { Centavos } from "../../compartilhado/dinheiro.ts";
import type {
  AlertaFinanceiro,
  Apropriacao,
  Custo,
  OrigemCusto,
  SituacaoCusto,
} from "../entity/esquema-custo.ts";
import type { CategoriaCusto } from "../entity/esquema-orcamento.ts";

export const REPOSITORIO_CUSTOS = Symbol("REPOSITORIO_CUSTOS");

export type ComandoCriarCusto = Readonly<{
  obraCodigo: string;
  categoria: CategoriaCusto;
  etapaId: string | null;
  atividadeId: string | null;
  dataFato: string;
  origem: OrigemCusto;
  chave: string;
  situacao: SituacaoCusto;
  valorCentavos: Centavos;
  pedidoReferencia: string | null;
  estornadoId: string | null;
  justificativa: string | null;
  autorId: string;
}>;

export type ComandoCriarApropriacao = Readonly<{
  obraCodigo: string;
  custoId: string;
  etapaId: string | null;
  atividadeId: string;
  valorCentavos: Centavos;
  origem: OrigemCusto;
  chave: string;
}>;

export type ComandoCriarAlertaFinanceiro = Readonly<{
  obraCodigo: string;
  etapaId: string | null;
  atividadeId: string | null;
  origem: OrigemCusto;
  chave: string;
  estimativaCentavos: Centavos;
  mensagem: string;
}>;

export interface RepositorioCustos {
  listarPorObra(obraCodigo: string): Promise<readonly Custo[]>;
  obterPorId(obraCodigo: string, custoId: string): Promise<Custo | undefined>;
  obterPorOrigemChave(origem: OrigemCusto, chave: string): Promise<Custo | undefined>;
  obterApropriacaoPorOrigemChave(
    origem: OrigemCusto,
    chave: string,
  ): Promise<Apropriacao | undefined>;
  obterAlertaPorOrigemChave(
    origem: OrigemCusto,
    chave: string,
  ): Promise<AlertaFinanceiro | undefined>;
  listarApropriacoesPorCusto(custoId: string): Promise<readonly Apropriacao[]>;
  listarApropriacoesPorObra(obraCodigo: string): Promise<readonly Apropriacao[]>;
  listarAlertasPorObra(obraCodigo: string): Promise<readonly AlertaFinanceiro[]>;
  criarCusto(comando: ComandoCriarCusto): Promise<Custo>;
  criarApropriacao(comando: ComandoCriarApropriacao): Promise<Apropriacao>;
  criarAlertaFinanceiro(comando: ComandoCriarAlertaFinanceiro): Promise<AlertaFinanceiro>;
}
