import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";

import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  situacaoEncerrada,
  type ConsultaObrasPlanejamento,
} from "../../obras/api.ts";

import { CONSULTA_PLANEJAMENTO, type ConsultaPlanejamento } from "../../planejamento/api.ts";

import { esquemaAlocacaoItem } from "../entity/esquema-alocacao-item.ts";
import { intervaloValido } from "../entity/intervalo-agenda.ts";

import type { RepositorioAlocacao, ResultadoGravacaoAlocacao } from "./repositorio-agenda.ts";

// UC-FER-03 — Contratos públicos dos módulos externos.
export const CONSULTA_OBRAS_ALOCACAO = CONSULTA_OBRAS_PLANEJAMENTO;
export const CONSULTA_ATIVIDADES_ALOCACAO = CONSULTA_PLANEJAMENTO;

export type ConsultaAlocacaoObras = ConsultaObrasPlanejamento;
export type ConsultaAlocacaoPlanejamento = ConsultaPlanejamento;

export type ResultadoAlocarItem =
  | {
      tipo: "Alocada";
      id: string;
      reservaSubstituidaId: string | null;
    }
  | { tipo: "DadosInvalidos"; campos: string[] }
  | {
      tipo:
        | "SemPermissao"
        | "ObraEncerrada"
        | "AtividadeInvalida"
        | "IntegracaoPessoasIndisponivel"
        | "ErroInterno";
    }
  | Exclude<ResultadoGravacaoAlocacao, { tipo: "Criada" }>;

// UC-FER-03 / RF-FER-04, RF-FER-05 e RF-FER-10.
export async function alocarItem(
  entrada: unknown,
  usuario: UsuarioAutenticado | undefined,
  agenda: RepositorioAlocacao,
  obras: ConsultaAlocacaoObras,
  planejamento: ConsultaAlocacaoPlanejamento,
): Promise<ResultadoAlocarItem> {
  if (!usuario?.id) {
    return { tipo: "SemPermissao" };
  }

  const validacao = esquemaAlocacaoItem.safeParse(entrada);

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
    return await agenda.transacionar<ResultadoAlocarItem>(async () => {
      const contexto = await obras.consultarContexto(dados.obraCodigo, usuario, true);

      if (!contexto?.usuario.ativo) {
        return { tipo: "SemPermissao" };
      }

      // UC-FER-03 — Gestor da obra ou Administrador.
      const autorizado =
        contexto.usuario.administrador ||
        (contexto.usuario.gestor && contexto.papeis.includes("Gestor da obra"));

      if (!autorizado) {
        return { tipo: "SemPermissao" };
      }

      if (situacaoEncerrada(contexto.situacao)) {
        return { tipo: "ObraEncerrada" };
      }

      const referencias = await planejamento.consultarReferenciasEap(usuario, dados.obraCodigo);

      if (referencias.tipo !== "ReferenciasDisponibilizadas") {
        return { tipo: "SemPermissao" };
      }

      const atividade = referencias.atividades.find((a) => a.id === dados.atividadeId);

      if (!atividade || atividade.cancelada) {
        return { tipo: "AtividadeInvalida" };
      }

      // RF-FER-05 — Não aceitar operador sem validação pelo PES.
      // Integração pendente de contrato público.
      if (dados.operadorId !== undefined) {
        return { tipo: "IntegracaoPessoasIndisponivel" };
      }

      const resultado = await agenda.criarAlocacao({
        itemId: dados.itemId,
        obraCodigo: dados.obraCodigo,
        atividadeId: dados.atividadeId,
        inicio,
        fim,
        autorId: usuario.id,
      });

      if (resultado.tipo === "Criada") {
        return {
          tipo: "Alocada",
          id: resultado.id,
          reservaSubstituidaId: resultado.reservaSubstituidaId,
        };
      }

      return resultado;
    });
  } catch {
    return { tipo: "ErroInterno" };
  }
}
