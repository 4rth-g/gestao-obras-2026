import { z } from "zod";

// UC-FER-03 / RF-FER-04 e RF-FER-05.
export const esquemaAlocacaoItem = z.strictObject({
  itemId: z.uuid(),
  obraCodigo: z.string().trim().min(1).max(20),
  atividadeId: z.uuid(),
  inicio: z.iso.datetime({ offset: true }),
  fim: z.iso.datetime({ offset: true }),
  operadorId: z.uuid().optional(),
});

export type DadosAlocacaoItem = z.infer<typeof esquemaAlocacaoItem>;
