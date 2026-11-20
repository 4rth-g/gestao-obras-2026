/** @jest-environment jsdom */
import { afterEach, it, expect, jest } from "@jest/globals";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LinhasBasePlano } from "./LinhasBasePlano.tsx";
const anterior = globalThis.fetch;
function resposta(corpo: unknown, status = 200) {
  return { status, ok: status >= 200 && status < 300, json: async () => corpo } as Response;
}
afterEach(() => {
  globalThis.fetch = anterior;
  jest.restoreAllMocks();
});
const plano = { codigoObra: "OBR-1", etapas: [], atividades: [], dependencias: [], marcos: [] };
function mostrar(op: { invalido?: boolean; conflito?: boolean; leitura?: boolean } = {}) {
  let aprovacoes = 0;
  globalThis.fetch = jest.fn<typeof fetch>(async (url, init) => {
    const caminho = String(url);
    if (String(url).endsWith("/impedimentos"))
      return {
        ok: true,
        status: 200,
        json: async () => ({
          tipo: "ImpedimentosConsultados",
          consultadoEm: "2026-11-20T18:00:00Z",
          eventos: [],
          fontes: [],
        }),
      } as Response;
    if (init?.method === "POST") {
      aprovacoes++;
      return resposta(
        { tipo: op.conflito ? "Conflito" : "FalhaAoGravar" },
        op.conflito ? 409 : 500,
      );
    }
    if (caminho.endsWith("/previa"))
      return resposta({
        tipo: "Previa",
        revisao: "a".repeat(64),
        plano,
        problemas: op.invalido
          ? [
              {
                codigo: "ATIVIDADE_INVALIDA",
                entidade: "Atividade",
                itemId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                mensagem: "Responsável deve ter vínculo ativo na Obra.",
              },
            ]
          : [],
      });
    return resposta({ tipo: "LinhasListadas", linhas: [] });
  });
  const cliente = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <MemoryRouter>
      <QueryClientProvider client={cliente}>
        <LinhasBasePlano obra="OBR-1" usuarioId="u" podeAprovar={!op.leitura} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return () => aprovacoes;
}
it("só oferece confirmação depois da validação e preserva nome após falha", async () => {
  const contar = mostrar();
  expect(screen.queryByRole("button", { name: "Aprovar linha de base" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Validar plano" }));
  const input = await screen.findByLabelText("Nome da linha de base");
  fireEvent.change(input, { target: { value: "Plano inicial" } });
  fireEvent.click(screen.getByRole("button", { name: "Aprovar linha de base" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Seus dados foram mantidos");
  expect(input).toHaveValue("Plano inicial");
  expect(contar()).toBe(1);
});
it("mostra erro e link ao item, sem confirmação de plano inválido", async () => {
  const contar = mostrar({ invalido: true });
  fireEvent.click(screen.getByRole("button", { name: "Validar plano" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Responsável deve ter vínculo ativo");
  expect(screen.getByRole("link", { name: /Revisar/ })).toHaveAttribute(
    "href",
    "/planejamento?obra=OBR-1#atividade-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  );
  expect(screen.queryByRole("button", { name: "Aprovar linha de base" })).toBeNull();
  expect(contar()).toBe(0);
});
it("prévia desatualizada exige nova validação antes de reenviar", async () => {
  const contar = mostrar({ conflito: true });
  fireEvent.click(screen.getByRole("button", { name: "Validar plano" }));
  fireEvent.change(await screen.findByLabelText("Nome da linha de base"), {
    target: { value: "Nome mantido" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Aprovar linha de base" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Valide novamente");
  expect(screen.queryByLabelText("Nome da linha de base")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Validar plano" }));
  expect(await screen.findByLabelText("Nome da linha de base")).toHaveValue("Nome mantido");
  expect(contar()).toBe(1);
});
it("consulta não oferece operações de aprovação", async () => {
  const contar = mostrar({ leitura: true });
  expect(await screen.findByText("A Obra ainda não possui linhas de base.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Validar plano" })).toBeNull();
  expect(contar()).toBe(0);
});
