import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router";
import { AuthProvider } from "react-oidc-context";
import { configuracaoOidc } from "./autenticacao.ts";
import { roteador } from "./rotas.tsx";

const clienteQuery = new QueryClient();

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <AuthProvider {...configuracaoOidc}>
      <QueryClientProvider client={clienteQuery}>
        <RouterProvider router={roteador} />
      </QueryClientProvider>
    </AuthProvider>
  </StrictMode>,
);
