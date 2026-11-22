import { z } from "zod";
import { dataISOValida } from "./calendario.ts";
import { NATUREZAS_MARCO } from "./tipos.ts";
import { esquemaVersao } from "./esquema-manutencao.ts";
import { esquemaObraParaPlanejamento } from "./esquema-etapa.ts";

export const esquemaDadosMarco = z
  .strictObject({
    nome: z.string().trim().min(3, "Mínimo de 3 caracteres.").max(160, "Máximo de 160 caracteres."),
    data: z.iso.date("Data inválida.").refine(dataISOValida, "Data inválida."),
    natureza: z.enum(NATUREZAS_MARCO),
    descricao: z.string().trim().optional(),
    etapaId: z.uuid("Selecione uma Etapa válida.").optional(),
    atividadeId: z.uuid("Selecione uma Atividade válida.").optional(),
  })
  .refine((m) => !(m.etapaId && m.atividadeId), {
    path: ["etapaId"],
    message: "Escolha uma Etapa ou uma Atividade, nunca ambas.",
  });
export type DadosMarco = z.infer<typeof esquemaDadosMarco>;
export const esquemaEdicaoMarco = esquemaDadosMarco.safeExtend(esquemaVersao.shape);
export const esquemaMarco = esquemaDadosMarco.safeExtend({
  id: z.uuid(),
  versao: z.number().int().positive(),
  cancelado: z.boolean(),
});
export type MarcoPersistido = z.infer<typeof esquemaMarco>;
export const esquemaApoiosMarcos = z.object({
  etapas: z.array(z.object({ id: z.uuid(), codigo: z.string(), nome: z.string() })),
  atividades: z.array(
    z.object({ id: z.uuid(), codigo: z.string(), nome: z.string(), cancelada: z.boolean() }),
  ),
});
export type ApoiosMarcos = z.infer<typeof esquemaApoiosMarcos>;
export const esquemaResultadoMarcos = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("Cadastrado"), marco: esquemaMarco }),
  z.object({ tipo: z.literal("Listados"), marcos: z.array(esquemaMarco) }),
  z.object({ tipo: z.literal("ObrasListadas"), obras: z.array(esquemaObraParaPlanejamento) }),
  z.object({ tipo: z.literal("ApoiosListados"), apoios: esquemaApoiosMarcos }),
  z.object({ tipo: z.literal("CamposInvalidos"), erros: z.record(z.string(), z.string()) }),
  z.object({
    tipo: z.enum([
      "Alterado",
      "Cancelado",
      "JaCancelado",
      "NaoAutenticado",
      "AcessoNegado",
      "ObraEncerrada",
      "NaoEncontrado",
      "MarcoCancelado",
      "Conflito",
      "FalhaAoGravar",
      "FalhaAoConsultar",
    ]),
  }),
]);
export type FalhaMarcos =
  | {
      tipo:
        | "NaoAutenticado"
        | "AcessoNegado"
        | "ObraEncerrada"
        | "NaoEncontrado"
        | "MarcoCancelado"
        | "Conflito"
        | "FalhaAoGravar"
        | "FalhaAoConsultar";
    }
  | { tipo: "CamposInvalidos"; erros: Record<string, string> };
