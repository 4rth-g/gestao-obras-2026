/** @jest-environment jsdom */
import { it, expect, jest, afterEach } from "@jest/globals";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PaginaOcorrencias } from "./PaginaOcorrencias.tsx";
const anterior = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = anterior;
  jest.restoreAllMocks();
});
const dados = {
  ocorrencias: [],
  historico: [],
  evidencias: [],
  etapas: [],
  atividades: [],
  podeRegistrar: true,
  podeAlterarSituacao: true,
  encerrada: false,
  financeiroConectado: false,
  repasses: [],
};
async function mostrar(post: (op: RequestInit) => Promise<unknown>) {
  globalThis.fetch = jest.fn<typeof fetch>(async (url, op) => {
    if (op?.method === "POST") return (await post(op)) as Response;
    return {
      ok: true,
      status: 200,
      json: async () =>
        String(url) === "/api/obras" ? [{ codigo: "OBR-1", nome: "Obra de teste" }] : dados,
    } as Response;
  });
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={cache}>
      <PaginaOcorrencias />
    </QueryClientProvider>,
  );
  await screen.findByRole("option", { name: "OBR-1 — Obra de teste" });
  fireEvent.change(screen.getByLabelText("Obra da ocorrência"), { target: { value: "OBR-1" } });
  await screen.findByLabelText("Descrição da ocorrência");
}
it("falha de gravação preserva campos e a chave do comando no reenvio", async () => {
  const enviados: { chaveComando: string; impactoCentavos: number }[] = [];
  await mostrar(async (op) => {
    enviados.push(JSON.parse(String(op.body)));
    return {
      ok: false,
      status: 500,
      json: async () => ({ tipo: "FalhaNaIntegracaoOuGravacao" }),
    };
  });
  fireEvent.change(screen.getByLabelText("Descrição da ocorrência"), {
    target: { value: "Atraso sob análise" },
  });
  fireEvent.change(screen.getByLabelText("Impacto estimado em custo (R$)"), {
    target: { value: "123,45" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Registrar ocorrência" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Os campos foram preservados");
  expect(screen.getByLabelText("Descrição da ocorrência")).toHaveValue("Atraso sob análise");
  expect(screen.getByLabelText("Impacto estimado em custo (R$)")).toHaveValue("123,45");
  fireEvent.click(screen.getByRole("button", { name: "Registrar ocorrência" }));
  await waitFor(() => expect(enviados).toHaveLength(2));
  expect(enviados[0]!.chaveComando).toBe(enviados[1]!.chaveComando);
  expect(enviados[0]!.impactoCentavos).toBe(12345);
});
it("requisição pendente bloqueia cliques repetidos e libera após erro de rede", async () => {
  let rejeitar!: (erro: Error) => void;
  let chamadas = 0;
  await mostrar(() => {
    chamadas++;
    return new Promise((_r, reject) => {
      rejeitar = reject;
    });
  });
  fireEvent.change(screen.getByLabelText("Descrição da ocorrência"), {
    target: { value: "Relato no canteiro" },
  });
  const botao = screen.getByRole("button", { name: "Registrar ocorrência" });
  fireEvent.click(botao);
  fireEvent.click(botao);
  expect(botao).toBeDisabled();
  expect(chamadas).toBe(1);
  await act(async () => rejeitar(new Error("Conexão encerrada")));
  expect(await screen.findByRole("alert")).toHaveTextContent("Os campos foram preservados");
  expect(botao).not.toBeDisabled();
  expect(screen.getByLabelText("Descrição da ocorrência")).toHaveValue("Relato no canteiro");
});
