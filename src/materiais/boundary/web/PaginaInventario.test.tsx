/** @jest-environment jsdom */
import { test, expect, jest, afterEach } from "@jest/globals";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const requisitar = jest.fn<(url: string, opcoes?: RequestInit) => Promise<Response>>();
jest.unstable_mockModule("../../../web/clienteHttp.ts", () => ({ requisitar }));
const { PaginaInventario } = await import("./PaginaInventario.tsx");
afterEach(() => {
  cleanup();
  requisitar.mockReset();
});
const resposta = (d: unknown) => ({ ok: true, status: 200, json: async () => d }) as Response;
async function preparar(
  solicitar: boolean,
  post: (op: RequestInit) => Promise<Response>,
  sair = false,
) {
  requisitar.mockImplementation(async (url, op) => {
    if (op?.method === "POST") return post(op);
    if (url === "/api/obras") return resposta([{ codigo: "OBRA", nome: "Obra" }]);
    if (url.endsWith("/catalogo"))
      return resposta([{ id: "MAT", descricaoPadronizada: "Cimento" }]);
    if (url.endsWith("/depositos")) return resposta([{ id: "DEP", nome: "Almoxarifado" }]);
    if (url.endsWith("/reservas/atividades"))
      return resposta([{ id: "ATI", codigo: "PEX-1", nome: "Escavação" }]);
    if (url.endsWith("/reservas")) return resposta({ reservas: [] });
    return resposta({
      saldos: [],
      historico: [],
      ajustes: [],
      podeSolicitar: solicitar,
      podeSair: sair,
      podeAprovar: !solicitar,
      encerrada: false,
    });
  });
  const q = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={q}>
      <PaginaInventario />
    </QueryClientProvider>,
  );
  await screen.findByRole("option", { name: "Obra" });
  fireEvent.change(screen.getByLabelText("Obra do inventário"), { target: { value: "OBRA" } });
  await screen.findByRole("group", { name: "Operação de inventário" });
  await screen.findByRole("option", { name: "Almoxarifado" });
  fireEvent.change(screen.getByLabelText("Depósito do inventário"), { target: { value: "DEP" } });
  fireEvent.change(screen.getByLabelText("Material do inventário"), { target: { value: "MAT" } });
  return q;
}
test("Gestor que não solicita ajustes inicia em mínimo e envia ao endpoint correto", async () => {
  const q = await preparar(false, async () => resposta({ tipo: "Sucesso" }));
  expect(screen.getByLabelText("Tipo de operação")).toHaveValue("minimo");
  fireEvent.change(screen.getByLabelText("Estoque mínimo"), { target: { value: "2.125" } });
  fireEvent.submit(
    screen.getByRole("button", { name: "Confirmar operação de inventário" }).closest("form")!,
  );
  await screen.findByRole("status");
  const post = requisitar.mock.calls.find(([, o]) => o?.method === "POST")!;
  expect(post[0]).toBe("/api/materiais/obras/OBRA/inventario/minimo");
  expect(JSON.parse(post[1]!.body as string)).toMatchObject({
    depositoId: "DEP",
    materialId: "MAT",
    estoqueMinimo: "2.125",
  });
  q.clear();
});
test("resposta incerta bloqueia edição e permite repetir exatamente o comando", async () => {
  let tentativa = 0;
  const q = await preparar(true, async () => {
    if (tentativa++ === 0) throw new TypeError("rede");
    return resposta({ tipo: "Sucesso" });
  });
  fireEvent.change(screen.getByLabelText("Saldo físico contado"), { target: { value: "8.125" } });
  fireEvent.change(screen.getByLabelText("Justificativa ou observação"), {
    target: { value: "Contagem física" },
  });
  fireEvent.submit(
    screen.getByRole("button", { name: "Confirmar operação de inventário" }).closest("form")!,
  );
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Saldo físico contado")).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Repetir confirmação anterior" }));
  await waitFor(() => expect(screen.getByLabelText("Saldo físico contado")).toBeEnabled());
  const posts = requisitar.mock.calls.filter(([, o]) => o?.method === "POST");
  expect(posts).toHaveLength(2);
  expect(posts[0]![1]!.body).toBe(posts[1]![1]!.body);
  q.clear();
});

test.each([
  ["Apropriada", "Saída registrada; custo atribuído à atividade."],
  ["Parcialmente apropriada", "Saída registrada; parte do custo ainda aguarda valoração."],
  ["Pendente de valoração", "Saída registrada; valoração financeira pendente."],
])("saída exibe situação financeira real %s", async (situacaoFinanceira, mensagem) => {
  const q = await preparar(
    false,
    async () => resposta({ tipo: "Sucesso", situacaoFinanceira }),
    true,
  );
  fireEvent.change(screen.getByLabelText("Quantidade de saída"), { target: { value: "1" } });
  await screen.findByRole("option", { name: "PEX-1 — Escavação" });
  fireEvent.change(screen.getByLabelText("Atividade da saída"), { target: { value: "ATI" } });
  fireEvent.submit(
    screen.getByRole("button", { name: "Confirmar operação de inventário" }).closest("form")!,
  );
  expect(await screen.findByRole("status")).toHaveTextContent(mensagem!);
  q.clear();
});
