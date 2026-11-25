import { centavos } from "../../compartilhado/dinheiro.ts";
import { paraErrosDeCampo, type ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento, SituacaoObra } from "../../obras/api.ts";
import {
  esquemaCriarOrcamento,
  esquemaRevisarOrcamento,
  type DadosPrevisao,
  type Orcamento,
  type VersaoOrcamento,
} from "../entity/esquema-orcamento.ts";
import { totalizarPrevisoes, type TotaisOrcamento } from "../entity/totalizar-orcamento.ts";
import {
  obraEncerrada,
  podeConsultarOrcamento,
  podeGerenciarOrcamento,
} from "./permissoes-orcamento.ts";
import type { PrevisaoEntrada, RepositorioOrcamento } from "./repositorio-orcamento.ts";

export type DependenciasOrcamento = Readonly<{
  obras: ConsultaObrasPlanejamento;
  orcamentos: RepositorioOrcamento;
}>;

export type ResultadoCadastroOrcamento =
  | { tipo: "Cadastrado"; orcamento: Orcamento }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo }
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "SemPermissao" }
  | { tipo: "ObraEncerrada"; situacao: SituacaoObra }
  | { tipo: "OrcamentoJaExiste"; codigoBase: string }
  | { tipo: "FalhaAoGravar" };

export type ResultadoRevisaoOrcamento =
  | { tipo: "Revisado"; orcamento: Orcamento; versao: VersaoOrcamento }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo }
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "SemPermissao" }
  | { tipo: "ObraEncerrada"; situacao: SituacaoObra }
  | { tipo: "OrcamentoNaoEncontrado" }
  | { tipo: "FalhaAoGravar" };

export type ResultadoConsultaOrcamento =
  | {
      tipo: "Consultado";
      orcamento: Orcamento | null;
      totaisVigente: TotaisOrcamento | null;
      podeGerenciar: boolean;
      obraEncerrada: boolean;
    }
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "SemPermissao" };

function normalizarPrevisoes(previsoes: readonly DadosPrevisao[]): PrevisaoEntrada[] {
  return previsoes.map((item) => ({
    categoria: item.categoria,
    etapaId: item.etapaId ?? null,
    atividadeId: item.atividadeId ?? null,
    valorCentavos: centavos(item.valorCentavos),
  }));
}

/** UC-ORC-01: Cadastra a versão inicial (v1) do orçamento de uma obra. */
export async function cadastrarOrcamento(
  deps: DependenciasOrcamento,
  usuario: UsuarioAutenticado,
  entrada: unknown,
): Promise<ResultadoCadastroOrcamento> {
  const validacao = esquemaCriarOrcamento.safeParse(entrada);
  if (!validacao.success) {
    return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(validacao.error) };
  }

  const dados = validacao.data;
  const contexto = await deps.obras.consultarContexto(dados.obraCodigo, usuario, true);
  if (!contexto) return { tipo: "ObraNaoEncontrada" };
  if (!podeGerenciarOrcamento(contexto)) return { tipo: "SemPermissao" };
  if (obraEncerrada(contexto)) return { tipo: "ObraEncerrada", situacao: contexto.situacao };

  const existente = await deps.orcamentos.obterPorObra(dados.obraCodigo);
  if (existente) return { tipo: "OrcamentoJaExiste", codigoBase: existente.codigoBase };

  const justificativa =
    dados.justificativa && dados.justificativa.length > 0 ? dados.justificativa : null;

  try {
    const orcamento = await deps.orcamentos.criarComVersaoInicial({
      obraCodigo: dados.obraCodigo,
      autorId: usuario.id,
      justificativa,
      previsoes: normalizarPrevisoes(dados.previsoes),
    });
    return { tipo: "Cadastrado", orcamento };
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}

/** UC-ORC-01: Registra nova versão revisada (v2+) mantendo histórico imutável. */
export async function revisarOrcamento(
  deps: DependenciasOrcamento,
  usuario: UsuarioAutenticado,
  obraCodigo: string,
  entrada: unknown,
): Promise<ResultadoRevisaoOrcamento> {
  const validacao = esquemaRevisarOrcamento.safeParse(entrada);
  if (!validacao.success) {
    return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(validacao.error) };
  }

  const contexto = await deps.obras.consultarContexto(obraCodigo, usuario, true);
  if (!contexto) return { tipo: "ObraNaoEncontrada" };
  if (!podeGerenciarOrcamento(contexto)) return { tipo: "SemPermissao" };
  if (obraEncerrada(contexto)) return { tipo: "ObraEncerrada", situacao: contexto.situacao };

  const existente = await deps.orcamentos.obterPorObra(obraCodigo);
  if (!existente) return { tipo: "OrcamentoNaoEncontrado" };

  try {
    const { orcamento, versao } = await deps.orcamentos.registrarRevisao({
      obraCodigo,
      autorId: usuario.id,
      justificativa: validacao.data.justificativa,
      previsoes: normalizarPrevisoes(validacao.data.previsoes),
    });
    return { tipo: "Revisado", orcamento, versao };
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}

/** UC-ORC-01: Consulta versões, histórico e totalização vigente do orçamento da obra. */
export async function consultarOrcamentoObra(
  deps: DependenciasOrcamento,
  usuario: UsuarioAutenticado,
  obraCodigo: string,
): Promise<ResultadoConsultaOrcamento> {
  const contexto = await deps.obras.consultarContexto(obraCodigo, usuario, false);
  if (!contexto) return { tipo: "ObraNaoEncontrada" };
  if (!podeConsultarOrcamento(contexto)) return { tipo: "SemPermissao" };

  const orcamento = (await deps.orcamentos.obterPorObra(obraCodigo)) ?? null;
  const versaoVigente = orcamento?.versoes.find((v) => v.vigente) ?? null;
  const totaisVigente = versaoVigente ? totalizarPrevisoes(versaoVigente.previsoes) : null;
  const encerrada = obraEncerrada(contexto);

  return {
    tipo: "Consultado",
    orcamento,
    totaisVigente,
    podeGerenciar: podeGerenciarOrcamento(contexto) && !encerrada,
    obraEncerrada: encerrada,
  };
}
