import { z } from "zod";
import { esquemaDadosEtapa } from "./esquema-etapa.ts";
import { esquemaDadosAtividade } from "./esquema-atividade.ts";
export const esquemaVersao = z.strictObject({ versao: z.number().int().min(1).max(2147483646) });
export const esquemaEdicaoEtapa = esquemaDadosEtapa.safeExtend(esquemaVersao.shape);
export const esquemaEdicaoAtividade = esquemaDadosAtividade.safeExtend(esquemaVersao.shape);
export const esquemaCancelamentoAtividade = esquemaVersao.extend({
  motivo: z
    .string()
    .trim()
    .min(10, "Mínimo de 10 caracteres.")
    .max(500, "Máximo de 500 caracteres."),
});
export const esquemaResultadoManutencao = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.enum([
      "Alterada",
      "Excluida",
      "Cancelada",
      "JaCancelada",
      "NaoAutenticado",
      "AcessoNegado",
      "ObraEncerrada",
      "NaoEncontrada",
      "NomeEmUso",
      "EtapaReferenciada",
      "AtividadeCancelada",
      "Conflito",
      "FalhaAoGravar",
    ]),
  }),
  z.object({ tipo: z.literal("CamposInvalidos"), erros: z.record(z.string(), z.string()) }),
]);
export type ResultadoManutencao = z.infer<typeof esquemaResultadoManutencao>;
