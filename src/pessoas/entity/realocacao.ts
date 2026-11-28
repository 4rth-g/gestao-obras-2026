import { z } from "zod";
export const esquemaOcorrenciaMaoDeObra = z.strictObject({
  tipo: z.literal("OcorrenciaMaoDeObra"),
  chaveOrigem: z.string().trim().min(1).max(160),
  ocorrenciaId: z.uuid(),
  obra: z.string().trim().min(1).max(20),
  atividadeId: z.uuid(),
  motivo: z.string().trim().min(1).max(2000),
});
export type OcorrenciaMaoDeObra = z.infer<typeof esquemaOcorrenciaMaoDeObra>;
export type SolicitacaoRealocacao = {
  id: string;
  obra: string;
  atividadeId: string;
  ocorrenciaId: string;
  chaveOrigem: string;
  motivo: string;
  recebidaEm: string;
  situacao: "Pendente" | "Atendida";
  atendidaPor: string | null;
  atendidaEm: string | null;
  impressao: string;
};
