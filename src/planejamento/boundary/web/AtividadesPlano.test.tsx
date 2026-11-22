/** @jest-environment jsdom */
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AtividadesPlano } from "./AtividadesPlano.tsx";
const responsavelId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const etapa = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  codigo: "PEX-ETA-001",
  nome: "Fundação",
  ordem: 1,
  peso: 1,
  inicioPlanejado: "2027-01-04",
  terminoPlanejado: "2027-02-26",
};
const fetchAnterior = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchAnterior;
});
function mostrar(resposta: unknown, podeCadastrar = true) {
  const mock = jest.fn(async (entrada: RequestInfo | URL, opcoes?: RequestInit) => {
    if (opcoes?.method === "POST") return { status: 500, json: async () => resposta };
    return {
      status: 200,
      json: async () =>
        String(entrada).endsWith("responsaveis-planejamento")
          ? {
              tipo: "ResponsaveisListados",
              responsaveis: [{ id: responsavelId, papeis: ["Integrante da equipe"] }],
            }
          : { tipo: "Listadas", atividades: [] },
    };
  });
  globalThis.fetch = mock as never;
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <AtividadesPlano
        codigo="OBR-00001"
        usuarioId="admin"
        etapas={[etapa]}
        podeCadastrar={podeCadastrar}
      />
    </QueryClientProvider>,
  );
  return mock;
}
async function preencher() {
  await screen.findByRole("option", { name: `${responsavelId} — Integrante da equipe` });
  fireEvent.change(screen.getByLabelText("Nome da atividade"), { target: { value: "Escavação" } });
  fireEvent.change(screen.getByLabelText("Responsável pela atividade"), {
    target: { value: responsavelId },
  });
}
describe("Atividades do plano", () => {
  it("preserva campos quando a gravação falha", async () => {
    mostrar({ tipo: "FalhaAoGravar" });
    await preencher();
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar atividade" }));
    expect(await screen.findByText(/Seus dados foram mantidos/)).toBeVisible();
    expect(screen.getByLabelText("Nome da atividade")).toHaveValue("Escavação");
    expect(screen.getByLabelText("Responsável pela atividade")).toHaveValue(responsavelId);
  });
  it("exibe vínculo revogado no campo correto sem perder os dados", async () => {
    mostrar({ tipo: "CamposInvalidos", erros: { responsavelId: "O vínculo foi revogado." } });
    await preencher();
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar atividade" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("O vínculo foi revogado.");
    expect(screen.getByLabelText("Responsável pela atividade")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByLabelText("Nome da atividade")).toHaveValue("Escavação");
  });
  it("acesso de consulta não carrega candidatos nem oferece cadastro", async () => {
    const mock = mostrar(null, false);
    await screen.findByText("A Obra ainda não possui Atividades.");
    expect(screen.queryByRole("button", { name: "Cadastrar atividade" })).not.toBeInTheDocument();
    expect(mock.mock.calls.some(([url]) => String(url).endsWith("responsaveis-planejamento"))).toBe(
      false,
    );
  });
});
