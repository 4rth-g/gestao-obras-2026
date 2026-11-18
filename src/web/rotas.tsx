import { createBrowserRouter } from "react-router";
import { PaginaObras } from "../obras/boundary/web/PaginaObras.tsx";
import { Inicio, Layout } from "./Layout.tsx";

export const roteador = createBrowserRouter([
  {
    path: "/",
    element: <Layout />,
    children: [
      { index: true, element: <Inicio /> },
      { path: "obras", element: <PaginaObras /> },
      // { path: "planejamento", element: <PaginaPlanejamento /> },
    ],
  },
]);
