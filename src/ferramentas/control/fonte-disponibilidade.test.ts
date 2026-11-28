import { expect, test } from "@jest/globals";
import {
  fonteDisponibilidadeMaquinario,
  type AgendaDisponibilidadeMaquinario,
} from "./fonte-disponibilidade.ts";
const pedido = {
  obra: "OBRA",
  atividades: [{ id: "atividade", inicioPlanejado: "2027-01-04", terminoPlanejado: "2027-01-08" }],
};
const item = { id: "item", nome: "Betoneira", ativo: true };
const propria: AgendaDisponibilidadeMaquinario = {
  id: "propria",
  itemId: "item",
  obraCodigo: "OBRA",
  atividadeId: "atividade",
  tipo: "Reserva",
  inicio: "2027-01-04",
  fim: "2027-01-08",
  naturezaBloqueio: null,
  retiradaEm: null,
  devolvidaEm: null,
};
const consultar = (agenda: AgendaDisponibilidadeMaquinario[], ativo = true) =>
  fonteDisponibilidadeMaquinario({
    consultar: async () => ({ itens: [{ ...item, ativo }], agenda }),
  }).consultar(pedido, new AbortController().signal);
test("reserva própria e alocação na mesma Atividade não são conflito", async () => {
  expect(await consultar([propria, { ...propria, id: "alocacao", tipo: "Alocação" }])).toEqual({
    tipo: "Consultada",
    impedimentos: [],
  });
});
test("manutenção sobreposta ao plano aparece só no intervalo afetado", async () => {
  expect(
    await consultar([
      propria,
      {
        ...propria,
        id: "bloqueio",
        tipo: "Bloqueio",
        atividadeId: null,
        obraCodigo: null,
        naturezaBloqueio: "Manutenção",
        inicio: "2027-01-06",
        fim: "2027-01-10",
      },
    ]),
  ).toMatchObject({
    impedimentos: [
      {
        tipo: "Indisponibilidade",
        inicio: "2027-01-06",
        termino: "2027-01-08",
        descricao: "Item com manutenção no período planejado.",
      },
    ],
  });
});
test("agenda alheia é conflito sem revelar seu contexto ou operador", async () => {
  const r = await consultar([
    propria,
    {
      ...propria,
      id: "externa",
      obraCodigo: "OBRA-SECRETA",
      atividadeId: "ATIVIDADE-SECRETA",
      tipo: "Alocação",
    },
  ]);
  expect(r).toMatchObject({ impedimentos: [{ tipo: "Conflito", atividadeId: "atividade" }] });
  expect(JSON.stringify(r)).not.toMatch(/OBRA-SECRETA|ATIVIDADE-SECRETA|operador/);
});
test("reprogramação fora da agenda identifica lacunas, inclusive fim de semana", async () => {
  expect(await consultar([{ ...propria, inicio: "2027-01-05", fim: "2027-01-07" }])).toMatchObject({
    impedimentos: [
      { inicio: "2027-01-04", termino: "2027-01-04" },
      { inicio: "2027-01-08", termino: "2027-01-08" },
    ],
  });
});
test("intervalos consecutivos cobrem o plano sem lacuna artificial", async () => {
  expect(
    await consultar([
      { ...propria, fim: "2027-01-06" },
      { ...propria, id: "seguinte", inicio: "2027-01-07" },
    ]),
  ).toEqual({ tipo: "Consultada", impedimentos: [] });
});
test("ignora agenda não sobreposta e recursos sem vínculo com a Atividade", async () => {
  expect(
    await consultar([
      propria,
      { ...propria, id: "futura", obraCodigo: "OUTRA", inicio: "2027-01-09", fim: "2027-01-10" },
    ]),
  ).toEqual({ tipo: "Consultada", impedimentos: [] });
  expect(await consultar([{ ...propria, obraCodigo: "OUTRA" }])).toEqual({
    tipo: "Consultada",
    impedimentos: [],
  });
});
test("item inativo e retirada alheia sem devolução impedem o período planejado", async () => {
  expect(await consultar([propria], false)).toMatchObject({
    impedimentos: [{ descricao: "Item de maquinário está inativo." }],
  });
  expect(
    await consultar([
      propria,
      {
        ...propria,
        id: "retida",
        tipo: "Alocação",
        obraCodigo: "OUTRA",
        inicio: "2026-01-01",
        fim: "2026-01-02",
        retiradaEm: "2026-01-01T10:00:00Z",
      },
    ]),
  ).toMatchObject({
    impedimentos: [{ tipo: "Conflito", inicio: "2027-01-04", termino: "2027-01-08" }],
  });
});
test("cancelamento durante leitura impede resultado parcial como sucesso", async () => {
  const c = new AbortController();
  const f = fonteDisponibilidadeMaquinario({
    consultar: async () => {
      c.abort();
      return { itens: [item], agenda: [propria] };
    },
  });
  await expect(f.consultar(pedido, c.signal)).rejects.toThrow();
});
