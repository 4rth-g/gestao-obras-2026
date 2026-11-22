import { z } from "zod";
import { dataISOValida } from "./calendario.ts";

const dataCivil = z.iso.date("Informe uma data válida.").refine(dataISOValida, "Data inválida.");

/** Campos da tabela 58. Código, id e autoria nunca são aceitos do formulário. */
export const esquemaDadosEtapa = z
  .strictObject({
    nome: z
      .string("Obrigatório")
      .trim()
      .min(3, "Mínimo de 3 caracteres.")
      .max(120, "Máximo de 120 caracteres."),
    descricao: z.string().trim().optional(),
    ordem: z
      .number("Informe a ordem.")
      .int("A ordem deve ser inteira.")
      .min(1, "A ordem deve ser positiva.")
      .max(2_147_483_647, "Ordem fora do limite suportado."),
    peso: z
      .number("Informe o peso.")
      .positive("O peso deve ser maior que zero.")
      .max(99_999_999.9999, "Peso fora do limite suportado.")
      .refine(
        (peso) => Math.abs(peso * 10_000 - Math.round(peso * 10_000)) < 0.0001,
        "O peso admite até quatro casas decimais.",
      ),
    inicioPlanejado: dataCivil,
    terminoPlanejado: dataCivil,
  })
  .refine((dados) => dados.terminoPlanejado >= dados.inicioPlanejado, {
    path: ["terminoPlanejado"],
    message: "O término deve ser igual ou posterior ao início.",
  });

export type DadosEtapa = z.infer<typeof esquemaDadosEtapa>;

export function normalizarNomeEtapa(nome: string): string {
  return nome
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

export const esquemaEtapa = z.object({
  versao: z.number().int().positive().optional(),
  id: z.uuid(),
  codigo: z.string(),
  nome: z.string(),
  descricao: z.string().optional(),
  ordem: z.number(),
  peso: z.number(),
  inicioPlanejado: dataCivil,
  terminoPlanejado: dataCivil,
});

const errosComuns = [
  z.object({ tipo: z.literal("NaoAutenticado") }),
  z.object({ tipo: z.literal("AcessoNegado") }),
  z.object({ tipo: z.literal("ObraNaoEncontrada") }),
  z.object({ tipo: z.literal("FalhaAoConsultar") }),
] as const;

export const esquemaResultadoCadastroEtapa = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("Cadastrada"), etapa: esquemaEtapa }),
  z.object({ tipo: z.literal("CamposInvalidos"), erros: z.record(z.string(), z.string()) }),
  z.object({ tipo: z.literal("NomeEmUso") }),
  z.object({ tipo: z.literal("ObraEncerrada") }),
  z.object({ tipo: z.literal("FalhaAoGravar") }),
  ...errosComuns,
]);
export type ResultadoCadastroEtapa = z.infer<typeof esquemaResultadoCadastroEtapa>;

export const esquemaObraParaPlanejamento = z.object({
  codigo: z.string(),
  nome: z.string(),
  inicioPrevisto: dataCivil,
  terminoPrevisto: dataCivil,
  situacao: z.enum(["Em planejamento", "Em execução", "Paralisada", "Concluída", "Cancelada"]),
  podeCadastrar: z.boolean(),
});
export type ObraParaPlanejamento = z.infer<typeof esquemaObraParaPlanejamento>;

export const esquemaResultadoListaEtapas = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("Listadas"),
    obra: esquemaObraParaPlanejamento,
    etapas: z.array(esquemaEtapa),
  }),
  ...errosComuns,
]);
export type ResultadoListaEtapas = z.infer<typeof esquemaResultadoListaEtapas>;

export const esquemaResultadoListaObras = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("Listadas"), obras: z.array(esquemaObraParaPlanejamento) }),
  ...errosComuns,
]);
export type ResultadoListaObras = z.infer<typeof esquemaResultadoListaObras>;
