import type { Centavos } from "../../compartilhado/dinheiro.ts";
import type { CategoriaCusto, Orcamento, VersaoOrcamento } from "../entity/esquema-orcamento.ts";

export type PrevisaoEntrada = Readonly<{
  categoria: CategoriaCusto;
  etapaId: string | null;
  atividadeId: string | null;
  valorCentavos: Centavos;
}>;

export type ComandoCriarVersaoInicial = Readonly<{
  obraCodigo: string;
  autorId: string;
  justificativa: string | null;
  previsoes: readonly PrevisaoEntrada[];
}>;

export type ComandoRegistrarRevisao = Readonly<{
  obraCodigo: string;
  autorId: string;
  justificativa: string;
  previsoes: readonly PrevisaoEntrada[];
}>;

export interface RepositorioOrcamento {
  obterPorObra(obraCodigo: string): Promise<Orcamento | undefined>;
  criarComVersaoInicial(comando: ComandoCriarVersaoInicial): Promise<Orcamento>;
  registrarRevisao(
    comando: ComandoRegistrarRevisao,
  ): Promise<{ orcamento: Orcamento; versao: VersaoOrcamento }>;
}

export const REPOSITORIO_ORCAMENTO = Symbol("RepositorioOrcamento");
