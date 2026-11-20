import { z } from "zod";
import { dataISOValida } from "./calendario.ts";
import { esquemaVersao } from "./esquema-manutencao.ts";
import { esquemaPlanoCopiado } from "./esquema-linha-base.ts";
import { esquemaObraParaPlanejamento } from "./esquema-etapa.ts";
export const SITUACOES_ATIVIDADE = [
  "Cancelada",
  "Concluída",
  "Atrasada",
  "Em andamento",
  "Não iniciada",
] as const;
const data = z.iso.date("Informe uma data válida.").refine(dataISOValida, "Data inválida.");
export const esquemaAtualizarProgresso = z.strictObject({
  ...esquemaVersao.shape,
  novoProgresso: z
    .number("Informe o progresso.")
    .min(0, "Mínimo de 0%.")
    .max(100, "Máximo de 100%.")
    .refine(
      (n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001,
      "Use até duas casas decimais.",
    ),
  dataReferencia: data,
  terminoReal: data.optional(),
  justificativa: z.string().trim().max(500, "Máximo de 500 caracteres.").optional(),
});
export type DadosAtualizarProgresso = z.infer<typeof esquemaAtualizarProgresso>;
export const esquemaAtualizacaoProgresso = z.object({
  id: z.uuid(),
  atividadeId: z.uuid(),
  versaoAtividade: z.number().int().positive(),
  progressoAnterior: z.number(),
  novoProgresso: z.number(),
  dataReferencia: data,
  autorId: z.uuid(),
  instante: z.iso.datetime({ offset: true }),
  origem: z.enum(["Planejamento e Execução", "Controle Operacional da Obra"]),
  chaveOrigem: z.string().optional(),
  justificativa: z.string().optional(),
  inicioRealAnterior: data.optional(),
  terminoRealAnterior: data.optional(),
  inicioReal: data.optional(),
  terminoReal: data.optional(),
});
export const esquemaIndicadores = z.object({
  progressoGeral: z.number(),
  atividadesAtrasadas: z.number().int().nonnegative(),
});
const progressosEtapas = z.array(z.object({ etapaId: z.uuid(), progresso: z.number() }));
export const esquemaResultadoExecucao = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("ExecucaoConsultada"),
    obra: esquemaObraParaPlanejamento,
    hoje: data,
    plano: esquemaPlanoCopiado,
    indicadores: esquemaIndicadores,
    progressoEtapas: progressosEtapas,
    podeAtualizarIds: z.array(z.uuid()),
    situacoes: z.record(z.string(), z.enum(SITUACOES_ATIVIDADE)),
  }),
  z.object({
    tipo: z.literal("ResumoExecucao"),
    obra: esquemaObraParaPlanejamento,
    hoje: data,
    indicadores: esquemaIndicadores,
    marcos: z.array(
      z.object({
        id: z.uuid(),
        nome: z.string(),
        data: data,
        natureza: z.string(),
        descricao: z.string().optional(),
        cancelado: z.boolean(),
      }),
    ),
  }),
  z.object({
    tipo: z.literal("ProgressoConsultado"),
    atividade: esquemaPlanoCopiado.shape.atividades.element,
    atualizacoes: z.array(esquemaAtualizacaoProgresso),
    podeAtualizar: z.boolean(),
  }),
  z.object({
    tipo: z.literal("Atualizado"),
    atividade: esquemaPlanoCopiado.shape.atividades.element,
    atualizacao: esquemaAtualizacaoProgresso,
    indicadores: esquemaIndicadores,
    progressoEtapas: progressosEtapas,
  }),
  z.object({ tipo: z.literal("CamposInvalidos"), erros: z.record(z.string(), z.string()) }),
  z.object({
    tipo: z.enum([
      "NaoAutenticado",
      "AcessoNegado",
      "ObraEncerrada",
      "AtividadeCancelada",
      "NaoEncontrada",
      "Conflito",
      "FalhaAoGravar",
      "FalhaAoConsultar",
    ]),
  }),
]);
export type AtualizacaoPersistida = z.infer<typeof esquemaAtualizacaoProgresso>;
