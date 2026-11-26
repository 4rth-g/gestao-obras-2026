// Papéis de um usuário na obra (ERS, tabela de atores).
export const PAPEIS_OBRA = [
  "Gestor da obra",
  "Responsável técnico",
  "Responsável financeiro",
  "Integrante da equipe",
  "Cliente",
] as const;
export type PapelObra = (typeof PAPEIS_OBRA)[number];

export function papelObraValido(papel: string): papel is PapelObra {
  return (PAPEIS_OBRA as readonly string[]).includes(papel);
}
