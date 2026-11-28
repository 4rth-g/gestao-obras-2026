import { z } from "zod";
import { cnpjValido, cpfValido, somenteDigitos } from "./documento.ts";

export const TIPOS_PESSOA = ["FISICA", "JURIDICA"] as const;
export type TipoPessoa = (typeof TIPOS_PESSOA)[number];

const telefoneOpcional = z
  .string()
  .trim()
  .max(30, "Máximo de 30 caracteres")
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined));

const emailOpcional = z
  .string()
  .trim()
  .max(254, "Máximo de 254 caracteres")
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined))
  .refine((v) => v === undefined || z.email().safeParse(v).success, {
    message: "E-mail inválido",
  });

export const esquemaCadastroFornecedor = z
  .object({
    nome: z.string().trim().min(3, "Mínimo de 3 caracteres").max(150, "Máximo de 150 caracteres"),
    tipoPessoa: z.enum(TIPOS_PESSOA, {
      message: "Selecione Pessoa Física ou Jurídica",
    }),
    documento: z.string().trim().transform(somenteDigitos),
    telefone: telefoneOpcional,
    email: emailOpcional,
  })
  .superRefine((dados, ctx) => {
    const valido =
      dados.tipoPessoa === "FISICA" ? cpfValido(dados.documento) : cnpjValido(dados.documento);

    if (!valido) {
      ctx.addIssue({
        code: "custom",
        path: ["documento"],
        message: dados.tipoPessoa === "FISICA" ? "CPF inválido" : "CNPJ inválido",
      });
    }
  });

export const esquemaAlteracaoFornecedor = z.object({
  nome: z.string().trim().min(3, "Mínimo de 3 caracteres").max(150, "Máximo de 150 caracteres"),
  telefone: telefoneOpcional,
  email: emailOpcional,
  ativo: z.boolean(),
});

export type DadosCadastroFornecedor = z.infer<typeof esquemaCadastroFornecedor>;
export type DadosAlteracaoFornecedor = z.infer<typeof esquemaAlteracaoFornecedor>;

export type Fornecedor = {
  readonly id: string;
  readonly nome: string;
  readonly tipoPessoa: TipoPessoa;
  readonly documento: string;
  readonly telefone?: string;
  readonly email?: string;
  readonly ativo: boolean;
  readonly criadoEm: string;
};
