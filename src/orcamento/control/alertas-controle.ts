import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "./fonte-obras.ts";
export { CONSULTA_OBRAS_PLANEJAMENTO } from "./fonte-obras.ts";
export const RECEBIMENTO_ALERTAS_FINANCEIROS_CONTROLE = Symbol(
  "RecebimentoAlertasFinanceirosControle",
);
const esquema = z.strictObject({
  obra: z.string().trim().min(1).max(20),
  ocorrenciaId: z.uuid(),
  chaveOrigem: z.string().trim().min(1).max(24),
  estimativaCentavos: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  mensagem: z.string().trim().min(1).max(2000),
});
export type AlertaControle = z.infer<typeof esquema>;
export interface RecebimentoAlertasFinanceiros {
  /** Exige a transação da origem, deduplica por chave/ocorrência e lança erro na recusa.
   * A confirmação da entrega participa da mesma transação. Estimativa não é custo realizado. */
  receber(u: UsuarioAutenticado, evento: AlertaControle): Promise<void>;
}
export interface RepositorioAlertasControle {
  exigirTransacao(): void;
  salvar(evento: AlertaControle): Promise<void>;
}
export async function receberAlertaControle(
  repo: RepositorioAlertasControle,
  obras: ConsultaObrasPlanejamento,
  u: UsuarioAutenticado,
  entrada: unknown,
) {
  repo.exigirTransacao();
  const e = esquema.parse(entrada);
  const c = await obras.consultarContexto(e.obra, u, true);
  if (
    !c?.usuario.ativo ||
    !(
      c.usuario.administrador ||
      c.papeis.includes("Responsável técnico") ||
      c.papeis.includes("Integrante da equipe")
    )
  )
    throw new Error("Repasse financeiro não autorizado");
  await repo.salvar(e);
}
