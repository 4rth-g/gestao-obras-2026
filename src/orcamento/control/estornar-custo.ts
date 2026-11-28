import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { paraErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import type { ConsultaObrasPlanejamento } from "./fonte-obras.ts";
import type { LancamentoFinanceiro } from "../entity/panorama-financeiro.ts";
export const esquemaEstorno = z
  .object({
    chaveComando: z.uuid(),
    valorCentavos: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    justificativa: z.string().trim().min(1).max(2000),
  })
  .strict();
export type DadosEstorno = z.infer<typeof esquemaEstorno>;
export type CustoParaEstorno = LancamentoFinanceiro & {
  obraCodigo: string;
  saldoNaoEstornadoCentavos: number;
  justificativa: string | null;
  autorId: string | null;
  impressao: string;
};
export const REPOSITORIO_ESTORNOS = Symbol("RepositorioEstornos");
export interface RepositorioEstornos {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  imprimir(d: unknown): string;
  listar(obra: string): Promise<CustoParaEstorno[]>;
  buscar(obra: string, id: string): Promise<CustoParaEstorno | undefined>;
  comando(chave: string): Promise<CustoParaEstorno | undefined>;
  inserir(
    original: CustoParaEstorno,
    autor: string,
    d: DadosEstorno,
    impressao: string,
  ): Promise<CustoParaEstorno>;
}
export async function estornarCusto(
  repo: RepositorioEstornos,
  obras: ConsultaObrasPlanejamento,
  u: UsuarioAutenticado,
  obra: string,
  custoId: string,
  entrada: unknown,
) {
  try {
    return await repo.transacionar(async () => {
      const c = await obras.consultarContexto(obra, u, true);
      if (
        !c?.usuario.ativo ||
        !(c.usuario.administrador || c.papeis.includes("Responsável financeiro"))
      )
        return { tipo: "SemPermissao" as const };
      if (["Concluída", "Cancelada"].includes(c.situacao))
        return { tipo: "ObraEncerrada" as const };
      const v = esquemaEstorno.safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos" as const, erros: paraErrosDeCampo(v.error) };
      const d = v.data,
        impressao = repo.imprimir({ obra, custoId, autor: u.id, dados: d });
      const anterior = await repo.comando(d.chaveComando);
      if (anterior)
        return anterior.obraCodigo === obra &&
          anterior.autorId === u.id &&
          anterior.impressao === impressao
          ? { tipo: "Sucesso" as const, custo: anterior }
          : { tipo: "ChaveReutilizada" as const };
      const original = await repo.buscar(obra, custoId);
      if (!original) return { tipo: "NaoEncontrado" as const };
      if (
        original.estornadoId ||
        original.valorCentavos <= 0 ||
        d.valorCentavos > original.saldoNaoEstornadoCentavos
      )
        return { tipo: "SaldoInsuficiente" as const };
      return { tipo: "Sucesso" as const, custo: await repo.inserir(original, u.id, d, impressao) };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
