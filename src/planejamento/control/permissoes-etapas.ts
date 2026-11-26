import type { ContextoObraPlanejamento } from "../../obras/api.ts";
import type { ObraParaPlanejamento } from "../entity/esquema-etapa.ts";

export function podeManterEtapas(contexto: ContextoObraPlanejamento): boolean {
  if (!contexto.usuario.ativo) return false;
  return (
    contexto.usuario.administrador ||
    (contexto.usuario.gestor && contexto.papeis.includes("Gestor da obra"))
  );
}

export function podeConsultarEtapas(contexto: ContextoObraPlanejamento): boolean {
  if (!contexto.usuario.ativo) return false;
  return (
    podeManterEtapas(contexto) ||
    contexto.papeis.includes("Responsável técnico") ||
    contexto.papeis.includes("Integrante da equipe")
  );
}

export function podeConsultarReferenciasEap(contexto: ContextoObraPlanejamento): boolean {
  if (!contexto.usuario.ativo) return false;
  return podeConsultarEtapas(contexto) || contexto.papeis.includes("Responsável financeiro");
}

export function obraEncerrada(contexto: ContextoObraPlanejamento): boolean {
  return contexto.situacao === "Concluída" || contexto.situacao === "Cancelada";
}

export function resumoObraPlanejamento(contexto: ContextoObraPlanejamento): ObraParaPlanejamento {
  return {
    codigo: contexto.codigo,
    nome: contexto.nome,
    inicioPrevisto: contexto.inicioPrevisto,
    terminoPrevisto: contexto.terminoPrevisto,
    situacao: contexto.situacao,
    podeCadastrar: podeManterEtapas(contexto) && !obraEncerrada(contexto),
  };
}

/** Tabela 60: Integrante não recebe o histórico geral, mesmo podendo ler atualizações da Atividade. */
export function podeConsultarHistorico(c: ContextoObraPlanejamento): boolean {
  return c.usuario.ativo && (podeManterEtapas(c) || c.papeis.includes("Responsável técnico"));
}
