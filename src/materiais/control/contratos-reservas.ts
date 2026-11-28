import type {
  DadosReservaMaterial,
  ReservaMaterial,
  HistoricoReservaMaterial,
} from "../entity/reserva-material.ts";
export { CONSULTA_OBRAS_PLANEJAMENTO, type ConsultaObrasPlanejamento } from "../../obras/api.ts";
export {
  CONSULTA_PLANEJAMENTO,
  REGISTRO_REFERENCIAS_ETAPA,
  type ConsultaPlanejamento,
  type RegistroReferenciasEtapa,
} from "../../planejamento/api.ts";
export const REPOSITORIO_RESERVAS_MATERIAL = Symbol("RepositorioReservasMaterial");
export interface RepositorioReservasMaterial {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  hoje(): string;
  imprimir(d: unknown): string;
  expirar(obra: string): Promise<void>;
  comando(chave: string): Promise<ReservaMaterial | undefined>;
  buscar(obra: string, id: string): Promise<ReservaMaterial | undefined>;
  listar(obra: string): Promise<ReservaMaterial[]>;
  historico(obra: string): Promise<HistoricoReservaMaterial[]>;
  materialDeposito(obra: string, deposito: string, material: string): Promise<boolean>;
  disponivel(deposito: string, material: string): Promise<string>;
  inserir(
    obra: string,
    autor: string,
    d: DadosReservaMaterial,
    impressao: string,
  ): Promise<ReservaMaterial>;
  cancelar(r: ReservaMaterial, autor: string): Promise<ReservaMaterial>;
}
