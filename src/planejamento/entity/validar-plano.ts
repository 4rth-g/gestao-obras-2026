import { contarDiasUteis, dataISOValida } from "./calendario.ts";
import { identificarConflitosDatas, ordenarAtividades } from "./dependencias.ts";
import { percentualValido } from "./progresso.ts";
import {
  NATUREZAS_MARCO,
  PRIORIDADES,
  TIPOS_DEPENDENCIA,
  type ContextoValidacaoPlano,
  type DataISO,
  type PlanoExecucao,
  type ProblemaPlano,
} from "./tipos.ts";

function textoValido(texto: string, minimo: number, maximo: number): boolean {
  return texto.trim().length >= minimo && texto.trim().length <= maximo;
}

function pesoValido(peso: number): boolean {
  return Number.isFinite(peso) && peso > 0;
}

function intervaloValido(inicio: DataISO, termino: DataISO): boolean {
  return dataISOValida(inicio) && dataISOValida(termino) && inicio <= termino;
}

function normalizarNome(nome: string): string {
  return nome
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

/** Validação completa antes da linha de base; não modifica nem reprograma o plano. */
export function validarPlano(
  plano: PlanoExecucao,
  contexto: ContextoValidacaoPlano,
): readonly ProblemaPlano[] {
  const problemas: ProblemaPlano[] = [];
  const apontar = (problema: ProblemaPlano) => problemas.push(problema);
  const erroPlano = (codigo: string, mensagem: string) =>
    apontar({ codigo, entidade: "Plano", mensagem });
  if (plano.codigoObra !== contexto.codigoObra) {
    erroPlano("OBRA_DIVERGENTE", "O contexto pertence a outra Obra.");
  }
  if (!intervaloValido(contexto.inicioPrevisto, contexto.terminoPrevisto)) {
    erroPlano("DATAS_OBRA_INVALIDAS", "As datas previstas da Obra são inválidas.");
  }
  const etapas = new Map(plano.etapas.map((etapa) => [etapa.id, etapa]));
  const atividades = new Map(plano.atividades.map((atividade) => [atividade.id, atividade]));
  const responsaveis = new Set(contexto.usuariosComVinculoAtivo);
  const nomesEtapas = new Set<string>();

  for (const [entidade, itens] of [
    ["Etapa", plano.etapas],
    ["Atividade", plano.atividades],
    ["Dependência", plano.dependencias],
    ["Marco", plano.marcos],
  ] as const) {
    const ids = new Set<string>();
    const codigos = new Set<string>();
    for (const item of itens) {
      if (!item.id.trim() || ids.has(item.id)) {
        apontar({
          codigo: "IDENTIFICADOR_INVALIDO",
          entidade,
          itemId: item.id,
          campo: "id",
          mensagem: "Identificador vazio ou repetido no plano.",
        });
      }
      ids.add(item.id);
      if ("codigo" in item) {
        const formato = entidade === "Etapa" ? /^PEX-ETA-\d{3,}$/ : /^PEX-ATI-\d{4,}$/;
        if (
          !formato.test(item.codigo) ||
          Number(item.codigo.split("-").at(-1)) < 1 ||
          codigos.has(item.codigo)
        ) {
          apontar({
            codigo: "CODIGO_INVALIDO",
            entidade,
            itemId: item.id,
            campo: "codigo",
            mensagem: "Código inválido ou repetido na Obra.",
          });
        }
        codigos.add(item.codigo);
      }
    }
  }

  for (const etapa of plano.etapas) {
    const erro = (campo: string, mensagem: string) =>
      apontar({ codigo: "ETAPA_INVALIDA", entidade: "Etapa", itemId: etapa.id, campo, mensagem });
    if (!textoValido(etapa.nome, 3, 120)) erro("nome", "Nome deve ter de 3 a 120 caracteres.");
    const nome = normalizarNome(etapa.nome);
    if (nomesEtapas.has(nome)) erro("nome", "Nome de Etapa já utilizado nesta Obra.");
    nomesEtapas.add(nome);
    if (!Number.isSafeInteger(etapa.ordem) || etapa.ordem < 1) {
      erro("ordem", "Ordem deve ser um inteiro positivo.");
    }
    if (!pesoValido(etapa.peso)) erro("peso", "Peso deve ser um número finito maior que zero.");
    if (!intervaloValido(etapa.inicioPlanejado, etapa.terminoPlanejado)) {
      erro("datas", "Intervalo planejado inválido.");
    } else if (
      etapa.inicioPlanejado < contexto.inicioPrevisto ||
      etapa.terminoPlanejado > contexto.terminoPrevisto
    ) {
      erro("datas", "As datas devem estar contidas nas datas previstas da Obra.");
    }
  }

  for (const atividade of plano.atividades) {
    const erro = (campo: string, mensagem: string) =>
      apontar({
        codigo: "ATIVIDADE_INVALIDA",
        entidade: "Atividade",
        itemId: atividade.id,
        campo,
        mensagem,
      });
    const etapa = etapas.get(atividade.etapaId);
    if (!etapa) erro("etapaId", "Etapa não encontrada nesta Obra.");
    if (!textoValido(atividade.nome, 3, 160)) erro("nome", "Nome deve ter de 3 a 160 caracteres.");
    if ((atividade.descricao?.length ?? 0) > 2000) {
      erro("descricao", "Máximo de 2.000 caracteres.");
    }
    if (!pesoValido(atividade.peso)) erro("peso", "Peso deve ser maior que zero.");
    if (!PRIORIDADES.includes(atividade.prioridade)) erro("prioridade", "Prioridade inválida.");
    if (!responsaveis.has(atividade.responsavelId)) {
      erro("responsavelId", "Responsável deve ter vínculo ativo na Obra.");
    }
    if (!intervaloValido(atividade.inicioPlanejado, atividade.terminoPlanejado)) {
      erro("datas", "Intervalo planejado inválido.");
    } else {
      if (contarDiasUteis(atividade.inicioPlanejado, atividade.terminoPlanejado) < 1) {
        erro("datas", "Atividade deve durar pelo menos um dia útil.");
      }
      if (
        etapa &&
        (atividade.inicioPlanejado < etapa.inicioPlanejado ||
          atividade.terminoPlanejado > etapa.terminoPlanejado)
      ) {
        erro("datas", "As datas devem estar contidas no intervalo da Etapa.");
      }
    }
    if (!percentualValido(atividade.progresso)) {
      erro("progresso", "Progresso deve estar entre 0 e 100.");
    }
    if (atividade.inicioReal && !dataISOValida(atividade.inicioReal)) {
      erro("inicioReal", "Data inválida.");
    }
    if (atividade.terminoReal && !dataISOValida(atividade.terminoReal)) {
      erro("terminoReal", "Data inválida.");
    }
    if (atividade.progresso > 0 && !atividade.inicioReal) {
      erro("inicioReal", "Progresso positivo exige início real.");
    }
    if (atividade.progresso === 100 && !atividade.terminoReal) {
      erro("terminoReal", "Progresso 100 exige término real.");
    }
    if (atividade.progresso < 100 && atividade.terminoReal) {
      erro("terminoReal", "Término real só se aplica a Atividade concluída.");
    }
    if (
      atividade.inicioReal &&
      atividade.terminoReal &&
      atividade.terminoReal < atividade.inicioReal
    ) {
      erro("terminoReal", "Término anterior ao início real.");
    }
    if (atividade.cancelada && !textoValido(atividade.motivoCancelamento ?? "", 10, 500)) {
      erro("motivoCancelamento", "Cancelamento exige justificativa de 10 a 500 caracteres.");
    }
  }

  const dependenciasValidas = plano.dependencias.filter((dependencia) => {
    const valida =
      atividades.has(dependencia.predecessoraId) &&
      atividades.has(dependencia.sucessoraId) &&
      dependencia.predecessoraId !== dependencia.sucessoraId &&
      TIPOS_DEPENDENCIA.includes(dependencia.tipo) &&
      Number.isSafeInteger(dependencia.defasagem);
    if (!valida) {
      apontar({
        codigo: "DEPENDENCIA_INVALIDA",
        entidade: "Dependência",
        itemId: dependencia.id,
        mensagem: "Use Atividades distintas desta Obra, tipo válido e defasagem inteira.",
      });
    }
    return valida;
  });
  const ordenacao = ordenarAtividades([...atividades.keys()], dependenciasValidas);
  if (ordenacao.tipo === "Ciclo") {
    erroPlano(
      "CICLO_DEPENDENCIAS",
      `Ciclo detectado; Atividades bloqueadas: ${ordenacao.atividadeIds.join(", ")}.`,
    );
  }
  try {
    for (const conflito of identificarConflitosDatas(plano.atividades, dependenciasValidas)) {
      apontar({
        codigo: "CONFLITO_DATAS",
        entidade: "Dependência",
        itemId: conflito.dependenciaId,
        mensagem: `A Atividade ${conflito.sucessoraId} deve ter ${conflito.campo} em ${conflito.dataMinima} ou depois (${conflito.diferencaDiasUteis} dia(s) útil(eis)).`,
      });
    }
  } catch {
    erroPlano(
      "DEFASAGEM_FORA_DO_CALENDARIO",
      "Uma defasagem produz data fora do calendário suportado.",
    );
  }

  for (const marco of plano.marcos) {
    const erro = (campo: string, mensagem: string) =>
      apontar({ codigo: "MARCO_INVALIDO", entidade: "Marco", itemId: marco.id, campo, mensagem });
    if (!textoValido(marco.nome, 3, 160)) erro("nome", "Nome deve ter de 3 a 160 caracteres.");
    if (!NATUREZAS_MARCO.includes(marco.natureza)) erro("natureza", "Natureza inválida.");
    if (
      !dataISOValida(marco.data) ||
      marco.data < contexto.inicioPrevisto ||
      marco.data > contexto.terminoPrevisto
    ) {
      erro("data", "Data deve estar contida nas datas previstas da Obra.");
    }
    if (marco.etapaId && marco.atividadeId) {
      erro("referencia", "Marco pode detalhar Etapa ou Atividade, nunca ambas.");
    }
    if (marco.etapaId && !etapas.has(marco.etapaId)) {
      erro("etapaId", "Etapa não encontrada nesta Obra.");
    }
    if (marco.atividadeId && !atividades.has(marco.atividadeId)) {
      erro("atividadeId", "Atividade não encontrada nesta Obra.");
    }
  }
  return problemas;
}
