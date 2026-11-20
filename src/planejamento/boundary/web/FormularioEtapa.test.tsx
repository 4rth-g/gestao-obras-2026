/** @jest-environment jsdom */
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FormularioEtapa } from "./FormularioEtapa.tsx";

const obra = {
  codigo: "OBR-00001",
  nome: "Obra teste",
  inicioPrevisto: "2026-11-01",
  terminoPrevisto: "2026-12-31",
  situacao: "Em planejamento" as const,
  podeCadastrar: true,
};
const fetchAnterior = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchAnterior;
});
function mostrar(resposta: unknown) {
  globalThis.fetch = jest.fn(async () => ({ status: 200, json: async () => resposta })) as never;
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <FormularioEtapa obra={obra} usuarioId="gestor" proximaOrdem={1} />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("Nome da etapa"), { target: { value: "Fundação" } });
  fireEvent.click(screen.getByRole("button", { name: "Cadastrar etapa" }));
}
describe("Formulário de Etapa", () => {
  it("preserva entradas quando o servidor falha", async () => {
    mostrar({ tipo: "FalhaAoGravar" });
    expect(await screen.findByRole("status")).toHaveTextContent("Seus dados foram mantidos");
    expect(screen.getByLabelText("Nome da etapa")).toHaveValue("Fundação");
  });
  it("exibe nome repetido junto do campo e permite corrigir", async () => {
    mostrar({ tipo: "NomeEmUso" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Já existe uma etapa");
    expect(screen.getByLabelText("Nome da etapa")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Nome da etapa")).toHaveValue("Fundação");
  });
});
