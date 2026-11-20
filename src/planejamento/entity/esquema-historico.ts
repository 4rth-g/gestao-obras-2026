import { z } from "zod";
import { esquemaObraParaPlanejamento } from "./esquema-etapa.ts";
export const TAMANHO_PAGINA_HISTORICO = 50;
export const esquemaConsultaHistorico = z.strictObject({
  antesDe: z.uuid("Página inválida. Atualize o histórico.").optional(),
});
export const esquemaRegistroHistorico = z.object({
  id: z.uuid(),
  autorId: z.uuid(),
  instante: z.iso.datetime({ offset: true }),
  acao: z.string(),
  alvo: z.string(),
  campos: z.array(z.object({ nome: z.string(), antes: z.string(), depois: z.string() })),
  dadosNaoApresentados: z.boolean(),
});
export type RegistroHistoricoApresentado = z.infer<typeof esquemaRegistroHistorico>;
export const esquemaResultadoHistorico = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("HistoricoConsultado"),
    registros: z.array(esquemaRegistroHistorico),
    proximaPagina: z.uuid().nullable(),
  }),
  z.object({
    tipo: z.literal("ObrasHistoricoListadas"),
    obras: z.array(esquemaObraParaPlanejamento),
  }),
  z.object({ tipo: z.literal("CamposInvalidos"), erros: z.record(z.string(), z.string()) }),
  z.object({ tipo: z.enum(["NaoAutenticado", "AcessoNegado", "FalhaAoConsultar"]) }),
]);
