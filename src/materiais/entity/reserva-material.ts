import { z } from "zod";
import { unidades4 } from "../../compartilhado/decimal-exato.ts";
const quantidade = z
  .string()
  .regex(/^\d{1,14}(?:\.\d{1,4})?$/)
  .refine(
    (v) => /^\d{1,14}(?:\.\d{1,4})?$/.test(v) && unidades4(v) > 0n,
    "Quantidade deve ser positiva",
  );
export const esquemaReservarMaterial = z
  .object({
    chaveComando: z.uuid(),
    depositoId: z.uuid(),
    materialId: z.uuid(),
    atividadeId: z.uuid(),
    quantidade,
    validade: z.iso.date(),
  })
  .strict();
export type DadosReservaMaterial = z.infer<typeof esquemaReservarMaterial>;
export const esquemaCancelarReserva = z.object({ versao: z.number().int().positive() }).strict();
export type ReservaMaterial = {
  id: string;
  obraCodigo: string;
  depositoId: string;
  materialId: string;
  atividadeId: string;
  quantidadeReservada: string;
  quantidadeAtendida: string;
  validade: string;
  situacao: string;
  responsavelId: string;
  versao: number;
  chaveComando: string | null;
  impressao: string | null;
};
export type HistoricoReservaMaterial = {
  id: string;
  reservaId: string;
  operacao: string;
  situacao: string;
  quantidadeReservada: string;
  quantidadeAtendida: string;
  autorId: string | null;
  instante: string;
};
