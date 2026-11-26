import { z } from "zod";

export const TIPOS_MOVIMENTACAO = ["Entrada", "Saida", "Transferencia", "Ajuste"] as const;
export type TipoMovimentacao = (typeof TIPOS_MOVIMENTACAO)[number];

const QUANTIDADE_MINIMA = 0.0001;
const QUANTIDADE_MAXIMA = 900_000_000_000;

export function normalizarQuantidade(valor: number): number {
  return Math.round(valor * 10_000) / 10_000;
}

export const esquemaQuantidade = z
  .number({ message: "Informe uma quantidade numérica." })
  .finite("Informe uma quantidade válida.")
  .min(QUANTIDADE_MINIMA, "A quantidade deve ser de no mínimo 0,0001.")
  .max(QUANTIDADE_MAXIMA, "A quantidade excede o limite permitido.")
  .refine(
    (valor) => Math.abs(Math.round(valor * 10_000) - valor * 10_000) < 1e-7,
    "A quantidade deve ter no máximo 4 casas decimais.",
  );

export const esquemaRegistrarEntrada = z.object({
  obraCodigo: z.string().trim().min(1, "Selecione uma obra.").max(20),
  depositoId: z.string().uuid("Selecione um depósito válido."),
  materialId: z.string().uuid("Selecione um material válido."),
  quantidade: esquemaQuantidade,
  observacao: z.string().trim().max(500).optional(),
});

export type DadosEntradaMaterial = z.infer<typeof esquemaRegistrarEntrada>;

export const esquemaRegistrarSaida = z.object({
  obraCodigo: z.string().trim().min(1, "Selecione uma obra.").max(20),
  depositoId: z.string().uuid("Selecione um depósito válido."),
  materialId: z.string().uuid("Selecione um material válido."),
  atividadeId: z.string().uuid("Selecione uma atividade vinculada à saída."),
  reservaId: z.union([z.string().uuid("Reserva inválida."), z.literal("")]).optional(),
  quantidade: esquemaQuantidade,
  observacao: z.string().trim().max(500).optional(),
});

export type DadosSaidaMaterial = z.infer<typeof esquemaRegistrarSaida>;

export const esquemaRegistrarTransferencia = z
  .object({
    obraCodigo: z.string().trim().min(1, "Selecione uma obra.").max(20),
    depositoOrigemId: z.string().uuid("Selecione o depósito de origem."),
    depositoDestinoId: z.string().uuid("Selecione o depósito de destino."),
    materialId: z.string().uuid("Selecione um material válido."),
    quantidade: esquemaQuantidade,
    observacao: z.string().trim().max(500).optional(),
  })
  .refine((dados) => dados.depositoOrigemId !== dados.depositoDestinoId, {
    message: "O depósito de destino deve ser diferente do depósito de origem.",
    path: ["depositoDestinoId"],
  });

export type DadosTransferenciaMaterial = z.infer<typeof esquemaRegistrarTransferencia>;

export const esquemaConfirmarTransferencia = z.object({
  movimentacaoId: z.string().uuid("Identificador da transferência inválido."),
});

export type DadosConfirmarTransferencia = z.infer<typeof esquemaConfirmarTransferencia>;

/** Regra pura (RF-MAT-03): Saldo Disponível = Saldo Físico - Reservas Ativas. */
export function calcularSaldoDisponivel(
  saldoFisico: number,
  quantidadeReservadaAtiva: number,
): number {
  return normalizarQuantidade(saldoFisico - quantidadeReservadaAtiva);
}

/** Regra pura (RF-MAT-06 / RF-MAT-09): saldo remanescente de uma reserva. */
export function calcularSaldoReserva(
  quantidadeReservada: number,
  quantidadeAtendida: number,
): number {
  return normalizarQuantidade(quantidadeReservada - quantidadeAtendida);
}
