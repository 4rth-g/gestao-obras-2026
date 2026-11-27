/**
 * @jest-environment jsdom
 */
import { describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthContext, type AuthContextProps } from "react-oidc-context";
import { MemoryRouter, Route, Routes } from "react-router";
import { PaginaObra } from "./PaginaObra.tsx";

const autenticacao = {
  user: { profile: { sub: "id-do-gestor", name: "Gabriel Gestor" } },
} as unknown as AuthContextProps;

const panorama = {
  codigo: "OBR-1",
  nome: "Residencial Jardim Rosa",
  tipo: "residencial",
  cidade: "Aracaju",
  uf: "SE",
  inicioPrevisto: "2027-01-10",
  terminoPrevisto: "2027-12-20",
  situacao: "Em planejamento",
  gestorId: "id-do-gestor",
  tecnicoId: null,
  inicioReal: null,
  terminoReal: null,
  versao: 0,
  transicoes: ["Em execução", "Cancelada"],
  podeConsultarHistorico: true,
  indicadores: [],
};

describe("PaginaObra: alteração de situação (UC-OBR-05)", () => {
  it("envia a versão lida ao abrir o formulário, mesmo após o panorama se atualizar (RF-OBR-20, E1)", async () => {
    let panoramaAtual: object = panorama;
    const corposEnviados: unknown[] = [];
    globalThis.fetch = jest.fn(async (_caminho: unknown, opcoes?: RequestInit) => {
      if (opcoes?.method === "PATCH") {
        corposEnviados.push(JSON.parse(String(opcoes.body)));
        return { ok: false, status: 409, json: async () => ({ tipo: "Conflito" }) };
      }
      return { ok: true, status: 200, json: async () => panoramaAtual };
    }) as never;

    const clienteQuery = new QueryClient();
    render(
      <AuthContext.Provider value={autenticacao}>
        <QueryClientProvider client={clienteQuery}>
          <MemoryRouter initialEntries={["/obras/OBR-1"]}>
            <Routes>
              <Route path="/obras/:codigo" element={<PaginaObra />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </AuthContext.Provider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Alterar situação" }));
    fireEvent.change(screen.getByLabelText("Nova situação"), { target: { value: "Cancelada" } });
    fireEvent.change(screen.getByLabelText("Justificativa"), {
      target: { value: "Falta de verba do proprietário" },
    });

    // Outro usuário inicia e paralisa a obra; o panorama se atualiza com o formulário aberto.
    panoramaAtual = { ...panorama, situacao: "Paralisada", versao: 2 };
    await act(() => clienteQuery.invalidateQueries());

    expect(await screen.findByText(/alterada por outro usuário/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>("Justificativa").value).toBe(
      "Falta de verba do proprietário",
    ); // o que foi digitado é preservado

    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText(/A obra foi alterada por outro usuário;/)).toBeTruthy();
    expect(corposEnviados).toEqual([
      { destino: "Cancelada", justificativa: "Falta de verba do proprietário", versao: 0 },
    ]);
  });
});
