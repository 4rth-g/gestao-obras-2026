/** @jest-environment jsdom */
import { it, expect, jest, afterEach } from "@jest/globals";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Catalogo } from "../../entity/cadastros.ts";
const requisitar = jest.fn<(url: string, opcoes?: RequestInit) => Promise<Response>>();
jest.unstable_mockModule("../../../web/clienteHttp.ts", () => ({ requisitar }));
jest.unstable_mockModule("./pessoas.css", () => ({}));
const { PaginaPessoas } = await import("./PaginaPessoas.tsx");
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
  requisitar.mockReset();
});
function resposta(valor: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => valor } as Response;
}
it("preserva edição após conflito, bloqueia envio pendente e recarrega a versão atual", async () => {
  const id = crypto.randomUUID(),
    funcaoId = crypto.randomUUID();
  const catalogo: Catalogo = {
    funcoes: [{ id: funcaoId, nome: "Pedreiro", ativo: true, versao: 1 }],
    equipes: [],
    pessoas: [
      {
        id,
        nome: "Maria Silva",
        cpf: "52998224725",
        funcaoId,
        diariaCentavos: 12345,
        ativo: true,
        versao: 1,
        qualificacoes: [],
      },
    ],
  };
  let concluir!: (r: Response) => void;
  requisitar.mockImplementation(async (_url, opcoes) => {
    if (opcoes?.method === "PUT")
      return new Promise<Response>((resolve) => {
        concluir = resolve;
      });
    return resposta({ tipo: "Consultado", catalogo });
  });
  jest.spyOn(window, "confirm").mockReturnValue(true);
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={cache}>
      <PaginaPessoas />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Editar Pessoa Maria Silva" }));
  fireEvent.change(screen.getByLabelText("Nome da Pessoa", { exact: true }), {
    target: { value: "Maria no formulário" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Salvar Pessoa" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Salvar Pessoa" })).toBeDisabled());
  fireEvent.click(screen.getByRole("button", { name: "Salvar Pessoa" }));
  expect(requisitar.mock.calls.filter(([, opcoes]) => opcoes?.method === "PUT")).toHaveLength(1);
  concluir(resposta({ tipo: "Conflito" }, 409));
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Nome da Pessoa", { exact: true })).toHaveValue(
    "Maria no formulário",
  );
  catalogo.pessoas[0] = { ...catalogo.pessoas[0]!, nome: "Maria no servidor", versao: 2 };
  fireEvent.click(screen.getByRole("button", { name: "Recarregar Pessoa" }));
  await waitFor(() =>
    expect(screen.getByLabelText("Nome da Pessoa", { exact: true })).toHaveValue(
      "Maria no servidor",
    ),
  );
  expect(window.confirm).toHaveBeenCalled();
  cache.clear();
});
