import { z } from "zod";
export const esquemaDecisaoMedicao = z
  .object({
    chaveComando: z.uuid(),
    versao: z.number().int().positive().max(2147483646),
    decisao: z.enum(["Aprovada", "Reprovada", "Complementação solicitada"]),
    justificativa: z.string().trim().max(2000).default(""),
  })
  .strict()
  .refine((d) => d.decisao === "Aprovada" || d.justificativa.length > 0, {
    path: ["justificativa"],
    message: "Informe a justificativa.",
  });
export const esquemaComplementarMedicao = z
  .object({
    chaveComando: z.uuid(),
    versao: z.number().int().positive().max(2147483646),
    evidencias: z
      .array(z.uuid())
      .min(1)
      .max(20)
      .refine((a) => new Set(a).size === a.length),
  })
  .strict();
export const CLASSES_RESIDUO = ["Classe I", "Classe II A", "Classe II B"] as const;
export const DESTINACOES_RESIDUO = [
  "Reciclagem",
  "Aterro",
  "Coprocessamento",
  "Reutilização",
  "Doação",
] as const;
export const esquemaResiduo = z
  .object({
    chaveComando: z.uuid(),
    classe: z.enum(CLASSES_RESIDUO),
    atividadeId: z.uuid().optional(),
    etapaId: z.uuid().optional(),
    quantidade: z.string().regex(/^\d{1,14}(?:\.\d{1,4})?$/),
    unidade: z.string().trim().min(1).max(20),
    destinacao: z.enum(DESTINACOES_RESIDUO),
    transporteExterno: z.boolean(),
    transportadorId: z.uuid().optional(),
  })
  .strict()
  .refine((d) => !!d.etapaId !== !!d.atividadeId, {
    path: ["atividadeId"],
    message: "Selecione Etapa ou Atividade.",
  })
  .refine((d) => d.transporteExterno === !!d.transportadorId, {
    path: ["transportadorId"],
    message: "Transporte externo exige transportador cadastrado.",
  });
export const esquemaSituacaoResiduo = z
  .object({
    versao: z.number().int().positive().max(2147483646),
    situacao: z.enum(["Em transporte", "Destinado"]),
  })
  .strict();
export type Residuo = {
  id: string;
  codigo: string;
  obraCodigo: string;
  classe: string;
  atividadeId: string | null;
  etapaId: string | null;
  quantidade: string;
  unidade: string;
  destinacao: string;
  transporteExterno: boolean;
  transportadorId: string | null;
  situacao: string;
  versao: number;
  autorId: string;
  chaveComando: string;
  impressao: string;
  registradoEm: string;
};
export type EvidenciaResiduo = {
  id: string;
  residuoId: string;
  tipo: string;
  mime: string;
  tamanho: number;
  hash: string;
  chave: string;
  repositorio: string;
  autorId: string;
  chaveComando: string;
};
