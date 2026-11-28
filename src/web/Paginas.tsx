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

export const PaginaControle = lazy(async () => ({
  default: (await import("../controle/boundary/web/PaginaControle.tsx")).PaginaControle,
}));

export const PaginaPessoas = lazy(async () => ({
  default: (await import("../pessoas/boundary/web/PaginaPessoas.tsx")).PaginaPessoas,
}));

export const PaginaAlocacoes = lazy(async () => ({
  default: (await import("../pessoas/boundary/web/PaginaAlocacoes.tsx")).PaginaAlocacoes,
}));

export const PaginaOcorrencias = lazy(async () => ({
  default: (await import("../controle/boundary/web/PaginaOcorrencias.tsx")).PaginaOcorrencias,
}));

export const PaginaMedicoes = lazy(async () => ({
  default: (await import("../controle/boundary/web/PaginaMedicoes.tsx")).PaginaMedicoes,
}));

export const PaginaMovimentacoes = lazy(async () => ({
  default: (await import("../materiais/boundary/web/PaginaMovimentacoes.tsx")).PaginaMovimentacoes,
}));

export const PaginaOrcamento = lazy(async () => ({
  default: (await import("../orcamento/boundary/web/PaginaOrcamento.tsx")).PaginaOrcamento,
}));

export const PaginaFornecedores = lazy(async () => ({
  default: (await import("../compras/boundary/web/PaginaFornecedores.tsx")).PaginaFornecedores,
}));

export const PaginaPedidos = lazy(async () => ({
  default: (await import("../compras/boundary/web/PaginaPedidos.tsx")).PaginaPedidos,
}));

export const PaginaReservasMaterial = lazy(async () => ({
  default: (await import("../materiais/boundary/web/PaginaReservasMaterial.tsx"))
    .PaginaReservasMaterial,
}));

export const PaginaPanoramaFinanceiro = lazy(async () => ({
  default: (await import("../orcamento/boundary/web/PaginaPanoramaFinanceiro.tsx"))
    .PaginaPanoramaFinanceiro,
}));

export const PaginaFerramentas = lazy(async () => ({
  default: (await import("../ferramentas/boundary/web/PaginaFerramentas.tsx")).PaginaFerramentas,
}));

export const PaginaAgendaItens = lazy(async () => ({
  default: (await import("../ferramentas/boundary/web/PaginaAgendaItens.tsx")).PaginaAgendaItens,
}));

export const PaginaEstornos = lazy(async () => ({
  default: (await import("../orcamento/boundary/web/PaginaEstornos.tsx")).PaginaEstornos,
}));

export const PaginaCatalogoMaterial = lazy(async () => ({
  default: (await import("../materiais/boundary/web/PaginaCatalogoMaterial.tsx"))
    .PaginaCatalogoMaterial,
}));

export const PaginaInventario = lazy(async () => ({
  default: (await import("../materiais/boundary/web/PaginaInventario.tsx")).PaginaInventario,
}));
