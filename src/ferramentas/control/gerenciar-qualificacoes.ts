import { z } from "zod";

import type {
  ConsultaQualificacoesPES,
  RepositorioQualificacoes,
} from "./repositorio-qualificacoes.ts";

const esquemaQualificacao = z.strictObject({
  qualificacaoId: z.string().trim().min(1).max(100),
});

export type ResultadoQualificacoes =
  | { tipo: "Incluida" }
  | { tipo: "Removida" }
  | { tipo: "JaExigida" }
  | { tipo: "NaoExigida" }
  | { tipo: "NaoEncontrado" }
  | { tipo: "NaoEquipamento" }
  | { tipo: "QualificacaoInexistente" }
  | { tipo: "IntegracaoIndisponivel" }
  | { tipo: "DadosInvalidos" }
  | { tipo: "ErroInterno" };

// UC-FER-01 / RF-FER-02 — Incluir ou remover qualificação.
export async function gerenciarQualificacao(
  acao: "incluir" | "remover",
  itemId: string,
  entrada: unknown,
  repositorio: RepositorioQualificacoes,
  consultaPES?: ConsultaQualificacoesPES,
): Promise<ResultadoQualificacoes> {
  if (!z.uuid().safeParse(itemId).success) {
    return { tipo: "DadosInvalidos" };
  }

  const validacao = esquemaQualificacao.safeParse(entrada);

  if (!validacao.success) {
    return { tipo: "DadosInvalidos" };
  }

  try {
    const tipo = await repositorio.buscarTipoItem(itemId);

    if (tipo === null) return { tipo: "NaoEncontrado" };

    if (tipo !== "equipamento") {
      return { tipo: "NaoEquipamento" };
    }

    const { qualificacaoId } = validacao.data;

    if (acao === "incluir") {
      // Somente PES pode confirmar a existência da qualificação.
      if (!consultaPES) {
        return { tipo: "IntegracaoIndisponivel" };
      }

      const existe = await consultaPES.existeQualificacao(qualificacaoId);

      if (!existe) {
        return { tipo: "QualificacaoInexistente" };
      }

      const incluida = await repositorio.incluir(itemId, qualificacaoId);

      return { tipo: incluida ? "Incluida" : "JaExigida" };
    }

    const removida = await repositorio.remover(itemId, qualificacaoId);

    return { tipo: removida ? "Removida" : "NaoExigida" };
  } catch {
    return { tipo: "ErroInterno" };
  }
}
