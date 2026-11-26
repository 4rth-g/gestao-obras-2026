import { z } from "zod";
import { centavos, somar, type Centavos } from "../../compartilhado/dinheiro.ts";
import { CATEGORIAS_CUSTO, type CategoriaCusto } from "./esquema-orcamento.ts";

export const SITUACOES_CUSTO = ["Comprometido", "Realizado"] as const;
export type SituacaoCusto = (typeof SITUACOES_CUSTO)[number];

export const ORIGENS_CUSTO = ["COM", "MAT", "PES", "FER", "CTL", "ORC"] as const;
export type OrigemCusto = (typeof ORIGENS_CUSTO)[number];

const ORIGEM_POR_TIPO_REALIZADO = {
  RecebimentoRegistrado: "COM",
  MedicaoAprovada: "CTL",
  AlocacaoPessoaConcluida: "PES",
  AlocacaoMaquinarioConcluida: "FER",
} as const;

const esquemaDataIso = z
  .string("Obrigatório")
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD)");

export const esquemaEstornarCusto = z.object({
  valorCentavos: z
    .number("Obrigatório")
    .int("O valor do estorno deve ser informado em centavos inteiros")
    .min(1, "O valor do estorno deve ser maior que zero"),
  justificativa: z
    .string("Obrigatório")
    .trim()
    .min(1, "Informe a justificativa do estorno")
    .max(1000, "Máximo de 1.000 caracteres"),
});

export type DadosEstornarCusto = z.infer<typeof esquemaEstornarCusto>;

export const esquemaEventoPedidoAprovado = z.object({
  tipo: z.literal("PedidoAprovado"),
  obraCodigo: z.string().trim().min(1).max(20),
  chaveOrigem: z.string().trim().min(1).max(160),
  categoria: z.enum(CATEGORIAS_CUSTO),
  dataFato: esquemaDataIso,
  valorCentavos: z.number().int().min(0),
  etapaId: z.string().trim().min(1).nullable().optional(),
  atividadeId: z.string().trim().min(1).nullable().optional(),
});

export const esquemaEventoCustoRealizado = z
  .object({
    tipo: z.enum([
      "RecebimentoRegistrado",
      "MedicaoAprovada",
      "AlocacaoPessoaConcluida",
      "AlocacaoMaquinarioConcluida",
    ]),
    origem: z.enum(["COM", "CTL", "PES", "FER"]),
    obraCodigo: z.string().trim().min(1).max(20),
    chaveOrigem: z.string().trim().min(1).max(160),
    categoria: z.enum(CATEGORIAS_CUSTO),
    dataFato: esquemaDataIso,
    valorCentavos: z.number().int().min(0),
    pedidoReferencia: z.string().trim().min(1).max(160).nullable().optional(),
    etapaId: z.string().trim().min(1).nullable().optional(),
    atividadeId: z.string().trim().min(1).nullable().optional(),
  })
  .refine((dados) => ORIGEM_POR_TIPO_REALIZADO[dados.tipo] === dados.origem, {
    message: "Origem incompatível com o tipo de evento realizado",
    path: ["origem"],
  });

export const esquemaEventoSaidaMaterial = z.object({
  tipo: z.literal("SaidaMaterialRegistrada"),
  obraCodigo: z.string().trim().min(1).max(20),
  chaveOrigem: z.string().trim().min(1).max(160),
  custoId: z.string().uuid(),
  etapaId: z.string().trim().min(1).nullable().optional(),
  atividadeId: z.string().trim().min(1),
  valorCentavos: z.number().int().min(1),
});

export const esquemaEventoOcorrenciaImpacto = z.object({
  tipo: z.literal("OcorrenciaImpactoFinanceiro"),
  obraCodigo: z.string().trim().min(1).max(20),
  chaveOrigem: z.string().trim().min(1).max(160),
  estimativaCentavos: z.number().int().min(0),
  mensagem: z.string().trim().min(1).max(2000),
  etapaId: z.string().trim().min(1).nullable().optional(),
  atividadeId: z.string().trim().min(1).nullable().optional(),
});

export const esquemaEventoFinanceiro = z.discriminatedUnion("tipo", [
  esquemaEventoPedidoAprovado,
  esquemaEventoCustoRealizado,
  esquemaEventoSaidaMaterial,
  esquemaEventoOcorrenciaImpacto,
]);

export type EventoFinanceiro = z.infer<typeof esquemaEventoFinanceiro>;

export type Custo = Readonly<{
  id: string;
  codigo: string;
  obraCodigo: string;
  categoria: CategoriaCusto;
  etapaId: string | null;
  atividadeId: string | null;
  dataFato: string;
  origem: OrigemCusto;
  chave: string;
  situacao: SituacaoCusto;
  valorCentavos: Centavos;
  pedidoReferencia: string | null;
  estornadoId: string | null;
  justificativa: string | null;
  autorId: string;
  criadoEm: string;
}>;

export type ItemLivroRazao = Custo &
  Readonly<{
    saldoNaoEstornadoCentavos: Centavos;
  }>;

export type Apropriacao = Readonly<{
  id: string;
  obraCodigo: string;
  custoId: string;
  etapaId: string | null;
  atividadeId: string;
  valorCentavos: Centavos;
  origem: OrigemCusto;
  chave: string;
  reversaoId: string | null;
  criadoEm: string;
}>;

export type AlertaFinanceiro = Readonly<{
  id: string;
  obraCodigo: string;
  etapaId: string | null;
  atividadeId: string | null;
  origem: OrigemCusto;
  chave: string;
  estimativaCentavos: Centavos;
  mensagem: string;
  criadoEm: string;
}>;

export function formatarCodigoCusto(ano: number, sequencia: number): string {
  return `CST-${ano}-${String(sequencia).padStart(6, "0")}`;
}

/** Calcula o saldo ainda estornável de um custo original (0 para registros que já são estornos). */
export function calcularSaldoNaoEstornado(custo: Custo, todosCustos: readonly Custo[]): Centavos {
  if (custo.estornadoId !== null || custo.valorCentavos <= 0) {
    return centavos(0);
  }
  const totalJaEstornado = todosCustos
    .filter((item) => item.estornadoId === custo.id)
    .reduce((acc, item) => acc + Math.abs(item.valorCentavos), 0);
  return centavos(Math.max(0, custo.valorCentavos - totalJaEstornado));
}

export type TotaisCustos = Readonly<{
  comprometidoObra: Centavos;
  realizadoObra: Centavos;
  porCategoriaComprometido: Readonly<Record<CategoriaCusto, Centavos>>;
  porCategoriaRealizado: Readonly<Record<CategoriaCusto, Centavos>>;
  porEtapaComprometido: Readonly<Record<string, Centavos>>;
  porEtapaRealizado: Readonly<Record<string, Centavos>>;
  porAtividadeComprometido: Readonly<Record<string, Centavos>>;
  porAtividadeRealizado: Readonly<Record<string, Centavos>>;
}>;

/** Totaliza custos Comprometidos e Realizados (incluindo estornos negativos) na hierarquia Atividade -> Etapa -> Obra (RF-ORC-02). */
export function totalizarCustos(
  custos: readonly Custo[],
  apropriacoes: readonly Apropriacao[] = [],
): TotaisCustos {
  let comprometidoObra = centavos(0);
  let realizadoObra = centavos(0);

  const porCategoriaComprometido = Object.fromEntries(
    CATEGORIAS_CUSTO.map((c) => [c, centavos(0)]),
  ) as Record<CategoriaCusto, Centavos>;
  const porCategoriaRealizado = Object.fromEntries(
    CATEGORIAS_CUSTO.map((c) => [c, centavos(0)]),
  ) as Record<CategoriaCusto, Centavos>;

  const porEtapaComprometido: Record<string, Centavos> = {};
  const porEtapaRealizado: Record<string, Centavos> = {};
  const porAtividadeComprometido: Record<string, Centavos> = {};
  const porAtividadeRealizado: Record<string, Centavos> = {};

  for (const item of custos) {
    if (item.situacao === "Comprometido") {
      comprometidoObra = somar(comprometidoObra, item.valorCentavos);
      porCategoriaComprometido[item.categoria] = somar(
        porCategoriaComprometido[item.categoria],
        item.valorCentavos,
      );
      if (item.etapaId) {
        porEtapaComprometido[item.etapaId] = somar(
          porEtapaComprometido[item.etapaId] ?? centavos(0),
          item.valorCentavos,
        );
      }
      if (item.atividadeId) {
        porAtividadeComprometido[item.atividadeId] = somar(
          porAtividadeComprometido[item.atividadeId] ?? centavos(0),
          item.valorCentavos,
        );
      }
    } else {
      realizadoObra = somar(realizadoObra, item.valorCentavos);
      porCategoriaRealizado[item.categoria] = somar(
        porCategoriaRealizado[item.categoria],
        item.valorCentavos,
      );
      if (item.etapaId) {
        porEtapaRealizado[item.etapaId] = somar(
          porEtapaRealizado[item.etapaId] ?? centavos(0),
          item.valorCentavos,
        );
      }
      if (item.atividadeId) {
        porAtividadeRealizado[item.atividadeId] = somar(
          porAtividadeRealizado[item.atividadeId] ?? centavos(0),
          item.valorCentavos,
        );
      }
    }
  }

  // Apropriações atribuem o custo realizado à Atividade/Etapa SEM alterar o realizadoObra (RF-ORC-06).
  for (const apr of apropriacoes) {
    porAtividadeRealizado[apr.atividadeId] = somar(
      porAtividadeRealizado[apr.atividadeId] ?? centavos(0),
      apr.valorCentavos,
    );
    if (apr.etapaId) {
      porEtapaRealizado[apr.etapaId] = somar(
        porEtapaRealizado[apr.etapaId] ?? centavos(0),
        apr.valorCentavos,
      );
    }
  }

  return {
    comprometidoObra,
    realizadoObra,
    porCategoriaComprometido,
    porCategoriaRealizado,
    porEtapaComprometido,
    porEtapaRealizado,
    porAtividadeComprometido,
    porAtividadeRealizado,
  };
}
