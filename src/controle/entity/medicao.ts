import { z } from "zod";

// Vocabulário da ERS, seção 3.7.1; centavos no contrato, numeric(18,2) no banco.
export const CATEGORIAS_CUSTO_MEDICAO = [
  "Mão de obra",
  "Materiais",
  "Equipamentos",
  "Serviços",
  "Outros",
] as const;
export const esquemaSolicitacaoMedicao = z
  .object({
    chaveComando: z.uuid(),
    atividadeId: z.uuid(),
    valorCentavos: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    categoria: z.enum(CATEGORIAS_CUSTO_MEDICAO),
    pedidoId: z.uuid().optional(),
    evidencias: z
      .array(z.uuid())
      .min(1, "Anexe ao menos uma evidência.")
      .max(20)
      .refine((ids) => new Set(ids).size === ids.length, "Evidências repetidas."),
  })
  .strict();
export type DadosSolicitacaoMedicao = z.infer<typeof esquemaSolicitacaoMedicao>;
export type Medicao = {
  id: string;
  codigo: string;
  obra: string;
  atividadeId: string;
  valorCentavos: number;
  categoria: (typeof CATEGORIAS_CUSTO_MEDICAO)[number];
  pedidoId?: string;
  situacao: "Aguardando decisão" | "Aprovada" | "Reprovada" | "Complementação solicitada";
  solicitanteId: string;
  versao: number;
  solicitadaEm: string;
  chaveComando: string;
  impressao: string;
};
export type ArquivoMedicao = {
  id: string;
  preparacaoId: string;
  obra: string;
  autorId: string;
  chaveComando: string;
  repositorio: string;
  chave: string;
  tipo: "Foto" | "Documento";
  mime: string;
  tamanho: number;
  hash: string;
};
export type EvidenciaMedicao = Omit<ArquivoMedicao, "preparacaoId" | "obra"> & {
  medicaoId: string;
};
