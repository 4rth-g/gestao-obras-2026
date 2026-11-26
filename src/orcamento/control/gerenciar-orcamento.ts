import { centavos, type Centavos } from "../../compartilhado/dinheiro.ts";
import { paraErrosDeCampo, type ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento, SituacaoObra } from "../../obras/api.ts";
import type {
  ConsultaPlanejamento,
  ReferenciaAtividadeEap,
  ReferenciaEtapaEap,
} from "../../planejamento/api.ts";
import {
  esquemaCriarOrcamento,
  esquemaRevisarOrcamento,
  type CategoriaCusto,
  type DadosPrevisao,
  type Orcamento,
  type SituacaoOrcamento,
  type VersaoOrcamento,
} from "../entity/esquema-orcamento.ts";
import { totalizarPrevisoes, type TotaisOrcamento } from "../entity/totalizar-orcamento.ts";
import {
  obraEncerrada,
  podeConsultarOrcamento,
  podeGerenciarOrcamento,
  possuiPapelInternoObra,
  somenteCliente,
} from "./permissoes-orcamento.ts";
import type { PrevisaoEntrada, RepositorioOrcamento } from "./repositorio-orcamento.ts";

export type DependenciasOrcamento = Readonly<{
  obras: ConsultaObrasPlanejamento;
  orcamentos: RepositorioOrcamento;
  planejamento: ConsultaPlanejamento;
}>;

export type PanoramaFinanceiroCliente = Readonly<{
  codigoBase: string;
  codigoVersao: string;
  situacao: SituacaoOrcamento;
  totalObra: Centavos;
  porCategoria: Readonly<Record<CategoriaCusto, Centavos>>;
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
  | {
      tipo: "ConsultadoResumoCliente";
      resumo: PanoramaFinanceiroCliente | null;
      obraEncerrada: boolean;
    }
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "SemPermissao" };

export type ResultadoReferenciasEapOrcamento =
  | {
      tipo: "ReferenciasDisponibilizadas";
      etapas: readonly ReferenciaEtapaEap[];
      atividades: readonly ReferenciaAtividadeEap[];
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

async function validarHierarquiaEap(
  planejamento: ConsultaPlanejamento,
  usuario: UsuarioAutenticado,
  obraCodigo: string,
  previsoes: readonly DadosPrevisao[],
): Promise<ErrosDeCampo | null> {
  const possuiReferenciaEap = previsoes.some(
    (item) => (item.etapaId ?? null) !== null || (item.atividadeId ?? null) !== null,
  );
  if (!possuiReferenciaEap) return null;

  const consultaEap = await planejamento.consultarReferenciasEap(usuario, obraCodigo);
  if (consultaEap.tipo !== "ReferenciasDisponibilizadas") {
    const erros: ErrosDeCampo = {};
    previsoes.forEach((item, indice) => {
      if (item.etapaId) {
        erros[`previsoes.${indice}.etapaId`] = "Não foi possível validar a etapa na EAP da obra.";
      }
      if (item.atividadeId) {
        erros[`previsoes.${indice}.atividadeId`] =
          "Não foi possível validar a atividade na EAP da obra.";
      }
    });
    return erros;
  }

  const etapasPorId = new Map(consultaEap.etapas.map((etapa) => [etapa.id, etapa]));
  const atividadesPorId = new Map(
    consultaEap.atividades.map((atividade) => [atividade.id, atividade]),
  );

  const erros: ErrosDeCampo = {};

  previsoes.forEach((item, indice) => {
    const etapaId = item.etapaId ?? null;
    const atividadeId = item.atividadeId ?? null;

    if (etapaId !== null && !etapasPorId.has(etapaId)) {
      erros[`previsoes.${indice}.etapaId`] = "A etapa selecionada não pertence a esta obra.";
    }

    if (atividadeId !== null) {
      const atividade = atividadesPorId.get(atividadeId);
      if (!atividade) {
        erros[`previsoes.${indice}.atividadeId`] =
          "A atividade selecionada não pertence a esta obra.";
      } else if (atividade.etapaId !== etapaId) {
        erros[`previsoes.${indice}.atividadeId`] =
          "A atividade selecionada não pertence à etapa informada.";
      }
    }
  });

  return Object.keys(erros).length > 0 ? erros : null;
}

/** UC-ORC-01: Consulta referências da EAP (Etapas e Atividades) para vinculação no orçamento. */
export async function consultarReferenciasEapOrcamento(
  deps: Pick<DependenciasOrcamento, "obras" | "planejamento">,
  usuario: UsuarioAutenticado,
  obraCodigo: string,
): Promise<ResultadoReferenciasEapOrcamento> {
  const contexto = await deps.obras.consultarContexto(obraCodigo, usuario, false);
  if (!contexto) return { tipo: "ObraNaoEncontrada" };
  if (!possuiPapelInternoObra(contexto)) return { tipo: "SemPermissao" };

  const consulta = await deps.planejamento.consultarReferenciasEap(usuario, obraCodigo);
  if (consulta.tipo !== "ReferenciasDisponibilizadas") {
    return { tipo: "SemPermissao" };
  }

  return consulta;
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

  const errosEap = await validarHierarquiaEap(
    deps.planejamento,
    usuario,
    dados.obraCodigo,
    dados.previsoes,
  );
  if (errosEap) return { tipo: "CamposInvalidos", erros: errosEap };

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

  const errosEap = await validarHierarquiaEap(
    deps.planejamento,
    usuario,
    obraCodigo,
    validacao.data.previsoes,
  );
  if (errosEap) return { tipo: "CamposInvalidos", erros: errosEap };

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

/** UC-ORC-01: Consulta versões e totalização (detalhada para equipe, resumida para Cliente). */
export async function consultarOrcamentoObra(
  deps: Pick<DependenciasOrcamento, "obras" | "orcamentos">,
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

  if (somenteCliente(contexto)) {
    return {
      tipo: "ConsultadoResumoCliente",
      resumo:
        orcamento && versaoVigente && totaisVigente
          ? {
              codigoBase: orcamento.codigoBase,
              codigoVersao: versaoVigente.codigoVersao,
              situacao: versaoVigente.situacao,
              totalObra: totaisVigente.totalObra,
              porCategoria: totaisVigente.porCategoria,
            }
          : null,
      obraEncerrada: encerrada,
    };
  }

  return {
    tipo: "Consultado",
    orcamento,
    totaisVigente,
    podeGerenciar: podeGerenciarOrcamento(contexto) && !encerrada,
    obraEncerrada: encerrada,
  };
}
