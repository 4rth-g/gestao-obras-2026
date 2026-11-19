/**
 * @jest-environment jsdom
 */
import { describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PaginaObras } from "./PaginaObras.tsx";

describe("PaginaObras", () => {
  it("lista as obras vindas da API", async () => {
    const obras = [
      {
        codigo: "OBR-00001",
        nome: "Residencial Jardim Rosa",
        tipo: "residencial",
        cidade: "Aracaju",
        uf: "SE",
        inicioPrevisto: "2027-01-10",
        terminoPrevisto: "2027-12-20",
      },
    ];
    globalThis.fetch = jest.fn(async () => ({ ok: true, json: async () => obras })) as never;

    render(
      <QueryClientProvider client={new QueryClient()}>
        <PaginaObras />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/Residencial Jardim Rosa/)).toBeInTheDocument();
  });
});
