import { z } from "zod";
const quantidade = z.string().regex(/^\d{1,14}(?:\.\d{1,4})?$/);
export const esquemaSolicitarAjuste = z
  .object({
    chaveComando: z.uuid(),
    depositoId: z.uuid(),
    materialId: z.uuid(),
    saldoContado: quantidade,
    justificativa: z.string().trim().min(3).max(500),
  })
  .strict();
export const esquemaDecidirAjuste = z
  .object({
    versao: z.number().int().positive().max(2147483646),
    decisao: z.enum(["Aprovado", "Reprovado"]),
    justificativa: z.string().trim().min(3).max(500),
  })
  .strict();
export const esquemaSaidaInventario = z
  .object({
    chaveComando: z.uuid(),
    depositoId: z.uuid(),
    materialId: z.uuid(),
    atividadeId: z.uuid(),
    reservaId: z.uuid().optional(),
    quantidade: quantidade.refine((v) => Number(v) > 0),
    observacao: z.string().trim().max(500).optional(),
  })
  .strict();
export const esquemaMinimoInventario = z
  .object({ depositoId: z.uuid(), materialId: z.uuid(), estoqueMinimo: quantidade })
  .strict();
export type AjusteInventario = {
  id: string;
  obraCodigo: string;
  depositoId: string;
  materialId: string;
  saldoAnterior: string;
  saldoContado: string;
  justificativa: string;
  situacao: string;
  versao: number;
  solicitanteId: string;
  decisorId: string | null;
  motivoDecisao: string | null;
  chaveComando: string;
  impressao: string;
  solicitadoEm: string;
};
export type SaldoInventario = {
  depositoId: string;
  deposito: string;
  materialId: string;
  descricao: string;
  unidade: string;
  fisico: string;
  reservado: string;
  disponivel: string;
  minimo: string;
};
export type MovimentoInventario = {
  id: string;
  tipo: string;
  materialId: string;
  depositoOrigemId: string;
  depositoDestinoId: string | null;
  quantidade: string;
  saldoResultante: string | null;
  atividadeId: string | null;
  reservaId: string | null;
  responsavelId: string;
  registradaEm: string;
};
