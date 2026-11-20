/** @jest-environment jsdom */
import { it, expect, jest } from "@jest/globals";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { CronogramaBarras } from "./CronogramaBarras.tsx";
const a = {
  id: "a",
  codigo: "PEX-ATI-0001",
  etapaId: "e",
  nome: "Escavação",
  peso: 1,
  prioridade: "Normal" as const,
  responsavelId: "u",
  progresso: 40,
  cancelada: false,
  inicioPlanejado: "2027-01-04",
  terminoPlanejado: "2027-01-08",
  inicioReal: "2027-01-05",
};
it("apresenta planejado, real em aberto, progresso e ação sem depender apenas de cor", () => {
  const abrir = jest.fn();
  render(
    <CronogramaBarras
      atividades={[a]}
      marcos={[]}
      hoje="2027-01-07"
      inicio=""
      termino=""
      situacoes={{ a: "Em andamento" }}
      podeAtualizarIds={[a.id]}
      ocupado={false}
      aoAbrir={abrir}
    />,
  );
  expect(screen.getByText("Planejado: 2027-01-04 a 2027-01-08")).toBeVisible();
  expect(screen.getByText("Real: 2027-01-05 em aberto (referência 2027-01-07)")).toBeVisible();
  expect(screen.getByText(/Progresso: 40%/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Atualizar progresso" }));
  expect(abrir).toHaveBeenCalledWith("a");
});
it("consulta e cancelamento não oferecem edição e Marco conserva descrição textual", () => {
  render(
    <CronogramaBarras
      atividades={[{ ...a, cancelada: true }]}
      marcos={[
        {
          id: "m",
          nome: "Entrega final",
          data: "2027-01-08",
          natureza: "Entrega",
          cancelado: true,
        },
      ]}
      hoje="2027-01-09"
      inicio=""
      termino=""
      situacoes={{ a: "Cancelada" }}
      podeAtualizarIds={[]}
      ocupado={false}
      aoAbrir={() => {}}
    />,
  );
  expect(screen.getByRole("button", { name: "Consultar atualizações" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Atualizar progresso" })).toBeNull();
  expect(screen.getByText(/Cancelada · Progresso/)).toBeVisible();
  expect(screen.getByText("Marco: Entrega final")).toBeVisible();
});
it("datas reais concluídas são apresentadas sem estado aberto", () => {
  render(
    <CronogramaBarras
      atividades={[{ ...a, progresso: 100, terminoReal: "2027-01-09" }]}
      marcos={[]}
      hoje="2027-01-12"
      inicio=""
      termino=""
      situacoes={{ a: "Concluída" }}
      podeAtualizarIds={[]}
      ocupado
      aoAbrir={() => {}}
    />,
  );
  const regiao = screen.getByRole("region", { name: "Cronograma em barras" });
  expect(within(regiao).getByText("Real: 2027-01-05 a 2027-01-09")).toBeVisible();
  expect(within(regiao).getByRole("button", { name: "Consultar atualizações" })).toBeDisabled();
});
