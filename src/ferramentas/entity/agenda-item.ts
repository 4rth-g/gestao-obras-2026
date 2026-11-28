import { z } from "zod";
const data = z.iso.date().refine((s) => s >= "0001-01-01" && s <= "9999-12-31");
const campos = {
  chaveComando: z.uuid(),
  itemId: z.uuid(),
  atividadeId: z.uuid(),
  inicio: data,
  fim: data,
};
export const esquemaReservaItem = z
  .object(campos)
  .strict()
  .refine((d) => d.inicio <= d.fim, "Intervalo inválido");
export const esquemaAlocacaoItem = z
  .object({ ...campos, operadorId: z.uuid().nullable().optional().default(null) })
  .strict()
  .refine((d) => d.inicio <= d.fim, "Intervalo inválido");
export type DadosAgendaItem = z.infer<typeof esquemaAlocacaoItem>;
export type OperacaoAgendaItem = {
  naturezaBloqueio?: string | null;
  encerradoEm?: string | null;
  diasCobrados?: number | null;
  id: string;
  codigo: string;
  itemId: string;
  obraCodigo: string | null;
  atividadeId: string | null;
  tipo: "Reserva" | "Alocação" | "Bloqueio";
  situacao: string;
  inicio: string;
  fim: string;
  operadorId: string | null;
  diariaCentavos: number | null;
  origemItem: string;
  chaveComando: string;
  impressao: string;
  autorId: string;
  versao: number;
  motivo: string | null;
  retiradaEm: string | null;
  devolvidaEm: string | null;
};
export type ItemParaAgenda = {
  id: string;
  codigo: string;
  descricao: string;
  categoria: string;
  tipo: "ferramenta" | "equipamento";
  origem: "proprio" | "locado";
  ativo: boolean;
  diariaCentavos: number | null;
  qualificacoes: string[];
};
export function sobrepoeAgenda(
  a: { inicio: string; fim: string },
  b: { inicio: string; fim: string },
) {
  return a.inicio <= b.fim && b.inicio <= a.fim;
}
export const SITUACOES_ITEM = [
  "Disponível",
  "Reservado",
  "Alocado",
  "Retirado",
  "Em manutenção",
  "Bloqueado",
  "Inativo",
] as const;
export type SituacaoItem = (typeof SITUACOES_ITEM)[number];
export function situacaoAtualItem(
  agenda: readonly Pick<
    OperacaoAgendaItem,
    | "situacao"
    | "tipo"
    | "inicio"
    | "fim"
    | "naturezaBloqueio"
    | "motivo"
    | "retiradaEm"
    | "devolvidaEm"
  >[],
  hoje: string,
): SituacaoItem {
  const atuais = agenda.filter((a) => a.situacao === "Ativa" && a.inicio <= hoje && a.fim >= hoje);
  if (
    atuais.some((a) => a.tipo === "Bloqueio" && (a.naturezaBloqueio ?? a.motivo) === "Manutenção")
  )
    return "Em manutenção";
  if (atuais.some((a) => a.tipo === "Bloqueio")) return "Bloqueado";
  if (agenda.some((a) => a.tipo === "Alocação" && a.retiradaEm && !a.devolvidaEm))
    return "Retirado";
  if (atuais.some((a) => a.tipo === "Alocação")) return "Alocado";
  if (atuais.some((a) => a.tipo === "Reserva")) return "Reservado";
  return "Disponível";
}
