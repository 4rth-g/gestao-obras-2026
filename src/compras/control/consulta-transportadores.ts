export const CONSULTA_TRANSPORTADORES = Symbol("ConsultaTransportadores");
export interface ConsultaTransportadores {
  ativo(id: string): Promise<boolean>;
  listar(): Promise<{ id: string; nome: string }[]>;
}
