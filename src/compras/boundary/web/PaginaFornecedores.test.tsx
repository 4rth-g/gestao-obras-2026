/**
 * @jest-environment jsdom
 */
import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PaginaFornecedores } from "./PaginaFornecedores.tsx";

describe("PaginaFornecedores", () => {
  it("lista fornecedores vindos da API e exibe histórico de pedidos", async () => {
    const fornecedor = {
      id: "forn-1",
      nome: "Construmax Materiais Ltda",
      tipoPessoa: "JURIDICA",
      documento: "11222333000181",
      ativo: true,
      criadoEm: "2026-11-26T00:00:00.000Z",
    };

    const historico = {
      tipo: "Sucesso",
      fornecedor,
      pedidos: [
        {
          id: "ped-1",
          codigo: "PC-2026-000001",
          obraId: "OBR-00001",
          situacao: "APROVADO",
          dataEmissao: "2026-11-20",
          prazoEntrega: "2026-11-30",
          valorTotalCentavos: 150000,
        },
      ],
    };

    globalThis.fetch = jest.fn(async (url: unknown) => {
      const endereco = String(url);
      if (endereco.endsWith("/pedidos")) {
        return { ok: true, status: 200, json: async () => historico };
      }
      return { ok: true, status: 200, json: async () => [fornecedor] };
    }) as never;

    render(
      <QueryClientProvider client={new QueryClient()}>
        <PaginaFornecedores />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/Construmax Materiais Ltda/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ver pedidos" }));

    expect(await screen.findByText(/PC-2026-000001/)).toBeInTheDocument();
    expect(screen.getByText(/APROVADO/)).toBeInTheDocument();
  });
});
