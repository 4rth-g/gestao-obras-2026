/** @jest-environment jsdom */
import { it, expect, jest, afterEach } from "@jest/globals";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HistoricoPlano } from "./HistoricoPlano.tsx";
const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
  jest.restoreAllMocks();
});
const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
function mostrar(op: { falhar?: boolean; legado?: boolean } = {}) {
  let falhar = op.falhar;
  const requisicoes: string[] = [];
  globalThis.fetch = jest.fn<typeof fetch>(async (url) => {
    requisicoes.push(String(url));
    return {
      status: falhar ? 403 : 200,
      json: async () => ({
        tipo: "HistoricoConsultado",
        registros: [
          {
            id,
            autorId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            instante: "2026-11-20T18:00:00Z",
            acao: String(url).includes("antesDe") ? "Etapa cadastrada" : "Etapa alterada",
            alvo: "Nome histórico",
            campos: [{ nome: "Nome", antes: "Nome original", depois: "Nome revisado" }],
            dadosNaoApresentados: !!op.legado,
          },
        ],
        proximaPagina: String(url).includes("antesDe") ? null : id,
      }),
    } as Response;
  });
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={cache}>
      <HistoricoPlano obra="OBR-1" usuarioId="u" />
    </QueryClientProvider>,
  );
  return {
    requisicoes,
    liberar: () => {
      falhar = false;
    },
  };
}
it("pagina e retorna à primeira página sem oferecer alterações no histórico", async () => {
  const t = mostrar();
  expect(await screen.findByRole("heading", { name: "Etapa alterada" })).toBeVisible();
  expect(screen.getByRole("cell", { name: "Nome original" })).toBeVisible();
  expect(screen.getByRole("cell", { name: "Nome revisado" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Registros mais antigos" }));
  expect(await screen.findByRole("heading", { name: "Etapa cadastrada" })).toBeVisible();
  expect(t.requisicoes.at(-1)).toContain(`antesDe=${id}`);
  expect(screen.getByRole("button", { name: "Registros mais antigos" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Atualizar histórico" }));
  expect(await screen.findByRole("heading", { name: "Etapa alterada" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Voltar à página anterior" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: /Salvar|Excluir/ })).toBeNull();
});
it("nega leitura sem manter dados visíveis e permite nova tentativa", async () => {
  const t = mostrar({ falhar: true });
  expect(await screen.findByRole("alert")).toHaveTextContent("Seu acesso não permite");
  expect(screen.queryByRole("article")).toBeNull();
  t.liberar();
  fireEvent.click(screen.getByRole("button", { name: "Tentar consultar histórico novamente" }));
  expect(await screen.findByRole("heading", { name: "Etapa alterada" })).toBeVisible();
});
it("avisa sobre formato antigo e preserva campos reconhecidos", async () => {
  mostrar({ legado: true });
  expect(
    await screen.findByText(/Este registro contém informações de formato anterior/),
  ).toBeVisible();
  expect(screen.getByRole("cell", { name: "Nome revisado" })).toBeVisible();
});
