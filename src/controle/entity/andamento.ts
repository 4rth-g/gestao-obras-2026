import { z } from "zod";

/** Dados do fato registrado em Controle, enviados também a Planejamento. */
export const esquemaAndamento = z.strictObject({
  chaveComando: z.uuid(),
  atividadeId: z.uuid(),
  versao: z.number().int().min(1).max(2147483646),
  novoProgresso: z
    .number()
    .min(0)
    .max(100)
    .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001),
  dataReferencia: z.iso.date(),
  terminoReal: z.iso.date().optional(),
  justificativa: z.string().trim().max(500).optional(),
  observacao: z.string().trim().max(2000).optional(),
});
export type DadosAndamento = z.infer<typeof esquemaAndamento>;
