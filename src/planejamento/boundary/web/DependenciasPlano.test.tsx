/** @jest-environment jsdom */
import { afterEach, describe, it, expect, jest } from "@jest/globals";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DependenciasPlano } from "./DependenciasPlano.tsx";
const a = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  versao: 1,
  codigo: "PEX-ATI-0001",
  etapaId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  nome: "Escavação",
  peso: 1,
  prioridade: "Normal",
  responsavelId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  progresso: 0,
  cancelada: false,
  inicioPlanejado: "2027-01-04",
  terminoPlanejado: "2027-01-08",
};
const b = {
  ...a,
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  codigo: "PEX-ATI-0002",
  nome: "Fundação",
};
const dep = {
  id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  versao: 1,
  predecessoraId: a.id,
  sucessoraId: b.id,
  tipo: "Término-Início",
  defasagem: 0,
};
const fetchAnterior = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchAnterior;
  jest.restoreAllMocks();
});
function mostrar(
  resultado: unknown,
  opcoes: {
    existente?: boolean;
    podeManter?: boolean;
    conflito?: boolean;
    excluida?: boolean;
  } = {},
) {
  let servidor: typeof dep | undefined = opcoes.existente ? { ...dep } : undefined;
  const dados = () => ({
    tipo: "Listadas",
    atividades: [a, b],
    dependencias: servidor ? [servidor] : [],
    coerencia: {
      conflitos: opcoes.conflito
        ? [
            {
              dependenciaId: dep.id,
              predecessoraId: a.id,
              sucessoraId: b.id,
              campo: "inicioPlanejado",
              dataInformada: "2027-01-04",
              dataMinima: "2027-01-11",
              diferencaDiasUteis: 5,
            },
          ]
        : [],
      foraCalendario: [],
      ciclo: [],
    },
  });
  const mock = jest.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method) {
      if (init.method === "PATCH")
        servidor = opcoes.excluida ? undefined : { ...dep, versao: 2, defasagem: 3 };
      return { status: 409, json: async () => resultado };
    }
    return { status: 200, json: async () => dados() };
  });
  globalThis.fetch = mock as never;
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <MemoryRouter>
      <QueryClientProvider client={cache}>
        <DependenciasPlano obra="OBR-1" usuarioId="gestor" podeManter={opcoes.podeManter ?? true} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return { mock, cache };
}
describe("Interface de Dependências", () => {
  it("preserva campos após falha de gravação", async () => {
    mostrar({ tipo: "FalhaAoGravar" });
    const form = within(await screen.findByRole("region", { name: "Cadastrar dependência" }));
    fireEvent.change(form.getByLabelText("Defasagem em dias úteis"), { target: { value: "2" } });
    fireEvent.click(form.getByRole("button", { name: "Cadastrar dependência" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Seus dados foram mantidos");
    expect(form.getByLabelText("Defasagem em dias úteis")).toHaveValue(2);
  });
  it("não interpreta defasagem vazia como zero", async () => {
    const { mock } = mostrar({ tipo: "FalhaAoGravar" });
    const form = within(await screen.findByRole("region", { name: "Cadastrar dependência" }));
    fireEvent.change(form.getByLabelText("Defasagem em dias úteis"), { target: { value: "" } });
    fireEvent.click(form.getByRole("button", { name: "Cadastrar dependência" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Informe a defasagem");
    expect(mock.mock.calls.some(([, opcoes]) => opcoes?.method)).toBe(false);
  });
  it("apresenta ciclo rejeitado e mantém a relação proposta no formulário", async () => {
    mostrar({ tipo: "Ciclo", atividadeIds: [a.id, b.id] });
    const form = within(await screen.findByRole("region", { name: "Cadastrar dependência" }));
    fireEvent.change(form.getByLabelText("Atividade predecessora"), { target: { value: b.id } });
    fireEvent.change(form.getByLabelText("Atividade sucessora"), { target: { value: a.id } });
    fireEvent.click(form.getByRole("button", { name: "Cadastrar dependência" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Atividades bloqueadas");
    expect(form.getByLabelText("Atividade predecessora")).toHaveValue(b.id);
    expect(await screen.findByRole("status")).toHaveTextContent("não foi gravada");
  });
  it("conflito de edição mantém campos e exige recarga confirmada", async () => {
    mostrar({ tipo: "Conflito" }, { existente: true });
    fireEvent.click(await screen.findByRole("button", { name: "Editar dependência" }));
    const editor = within(screen.getByRole("region", { name: "Editar dependência" }));
    fireEvent.change(editor.getByLabelText("Defasagem em dias úteis"), { target: { value: "2" } });
    fireEvent.click(editor.getByRole("button", { name: "Salvar alterações da dependência" }));
    expect(await screen.findByRole("status")).toHaveTextContent("alterada por outra pessoa");
    expect(editor.getByLabelText("Defasagem em dias úteis")).toHaveValue(2);
    expect(editor.getByRole("button", { name: "Salvar alterações da dependência" })).toBeDisabled();
    jest.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(editor.getByRole("button", { name: "Recarregar dependência atual" }));
    await screen.findByDisplayValue("3");
    expect(screen.getByRole("button", { name: "Salvar alterações da dependência" })).toBeEnabled();
  });
  it("não perde rascunho se outra pessoa excluir a relação durante uma atualização da lista", async () => {
    const { cache } = mostrar({ tipo: "NaoEncontrada" }, { existente: true, excluida: true });
    fireEvent.click(await screen.findByRole("button", { name: "Editar dependência" }));
    const editor = within(screen.getByRole("region", { name: "Editar dependência" }));
    fireEvent.change(editor.getByLabelText("Defasagem em dias úteis"), { target: { value: "2" } });
    fireEvent.click(editor.getByRole("button", { name: "Salvar alterações da dependência" }));
    await screen.findByRole("status");
    await act(async () => {
      await cache.invalidateQueries({
        queryKey: ["planejamento", "gestor", "dependencias", "OBR-1"],
      });
    });
    expect(editor.getByLabelText("Defasagem em dias úteis")).toHaveValue(2);
    expect(screen.getByRole("region", { name: "Editar dependência" })).toBeVisible();
  });
  it("acesso de consulta mostra conflito e link para a Obra correta sem manutenção", async () => {
    mostrar(null, { existente: true, podeManter: false, conflito: true });
    expect(await screen.findByText(/Diferença: 5 dia/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Consultar Atividade sucessora" })).toHaveAttribute(
      "href",
      `/planejamento?obra=OBR-1#atividade-${b.id}`,
    );
    expect(screen.queryByRole("button", { name: "Cadastrar dependência" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar dependência" })).not.toBeInTheDocument();
  });
});
