/** @jest-environment jsdom */
import { afterEach, describe, it, expect, jest } from "@jest/globals";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MarcosPlano } from "./MarcosPlano.tsx";
const etapaId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const original = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  versao: 1,
  nome: "Entrega existente",
  data: "2027-01-09",
  natureza: "Entrega",
  cancelado: false,
  etapaId,
};
const anterior = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = anterior;
  jest.restoreAllMocks();
});
function mostrar(resultado: unknown, podeManter = true) {
  let servidor = { ...original };
  const mock = jest.fn(async (entrada: RequestInfo | URL, opcoes?: RequestInit) => {
    const url = String(entrada);
    if (opcoes?.method) {
      if (opcoes.method === "PATCH") servidor = { ...original, versao: 2, nome: "Nome vigente" };
      if (url.endsWith("/cancelamento")) servidor = { ...original, versao: 2, cancelado: true };
      return { status: 200, json: async () => resultado };
    }
    return {
      status: 200,
      json: async () =>
        url.endsWith("apoios-marcos")
          ? {
              tipo: "ApoiosListados",
              apoios: {
                etapas: [{ id: etapaId, codigo: "PEX-ETA-001", nome: "Fundação" }],
                atividades: [],
              },
            }
          : { tipo: "Listados", marcos: [servidor] },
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
      <MarcosPlano
        obra="OBR-1"
        usuarioId="admin"
        podeManter={podeManter}
        inicio="2027-01-01"
        termino="2027-12-31"
      />
    </QueryClientProvider>,
  );
  return mock;
}
describe("Formulário e resumo de Marcos", () => {
  it("preserva os campos após falha de gravação", async () => {
    mostrar({ tipo: "FalhaAoGravar" });
    await screen.findByText(original.nome);
    const form = within(screen.getByRole("region", { name: "Cadastrar marco" }));
    fireEvent.change(form.getByLabelText("Nome do marco"), { target: { value: "Entrega nova" } });
    fireEvent.click(form.getByRole("button", { name: "Cadastrar marco" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Seus dados foram mantidos");
    expect(form.getByLabelText("Nome do marco")).toHaveValue("Entrega nova");
  });
  it("envia somente o vínculo selecionado, sem campos de formulário ou de autoria", async () => {
    const mock = mostrar({ tipo: "FalhaAoGravar" });
    await screen.findByText(original.nome);
    const form = within(screen.getByRole("region", { name: "Cadastrar marco" }));
    fireEvent.change(form.getByLabelText("Nome do marco"), {
      target: { value: "Marco vinculado" },
    });
    fireEvent.change(form.getByLabelText("Tipo de vínculo do marco"), {
      target: { value: "etapa" },
    });
    await form.findByRole("option", { name: "PEX-ETA-001 — Fundação" });
    fireEvent.change(form.getByLabelText("Vínculo do marco"), { target: { value: etapaId } });
    fireEvent.click(form.getByRole("button", { name: "Cadastrar marco" }));
    await screen.findByRole("status");
    const chamada = mock.mock.calls.find(([, opcoes]) => opcoes?.method === "POST");
    const corpo = JSON.parse(String(chamada?.[1]?.body)) as Record<string, unknown>;
    expect(corpo.etapaId).toBe(etapaId);
    expect(corpo.atividadeId).toBeUndefined();
    expect(corpo.tipoVinculo).toBeUndefined();
    expect(corpo.autorId).toBeUndefined();
  });
  it("acesso de consulta não oferece manutenção nem solicita apoios detalhados", async () => {
    const mock = mostrar(null, false);
    await screen.findByText(original.nome);
    expect(screen.queryByRole("button", { name: "Editar marco" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar marco" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cadastrar marco" })).not.toBeInTheDocument();
    expect(mock.mock.calls.some(([url]) => String(url).endsWith("apoios-marcos"))).toBe(false);
  });
  it("conflito mantém campos e recarrega somente após confirmação", async () => {
    mostrar({ tipo: "Conflito" });
    const nome = await screen.findByText(original.nome);
    const card = within(nome.closest("li")!);
    fireEvent.click(card.getByRole("button", { name: "Editar marco" }));
    fireEvent.change(card.getByLabelText("Nome do marco"), {
      target: { value: "Nome local não salvo" },
    });
    fireEvent.click(card.getByRole("button", { name: "Salvar alterações do marco" }));
    expect(await screen.findByRole("status")).toHaveTextContent("alterado por outra pessoa");
    expect(card.getByLabelText("Nome do marco")).toHaveValue("Nome local não salvo");
    expect(card.getByRole("button", { name: "Salvar alterações do marco" })).toBeDisabled();
    jest.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(card.getByRole("button", { name: "Recarregar marco atual" }));
    await card.findByDisplayValue("Nome vigente");
    expect(card.getByRole("button", { name: "Salvar alterações do marco" })).toBeEnabled();
  });
  it("cancelamento exige confirmação e envia versão sem justificativa artificial", async () => {
    const mock = mostrar({ tipo: "Cancelado" });
    const nome = await screen.findByText(original.nome);
    const card = within(nome.closest("li")!);
    fireEvent.click(card.getByRole("button", { name: "Cancelar marco" }));
    expect(mock.mock.calls.some(([, o]) => o?.method)).toBe(false);
    fireEvent.click(card.getByRole("button", { name: "Confirmar cancelamento do marco" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Marco cancelado.");
    expect(card.queryByRole("button", { name: "Editar marco" })).not.toBeInTheDocument();
    const chamada = mock.mock.calls.find(([url]) => String(url).endsWith("/cancelamento"));
    expect(JSON.parse(String(chamada?.[1]?.body))).toEqual({ versao: 1 });
  });
});
