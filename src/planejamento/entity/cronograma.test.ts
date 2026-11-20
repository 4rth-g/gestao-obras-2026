import { it, expect } from "@jest/globals";
import type { Atividade, Marco } from "./tipos.ts";
import {
  construirEscalaCronograma,
  posicionarIntervalo,
  posicionarMarco,
  selecionarMarcosCronograma,
  terminoRepresentado,
} from "./cronograma.ts";
const a: Atividade = {
  id: "a",
  codigo: "PEX-ATI-0001",
  etapaId: "e",
  nome: "Atividade",
  peso: 1,
  prioridade: "Normal",
  responsavelId: "u",
  progresso: 0,
  cancelada: false,
  inicioPlanejado: "2027-01-08",
  terminoPlanejado: "2027-01-11",
};
it("usa extremos inclusivos e inclui o fim de semana na escala visual", () => {
  const escala = construirEscalaCronograma([a], [], "2027-01-01");
  expect(escala).toMatchObject({ inicio: "2027-01-08", termino: "2027-01-11", dias: 4 });
  expect(posicionarIntervalo(escala, "2027-01-08", "2027-01-11")).toMatchObject({
    inicio: 0,
    largura: 100,
  });
  expect(posicionarIntervalo(escala, "2027-01-11", "2027-01-11")).toMatchObject({
    inicio: 75,
    largura: 25,
  });
});
it("atividade de um dia ocupa a faixa inteira e Marco fica no centro", () => {
  const escala = construirEscalaCronograma(
    [{ ...a, terminoPlanejado: a.inicioPlanejado }],
    [],
    "2027-01-01",
  );
  expect(escala.dias).toBe(1);
  expect(posicionarIntervalo(escala, a.inicioPlanejado, a.inicioPlanejado)?.largura).toBe(100);
  expect(posicionarMarco(escala, a.inicioPlanejado)).toBe(50);
});
it("amplia escala para datas reais e Marcos sem modificar o plano", () => {
  const atividade = { ...a, inicioReal: "2027-01-04", terminoReal: "2027-01-15", progresso: 100 };
  const marco: Marco = {
    id: "m",
    nome: "Entrega",
    natureza: "Entrega",
    data: "2027-02-01",
    cancelado: false,
  };
  const copia = JSON.stringify({ atividade, marco });
  expect(construirEscalaCronograma([atividade], [marco], "2027-01-01")).toMatchObject({
    inicio: "2027-01-04",
    termino: "2027-02-01",
  });
  expect(JSON.stringify({ atividade, marco })).toBe(copia);
});
it("intervalo selecionado recorta faixas sem alterar as datas originais", () => {
  const escala = construirEscalaCronograma([a], [], "2027-01-01", {
    inicio: "2027-01-09",
    termino: "2027-01-10",
  });
  expect(posicionarIntervalo(escala, a.inicioPlanejado, a.terminoPlanejado)).toEqual({
    inicio: 0,
    largura: 100,
    cortadoInicio: true,
    cortadoFim: true,
  });
  expect(posicionarIntervalo(escala, "2027-01-12", "2027-01-13")).toBeUndefined();
  expect(posicionarMarco(escala, "2027-01-08")).toBeUndefined();
});
it("início real em aberto usa referência visual sem inventar término real", () => {
  const atividade = { ...a, inicioReal: "2027-01-04", progresso: 30 };
  expect(terminoRepresentado(atividade, "2027-01-20")).toBe("2027-01-20");
  expect(atividade).not.toHaveProperty("terminoReal");
  expect(terminoRepresentado(atividade, "2027-01-01")).toBe("2027-01-04");
});
it("plano vazio e limites parciais possuem escala finita", () => {
  expect(construirEscalaCronograma([], [], "2027-01-04").dias).toBe(1);
  expect(construirEscalaCronograma([], [], "2027-01-04", { inicio: "2027-02-01" })).toMatchObject({
    inicio: "2027-02-01",
    termino: "2027-02-01",
  });
  expect(construirEscalaCronograma([], [], "2027-01-04", { termino: "2027-02-01" }).dias).toBe(1);
});
it("intervalo de ano 1 a 9999 mantém no máximo sete marcas sem enumerar dias", () => {
  const escala = construirEscalaCronograma([], [], "2027-01-04", {
    inicio: "0001-01-01",
    termino: "9999-12-31",
  });
  expect(escala.marcas).toHaveLength(7);
  expect(escala.marcas[0]!.data).toBe("0001-01-01");
  expect(escala.marcas.at(-1)!.data).toBe("9999-12-31");
  expect(posicionarIntervalo(escala, "0001-01-01", "9999-12-31")?.largura).toBe(100);
});
it("ignora datas de intervalo inválidas na posição e rejeita limite invertido", () => {
  const escala = construirEscalaCronograma([a], [], "2027-01-04");
  expect(posicionarIntervalo(escala, "2027-02-30", "2027-03-01")).toBeUndefined();
  expect(posicionarIntervalo(escala, "2027-01-11", "2027-01-08")).toBeUndefined();
  expect(() =>
    construirEscalaCronograma([], [], "2027-01-04", {
      inicio: "2027-01-10",
      termino: "2027-01-09",
    }),
  ).toThrow();
});
it("filtra Marcos ligados à Atividade e preserva Marcos gerais pelo período", () => {
  const b = { ...a, id: "b", etapaId: "outra" };
  const marcos: Marco[] = [
    { id: "obra", nome: "Geral", natureza: "Controle", data: "2027-01-10", cancelado: false },
    {
      id: "etapa",
      nome: "Da Etapa",
      natureza: "Entrega",
      data: "2027-01-10",
      etapaId: "e",
      cancelado: false,
    },
    {
      id: "outra",
      nome: "Outra",
      natureza: "Entrega",
      data: "2027-01-10",
      etapaId: "outra",
      cancelado: false,
    },
    {
      id: "a",
      nome: "Da Atividade",
      natureza: "Controle",
      data: "2027-01-10",
      atividadeId: "a",
      cancelado: true,
    },
    {
      id: "b",
      nome: "De outra Atividade",
      natureza: "Controle",
      data: "2027-01-10",
      atividadeId: "b",
      cancelado: false,
    },
    {
      id: "fora",
      nome: "Fora do período",
      natureza: "Entrega",
      data: "2027-02-01",
      cancelado: false,
    },
  ];
  expect(
    selecionarMarcosCronograma(marcos, [a, b], [a], "e", {
      inicio: "2027-01-01",
      termino: "2027-01-31",
    }).map((m) => m.id),
  ).toEqual(["obra", "etapa", "a"]);
});
