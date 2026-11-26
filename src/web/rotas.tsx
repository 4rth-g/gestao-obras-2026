import {
  PaginaObra,
  PaginaObras,
  PaginaOrcamento,
  PaginaMovimentacoes,
  PaginaPlanejamento,
  PaginaMarcos,
  PaginaDependencias,
  PaginaLinhasBase,
  PaginaExecucao,
  PaginaHistorico,
  PaginaFerramentas,
} from "./Paginas.tsx";
import { createBrowserRouter } from "react-router";

import { Inicio, Layout } from "./Layout.tsx";

export const roteador = createBrowserRouter([
  {
    path: "/",
    element: <Layout />,
    children: [
      { index: true, element: <Inicio /> },
      { path: "historico", element: <PaginaHistorico /> },
      { path: "execucao", element: <PaginaExecucao /> },
      { path: "linhas-base", element: <PaginaLinhasBase /> },
      { path: "dependencias", element: <PaginaDependencias /> },
      { path: "marcos", element: <PaginaMarcos /> },
      { path: "obras", element: <PaginaObras /> },
      { path: "obras/:codigo", element: <PaginaObra /> },
      { path: "planejamento", element: <PaginaPlanejamento /> },
      { path: "ferramentas", element: <PaginaFerramentas /> },
      { path: "orcamento", element: <PaginaOrcamento /> },
      { path: "materiais", element: <PaginaMovimentacoes /> },
    ],
  },
]);
