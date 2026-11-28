/**
 * @jest-environment jsdom
 */
import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PaginaFerramentas } from "./PaginaFerramentas.tsx";

const item = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  codigo: "FER-2026-00001",
  descricao: "Betoneira",
  categoria: "Concreto",
  tipo: "equipamento",
  origem: "proprio",
  identificacao: "BET-01",
  diariaCentavos: 15000,
  ativo: true,
  situacao: "Disponível",
};

function montarPagina() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <QueryClientProvider client={client}>
      <PaginaFerramentas />
    </QueryClientProvider>,
  );
}

describe("PaginaFerramentas", () => {
  it("lista itens e permite filtrar por tipo", async () => {
    const chamadas: string[] = [];

    globalThis.fetch = jest.fn(async (entrada: unknown) => {
      const requisicao = entrada as { url?: string };
      chamadas.push(requisicao.url ?? String(entrada));

      return { ok: true, status: 200, json: async () => [item] };
    }) as never;

    montarPagina();

    expect(await screen.findByText("FER-2026-00001")).toBeInTheDocument();
    expect(screen.getByText(/Betoneira/)).toBeInTheDocument();

    fireEvent.change(screen.getAllByRole("combobox", { name: "Tipo" })[0]!, {
      target: { value: "equipamento" },
    });

    await waitFor(() => {
      expect(chamadas.some((url) => url.includes("tipo=equipamento"))).toBe(true);
    });
  });

  it("envia filtro de situação e apresenta situação calculada", async () => {
    const urls: string[] = [];
    globalThis.fetch = jest.fn(async (entrada: unknown) => {
      const r = entrada as { url?: string };
      urls.push(r.url ?? String(entrada));
      return { ok: true, status: 200, json: async () => [{ ...item, situacao: "Em manutenção" }] };
    }) as never;
    montarPagina();
    await screen.findByText("FER-2026-00001");
    expect(screen.getByText(/Situação: Em manutenção/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Situação do item" }), {
      target: { value: "Em manutenção" },
    });
    await waitFor(() =>
      expect(
        urls.some(
          (u) => new URL(u, "http://localhost").searchParams.get("situacao") === "Em manutenção",
        ),
      ).toBe(true),
    );
  });

  it("consulta as qualificacoes exigidas de um equipamento", async () => {
    globalThis.fetch = jest.fn(async (entrada: unknown) => {
      const requisicao = entrada as { url?: string };
      const url = requisicao.url ?? String(entrada);

      return {
        ok: true,
        status: 200,
        json: async () => (url.includes("/qualificacoes") ? ["OPERAR-BETONEIRA"] : [item]),
      };
    }) as never;

    montarPagina();

    fireEvent.click(await screen.findByRole("button", { name: "Qualificações" }));

    expect(await screen.findByText("OPERAR-BETONEIRA")).toBeInTheDocument();
  });
});
