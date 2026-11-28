import { z } from "zod";

export function cpfValido(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  for (const tamanho of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(cpf[i]) * (tamanho + 1 - i);
    const digito = ((soma * 10) % 11) % 10;
    if (digito !== Number(cpf[tamanho])) return false;
  }
  return true;
}
const nome = z.string().trim().min(3).max(150);
const qualificacao = z.strictObject({
  tipo: z.string().trim().min(1).max(100),
  validade: z.iso.date().nullable(),
});
export const esquemaPessoa = z.strictObject({
  nome,
  cpf: z
    .string()
    .transform((s) => s.replace(/[.\-\s]/g, ""))
    .refine(cpfValido, "CPF inválido"),
  funcaoId: z.uuid(),
  // Transporte monetário em centavos inteiros, limitado à precisão exata do JS.
  diariaCentavos: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  ativo: z.boolean(),
  qualificacoes: z
    .array(qualificacao)
    .max(100)
    .refine(
      (itens) =>
        new Set(
          itens.map((q) =>
            q.tipo
              .normalize("NFD")
              .replace(/\p{Diacritic}/gu, "")
              .toLocaleLowerCase("pt-BR"),
          ),
        ).size === itens.length,
      "Qualificações repetidas",
    ),
});
export const esquemaEquipe = z
  .strictObject({
    nome: nome.max(100),
    liderId: z.uuid(),
    membros: z.array(z.uuid()).min(1).max(1000),
    ativo: z.boolean(),
  })
  .refine(
    (e) => new Set(e.membros).size === e.membros.length && e.membros.includes(e.liderId),
    "O líder deve pertencer à Equipe, sem membros repetidos",
  );
export const esquemaFuncao = z.strictObject({ nome: nome.max(100), ativo: z.boolean() });
export const esquemaVersao = z.number().int().min(1).max(2147483646);
export type DadosPessoa = z.infer<typeof esquemaPessoa>;
export type DadosEquipe = z.infer<typeof esquemaEquipe>;
export type Funcao = z.infer<typeof esquemaFuncao> & { id: string; versao: number };
export type Pessoa = DadosPessoa & { id: string; versao: number };
export type Equipe = DadosEquipe & {
  id: string;
  versao: number;
  historico: readonly { pessoaId: string; inicio: string; fim: string | null }[];
};
export type Catalogo = { pessoas: Pessoa[]; equipes: Equipe[]; funcoes: Funcao[] };
export type ComandoCadastro =
  | { tipo: "pessoa"; id?: string; versao?: number; dados: unknown }
  | { tipo: "equipe"; id?: string; versao?: number; dados: unknown }
  | { tipo: "funcao"; id?: string; versao?: number; dados: unknown };
