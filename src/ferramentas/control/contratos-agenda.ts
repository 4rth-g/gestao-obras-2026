import type { DadosBloqueioItem, MovimentoItem } from "../entity/movimento-item.ts";
import type { DadosAgendaItem, ItemParaAgenda, OperacaoAgendaItem } from "../entity/agenda-item.ts";
export {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
  type ContextoObraPlanejamento,
} from "../../obras/api.ts";
export {
  CONSULTA_PLANEJAMENTO,
  REGISTRO_REFERENCIAS_ETAPA,
  type ConsultaPlanejamento,
  type RegistroReferenciasEtapa,
} from "../../planejamento/api.ts";
export {
  CONSULTA_DISPONIBILIDADE_PESSOAS,
  CONSULTA_OPERADORES_PESSOAS,
  type ConsultaDisponibilidadePessoas,
  type ConsultaOperadoresPessoas,
} from "../../pessoas/api.ts";
export const REPOSITORIO_AGENDA_ITENS = Symbol("RepositorioAgendaItens");
export interface RepositorioAgendaItens {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  hoje(): string;
  imprimir(d: unknown): string;
  item(id: string): Promise<ItemParaAgenda | undefined>;
  itens(): Promise<ItemParaAgenda[]>;
  agenda(itemId: string): Promise<OperacaoAgendaItem[]>;
  agendaTodos(): Promise<OperacaoAgendaItem[]>;
  historico(
    itemId: string,
  ): Promise<
    { id: string; operacao: string; autorId: string; instante: string; agendaId: string }[]
  >;
  buscar(obra: string, id: string): Promise<OperacaoAgendaItem | undefined>;
  comandoMovimento(
    chave: string,
  ): Promise<{ agendaId: string; autorId: string; impressao: string } | undefined>;
  movimentar(
    a: OperacaoAgendaItem,
    operacao: MovimentoItem,
    autor: string,
    chave: string,
    impressao: string,
    dias: number | null,
  ): Promise<OperacaoAgendaItem>;
  bloquear(
    autor: string,
    d: DadosBloqueioItem,
    item: ItemParaAgenda,
    impressao: string,
  ): Promise<OperacaoAgendaItem>;
  comando(chave: string): Promise<OperacaoAgendaItem | undefined>;
  substituir(reservaId: string, autor: string): Promise<void>;
  inserir(
    tipo: "Reserva" | "Alocação",
    obra: string,
    autor: string,
    d: DadosAgendaItem,
    item: ItemParaAgenda,
    impressao: string,
    reservaId: string | null,
  ): Promise<OperacaoAgendaItem>;
}

export { REGISTRO_CUSTOS, type RegistroCustos } from "../../orcamento/api.ts";
