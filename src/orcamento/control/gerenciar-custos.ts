import { centavos, type Centavos } from "../../compartilhado/dinheiro.ts";
import { paraErrosDeCampo, type ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento, SituacaoObra } from "../../obras/api.ts";
import type { ConsultaPlanejamento } from "../../planejamento/api.ts";
import {
  calcularSaldoNaoEstornado,
  esquemaEstornarCusto,
  esquemaEventoFinanceiro,
  totalizarCustos,
  type AlertaFinanceiro,
  type Apropriacao,
  type Custo,
  type ItemLivroRazao,
  type OrigemCusto,
  type TotaisCustos,
} from "../entity/esquema-custo.ts";
import type { CategoriaCusto } from "../entity/esquema-orcamento.ts";
import {
  obraEncerrada,
  podeConsultarLivroRazao,
  podeEstornarCusto,
} from "./permissoes-orcamento.ts";
import type { RepositorioCustos } from "./repositorio-custos.ts";

export type DependenciasCustos = Readonly<{
  obras: ConsultaObrasPlanejamento;
  custos: RepositorioCustos;
  planejamento: ConsultaPlanejamento;
}>;

export type FiltrosLivroRazao = Readonly<{
  categoria?: CategoriaCusto;
  etapaId?: string;
  atividadeId?: string;
  origem?: OrigemCusto;
  dataInicio?: string;
  dataFim?: string;
}>;

export type ResultadoConsultaLivroRazao =
  | {
      tipo: "Consultado";
      custos: readonly ItemLivroRazao[];
      alertas: readonly AlertaFinanceiro[];
      totais: TotaisCustos;
      podeEstornar: boolean;
      obraEncerrada: boolean;
    }
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "SemPermissao" };

export type ResultadoEstornoCusto =
  | { tipo: "Estornado"; estorno: Custo; saldoRestanteCentavos: Centavos }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo }
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "CustoNaoEncontrado" }
  | { tipo: "SemPermissao" }
  | { tipo: "ObraEncerrada"; situacao: SituacaoObra }
  | { tipo: "CustoNaoEstornavel" }
  | { tipo: "SaldoInsuficiente"; saldoDisponivelCentavos: Centavos }
  | { tipo: "FalhaAoGravar" };

export type ResultadoEventoFinanceiro =
  | {
      tipo: "Processado";
      repetido: boolean;
      custo?: Custo;
      apropriacao?: Apropriacao;
      alerta?: AlertaFinanceiro;
    }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo }
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "ObraEncerrada"; situacao: SituacaoObra }
  | { tipo: "CustoNaoEncontrado" }
  | { tipo: "SaldoApropriacaoInsuficiente" }
  | { tipo: "FalhaAoGravar" };

/** UC-ORC-02 (T-ORC-3): Consulta o livro-razão de custos da obra com saldo não estornado e filtros. */
export async function consultarLivroRazao(
  deps: Pick<DependenciasCustos, "obras" | "custos">,
  usuario: UsuarioAutenticado,
  obraCodigo: string,
  filtros?: FiltrosLivroRazao,
): Promise<ResultadoConsultaLivroRazao> {
  const contexto = await deps.obras.consultarContexto(obraCodigo, usuario, false);
  if (!contexto) return { tipo: "ObraNaoEncontrada" };
  if (!podeConsultarLivroRazao(contexto)) return { tipo: "SemPermissao" };

  const [todosCustos, apropriacoes, alertas] = await Promise.all([
    deps.custos.listarPorObra(obraCodigo),
    deps.custos.listarApropriacoesPorObra(obraCodigo),
    deps.custos.listarAlertasPorObra(obraCodigo),
  ]);

  const filtrados = todosCustos.filter((item) => {
    if (filtros?.categoria && item.categoria !== filtros.categoria) return false;
    if (filtros?.etapaId && item.etapaId !== filtros.etapaId) return false;
    if (filtros?.atividadeId && item.atividadeId !== filtros.atividadeId) return false;
    if (filtros?.origem && item.origem !== filtros.origem) return false;
    if (filtros?.dataInicio && item.dataFato < filtros.dataInicio) return false;
    if (filtros?.dataFim && item.dataFato > filtros.dataFim) return false;
    return true;
  });

  const itens: ItemLivroRazao[] = filtrados.map((item) => ({
    ...item,
    saldoNaoEstornadoCentavos: calcularSaldoNaoEstornado(item, todosCustos),
  }));

  const encerrada = obraEncerrada(contexto);
  return {
    tipo: "Consultado",
    custos: itens,
    alertas,
    totais: totalizarCustos(todosCustos, apropriacoes),
    podeEstornar: podeEstornarCusto(contexto) && !encerrada,
    obraEncerrada: encerrada,
  };
}

/** UC-ORC-02: Registra estorno negativo vinculado ao custo original sem alterá-lo nem excluí-lo. */
export async function estornarCusto(
  deps: Pick<DependenciasCustos, "obras" | "custos">,
  usuario: UsuarioAutenticado,
  obraCodigo: string,
  custoId: string,
  entrada: unknown,
): Promise<ResultadoEstornoCusto> {
  const validacao = esquemaEstornarCusto.safeParse(entrada);
  if (!validacao.success) {
    return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(validacao.error) };
  }

  const contexto = await deps.obras.consultarContexto(obraCodigo, usuario, true);
  if (!contexto) return { tipo: "ObraNaoEncontrada" };
  if (!podeEstornarCusto(contexto)) return { tipo: "SemPermissao" };
  if (obraEncerrada(contexto)) return { tipo: "ObraEncerrada", situacao: contexto.situacao };

  const original = await deps.custos.obterPorId(obraCodigo, custoId);
  if (!original) return { tipo: "CustoNaoEncontrado" };
  if (original.estornadoId !== null || original.valorCentavos <= 0) {
    return { tipo: "CustoNaoEstornavel" };
  }

  const todosCustos = await deps.custos.listarPorObra(obraCodigo);
  const saldoDisponivel = calcularSaldoNaoEstornado(original, todosCustos);
  if (validacao.data.valorCentavos > saldoDisponivel) {
    return { tipo: "SaldoInsuficiente", saldoDisponivelCentavos: saldoDisponivel };
  }

  try {
    const estorno = await deps.custos.criarCusto({
      obraCodigo,
      categoria: original.categoria,
      etapaId: original.etapaId,
      atividadeId: original.atividadeId,
      dataFato: new Date().toISOString().slice(0, 10),
      origem: "ORC",
      chave: `EST-${original.codigo}-${crypto.randomUUID()}`,
      situacao: original.situacao,
      valorCentavos: centavos(-validacao.data.valorCentavos),
      pedidoReferencia: original.pedidoReferencia,
      estornadoId: original.id,
      justificativa: validacao.data.justificativa,
      autorId: usuario.id,
    });

    return {
      tipo: "Estornado",
      estorno,
      saldoRestanteCentavos: centavos(saldoDisponivel - validacao.data.valorCentavos),
    };
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}

/** RF-ORC-04 a RF-ORC-07 (Tabela 42 / RNF-CON-02): Porta síncrona idempotente de eventos financeiros. */
export async function receberEventoFinanceiro(
  deps: DependenciasCustos,
  usuario: UsuarioAutenticado,
  entrada: unknown,
): Promise<ResultadoEventoFinanceiro> {
  const validacao = esquemaEventoFinanceiro.safeParse(entrada);
  if (!validacao.success) {
    return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(validacao.error) };
  }

  const evento = validacao.data;
  const contexto = await deps.obras.consultarContexto(evento.obraCodigo, usuario, true);
  if (!contexto) return { tipo: "ObraNaoEncontrada" };
  if (obraEncerrada(contexto)) return { tipo: "ObraEncerrada", situacao: contexto.situacao };

  let etapaId = evento.etapaId ?? null;
  const atividadeId = evento.atividadeId ?? null;
  if (etapaId !== null || atividadeId !== null) {
    const refs = await deps.planejamento.consultarReferenciasEap(usuario, evento.obraCodigo);
    if (refs.tipo !== "ReferenciasDisponibilizadas") {
      return {
        tipo: "CamposInvalidos",
        erros: { atividadeId: "Não foi possível validar a EAP da obra." },
      };
    }
    if (atividadeId !== null) {
      const atividade = refs.atividades.find((a) => a.id === atividadeId);
      if (!atividade) {
        return {
          tipo: "CamposInvalidos",
          erros: { atividadeId: "A atividade informada não pertence a esta obra." },
        };
      }
      if (etapaId !== null && etapaId !== atividade.etapaId) {
        return {
          tipo: "CamposInvalidos",
          erros: { atividadeId: "A atividade não pertence à etapa informada." },
        };
      }
      etapaId = atividade.etapaId;
    } else if (etapaId !== null && !refs.etapas.some((e) => e.id === etapaId)) {
      return {
        tipo: "CamposInvalidos",
        erros: { etapaId: "A etapa informada não pertence a esta obra." },
      };
    }
  }

  try {
    if (evento.tipo === "OcorrenciaImpactoFinanceiro") {
      const existente = await deps.custos.obterAlertaPorOrigemChave("CTL", evento.chaveOrigem);
      if (existente) return { tipo: "Processado", repetido: true, alerta: existente };

      const alerta = await deps.custos.criarAlertaFinanceiro({
        obraCodigo: evento.obraCodigo,
        etapaId,
        atividadeId,
        origem: "CTL",
        chave: evento.chaveOrigem,
        estimativaCentavos: centavos(evento.estimativaCentavos),
        mensagem: evento.mensagem,
      });
      return { tipo: "Processado", repetido: false, alerta };
    }

    if (evento.tipo === "SaidaMaterialRegistrada") {
      const existente = await deps.custos.obterApropriacaoPorOrigemChave("MAT", evento.chaveOrigem);
      if (existente) return { tipo: "Processado", repetido: true, apropriacao: existente };

      const custoBase = await deps.custos.obterPorId(evento.obraCodigo, evento.custoId);
      if (!custoBase || custoBase.situacao !== "Realizado") return { tipo: "CustoNaoEncontrado" };

      const apropriacoes = await deps.custos.listarApropriacoesPorCusto(custoBase.id);
      const totalJaApropriado = apropriacoes.reduce((acc, a) => acc + a.valorCentavos, 0);
      if (totalJaApropriado + evento.valorCentavos > custoBase.valorCentavos) {
        return { tipo: "SaldoApropriacaoInsuficiente" };
      }

      const apropriacao = await deps.custos.criarApropriacao({
        obraCodigo: evento.obraCodigo,
        custoId: custoBase.id,
        etapaId,
        atividadeId: evento.atividadeId,
        valorCentavos: centavos(evento.valorCentavos),
        origem: "MAT",
        chave: evento.chaveOrigem,
      });
      return { tipo: "Processado", repetido: false, apropriacao };
    }

    if (evento.tipo === "PedidoAprovado") {
      const existente = await deps.custos.obterPorOrigemChave("COM", evento.chaveOrigem);
      if (existente) return { tipo: "Processado", repetido: true, custo: existente };

      const custo = await deps.custos.criarCusto({
        obraCodigo: evento.obraCodigo,
        categoria: evento.categoria,
        etapaId,
        atividadeId,
        dataFato: evento.dataFato,
        origem: "COM",
        chave: evento.chaveOrigem,
        situacao: "Comprometido",
        valorCentavos: centavos(evento.valorCentavos),
        pedidoReferencia: evento.chaveOrigem,
        estornadoId: null,
        justificativa: null,
        autorId: usuario.id,
      });
      return { tipo: "Processado", repetido: false, custo };
    }

    const existente = await deps.custos.obterPorOrigemChave(evento.origem, evento.chaveOrigem);
    if (existente) return { tipo: "Processado", repetido: true, custo: existente };

    const custo = await deps.custos.criarCusto({
      obraCodigo: evento.obraCodigo,
      categoria: evento.categoria,
      etapaId,
      atividadeId,
      dataFato: evento.dataFato,
      origem: evento.origem,
      chave: evento.chaveOrigem,
      situacao: "Realizado",
      valorCentavos: centavos(evento.valorCentavos),
      pedidoReferencia: evento.pedidoReferencia ?? null,
      estornadoId: null,
      justificativa: null,
      autorId: usuario.id,
    });

    if (evento.pedidoReferencia && evento.valorCentavos > 0) {
      const todosCustos = await deps.custos.listarPorObra(evento.obraCodigo);
      const comprometidoPedido = todosCustos.find(
        (c) =>
          c.situacao === "Comprometido" &&
          c.estornadoId === null &&
          c.pedidoReferencia === evento.pedidoReferencia,
      );
      if (comprometidoPedido) {
        const saldoComprometido = calcularSaldoNaoEstornado(comprometidoPedido, todosCustos);
        const reducao = Math.min(evento.valorCentavos, saldoComprometido);
        if (reducao > 0) {
          await deps.custos.criarCusto({
            obraCodigo: evento.obraCodigo,
            categoria: comprometidoPedido.categoria,
            etapaId: comprometidoPedido.etapaId,
            atividadeId: comprometidoPedido.atividadeId,
            dataFato: evento.dataFato,
            origem: evento.origem,
            chave: `${evento.chaveOrigem}:baixa-comprometido`,
            situacao: "Comprometido",
            valorCentavos: centavos(-reducao),
            pedidoReferencia: evento.pedidoReferencia,
            estornadoId: comprometidoPedido.id,
            justificativa: `Realização vinculada a ${evento.chaveOrigem}`,
            autorId: usuario.id,
          });
        }
      }
    }

    return { tipo: "Processado", repetido: false, custo };
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
