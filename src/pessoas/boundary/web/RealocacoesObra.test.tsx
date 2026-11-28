/** @jest-environment jsdom */
import { it, expect, jest, afterEach } from "@jest/globals";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const requisitar = jest.fn<(url: string, opcoes?: RequestInit) => Promise<Response>>();
jest.unstable_mockModule("../../../web/clienteHttp.ts", () => ({ requisitar }));
const { RealocacoesObra } = await import("./RealocacoesObra.tsx");
afterEach(() => {
  cleanup();
  requisitar.mockReset();
});
function resposta(dados: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => dados } as Response;
}
it("bloqueia reenvio pendente e preserva a solicitação diante de falha no atendimento", async () => {
  let concluir!: (r: Response) => void;
  requisitar.mockImplementation(async (_url, opcoes) => {
    if (opcoes?.method === "POST")
      return new Promise<Response>((resolve) => {
        concluir = resolve;
      });
    return resposta({
      tipo: "RealocacoesConsultadas",
      encerrada: false,
      solicitacoes: [
        {
          id: crypto.randomUUID(),
          obra: "OBRA",
          atividadeId: crypto.randomUUID(),
          ocorrenciaId: crypto.randomUUID(),
          chaveOrigem: "CTL-OCO-001",
          motivo: "Equipe ausente no canteiro",
          recebidaEm: "2026-11-26T12:00:00Z",
          situacao: "Pendente",
          atendidaPor: null,
          atendidaEm: null,
        },
      ],
    });
  });
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={cache}>
      <RealocacoesObra obra="OBRA" />
    </QueryClientProvider>,
  );
  const botao = await screen.findByRole("button", {
    name: "Marcar ocorrência CTL-OCO-001 como atendida",
  });
  fireEvent.click(botao);
  await waitFor(() => expect(botao).toBeDisabled());
  fireEvent.click(botao);
  expect(requisitar.mock.calls.filter(([, opcoes]) => opcoes?.method === "POST")).toHaveLength(1);
  concluir(resposta({ tipo: "FalhaAoGravar" }, 500));
  await screen.findByRole("alert");
  expect(screen.getByText("Equipe ausente no canteiro")).toBeVisible();
  expect(botao).toBeEnabled();
  expect(screen.getByLabelText("Situação das solicitações")).toHaveValue("Pendente");
  cache.clear();
});
