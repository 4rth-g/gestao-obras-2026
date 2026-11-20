/** Vocabulário da P1, seção 3.6. Datas sem hora são strings AAAA-MM-DD. */
export type DataISO = string;

export const PRIORIDADES = ["Baixa", "Normal", "Alta", "Crítica"] as const;
export type Prioridade = (typeof PRIORIDADES)[number];

export const TIPOS_DEPENDENCIA = [
  "Término-Início",
  "Início-Início",
  "Término-Término",
  "Início-Término",
] as const;
export type TipoDependencia = (typeof TIPOS_DEPENDENCIA)[number];

export const NATUREZAS_MARCO = ["Decisão", "Entrega", "Controle"] as const;
export type NaturezaMarco = (typeof NATUREZAS_MARCO)[number];

export type Etapa = Readonly<{
  versao?: number;
  id: string;
  codigo: string;
  nome: string;
  descricao?: string;
  ordem: number;
  peso: number;
  inicioPlanejado: DataISO;
  terminoPlanejado: DataISO;
}>;

export type Atividade = Readonly<{
  versao?: number;
  id: string;
  codigo: string;
  etapaId: string;
  nome: string;
  descricao?: string;
  inicioPlanejado: DataISO;
  terminoPlanejado: DataISO;
  peso: number;
  prioridade: Prioridade;
  responsavelId: string;
  progresso: number;
  inicioReal?: DataISO;
  terminoReal?: DataISO;
  cancelada: boolean;
  motivoCancelamento?: string;
}>;

export type Dependencia = Readonly<{
  id: string;
  predecessoraId: string;
  sucessoraId: string;
  tipo: TipoDependencia;
  defasagem: number;
}>;

export type Marco = Readonly<{
  id: string;
  nome: string;
  data: DataISO;
  natureza: NaturezaMarco;
  descricao?: string;
  etapaId?: string;
  atividadeId?: string;
  cancelado: boolean;
}>;

/** Pertencimento à obra é dado pelo plano, sem duplicar esse dado em cada item. */
export type PlanoExecucao = Readonly<{
  codigoObra: string;
  etapas: readonly Etapa[];
  atividades: readonly Atividade[];
  dependencias: readonly Dependencia[];
  marcos: readonly Marco[];
}>;

/** Dados consultados na fonte oficial; não são um cadastro paralelo de usuários/obras. */
export type ContextoValidacaoPlano = Readonly<{
  codigoObra: string;
  inicioPrevisto: DataISO;
  terminoPrevisto: DataISO;
  usuariosComVinculoAtivo: readonly string[];
}>;

export type ProblemaPlano = Readonly<{
  codigo: string;
  entidade: "Plano" | "Etapa" | "Atividade" | "Dependência" | "Marco";
  itemId?: string;
  campo?: string;
  mensagem: string;
}>;

export type SituacaoAtividade =
  "Cancelada" | "Concluída" | "Atrasada" | "Em andamento" | "Não iniciada";

export type OrigemProgresso = "Planejamento e Execução" | "Controle Operacional da Obra";

export type ComandoProgresso = Readonly<{
  novoProgresso: number;
  dataReferencia: DataISO;
  terminoReal?: DataISO;
  justificativa?: string;
  origem: OrigemProgresso;
  chaveOrigem?: string;
}>;

export type AtualizacaoProgresso = Readonly<{
  atividadeId: string;
  progressoAnterior: number;
  novoProgresso: number;
  dataReferencia: DataISO;
  autorId: string;
  instante: string;
  origem: OrigemProgresso;
  chaveOrigem?: string;
  justificativa?: string;
  inicioRealAnterior?: DataISO;
  terminoRealAnterior?: DataISO;
  inicioReal?: DataISO;
  terminoReal?: DataISO;
}>;

export type LinhaBase = Readonly<{
  id: string;
  numero: number;
  nome: string;
  autorId: string;
  instante: string;
  plano: PlanoExecucao;
}>;
