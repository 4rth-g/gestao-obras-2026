import { z } from "zod";
import { dataISOValida, contarDiasUteis } from "./calendario.ts";
import { PRIORIDADES } from "./tipos.ts";
import { esquemaDadosEtapa } from "./esquema-etapa.ts";

const data = z.iso.date("Data inválida.").refine(dataISOValida, "Data inválida.");
export const esquemaDadosAtividade = z
  .strictObject({
    etapaId: z.uuid("Selecione uma Etapa válida."),
    nome: z.string().trim().min(3, "Mínimo de 3 caracteres.").max(160, "Máximo de 160 caracteres."),
    descricao: z.string().trim().max(2000, "Máximo de 2.000 caracteres.").optional(),
    inicioPlanejado: data,
    terminoPlanejado: data,
    peso: esquemaDadosEtapa.shape.peso,
    prioridade: z.enum(PRIORIDADES),
    responsavelId: z.uuid("Selecione um responsável vinculado à Obra."),
  })
  .superRefine((dados, contexto) => {
    if (dados.terminoPlanejado < dados.inicioPlanejado)
      contexto.addIssue({
        code: "custom",
        path: ["terminoPlanejado"],
        message: "O término não pode ser anterior ao início.",
      });
    else if (
      dataISOValida(dados.inicioPlanejado) &&
      dataISOValida(dados.terminoPlanejado) &&
      contarDiasUteis(dados.inicioPlanejado, dados.terminoPlanejado) < 1
    )
      contexto.addIssue({
        code: "custom",
        path: ["terminoPlanejado"],
        message: "A Atividade deve durar pelo menos um dia útil.",
      });
  });
export type DadosAtividade = z.infer<typeof esquemaDadosAtividade>;
export const esquemaAtividade = esquemaDadosAtividade.safeExtend({
  versao: z.number().int().positive().optional(),
  id: z.uuid(),
  codigo: z.string(),
  progresso: z.number().min(0).max(100),
  cancelada: z.boolean(),
  inicioReal: data.optional(),
  terminoReal: data.optional(),
  motivoCancelamento: z.string().optional(),
});
export const esquemaResponsavel = z.object({ id: z.uuid(), papeis: z.array(z.string()) });
export const esquemaResultadoAtividades = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("Cadastrada"), atividade: esquemaAtividade }),
  z.object({ tipo: z.literal("Listadas"), atividades: z.array(esquemaAtividade) }),
  z.object({ tipo: z.literal("ResponsaveisListados"), responsaveis: z.array(esquemaResponsavel) }),
  z.object({ tipo: z.literal("CamposInvalidos"), erros: z.record(z.string(), z.string()) }),
  z.object({
    tipo: z.enum([
      "NaoAutenticado",
      "AcessoNegado",
      "ObraEncerrada",
      "FalhaAoGravar",
      "FalhaAoConsultar",
    ]),
  }),
]);
// Os resultados do control são explícitos para narrowing exaustivo.
export type FalhaAtividade =
  | {
      tipo:
        "NaoAutenticado" | "AcessoNegado" | "ObraEncerrada" | "FalhaAoGravar" | "FalhaAoConsultar";
    }
  | { tipo: "CamposInvalidos"; erros: Record<string, string> };
