/** @jest-environment jsdom */
import { expect, test, jest } from "@jest/globals";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PaginaEstornos } from "./PaginaEstornos.tsx";

async function preparar(post: (dados: Record<string, unknown>) => Promise<unknown>) {
  globalThis.fetch = jest.fn(async (entrada: unknown, init?: RequestInit) => {
    if (init?.method === "POST") return post(JSON.parse(String(init.body)));
    const url = String(entrada);
    return {
      ok: true,
      json: async () =>
        url.endsWith("/api/obras")
          ? [{ codigo: "OBRA", nome: "Obra" }]
          : {
              podeEstornar: true,
              custos: [
                {
                  id: "custo",
                  codigo: "CUS-1",
                  origem: "Compras",
                  situacao: "Realizado",
                  valorCentavos: 1000,
                  saldoNaoEstornadoCentavos: 1000,
                  estornadoId: null,
                },
              ],
            },
    };
  }) as never;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PaginaEstornos />
    </QueryClientProvider>,
  );
  await screen.findByRole("option", { name: "OBRA — Obra" });
  fireEvent.change(screen.getByLabelText("Obra do livro-razão"), { target: { value: "OBRA" } });
  await screen.findByRole("option", { name: /CUS-1/ });
  fireEvent.change(screen.getByLabelText("Custo original"), { target: { value: "custo" } });
  fireEvent.change(screen.getByLabelText("Valor do estorno (R$)"), { target: { value: "3,25" } });
  return client;
}
test("justificativa em branco exibe erro no campo e preserva o valor", async () => {
  const post = jest.fn(async () => ({ ok: true, json: async () => ({ tipo: "Sucesso" }) }));
  await preparar(post);
  fireEvent.change(screen.getByLabelText("Justificativa do estorno"), { target: { value: "   " } });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar estorno" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Informe a justificativa");
  expect(screen.getByLabelText("Justificativa do estorno")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByLabelText("Valor do estorno (R$)")).toHaveValue("3,25");
  expect(post).not.toHaveBeenCalled();
});
test("falha de rede preserva dados e chave para repetir sem duplicação", async () => {
  const comandos: Record<string, unknown>[] = [];
  await preparar(async (d) => {
    comandos.push(d);
    if (comandos.length === 1) throw new Error("Conexão perdida");
    return { ok: true, json: async () => ({ tipo: "Sucesso" }) };
  });
  fireEvent.change(screen.getByLabelText("Justificativa do estorno"), {
    target: { value: "Correção" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar estorno" }));
  await screen.findByText(/Falha de conexão/);
  expect(screen.getByLabelText("Valor do estorno (R$)")).toHaveValue("3,25");
  fireEvent.click(screen.getByRole("button", { name: "Confirmar estorno" }));
  await waitFor(() => expect(comandos).toHaveLength(2));
  expect(comandos[1]).toEqual(comandos[0]);
  expect(comandos[0]!.valorCentavos).toBe(325);
  await screen.findByText(/Estorno registrado/);
});
