import { z } from "zod";
import type { SituacaoObra } from "./situacao-obra.ts";

// Tabela C.3 da ERS em código (versão reduzida para o exemplo inicial).
// O tipo sai do schema: uma fonte só para tela, servidor e testes.

export const TIPOS_OBRA = [
  "residencial",
  "comercial",
  "industrial",
  "infraestrutura",
  "reforma",
] as const;
export type TipoObra = (typeof TIPOS_OBRA)[number];

export const UFS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;

export const esquemaObra = z
  .object({
    nome: z
      .string("Obrigatório")
      .trim()
      .min(3, "Mínimo de 3 caracteres")
      .max(120, "Máximo de 120 caracteres"),
    tipo: z.enum(TIPOS_OBRA, "Escolha um tipo"),
    cidade: z.string("Obrigatório").trim().min(1, "Obrigatório"),
    uf: z.enum(UFS, "Escolha a UF"),
    inicioPrevisto: z.iso.date("Data inválida"),
    terminoPrevisto: z.iso.date("Data inválida"),
    descricao: z.string().max(2000, "Máximo de 2.000 caracteres").optional(),
  })
  .refine((dados) => dados.terminoPrevisto >= dados.inicioPrevisto, {
    message: "O término deve ser igual ou posterior ao início",
    path: ["terminoPrevisto"],
  });

export type DadosObra = z.infer<typeof esquemaObra>;

export type ResumoObra = DadosObra & {
  readonly codigo: string;
  readonly situacao: SituacaoObra;
  readonly gestorId: string | null;
};
