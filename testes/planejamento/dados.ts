import type {
  Atividade,
  ComandoProgresso,
  ContextoValidacaoPlano,
  Dependencia,
  Etapa,
  PlanoExecucao,
} from "../../src/planejamento/api.ts";

export const contexto: ContextoValidacaoPlano = {
  codigoObra: "OBR-2026-001",
  inicioPrevisto: "2026-11-02",
  terminoPrevisto: "2026-12-31",
  usuariosComVinculoAtivo: ["gestor", "responsavel"],
};

export function etapa(alteracoes: Partial<Etapa> = {}): Etapa {
  return {
    id: "etapa-1",
    codigo: "PEX-ETA-001",
    nome: "Fundação",
    ordem: 1,
    peso: 1,
    inicioPlanejado: "2026-11-02",
    terminoPlanejado: "2026-12-31",
    ...alteracoes,
  };
}

export function atividade(alteracoes: Partial<Atividade> = {}): Atividade {
  return {
    id: "atividade-1",
    codigo: "PEX-ATI-0001",
    etapaId: "etapa-1",
    nome: "Preparar terreno",
    inicioPlanejado: "2026-11-02",
    terminoPlanejado: "2026-11-06",
    peso: 1,
    prioridade: "Normal",
    responsavelId: "responsavel",
    progresso: 0,
    cancelada: false,
    ...alteracoes,
  };
}

export function dependencia(alteracoes: Partial<Dependencia> = {}): Dependencia {
  return {
    id: "dependencia-1",
    predecessoraId: "atividade-1",
    sucessoraId: "atividade-2",
    tipo: "Término-Início",
    defasagem: 0,
    ...alteracoes,
  };
}

export function plano(alteracoes: Partial<PlanoExecucao> = {}): PlanoExecucao {
  return {
    codigoObra: contexto.codigoObra,
    etapas: [etapa()],
    atividades: [
      atividade(),
      atividade({
        id: "atividade-2",
        codigo: "PEX-ATI-0002",
        nome: "Concretar fundação",
        inicioPlanejado: "2026-11-09",
        terminoPlanejado: "2026-11-13",
      }),
    ],
    dependencias: [dependencia()],
    marcos: [
      {
        id: "marco-1",
        nome: "Entrega da fundação",
        data: "2026-11-13",
        natureza: "Entrega",
        etapaId: "etapa-1",
        cancelado: false,
      },
    ],
    ...alteracoes,
  };
}

export function comando(alteracoes: Partial<ComandoProgresso> = {}): ComandoProgresso {
  return {
    novoProgresso: 25,
    dataReferencia: "2026-11-03",
    origem: "Planejamento e Execução",
    ...alteracoes,
  };
}

export const autoria = { autorId: "gestor", instante: "2026-11-19T15:00:00.000Z" };
export const dadosLinha = { id: "linha-1", numero: 1, nome: "Plano aprovado", ...autoria };
