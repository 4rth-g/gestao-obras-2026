import type { PlanoExecucao, LinhaBase, ProblemaPlano } from "./tipos.ts";
import type { DiferencaLinhaBase } from "./linha-base.ts";
import { z } from "zod";
import { PRIORIDADES, TIPOS_DEPENDENCIA, NATUREZAS_MARCO } from "./tipos.ts";
// A prévia precisa transportar itens inválidos para mostrar os erros de domínio.
// O contrato valida a estrutura; as regras de aprovação ficam em validarPlano.
const comum = {
  id: z.uuid(),
  versao: z.number().int().positive().optional(),
  nome: z.string(),
  descricao: z.string().optional(),
};
const datas = { inicioPlanejado: z.string(), terminoPlanejado: z.string() };
export const esquemaPlanoCopiado = z.object({
  codigoObra: z.string(),
  etapas: z.array(
    z.object({ ...comum, ...datas, codigo: z.string(), ordem: z.number(), peso: z.number() }),
  ),
  atividades: z.array(
    z.object({
      ...comum,
      ...datas,
      codigo: z.string(),
      etapaId: z.uuid(),
      peso: z.number(),
      prioridade: z.enum(PRIORIDADES),
      responsavelId: z.uuid(),
      progresso: z.number(),
      cancelada: z.boolean(),
      motivoCancelamento: z.string().optional(),
      inicioReal: z.string().optional(),
      terminoReal: z.string().optional(),
    }),
  ),
  dependencias: z.array(
    z.object({
      id: z.uuid(),
      versao: z.number().int().positive().optional(),
      predecessoraId: z.uuid(),
      sucessoraId: z.uuid(),
      tipo: z.enum(TIPOS_DEPENDENCIA),
      defasagem: z.number(),
    }),
  ),
  marcos: z.array(
    z.object({
      ...comum,
      data: z.string(),
      natureza: z.enum(NATUREZAS_MARCO),
      etapaId: z.uuid().optional(),
      atividadeId: z.uuid().optional(),
      cancelado: z.boolean(),
    }),
  ),
});
export const esquemaLinhaBase = z.object({
  id: z.uuid(),
  numero: z.number().int().positive(),
  nome: z.string(),
  autorId: z.uuid(),
  instante: z.iso.datetime({ offset: true }),
  plano: esquemaPlanoCopiado,
});
export const esquemaAprovarLinhaBase = z.strictObject({
  nome: z.string().trim().min(3, "Mínimo de 3 caracteres.").max(80, "Máximo de 80 caracteres."),
  revisao: z.string().regex(/^[a-f0-9]{64}$/, "Valide o plano novamente."),
});
export const esquemaProblemaPlano = z.object({
  codigo: z.string(),
  entidade: z.enum(["Plano", "Etapa", "Atividade", "Dependência", "Marco"]),
  itemId: z.string().optional(),
  campo: z.string().optional(),
  mensagem: z.string(),
});
export const esquemaDiferenca = z.object({
  entidade: z.enum(["Etapa", "Atividade", "Dependência", "Marco"]),
  itemId: z.string(),
  alteracao: z.enum(["Adicionado", "Removido", "Alterado"]),
  campos: z.array(z.string()),
});
export const esquemaResultadoLinhasBase = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("Previa"),
    revisao: z.string(),
    problemas: z.array(esquemaProblemaPlano),
    plano: esquemaPlanoCopiado,
  }),
  z.object({ tipo: z.literal("Aprovada"), linhaBase: esquemaLinhaBase }),
  z.object({
    tipo: z.literal("LinhasListadas"),
    linhas: z.array(esquemaLinhaBase.omit({ plano: true })),
  }),
  z.object({
    tipo: z.literal("Comparacao"),
    linhaBase: esquemaLinhaBase,
    vigente: esquemaPlanoCopiado,
    diferencas: z.array(esquemaDiferenca),
  }),
  z.object({ tipo: z.literal("PlanoInvalido"), problemas: z.array(esquemaProblemaPlano) }),
  z.object({ tipo: z.literal("CamposInvalidos"), erros: z.record(z.string(), z.string()) }),
  z.object({
    tipo: z.enum([
      "NaoAutenticado",
      "AcessoNegado",
      "ObraEncerrada",
      "NaoEncontrada",
      "Conflito",
      "FalhaAoGravar",
      "FalhaAoConsultar",
    ]),
  }),
]);
export type ResultadoLinhasBase =
  | {
      tipo: "Previa";
      revisao: string;
      problemas: readonly ProblemaPlano[];
      plano: PlanoExecucao;
    }
  | { tipo: "Aprovada"; linhaBase: LinhaBase }
  | { tipo: "LinhasListadas"; linhas: readonly Omit<LinhaBase, "plano">[] }
  | {
      tipo: "Comparacao";
      linhaBase: LinhaBase;
      vigente: PlanoExecucao;
      diferencas: readonly DiferencaLinhaBase[];
    }
  | { tipo: "PlanoInvalido"; problemas: readonly ProblemaPlano[] }
  | { tipo: "CamposInvalidos"; erros: Record<string, string> }
  | {
      tipo:
        | "NaoAutenticado"
        | "AcessoNegado"
        | "ObraEncerrada"
        | "NaoEncontrada"
        | "Conflito"
        | "FalhaAoGravar"
        | "FalhaAoConsultar";
    };
