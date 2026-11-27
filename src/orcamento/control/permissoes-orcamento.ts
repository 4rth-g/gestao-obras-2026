import type { ContextoObraPlanejamento } from "../../obras/api.ts";

export function podeGerenciarOrcamento(contexto: ContextoObraPlanejamento): boolean {
  if (!contexto.usuario.ativo) return false;
  return (
    contexto.usuario.administrador ||
    (contexto.usuario.gestor && contexto.papeis.includes("Gestor da obra")) ||
    contexto.papeis.includes("Responsável financeiro")
  );
}

export function possuiPapelInternoObra(contexto: ContextoObraPlanejamento): boolean {
  if (!contexto.usuario.ativo) return false;
  return (
    podeGerenciarOrcamento(contexto) ||
    contexto.papeis.includes("Responsável técnico") ||
    contexto.papeis.includes("Integrante da equipe")
  );
}

export function podeConsultarOrcamento(contexto: ContextoObraPlanejamento): boolean {
  if (!contexto.usuario.ativo) return false;
  return possuiPapelInternoObra(contexto) || contexto.papeis.includes("Cliente");
}

export function somenteCliente(contexto: ContextoObraPlanejamento): boolean {
  return (
    contexto.usuario.ativo &&
    !possuiPapelInternoObra(contexto) &&
    contexto.papeis.includes("Cliente")
  );
}

export function obraEncerrada(contexto: ContextoObraPlanejamento): boolean {
  return contexto.situacao === "Concluída" || contexto.situacao === "Cancelada";
}

export function podeEstornarCusto(contexto: ContextoObraPlanejamento): boolean {
  if (!contexto.usuario.ativo) return false;
  return contexto.usuario.administrador || contexto.papeis.includes("Responsável financeiro");
}

export function podeConsultarLivroRazao(contexto: ContextoObraPlanejamento): boolean {
  if (!contexto.usuario.ativo) return false;
  return podeGerenciarOrcamento(contexto) || contexto.papeis.includes("Integrante da equipe");
}

export function podeConsultarPanoramaCompleto(contexto: ContextoObraPlanejamento): boolean {
  return podeConsultarLivroRazao(contexto);
}

export function podeConsultarPanoramaResumido(contexto: ContextoObraPlanejamento): boolean {
  return podeConsultarOrcamento(contexto);
}
