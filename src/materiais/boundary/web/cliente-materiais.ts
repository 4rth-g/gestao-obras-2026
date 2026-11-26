import { requisitar } from "../../../web/clienteHttp.ts";
import type { ResultadoMovimentacao } from "../../control/movimentar-materiais.ts";
import type {
  ResumoDeposito,
  ResumoMaterial,
  ResumoReserva,
  TransferenciaPendente,
} from "../../control/repositorio-materiais.ts";
import type {
  DadosEntradaMaterial,
  DadosSaidaMaterial,
  DadosTransferenciaMaterial,
} from "../../entity/esquema-movimentacao.ts";

export type ResumoObra = Readonly<{ codigo: string; nome: string }>;
export type ResumoAtividade = Readonly<{ id: string; nome: string }>;

export async function buscarObrasDisponiveis(): Promise<ResumoObra[]> {
  const r = await requisitar("/api/obras");
  if (!r.ok) throw new Error("Falha ao carregar obras.");
  return r.json() as Promise<ResumoObra[]>;
}

export async function buscarCatalogoMateriais(): Promise<ResumoMaterial[]> {
  const r = await requisitar("/api/materiais/catalogo");
  if (!r.ok) throw new Error("Falha ao carregar catálogo.");
  return r.json() as Promise<ResumoMaterial[]>;
}

export async function buscarDepositosObra(obraCodigo: string): Promise<ResumoDeposito[]> {
  const r = await requisitar(`/api/materiais/obras/${encodeURIComponent(obraCodigo)}/depositos`);
  if (!r.ok) throw new Error("Falha ao carregar depósitos.");
  return r.json() as Promise<ResumoDeposito[]>;
}

export async function buscarAtividadesObra(obraCodigo: string): Promise<ResumoAtividade[]> {
  const r = await requisitar(`/api/materiais/obras/${encodeURIComponent(obraCodigo)}/atividades`);
  if (!r.ok) throw new Error("Falha ao carregar atividades.");
  return r.json() as Promise<ResumoAtividade[]>;
}

export async function buscarReservasAtivasObra(obraCodigo: string): Promise<ResumoReserva[]> {
  const r = await requisitar(
    `/api/materiais/obras/${encodeURIComponent(obraCodigo)}/reservas-ativas`,
  );
  if (!r.ok) throw new Error("Falha ao carregar reservas.");
  return r.json() as Promise<ResumoReserva[]>;
}

export async function buscarTransferenciasPendentes(
  obraCodigo: string,
): Promise<TransferenciaPendente[]> {
  const r = await requisitar(
    `/api/materiais/obras/${encodeURIComponent(obraCodigo)}/transferencias-pendentes`,
  );
  if (!r.ok) throw new Error("Falha ao carregar transferências pendentes.");
  return r.json() as Promise<TransferenciaPendente[]>;
}

export async function enviarEntradaMaterial(
  dados: DadosEntradaMaterial,
): Promise<ResultadoMovimentacao> {
  const r = await requisitar("/api/materiais/entradas", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
  return r.json() as Promise<ResultadoMovimentacao>;
}

export async function enviarSaidaMaterial(
  dados: DadosSaidaMaterial,
): Promise<ResultadoMovimentacao> {
  const r = await requisitar("/api/materiais/saidas", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
  return r.json() as Promise<ResultadoMovimentacao>;
}

export async function enviarTransferenciaMaterial(
  dados: DadosTransferenciaMaterial,
): Promise<ResultadoMovimentacao> {
  const r = await requisitar("/api/materiais/transferencias", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
  return r.json() as Promise<ResultadoMovimentacao>;
}

export async function enviarConfirmacaoTransferencia(
  obraCodigo: string,
  movimentacaoId: string,
): Promise<ResultadoMovimentacao> {
  const r = await requisitar(
    `/api/materiais/obras/${encodeURIComponent(obraCodigo)}/transferencias/${encodeURIComponent(movimentacaoId)}/confirmar`,
    { method: "POST" },
  );
  return r.json() as Promise<ResultadoMovimentacao>;
}
