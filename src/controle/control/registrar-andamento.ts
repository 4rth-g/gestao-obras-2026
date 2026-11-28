import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import type {
  ConsultaPlanejamento,
  RecebimentoControlePlanejamento,
} from "../../planejamento/api.ts";
import { esquemaAndamento, type DadosAndamento } from "../entity/andamento.ts";

export const REPOSITORIO_ANDAMENTO = Symbol("RepositorioAndamento");
export interface RepositorioAndamento {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  imprimir(valor: string): string;
  buscar(chave: string): Promise<{ impressao: string; id: string } | undefined>;
  inserir(obra: string, autor: string, dados: DadosAndamento, impressao: string): Promise<string>;
}
export async function registrarAndamento(
  repo: RepositorioAndamento,
  planejamento: RecebimentoControlePlanejamento,
  consulta: ConsultaPlanejamento,
  obras: ConsultaObrasPlanejamento,
  usuario: UsuarioAutenticado | undefined,
  obra: string,
  entrada: unknown,
) {
  if (!usuario?.id) return { tipo: "NaoAutenticado" as const };
  const validacao = esquemaAndamento.safeParse(entrada);
  if (!validacao.success || !obra.trim() || obra.length > 20)
    return { tipo: "CamposInvalidos" as const };
  const d = validacao.data;
  const impressao = repo.imprimir(JSON.stringify({ obra, autor: usuario.id, ...d }));
  try {
    return await repo.transacionar(async () => {
      const contexto = await obras.consultarContexto(obra, usuario, true);
      if (!contexto?.usuario.ativo) return { tipo: "AcessoNegado" as const };
      if (
        !contexto.usuario.administrador &&
        !contexto.papeis.some((p) => p === "Responsável técnico" || p === "Integrante da equipe")
      )
        return { tipo: "AcessoNegado" as const };
      const plano = await consulta.consultarPlano(usuario, obra);
      if (plano.tipo !== "PlanoDisponibilizado") return { tipo: "AcessoNegado" as const };
      const atividade = plano.plano.atividades.find((a) => a.id === d.atividadeId);
      if (!atividade) return { tipo: "NaoEncontrada" as const };
      if (!contexto.usuario.administrador && atividade.responsavelId !== usuario.id)
        return { tipo: "AcessoNegado" as const };
      await planejamento.preparar(usuario, obra);
      const existente = await repo.buscar(d.chaveComando);
      if (existente)
        return existente.impressao === impressao
          ? { tipo: "Registrado" as const, id: existente.id }
          : { tipo: "ChaveReutilizada" as const };
      const id = await repo.inserir(obra, usuario.id, d, impressao);
      const { chaveComando, atividadeId } = d;
      const progresso = {
        versao: d.versao,
        novoProgresso: d.novoProgresso,
        dataReferencia: d.dataReferencia,
        ...(d.terminoReal ? { terminoReal: d.terminoReal } : {}),
        ...(d.justificativa ? { justificativa: d.justificativa } : {}),
      };
      await planejamento.receber(usuario, {
        tipo: "AndamentoRegistrado",
        obra,
        atividadeId,
        chaveOrigem: chaveComando,
        progresso,
      });
      return { tipo: "Registrado" as const, id };
    });
  } catch (erro) {
    const causa =
      erro instanceof Error &&
      typeof erro.cause === "object" &&
      erro.cause !== null &&
      "tipo" in erro.cause
        ? erro.cause.tipo
        : undefined;
    if (
      typeof causa === "string" &&
      [
        "Conflito",
        "ObraEncerrada",
        "AtividadeCancelada",
        "NaoEncontrada",
        "AcessoNegado",
        "ProgressoInvalido",
        "ChaveReutilizada",
      ].includes(causa)
    )
      return { tipo: causa };
    return { tipo: "FalhaAoGravar" as const };
  }
}
