/** @jest-environment jsdom */
import { it, expect, jest, afterEach } from "@jest/globals";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ImpedimentosPlano } from "./ImpedimentosPlano.tsx";
const anterior = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = anterior;
  jest.restoreAllMocks();
});
const dados = {
  tipo: "ImpedimentosConsultados",
  consultadoEm: "2026-11-20T18:00:00Z",
  eventos: [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      obra: "OBR-1",
      atividadeId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      tipo: "OcorrenciaPrazo",
      chaveOrigem: "OC-1",
      descricao: "Chuva interrompe a escavação",
      inicio: "2027-01-04",
      termino: "2027-01-08",
      origem: "Controle Operacional da Obra",
      autorId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      instante: "2026-11-20T18:00:00Z",
    },
  ],
  fontes: [
    {
      origem: "Materiais e Estoque",
      situacao: "Indisponivel",
      motivo: "Limite de consulta excedido.",
    },
    {
      origem: "Pessoas e Equipes",
      situacao: "Disponivel",
      impedimentos: [
        {
          chaveOrigem: "PES-1",
          atividadeId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          recurso: { id: "P-1", nome: "Equipe de escavação" },
          tipo: "Conflito",
          descricao: "Alocação simultânea em outra atividade",
          inicio: "2027-01-04",
          termino: "2027-01-08",
        },
      ],
    },
  ],
};
function mostrar(responder: () => { ok: boolean; status: number; json: () => Promise<unknown> }) {
  globalThis.fetch = jest.fn<typeof fetch>(async () => responder() as Response);
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={cliente}>
      <ImpedimentosPlano obra="OBR-1" usuarioId="u" />
    </QueryClientProvider>,
  );
}
it("falha parcial mantém recurso e evento visíveis e sinaliza ausência de confirmação", async () => {
  mostrar(() => ({ ok: true, status: 200, json: async () => dados }));
  expect(await screen.findByText("Chuva interrompe a escavação")).toBeVisible();
  expect(screen.getByText("Conflito: Equipe de escavação")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent(
    "A ausência de impedimentos não foi confirmada",
  );
  expect(screen.getAllByText(/Período: 2027-01-04 a 2027-01-08/, { exact: false })).toHaveLength(2);
});
it("falha na API oferece nova consulta sem alegar disponibilidade", async () => {
  let falhar = true;
  mostrar(() => ({ ok: !falhar, status: falhar ? 500 : 200, json: async () => dados }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível consultar");
  falhar = false;
  fireEvent.click(screen.getByRole("button", { name: "Tentar consultar impedimentos novamente" }));
  expect(await screen.findByText("Chuva interrompe a escavação")).toBeVisible();
});
it("fontes ausentes são distintas de consulta bem sucedida sem impedimentos", async () => {
  mostrar(() => ({
    ok: true,
    status: 200,
    json: async () => ({
      ...dados,
      eventos: [],
      fontes: [
        {
          origem: "Materiais e Estoque",
          situacao: "Indisponivel",
          motivo: "Módulo ainda não conectado.",
        },
      ],
    }),
  }));
  expect(
    await screen.findByText("Nenhum evento de impedimento recebido para esta Obra."),
  ).toBeVisible();
  expect(screen.queryByText("Nenhum impedimento informado pela fonte nesta consulta.")).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("Módulo ainda não conectado");
});
