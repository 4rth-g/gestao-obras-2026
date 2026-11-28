/** @jest-environment jsdom */
import { test, expect, jest, afterEach } from "@jest/globals";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const requisitar = jest.fn<(url: string, opcoes?: RequestInit) => Promise<Response>>();
jest.unstable_mockModule("../../../web/clienteHttp.ts", () => ({ requisitar }));
const { PainelOperacional } = await import("./PainelOperacional.tsx");
const resposta = (d: unknown) => ({ ok: true, status: 200, json: async () => d }) as Response;
afterEach(() => {
  cleanup();
  requisitar.mockReset();
});
test("painel Cliente só mostra totais, sem formulário nem detalhes", async () => {
  requisitar.mockResolvedValue(
    resposta({
      resumido: true,
      resumo: { ocorrenciasAbertas: 2, medicoesAguardando: 1 },
      ocorrencias: [{ id: "x", descricao: "Detalhe reservado" }],
      podeRegistrar: false,
    }),
  );
  const q = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={q}>
      <PainelOperacional obra="OBRA" />
    </QueryClientProvider>,
  );
  await screen.findByText("Ocorrências abertas: 2. Medições aguardando decisão: 1.");
  expect(screen.queryByText("Detalhe reservado")).toBeNull();
  expect(screen.queryByRole("button", { name: "Registrar resíduo" })).toBeNull();
  q.clear();
});
test("lote com resposta perdida conserva chave e oferece repetição fora dos campos bloqueados", async () => {
  let tentativas = 0;
  requisitar.mockImplementation(async (url, op) => {
    if (op?.method === "POST") {
      if (tentativas++ === 0) throw new TypeError("rede");
      return resposta({ tipo: "Sucesso" });
    }
    if (url.endsWith("/transportadores")) return resposta([]);
    return resposta({
      resumido: false,
      resumo: { ocorrenciasAbertas: 0, medicoesAguardando: 0 },
      podeRegistrar: true,
      encerrada: false,
      atividades: [{ id: "ATI", nome: "Escavação" }],
      etapas: [],
      residuos: [],
      andamentos: [],
      historicoResiduos: [],
      historicoMedicoes: [],
      evidencias: [],
    });
  });
  const q = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={q}>
      <PainelOperacional obra="OBRA" />
    </QueryClientProvider>,
  );
  await screen.findByLabelText("Origem do resíduo");
  fireEvent.change(screen.getByLabelText("Origem do resíduo"), {
    target: { value: "atividade:ATI" },
  });
  fireEvent.change(screen.getByLabelText("Quantidade de resíduo"), { target: { value: "2.125" } });
  fireEvent.submit(screen.getByRole("button", { name: "Registrar resíduo" }).closest("form")!);
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Quantidade de resíduo")).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Repetir registro de resíduo anterior" }));
  await waitFor(() => expect(screen.getByLabelText("Quantidade de resíduo")).toBeEnabled());
  const posts = requisitar.mock.calls.filter(([, o]) => o?.method === "POST");
  expect(posts).toHaveLength(2);
  expect((posts[0]![1]!.body as FormData).get("dados")).toBe(
    (posts[1]![1]!.body as FormData).get("dados"),
  );
  q.clear();
});
