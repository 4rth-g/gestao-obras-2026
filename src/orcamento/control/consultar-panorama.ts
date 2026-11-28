import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import {
  agruparFinanceiro,
  esquemaFiltroFinanceiro,
  totalizarFinanceiro,
  type LancamentoFinanceiro,
  type PrevisaoFinanceira,
} from "../entity/panorama-financeiro.ts";
export const REPOSITORIO_PANORAMA_FINANCEIRO = Symbol("RepositorioPanoramaFinanceiro");
export interface RepositorioPanoramaFinanceiro {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  consultar(obra: string): Promise<{
    alertas?: {
      ocorrenciaId: string;
      chaveOrigem: string;
      estimativaCentavos: number;
      mensagem: string;
    }[];
    versao: number | null;
    previsoes: PrevisaoFinanceira[];
    custos: LancamentoFinanceiro[];
  }>;
}
export async function consultarPanoramaFinanceiro(
  repo: RepositorioPanoramaFinanceiro,
  obras: ConsultaObrasPlanejamento,
  u: UsuarioAutenticado,
  obra: string,
  entrada: unknown,
) {
  try {
    return await repo.transacionar(async () => {
      const c = await obras.consultarContexto(obra, u, true);
      if (!c?.usuario.ativo) return { tipo: "SemPermissao" as const };
      const completo =
        c.usuario.administrador ||
        (c.usuario.gestor && c.papeis.includes("Gestor da obra")) ||
        c.papeis.includes("Responsável financeiro") ||
        c.papeis.includes("Integrante da equipe");
      if (!completo && !c.papeis.includes("Cliente")) return { tipo: "SemPermissao" as const };
      const v = esquemaFiltroFinanceiro.safeParse(entrada);
      if (!v.success) return { tipo: "FiltroInvalido" as const };
      if (!completo && Object.keys(v.data).length) return { tipo: "SemPermissao" as const };
      const dados = await repo.consultar(obra),
        f = v.data;
      const eapCategoria = (p: PrevisaoFinanceira) =>
        (!f.categoria || p.categoria === f.categoria) &&
        (!f.etapaId || p.etapaId === f.etapaId) &&
        (!f.atividadeId || p.atividadeId === f.atividadeId);
      const previsoes = dados.previsoes.filter(eapCategoria);
      const custos = dados.custos.filter(
        (p) =>
          eapCategoria(p) &&
          (!f.origem || p.origem === f.origem) &&
          (!f.inicio || p.data >= f.inicio) &&
          (!f.fim || p.data <= f.fim),
      );
      const totais = totalizarFinanceiro(previsoes, custos);
      if (!completo) return { tipo: "ResumoFinanceiro" as const, totais };
      return {
        tipo: "PanoramaFinanceiro" as const,
        versaoOrcamento: dados.versao,
        totais,
        grupos: agruparFinanceiro(previsoes, custos),
        custos,
        alertas: dados.alertas ?? [],
        filtros: f,
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
