import type { ContextoObraPlanejamento } from "../../obras/api.ts";

export function podeGerenciarOrcamento(contexto: ContextoObraPlanejamento): boolean {
  if (!contexto.usuario.ativo) return false;
  return (
    contexto.usuario.administrador ||
    (contexto.usuario.gestor && contexto.papeis.includes("Gestor da obra")) ||
    contexto.papeis.includes("Responsável financeiro")
  );
}

export function podeConsultarOrcamento(contexto: ContextoObraPlanejamento): boolean {
  if (!contexto.usuario.ativo) return false;
  return (
    podeGerenciarOrcamento(contexto) ||
    contexto.papeis.includes("Responsável técnico") ||
    contexto.papeis.includes("Integrante da equipe") ||
    contexto.papeis.includes("Cliente")
  );
}

export function obraEncerrada(contexto: ContextoObraPlanejamento): boolean {
  return contexto.situacao === "Concluída" || contexto.situacao === "Cancelada";
}
