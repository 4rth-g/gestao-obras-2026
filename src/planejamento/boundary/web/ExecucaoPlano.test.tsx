/** @jest-environment jsdom */
import { it, expect, jest, afterEach } from "@jest/globals";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ExecucaoPlano } from "./ExecucaoPlano.tsx";
const e = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  u = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const a = {
  id,
  versao: 1,
  codigo: "PEX-ATI-0001",
  etapaId: e,
  nome: "Escavação",
  peso: 1,
  prioridade: "Normal",
  responsavelId: u,
  progresso: 40,
  cancelada: false,
  inicioPlanejado: "2027-01-04",
  terminoPlanejado: "2027-01-08",
  inicioReal: "2027-01-04",
};
const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
  jest.restoreAllMocks();
});
function mostrar(
  op: { cliente?: boolean; completa?: boolean; conflito?: boolean; justificativa?: boolean } = {},
) {
  const posts: unknown[] = [];
  let versao = 1;
  const atividade = { ...a, ...(op.completa ? { progresso: 100, terminoReal: "2027-01-08" } : {}) };
  const obra = {
    codigo: "OBR-1",
    nome: "Obra",
    inicioPrevisto: "2027-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    podeCadastrar: true,
  };
  const plano = {
    codigoObra: "OBR-1",
    etapas: [
      {
        id: e,
        codigo: "PEX-ETA-001",
        nome: "Fundação",
        ordem: 1,
        peso: 1,
        inicioPlanejado: "2027-01-04",
        terminoPlanejado: "2027-02-26",
      },
    ],
    atividades: [
      atividade,
      {
        ...a,
        id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        codigo: "PEX-ATI-0002",
        nome: "Montagem",
        prioridade: "Alta",
      },
    ],
    dependencias: [],
    marcos: [],
  };
  const resposta = (corpo: unknown, status = 200) =>
    ({ status, ok: status >= 200 && status < 300, json: async () => corpo }) as Response;
  globalThis.fetch = jest.fn<typeof fetch>(async (url, init) => {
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
      posts.push(JSON.parse(String(init.body)));
      if (op.conflito) {
        versao = 2;
        return resposta({ tipo: "Conflito" }, 409);
      }
      if (op.justificativa)
        return resposta(
          {
            tipo: "CamposInvalidos",
            erros: {
              justificativa: "Reduzir o progresso exige justificativa de 10 a 500 caracteres.",
            },
          },
          400,
        );
      return resposta({ tipo: "FalhaAoGravar" }, 500);
    }
    if (String(url).endsWith("/progresso"))
      return resposta({
        tipo: "ProgressoConsultado",
        atividade: { ...atividade, versao, progresso: versao === 2 ? 60 : atividade.progresso },
        atualizacoes: [],
        podeAtualizar: true,
      });
    return resposta(
      op.cliente
        ? {
            tipo: "ResumoExecucao",
            obra,
            hoje: "2027-01-06",
            indicadores: { progressoGeral: 40, atividadesAtrasadas: 0 },
            marcos: [],
          }
        : {
            tipo: "ExecucaoConsultada",
            obra,
            hoje: "2027-01-06",
            plano,
            indicadores: { progressoGeral: 40, atividadesAtrasadas: 0 },
            progressoEtapas: [{ etapaId: e, progresso: 40 }],
            situacoes: Object.fromEntries(plano.atividades.map((x) => [x.id, "Em andamento"])),
            podeAtualizarIds: [id],
          },
    );
  });
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={cliente}>
      <ExecucaoPlano obra="OBR-1" usuarioId={u} />
    </QueryClientProvider>,
  );
  return posts;
}
async function abrir() {
  fireEvent.click(await screen.findByRole("button", { name: "Atualizar progresso" }));
  return await screen.findByRole("region", { name: "Progresso da Atividade" });
}
it("progresso em branco não vira zero nem envia requisição", async () => {
  const posts = mostrar();
  const editor = await abrir();
  fireEvent.change(within(editor).getByLabelText("Novo progresso (%)"), { target: { value: "" } });
  fireEvent.click(within(editor).getByRole("button", { name: "Salvar progresso" }));
  expect(await within(editor).findByRole("alert")).toHaveTextContent("Informe o progresso");
  expect(posts).toEqual([]);
});
it("redução mostra justificativa obrigatória e mantém dados inválidos", async () => {
  mostrar({ justificativa: true });
  const editor = await abrir();
  fireEvent.change(within(editor).getByLabelText("Novo progresso (%)"), {
    target: { value: "20" },
  });
  expect(within(editor).getByLabelText("Justificativa (obrigatória para redução)")).toBeVisible();
  fireEvent.click(within(editor).getByRole("button", { name: "Salvar progresso" }));
  expect(await within(editor).findByRole("alert")).toHaveTextContent("10 a 500");
  expect(within(editor).getByLabelText("Novo progresso (%)")).toHaveValue(20);
});
it("reabrir atividade concluída não reenvia término escondido e preserva falha", async () => {
  const posts = mostrar({ completa: true });
  const editor = await abrir();
  fireEvent.change(within(editor).getByLabelText("Novo progresso (%)"), {
    target: { value: "50" },
  });
  fireEvent.change(within(editor).getByLabelText("Justificativa (obrigatória para redução)"), {
    target: { value: "Correção de medição anterior" },
  });
  fireEvent.click(within(editor).getByRole("button", { name: "Salvar progresso" }));
  expect(await within(editor).findByRole("alert")).toHaveTextContent("Seus dados foram mantidos");
  expect(posts).toHaveLength(1);
  expect(posts[0]).not.toHaveProperty("terminoReal");
  expect(within(editor).getByLabelText("Novo progresso (%)")).toHaveValue(50);
});
it("conflito preserva valor e recarga confirmada exibe versão atual", async () => {
  mostrar({ conflito: true });
  const editor = await abrir();
  fireEvent.change(within(editor).getByLabelText("Novo progresso (%)"), {
    target: { value: "55" },
  });
  fireEvent.click(within(editor).getByRole("button", { name: "Salvar progresso" }));
  expect(await within(editor).findByRole("alert")).toHaveTextContent("alterada por outra pessoa");
  expect(within(editor).getByLabelText("Novo progresso (%)")).toHaveValue(55);
  jest.spyOn(window, "confirm").mockReturnValue(true);
  fireEvent.click(within(editor).getByRole("button", { name: "Recarregar progresso atual" }));
  await screen.findByDisplayValue("60");
  expect(screen.getByLabelText("Novo progresso (%)")).toHaveValue(60);
});
it("filtros combinam prioridade e intervalo e não alteram indicadores", async () => {
  mostrar();
  await screen.findByText("PEX-ATI-0001 — Escavação");
  fireEvent.change(screen.getByLabelText("Prioridade no cronograma"), {
    target: { value: "Alta" },
  });
  expect(screen.queryByText("PEX-ATI-0001 — Escavação")).toBeNull();
  expect(screen.getByText("PEX-ATI-0002 — Montagem")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Início do intervalo planejado"), {
    target: { value: "2027-02-01" },
  });
  expect(screen.getByText("0 Atividade(s) no cronograma.")).toBeVisible();
  expect(screen.getByRole("region", { name: "Indicadores da Obra" })).toHaveTextContent("40%");
  fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
  expect(screen.getByText("2 Atividade(s) no cronograma.")).toBeVisible();
});
it("Cliente vê indicadores e Marcos sem cronograma ou edição", async () => {
  const posts = mostrar({ cliente: true });
  expect(await screen.findByRole("region", { name: "Indicadores da Obra" })).toHaveTextContent(
    "40%",
  );
  expect(screen.queryByRole("region", { name: "Cronograma de Atividades" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Atualizar progresso" })).toBeNull();
  expect(posts).toEqual([]);
});

it("alternar barras/lista preserva filtros e formulário aberto", async () => {
  mostrar();
  await screen.findByText("PEX-ATI-0001 — Escavação");
  fireEvent.click(screen.getByRole("button", { name: "Barras" }));
  expect(screen.getByRole("region", { name: "Cronograma em barras" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Atualizar progresso" }));
  fireEvent.change(await screen.findByLabelText("Novo progresso (%)"), { target: { value: "55" } });
  fireEvent.click(screen.getByRole("button", { name: "Lista" }));
  expect(screen.getByLabelText("Novo progresso (%)")).toHaveValue(55);
  fireEvent.change(screen.getByLabelText("Prioridade no cronograma"), {
    target: { value: "Alta" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Barras" }));
  expect(
    within(screen.getByRole("region", { name: "Cronograma em barras" })).queryByText(
      "PEX-ATI-0001 — Escavação",
    ),
  ).toBeNull();
  expect(screen.getByText("PEX-ATI-0002 — Montagem")).toBeVisible();
  expect(screen.getByLabelText("Novo progresso (%)")).toHaveValue(55);
});

it("intervalo invertido em barras mostra erro sem derrubar a execução", async () => {
  mostrar();
  await screen.findByText("PEX-ATI-0001 — Escavação");
  fireEvent.click(screen.getByRole("button", { name: "Barras" }));
  fireEvent.change(screen.getByLabelText("Início do intervalo planejado"), {
    target: { value: "2027-02-01" },
  });
  fireEvent.change(screen.getByLabelText("Fim do intervalo planejado"), {
    target: { value: "2027-01-01" },
  });
  expect(screen.getByRole("alert")).toHaveTextContent(
    "O fim do intervalo deve ser igual ou posterior",
  );
  expect(screen.queryByRole("region", { name: "Cronograma em barras" })).toBeNull();
  expect(screen.getByRole("region", { name: "Indicadores da Obra" })).toBeVisible();
});
