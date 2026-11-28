import { expect, test } from "@jest/globals";
import { distribuirApropriacoes } from "./apropriacao-material.ts";
import {
  totalizarFinanceiro,
  agruparFinanceiro,
  type LancamentoFinanceiro,
} from "./panorama-financeiro.ts";
const custo: LancamentoFinanceiro = {
  id: "custo",
  codigo: "CUS-1",
  categoria: "Materiais",
  etapaId: null,
  atividadeId: null,
  valorCentavos: 101,
  situacao: "Realizado",
  origem: "Compras",
  data: "2026-11-27",
  estornadoId: null,
};
const parcelas = [
  { id: "a", custoId: "custo", etapaId: "etapa", atividadeId: "atividade1", valorCentavos: 34 },
  { id: "b", custoId: "custo", etapaId: "etapa", atividadeId: "atividade2", valorCentavos: 33 },
];
test("apropria em duas atividades e conserva o custo da Obra sem duplicação", () => {
  const r = distribuirApropriacoes([custo], parcelas);
  expect(totalizarFinanceiro([], r).realizadoCentavos).toBe(101);
  expect(r.find((p) => p.id === "custo")?.valorCentavos).toBe(34);
  expect(agruparFinanceiro([], r).etapas[0]?.realizadoCentavos).toBe(67);
  expect(
    r.filter((p) => p.atividadeId === "atividade1").reduce((n, p) => n + p.valorCentavos, 0),
  ).toBe(34);
  expect(custo.atividadeId).toBeNull();
});
test("estorno original é distribuído sem perder centavos e preserva o total líquido", () => {
  const estorno = {
    ...custo,
    id: "estorno",
    codigo: "EST-1",
    valorCentavos: -37,
    estornadoId: "custo",
  };
  const r = distribuirApropriacoes([custo, estorno], parcelas);
  expect(totalizarFinanceiro([], r).realizadoCentavos).toBe(64);
  expect(r.filter((p) => p.estornadoId).reduce((n, p) => n + p.valorCentavos, 0)).toBe(-37);
  expect(new Set(r.map((p) => p.id)).size).toBe(r.length);
});
test("estorno total anula cada parcela, inclusive o restante não apropriado", () => {
  const r = distribuirApropriacoes(
    [custo, { ...custo, id: "estorno", valorCentavos: -101, estornadoId: "custo" }],
    parcelas,
  );
  expect(agruparFinanceiro([], r).atividades.every((p) => p.realizadoCentavos === 0)).toBe(true);
  expect(totalizarFinanceiro([], r).realizadoCentavos).toBe(0);
});
test("sem apropriação preserva os lançamentos e origem/data para os filtros", () => {
  expect(distribuirApropriacoes([custo], [])).toEqual([custo]);
  expect(
    distribuirApropriacoes([custo], parcelas).every(
      (p) => p.origem === custo.origem && p.data === custo.data,
    ),
  ).toBe(true);
});
test("preço conhecido zero não vira pendência nem valor inventado", () => {
  expect(
    distribuirApropriacoes(
      [{ ...custo, valorCentavos: 0 }],
      [{ ...parcelas[0]!, valorCentavos: 0 }],
    ),
  ).toEqual([]);
});
test.each([-1, 102, Number.MAX_SAFE_INTEGER + 1])(
  "recusa apropriação incompatível %s",
  (valorCentavos) => {
    expect(() => distribuirApropriacoes([custo], [{ ...parcelas[0]!, valorCentavos }])).toThrow();
  },
);

test("estornos de um centavo sucessivos não anulam a mesma parcela duas vezes", () => {
  const original = { ...custo, valorCentavos: 2 };
  const a = parcelas.map((p) => ({ ...p, valorCentavos: 1 }));
  const r = distribuirApropriacoes(
    [
      original,
      { ...original, id: "e1", valorCentavos: -1, estornadoId: "custo" },
      { ...original, id: "e2", valorCentavos: -1, estornadoId: "custo" },
    ],
    a,
  );
  expect(agruparFinanceiro([], r).atividades.every((p) => p.realizadoCentavos === 0)).toBe(true);
  expect(totalizarFinanceiro([], r).realizadoCentavos).toBe(0);
});
