import { z } from "zod";
import { TIPOS_DEPENDENCIA } from "./tipos.ts";
import { esquemaVersao } from "./esquema-manutencao.ts";
import { esquemaAtividade } from "./esquema-atividade.ts";
export const esquemaDadosDependencia = z
  .strictObject({
    predecessoraId: z.uuid("Selecione uma predecessora válida."),
    sucessoraId: z.uuid("Selecione uma sucessora válida."),
    tipo: z.enum(TIPOS_DEPENDENCIA),
    defasagem: z
      .number("Informe a defasagem.")
      .int("A defasagem deve ser inteira.")
      .min(-2147483648, "Defasagem fora do limite suportado.")
      .max(2147483647, "Defasagem fora do limite suportado."),
  })
  .refine((d) => d.predecessoraId !== d.sucessoraId, {
    path: ["sucessoraId"],
    message: "Uma Atividade não pode depender dela mesma.",
  });
export const esquemaEdicaoDependencia = esquemaDadosDependencia.safeExtend(esquemaVersao.shape);
export const esquemaDependencia = esquemaDadosDependencia.safeExtend({
  id: z.uuid(),
  versao: z.number().int().positive(),
});
export type DependenciaPersistida = z.infer<typeof esquemaDependencia>;
export const esquemaConflitoDependencia = z.object({
  dependenciaId: z.uuid(),
  predecessoraId: z.uuid(),
  sucessoraId: z.uuid(),
  campo: z.enum(["inicioPlanejado", "terminoPlanejado"]),
  dataInformada: z.iso.date(),
  dataMinima: z.iso.date(),
  diferencaDiasUteis: z.number().int(),
});
export const esquemaCoerencia = z.object({
  conflitos: z.array(esquemaConflitoDependencia),
  foraCalendario: z.array(z.uuid()),
  ciclo: z.array(z.uuid()),
});
export type CoerenciaDependencias = z.infer<typeof esquemaCoerencia>;
export const esquemaResultadoDependencias = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("Listadas"),
    dependencias: z.array(esquemaDependencia),
    atividades: z.array(esquemaAtividade),
    coerencia: esquemaCoerencia,
  }),
  z.object({ tipo: z.literal("Cadastrada"), dependencia: esquemaDependencia }),
  z.object({
    tipo: z.enum([
      "Alterada",
      "Excluida",
      "NaoAutenticado",
      "AcessoNegado",
      "ObraEncerrada",
      "NaoEncontrada",
      "Conflito",
      "FalhaAoConsultar",
      "FalhaAoGravar",
    ]),
  }),
  z.object({ tipo: z.literal("CamposInvalidos"), erros: z.record(z.string(), z.string()) }),
  z.object({ tipo: z.literal("Ciclo"), atividadeIds: z.array(z.uuid()) }),
]);
export type FalhaDependencias =
  | {
      tipo:
        | "NaoAutenticado"
        | "AcessoNegado"
        | "ObraEncerrada"
        | "NaoEncontrada"
        | "Conflito"
        | "FalhaAoConsultar"
        | "FalhaAoGravar";
    }
  | { tipo: "CamposInvalidos"; erros: Record<string, string> }
  | { tipo: "Ciclo"; atividadeIds: string[] };
