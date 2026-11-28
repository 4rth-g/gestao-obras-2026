import { z } from "zod";
const data = z.iso.date().refine((s) => s >= "0001-01-01" && s <= "9999-12-31");
export const esquemaPeriodo = z
  .strictObject({ inicio: data, fim: data })
  .refine((p) => p.inicio <= p.fim);
export const esquemaAlocacao = z
  .strictObject({
    chaveComando: z.uuid(),
    atividadeId: z.uuid(),
    pessoaId: z.uuid().optional(),
    equipeId: z.uuid().optional(),
    inicio: data,
    fim: data,
  })
  .refine((a) => !!a.pessoaId !== !!a.equipeId)
  .refine((a) => a.inicio <= a.fim);
export type DadosAlocacao = z.infer<typeof esquemaAlocacao>;
export type Alocacao = {
  id: string;
  codigo: string;
  obra: string;
  atividadeId: string;
  /** Código e nome da atividade e a obra, para a mensagem de conflito (UC-PES-02, A1). */
  atividade: string;
  pessoaId: string;
  equipeId: string | null;
  inicio: string;
  fim: string;
  chaveComando: string;
  impressao: string;
};
export function sobrepoe(a: { inicio: string; fim: string }, b: { inicio: string; fim: string }) {
  return a.inicio <= b.fim && b.inicio <= a.fim;
}
