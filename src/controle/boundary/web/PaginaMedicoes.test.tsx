/** @jest-environment jsdom */
import { afterEach, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PaginaMedicoes } from "./PaginaMedicoes.tsx";

const fetchAnterior = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchAnterior;
  jest.restoreAllMocks();
});
const atividade = "c349e07c-e471-4cea-bfdd-e6dc34181b1a";
const dados = {
  medicoes: [],
  evidencias: [],
  podeSolicitar: true,
  encerrada: false,
  pedidosConectados: false,
  limiteArquivo: 10485760,
  atividades: [
    {
      id: atividade,
      codigo: "PEX-ATI-0001",
      nome: "Serviço concluído",
      progresso: 100,
      terminoReal: "2026-11-20",
      cancelada: false,
    },
    {
      id: "aberta",
      codigo: "PEX-ATI-0002",
      nome: "Serviço em andamento",
      progresso: 40,
      cancelada: false,
    },
  ],
};
function resposta(ok: boolean, r: unknown, status = ok ? 200 : 500): Response {
  return { ok, status, json: async () => r } as Response;
}
async function mostrar(post: (url: string, op: RequestInit) => Promise<Response>, alteracoes = {}) {
  globalThis.fetch = jest.fn<typeof fetch>(async (url, op) => {
    if (op?.method === "POST") return post(String(url), op);
    return resposta(
      true,
      String(url) === "/api/obras"
        ? [{ codigo: "OBRA", nome: "Obra teste" }]
        : { ...dados, ...alteracoes },
    );
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <PaginaMedicoes />
    </QueryClientProvider>,
  );
  await screen.findByRole("option", { name: "OBRA — Obra teste" });
  fireEvent.change(screen.getByLabelText("Obra da medição"), { target: { value: "OBRA" } });
  await screen.findByRole("heading", { name: "Medições solicitadas" });
}
function selecionar() {
  const arquivo = new File(["%PDF-1.7\n%%EOF"], "servico.pdf", { type: "application/pdf" });
  fireEvent.change(screen.getByLabelText("Evidências do serviço"), {
    target: { files: [arquivo] },
  });
}
async function preencher() {
  fireEvent.change(screen.getByLabelText("Atividade concluída"), { target: { value: atividade } });
  fireEvent.change(screen.getByLabelText("Valor do serviço (R$)"), { target: { value: "123,45" } });
  selecionar();
  await screen.findByText("servico.pdf — Enviada");
}
it("seleção inicia upload antes da confirmação; falha de confirmação preserva chave, arquivos e valor", async () => {
  const enviados: { chaveComando: string; valorCentavos: number; evidencias: string[] }[] = [];
  await mostrar(async (url, op) => {
    if (url.includes("preparacoes"))
      return resposta(true, { tipo: "EvidenciaPreparada", id: "evidencia" });
    enviados.push(JSON.parse(String(op.body)));
    return enviados.length === 1
      ? resposta(false, { tipo: "FalhaAoSolicitar" })
      : resposta(true, { tipo: "MedicaoSolicitada", codigo: "MED-2026-001" });
  });
  await preencher();
  expect(enviados).toHaveLength(0);
  expect(screen.queryByRole("option", { name: /Serviço em andamento/ })).toBeNull();
  const botao = screen.getByRole("button", { name: "Confirmar solicitação de medição" });
  fireEvent.click(botao);
  expect(await screen.findByRole("alert")).toHaveTextContent("Os campos foram preservados");
  expect(screen.getByLabelText("Valor do serviço (R$)")).toHaveValue("123,45");
  expect(screen.getByLabelText("Valor do serviço (R$)")).toBeDisabled();
  fireEvent.click(botao);
  await screen.findByText("Medição MED-2026-001 enviada para decisão.");
  expect(enviados).toHaveLength(2);
  expect(enviados[0]).toEqual(enviados[1]);
  expect(enviados[0]).toMatchObject({ valorCentavos: 12345, evidencias: ["evidencia"] });
});
it("falha de upload permite repetir com a mesma chave sem criar solicitação", async () => {
  const chaves: FormDataEntryValue[] = [];
  await mostrar(async (url, op) => {
    expect(url).toContain("preparacoes");
    chaves.push((op.body as FormData).get("chaveComando")!);
    if (chaves.length === 1) throw new Error("Conexão perdida");
    return resposta(true, { tipo: "EvidenciaPreparada", id: "evidencia" });
  });
  selecionar();
  fireEvent.click(
    await screen.findByRole("button", { name: "Tentar enviar evidências novamente" }),
  );
  await screen.findByText("servico.pdf — Enviada");
  expect(chaves).toHaveLength(2);
  expect(chaves[0]).toBe(chaves[1]);
});
it("upload pendente bloqueia confirmação e cliques repetidos não duplicam solicitação", async () => {
  let liberarUpload!: (r: Response) => void, liberarConfirmacao!: (r: Response) => void;
  let confirmacoes = 0;
  await mostrar(async (url) => {
    if (url.includes("preparacoes"))
      return new Promise((resolve) => {
        liberarUpload = resolve;
      });
    confirmacoes++;
    return new Promise((resolve) => {
      liberarConfirmacao = resolve;
    });
  });
  fireEvent.change(screen.getByLabelText("Atividade concluída"), { target: { value: atividade } });
  fireEvent.change(screen.getByLabelText("Valor do serviço (R$)"), { target: { value: "0" } });
  selecionar();
  const botao = screen.getByRole("button", { name: "Confirmar solicitação de medição" });
  expect(botao).toBeDisabled();
  liberarUpload(resposta(true, { tipo: "EvidenciaPreparada", id: "evidencia" }));
  await waitFor(() => expect(botao).toBeEnabled());
  fireEvent.click(botao);
  fireEvent.click(botao);
  expect(confirmacoes).toBe(1);
  liberarConfirmacao(resposta(true, { tipo: "MedicaoSolicitada", codigo: "MED-2026-001" }));
  await screen.findByText("Medição MED-2026-001 enviada para decisão.");
});
it("rejeita arquivo inválido no cliente e não oferece pedido sem integração", async () => {
  const post = jest.fn<() => Promise<Response>>();
  await mostrar(post);
  expect(screen.queryByLabelText("Pedido de compra de referência (opcional)")).toBeNull();
  fireEvent.change(screen.getByLabelText("Evidências do serviço"), {
    target: { files: [new File(["x"], "x.exe", { type: "application/octet-stream" })] },
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("Envie imagem");
  expect(post).not.toHaveBeenCalled();
});
it("Obra encerrada bloqueia formulário", async () => {
  await mostrar(async () => resposta(true, {}), { encerrada: true });
  expect(screen.getByLabelText("Atividade concluída")).toBeDisabled();
  expect(screen.getByLabelText("Evidências do serviço")).toBeDisabled();
});
it("consulta sem autorização de escrita não oferece formulário de solicitação", async () => {
  await mostrar(async () => resposta(true, {}), { podeSolicitar: false });
  expect(screen.queryByLabelText("Atividade concluída")).toBeNull();
  expect(screen.getByRole("heading", { name: "Medições solicitadas" })).toBeVisible();
});
