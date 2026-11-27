import { lazy } from "react";
export const PaginaObras = lazy(async () => ({
  default: (await import("../obras/boundary/web/PaginaObras.tsx")).PaginaObras,
}));
export const PaginaObra = lazy(async () => ({
  default: (await import("../obras/boundary/web/PaginaObra.tsx")).PaginaObra,
}));
export const PaginaPlanejamento = lazy(async () => ({
  default: (await import("../planejamento/boundary/web/PaginaPlanejamento.tsx")).PaginaPlanejamento,
}));
export const PaginaMarcos = lazy(async () => ({
  default: (await import("../planejamento/boundary/web/PaginaMarcos.tsx")).PaginaMarcos,
}));
export const PaginaDependencias = lazy(async () => ({
  default: (await import("../planejamento/boundary/web/PaginaDependencias.tsx")).PaginaDependencias,
}));
export const PaginaLinhasBase = lazy(async () => ({
  default: (await import("../planejamento/boundary/web/PaginaLinhasBase.tsx")).PaginaLinhasBase,
}));
export const PaginaExecucao = lazy(async () => ({
  default: (await import("../planejamento/boundary/web/PaginaExecucao.tsx")).PaginaExecucao,
}));

export const PaginaHistorico = lazy(async () => ({
  default: (await import("../planejamento/boundary/web/PaginaHistorico.tsx")).PaginaHistorico,
}));

// UC-FER-01 — T-FER-1 e T-FER-2
export const PaginaFerramentas = lazy(async () => ({
  default: (await import("../ferramentas/boundary/web/PaginaFerramentas.tsx")).PaginaFerramentas,
}));

export const PaginaOrcamento = lazy(async () => ({
  default: (await import("../orcamento/boundary/web/PaginaOrcamento.tsx")).PaginaOrcamento,
}));

export const PaginaMovimentacoes = lazy(async () => ({
  default: (await import("../materiais/boundary/web/PaginaMovimentacoes.tsx")).PaginaMovimentacoes,
}));
