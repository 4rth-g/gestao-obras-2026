// Situações da obra e transições permitidas (RF-OBR-21 a 27).
export const SITUACOES_OBRA = [
  "Em planejamento",
  "Em execução",
  "Paralisada",
  "Concluída",
  "Cancelada",
] as const;
export type SituacaoObra = (typeof SITUACOES_OBRA)[number];
