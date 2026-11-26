import { z } from "zod";

// UC-FER-01 / RF-FER-01 — Campos editáveis do item.
// PUT recebe todos os campos; tipo, origem e código não mudam.
export const esquemaAlteracaoItemMaquinario = z.strictObject({
  descricao: z.string().trim().min(3).max(100),
  categoria: z.string().trim().min(1),
  identificacao: z.string().trim().min(1).max(80).nullable(),
  diaria: z.number().finite().nonnegative().nullable(),
  ativo: z.boolean(),
});

export type DadosAlteracaoItemMaquinario = z.infer<typeof esquemaAlteracaoItemMaquinario>;
