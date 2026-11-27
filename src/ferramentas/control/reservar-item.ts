import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";

import { CONSULTA_OBRAS_PLANEJAMENTO, type ConsultaObrasPlanejamento } from "../../obras/api.ts";

import { CONSULTA_PLANEJAMENTO, type ConsultaPlanejamento } from "../../planejamento/api.ts";

import { intervaloValido } from "../entity/intervalo-agenda.ts";
import type { RepositorioAgenda } from "./repositorio-agenda.ts";

// UC-FER-02 — Contratos públicos, sem acessar internos de OBR/PEX.
export const CONSULTA_OBRAS_RESERVA = CONSULTA_OBRAS_PLANEJAMENTO;
export const CONSULTA_ATIVIDADES_RESERVA = CONSULTA_PLANEJAMENTO;

export type ConsultaReservaObras = ConsultaObrasPlanejamento;
export type ConsultaReservaPlanejamento = ConsultaPlanejamento;

const esquemaReserva = z
  .object({
    itemId: z.uuid(),
    obraCodigo: z.string().trim().min(1).max(20),
    atividadeId: z.uuid(),
    inicio: z.iso.datetime({ offset: true }),
    fim: z.iso.datetime({ offset: true }),
  })
  .strict();

export type ResultadoReservarItem =
  | { tipo: "Reservada"; id: string }
  | { tipo: "DadosInvalidos"; campos: string[] }
  | {
      tipo:
        | "SemPermissao"
        | "AtividadeInvalida"
        | "ItemNaoEncontrado"
        | "ItemInativo"
        | "Conflito"
        | "ErroInterno";
    };

// UC-FER-02 / RF-FER-03 / RF-FER-10.
export async function reservarItem(
  entrada: unknown,
  usuario: UsuarioAutenticado | undefined,
  agenda: RepositorioAgenda,
  obras: ConsultaReservaObras,
  planejamento: ConsultaReservaPlanejamento,
): Promise<ResultadoReservarItem> {
  if (!usuario?.id) {
    return { tipo: "SemPermissao" };
  }

  const validacao = esquemaReserva.safeParse(entrada);

  if (!validacao.success) {
    return {
      tipo: "DadosInvalidos",
      campos: [...new Set(validacao.error.issues.map((erro) => String(erro.path[0] ?? "dados")))],
    };
  }

  const dados = validacao.data;
  const inicio = new Date(dados.inicio);
  const fim = new Date(dados.fim);

  if (!intervaloValido({ inicio, fim })) {
    return { tipo: "DadosInvalidos", campos: ["intervalo"] };
  }

  try {
    return await agenda.transacionar<ResultadoReservarItem>(async () => {
      // P1 — Administrador, Gestor da obra ou Integrante da equipe.
      const contexto = await obras.consultarContexto(dados.obraCodigo, usuario, true);

      if (!contexto?.usuario.ativo) {
        return { tipo: "SemPermissao" };
      }

      const autorizado =
        usuario.perfis.includes("administrador") ||
        contexto.papeis.some(
          (papel) => papel === "Gestor da obra" || papel === "Integrante da equipe",
        );

      if (!autorizado) {
        return { tipo: "SemPermissao" };
      }

      // RF-FER-03 — Atividade válida e pertencente à obra.
      const referencias = await planejamento.consultarReferenciasEap(usuario, dados.obraCodigo);

      if (referencias.tipo !== "ReferenciasDisponibilizadas") {
        return { tipo: "SemPermissao" };
      }

      const atividade = referencias.atividades.find((a) => a.id === dados.atividadeId);

      if (!atividade || atividade.cancelada) {
        return { tipo: "AtividadeInvalida" };
      }

      // RNF-FER-01 — Disponibilidade e gravação protegidas.
      const resultado = await agenda.criarReserva({
        itemId: dados.itemId,
        obraCodigo: dados.obraCodigo,
        atividadeId: dados.atividadeId,
        inicio,
        fim,
        autorId: usuario.id,
      });

      if (resultado.tipo === "Criada") {
        return { tipo: "Reservada", id: resultado.id };
      }

      return resultado;
    });
  } catch {
    return { tipo: "ErroInterno" };
  }
}
