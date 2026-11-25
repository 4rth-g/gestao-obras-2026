import { z } from "zod";
import type { Centavos } from "../../compartilhado/dinheiro.ts";

export const CATEGORIAS_CUSTO = [
  "Mão de Obra",
  "Materiais",
  "Equipamentos",
  "Serviços",
  "Outros",
] as const;
export type CategoriaCusto = (typeof CATEGORIAS_CUSTO)[number];

export const SITUACOES_ORCAMENTO = ["Em Análise", "Aprovado", "Histórico"] as const;
export type SituacaoOrcamento = (typeof SITUACOES_ORCAMENTO)[number];

export const esquemaPrevisao = z
  .object({
    categoria: z.enum(CATEGORIAS_CUSTO, "Escolha uma categoria"),
    etapaId: z.string().trim().min(1, "Etapa inválida").nullable().optional(),
    atividadeId: z.string().trim().min(1, "Atividade inválida").nullable().optional(),
    valorCentavos: z
      .number("Obrigatório")
      .int("O valor previsto deve ser informado em centavos inteiros")
      .min(0, "O valor previsto não pode ser negativo"),
  })
  .refine((item) => !(item.atividadeId && !item.etapaId), {
    message: "Previsão por atividade exige a etapa correspondente",
    path: ["etapaId"],
  });

export type DadosPrevisao = z.infer<typeof esquemaPrevisao>;

function encontrarIndiceDuplicado(previsoes: readonly DadosPrevisao[]): number | null {
  const chaves = new Set<string>();
  for (let i = 0; i < previsoes.length; i += 1) {
    const item = previsoes[i];
    if (!item) continue;
    const chave = `${item.categoria}|${item.etapaId ?? ""}|${item.atividadeId ?? ""}`;
    if (chaves.has(chave)) return i;
    chaves.add(chave);
  }
  return null;
}

export const esquemaCriarOrcamento = z
  .object({
    obraCodigo: z.string("Obrigatório").trim().min(1, "Obrigatório").max(20, "Código inválido"),
    justificativa: z.string().trim().max(1000, "Máximo de 1.000 caracteres").optional(),
    previsoes: z.array(esquemaPrevisao).min(1, "Informe ao menos uma previsão"),
  })
  .superRefine((dados, ctx) => {
    const duplicado = encontrarIndiceDuplicado(dados.previsoes);
    if (duplicado !== null) {
      ctx.addIssue({
        code: "custom",
        message: "Previsão duplicada para a mesma categoria e nível da EAP",
        path: ["previsoes", duplicado],
      });
    }
  });

export type DadosCriarOrcamento = z.infer<typeof esquemaCriarOrcamento>;

export const esquemaRevisarOrcamento = z
  .object({
    justificativa: z
      .string("Obrigatório")
      .trim()
      .min(5, "A justificativa da revisão deve ter ao menos 5 caracteres")
      .max(1000, "Máximo de 1.000 caracteres"),
    previsoes: z.array(esquemaPrevisao).min(1, "Informe ao menos uma previsão"),
  })
  .superRefine((dados, ctx) => {
    const duplicado = encontrarIndiceDuplicado(dados.previsoes);
    if (duplicado !== null) {
      ctx.addIssue({
        code: "custom",
        message: "Previsão duplicada para a mesma categoria e nível da EAP",
        path: ["previsoes", duplicado],
      });
    }
  });

export type DadosRevisarOrcamento = z.infer<typeof esquemaRevisarOrcamento>;

export type Previsao = {
  readonly id: string;
  readonly categoria: CategoriaCusto;
  readonly etapaId: string | null;
  readonly atividadeId: string | null;
  readonly valorCentavos: Centavos;
};

export type VersaoOrcamento = {
  readonly id: string;
  readonly numero: number;
  readonly codigoVersao: string;
  readonly situacao: SituacaoOrcamento;
  readonly vigente: boolean;
  readonly justificativa: string | null;
  readonly autorId: string;
  readonly criadaEm: string;
  readonly previsoes: readonly Previsao[];
  readonly totalCentavos: Centavos;
};

export type Orcamento = {
  readonly id: string;
  readonly obraCodigo: string;
  readonly codigoBase: string;
  readonly versoes: readonly VersaoOrcamento[];
};

export function formatarCodigoBase(ano: number, sequencia: number): string {
  return `ORC-${ano}-${String(sequencia).padStart(3, "0")}`;
}

export function formatarCodigoVersao(codigoBase: string, numero: number): string {
  return `${codigoBase}-v${numero}`;
}
