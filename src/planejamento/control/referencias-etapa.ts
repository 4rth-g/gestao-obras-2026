export type ReferenciaEtapa = Readonly<{
  obra: string;
  etapaId: string;
  origem: "Marco" | "LinhaBase" | "Externa";
  chave: string;
}>;
export interface RegistroReferenciasEtapa {
  registrar(referencia: ReferenciaEtapa): Promise<void>;
}
export const REGISTRO_REFERENCIAS_ETAPA = Symbol("RegistroReferenciasEtapa");
