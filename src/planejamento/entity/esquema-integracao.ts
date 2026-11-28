import { z } from "zod";
import { dataISOValida } from "./calendario.ts";
import { esquemaAtualizarProgresso, esquemaAtualizacaoProgresso } from "./esquema-execucao.ts";
const data = z.iso.date().refine(dataISOValida);
const periodo = { inicio: data, termino: data };
const comum = {
  obra: z.string().trim().min(1).max(20),
  atividadeId: z.uuid(),
  chaveOrigem: z.string().trim().min(1).max(160),
};
const eventoImpedimento = z
  .strictObject({
    ...comum,
    tipo: z.enum(["OcorrenciaPrazo", "MedicaoReprovada"]),
    atividadeId: z.uuid().optional(),
    etapaId: z.uuid().optional(),
    descricao: z.string().trim().min(1),
    ...periodo,
  })
  .refine(
    (e) => !(e.atividadeId && e.etapaId) && (e.tipo !== "MedicaoReprovada" || !!e.atividadeId),
  )
  .refine((e) => e.inicio <= e.termino, {
    path: ["termino"],
    message: "Término anterior ao início.",
  });
export const esquemaEventoControle = z.union([
  z.strictObject({
    ...comum,
    tipo: z.literal("AndamentoRegistrado"),
    progresso: esquemaAtualizarProgresso,
  }),
  eventoImpedimento,
]);
export type EventoControle = z.infer<typeof esquemaEventoControle>;
export const esquemaImpedimentoControle = eventoImpedimento.safeExtend({
  id: z.uuid(),
  autorId: z.uuid(),
  instante: z.iso.datetime({ offset: true }),
  origem: z.literal("Controle Operacional da Obra"),
});
export type ImpedimentoControle = z.infer<typeof esquemaImpedimentoControle>;
export const esquemaConfirmacaoEvento = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("AndamentoRecebido"), atualizacao: esquemaAtualizacaoProgresso }),
  z.object({ tipo: z.literal("ImpedimentoRecebido"), impedimento: esquemaImpedimentoControle }),
]);
export type ConfirmacaoEvento = z.infer<typeof esquemaConfirmacaoEvento>;
export const ORIGENS_RECURSOS = [
  "Pessoas e Equipes",
  "Materiais e Estoque",
  "Ferramentas e Maquinário",
] as const;
export type OrigemRecursos = (typeof ORIGENS_RECURSOS)[number];
export const esquemaImpedimentoRecurso = z
  .strictObject({
    chaveOrigem: z.string().min(1),
    atividadeId: z.uuid(),
    recurso: z.strictObject({ id: z.string().min(1), nome: z.string().min(1) }),
    tipo: z.enum(["Indisponibilidade", "Conflito"]),
    descricao: z.string(),
    ...periodo,
  })
  .refine((r) => r.inicio <= r.termino);
export const esquemaDisponibilidade = z.strictObject({
  tipo: z.literal("Consultada"),
  impedimentos: z.array(esquemaImpedimentoRecurso),
});
export type ImpedimentoRecurso = z.infer<typeof esquemaImpedimentoRecurso>;
export const esquemaConsultaImpedimentos = z.object({
  tipo: z.literal("ImpedimentosConsultados"),
  consultadoEm: z.iso.datetime({ offset: true }),
  eventos: z.array(esquemaImpedimentoControle),
  fontes: z.array(
    z.discriminatedUnion("situacao", [
      z.object({
        origem: z.enum(ORIGENS_RECURSOS),
        situacao: z.literal("Disponivel"),
        impedimentos: z.array(esquemaImpedimentoRecurso),
      }),
      z.object({
        origem: z.enum(ORIGENS_RECURSOS),
        situacao: z.literal("Indisponivel"),
        motivo: z.string(),
      }),
    ]),
  ),
});
