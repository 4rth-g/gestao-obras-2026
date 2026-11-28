import { z } from "zod";
import { SITUACOES_ITEM, type SituacaoItem } from "./agenda-item.ts";
export { SITUACOES_ITEM } from "./agenda-item.ts";

// UC-FER-01 / T-FER-1:
// Filtros da listagem de maquinário.
export const esquemaFiltrosListagemItens = z.object({
  tipo: z.enum(["ferramenta", "equipamento"]).optional(),
  categoria: z.string().trim().min(1).optional(),
  situacao: z.enum(SITUACOES_ITEM).optional(),
});

export type FiltrosListagemItens = z.infer<typeof esquemaFiltrosListagemItens>;

// UC-FER-01 / T-FER-1:
// Dados apresentados na lista de itens.
export type ItemResumoMaquinario = {
  id: string;
  codigo: string;
  descricao: string;
  categoria: string;
  tipo: "ferramenta" | "equipamento";
  origem: "proprio" | "locado";
  identificacao: string | null;
  diariaCentavos: number | null;
  ativo: boolean;
  situacao: SituacaoItem;
};
