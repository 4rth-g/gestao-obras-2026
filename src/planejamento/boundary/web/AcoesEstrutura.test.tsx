/** @jest-environment jsdom */
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AcoesEstrutura } from "./AcoesEstrutura.tsx";
const etapa = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  codigo: "PEX-ETA-001",
  versao: 1,
  nome: "Fundação",
  ordem: 1,
  peso: 1,
  inicioPlanejado: "2027-01-04",
  terminoPlanejado: "2027-02-26",
};
const atividade = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  codigo: "PEX-ATI-0001",
  versao: 1,
  nome: "Escavação",
  etapaId: etapa.id,
  peso: 1,
  inicioPlanejado: "2027-01-04",
  terminoPlanejado: "2027-01-08",
  prioridade: "Normal" as const,
  responsavelId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  cancelada: false,
  progresso: 30,
  inicioReal: "2027-01-04",
};
const fetchAnterior = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchAnterior;
  jest.restoreAllMocks();
});
function mostrar(resposta: unknown, tipo: "etapas" | "atividades" = "etapas") {
  const mock = jest.fn(async (_entrada: RequestInfo | URL, opcoes?: RequestInit) => ({
    status: opcoes?.method ? 409 : 200,
    json: async () =>
      opcoes?.method
        ? resposta
        : {
            tipo: "Listadas",
            obra: {
              codigo: "OBR-1",
              nome: "Obra",
              inicioPrevisto: "2027-01-01",
              terminoPrevisto: "2027-12-31",
              situacao: "Em execução",
              podeCadastrar: true,
            },
            etapas: [{ ...etapa, versao: 2, nome: "Nome vigente" }],
          },
  }));
  globalThis.fetch = mock as never;
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <AcoesEstrutura
        obra="OBR-1"
        usuarioId="admin"
        item={tipo === "etapas" ? etapa : atividade}
        tipo={tipo}
        etapas={[etapa]}
      />
    </QueryClientProvider>,
  );
  return mock;
}
describe("Manutenção da estrutura", () => {
  it("preserva dados após conflito e exige recarga explícita", async () => {
    const mock = mostrar({ tipo: "Conflito" });
    fireEvent.click(screen.getByRole("button", { name: "Editar etapa" }));
    fireEvent.change(screen.getByLabelText("Nome na edição"), { target: { value: "Nome local" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByRole("status")).toHaveTextContent("alterado por outra pessoa");
    expect(screen.getByLabelText("Nome na edição")).toHaveValue("Nome local");
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
    jest.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Recarregar dados atuais" }));
    await screen.findByDisplayValue("Nome vigente");
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeEnabled();
    const corpo = JSON.parse(String(mock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(corpo.versao).toBe(1);
    expect(corpo.codigo).toBeUndefined();
  });
  it("não envia exclusão antes de confirmação e mantém Etapa referenciada", async () => {
    const mock = mostrar({ tipo: "EtapaReferenciada" });
    fireEvent.click(screen.getByRole("button", { name: "Excluir etapa" }));
    expect(mock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar exclusão da etapa" }));
    expect(await screen.findByRole("status")).toHaveTextContent("não pode ser excluída");
    expect(mock.mock.calls[0]?.[1]?.method).toBe("DELETE");
  });
  it("valida justificativa de cancelamento antes de enviar", async () => {
    const mock = mostrar({ tipo: "FalhaAoGravar" }, "atividades");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar atividade" }));
    fireEvent.change(screen.getByLabelText("Justificativa do cancelamento"), {
      target: { value: "curto" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar cancelamento da atividade" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Mínimo de 10");
    expect(mock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Justificativa do cancelamento"), {
      target: { value: "Cancelada por revisão técnica do projeto." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar cancelamento da atividade" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Seus dados foram mantidos");
    expect(screen.getByLabelText("Justificativa do cancelamento")).toHaveValue(
      "Cancelada por revisão técnica do projeto.",
    );
  });
});
