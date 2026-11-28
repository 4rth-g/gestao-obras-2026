import { z } from "zod";
export const esquemaMovimentoItem = z
  .object({ chaveComando: z.uuid(), versao: z.number().int().positive() })
  .strict();
export const esquemaBloqueioItem = z
  .object({
    chaveComando: z.uuid(),
    itemId: z.uuid(),
    inicio: z.iso.date(),
    fim: z.iso.date(),
    natureza: z.enum(["Manutenção", "Outro motivo"]),
    motivo: z.string().trim().max(500).default(""),
  })
  .strict()
  .refine((d) => d.inicio <= d.fim, "Intervalo inválido")
  .refine((d) => d.natureza === "Manutenção" || Boolean(d.motivo), "Informe o motivo do bloqueio");
export type DadosBloqueioItem = z.infer<typeof esquemaBloqueioItem>;
export type MovimentoItem = "Retirada" | "Devolução" | "Encerramento de bloqueio";
