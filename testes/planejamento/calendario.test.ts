import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  contarDiasUteis,
  dataISOValida,
  diferencaDiasUteis,
  ehDiaUtil,
  instanteISOValido,
  somarDiasUteis,
} from "../../src/planejamento/entity/calendario.ts";

describe("Calendário da instalação", () => {
  for (const data of ["2026-11-19", "2028-02-29", "0001-01-01", "9999-12-31"]) {
    it(`aceita data civil válida: ${data}`, () => assert.equal(dataISOValida(data), true));
  }
  for (const data of [
    "2026-02-29",
    "2026-02-30",
    "2026-13-01",
    "2026-00-10",
    "2026-11-31",
    "2026-1-01",
    "0000-01-01",
    "19/11/2026",
    "2026-11-19T00:00:00Z",
  ]) {
    it(`rejeita data inválida: ${data}`, () => assert.equal(dataISOValida(data), false));
  }
  it("distingue instante com fuso de data civil", () => {
    assert.equal(instanteISOValido("2026-11-19T12:30:00-03:00"), true);
    assert.equal(instanteISOValido("2026-11-19T12:30:00"), false);
    assert.equal(instanteISOValido("2026-02-30T12:30:00Z"), false);
  });
  it("conta datas inclusivas e ignora fim de semana", () => {
    assert.equal(contarDiasUteis("2026-11-06", "2026-11-09"), 2);
    assert.equal(contarDiasUteis("2026-11-07", "2026-11-08"), 0);
    assert.equal(contarDiasUteis("2026-11-09", "2026-11-09"), 1);
    assert.equal(ehDiaUtil("2026-11-07"), false);
    assert.throws(() => contarDiasUteis("2026-11-09", "2026-11-06"));
  });
  it("soma dias úteis nos dois sentidos e atravessa o ano", () => {
    assert.equal(somarDiasUteis("2026-11-06", 1), "2026-11-09");
    assert.equal(somarDiasUteis("2026-11-09", -1), "2026-11-06");
    assert.equal(somarDiasUteis("2026-11-07", 1), "2026-11-09");
    assert.equal(somarDiasUteis("2026-11-08", -1), "2026-11-06");
    assert.equal(somarDiasUteis("2026-11-07", 0), "2026-11-07");
    assert.equal(somarDiasUteis("2026-12-31", 1), "2027-01-01");
  });
  it("retorna diferenças assinadas e impede defasagens fracionárias", () => {
    assert.equal(diferencaDiasUteis("2026-11-06", "2026-11-09"), 1);
    assert.equal(diferencaDiasUteis("2026-11-09", "2026-11-06"), -1);
    assert.equal(diferencaDiasUteis("2026-11-07", "2026-11-08"), 0);
    assert.throws(() => somarDiasUteis("2026-11-19", 0.5));
    assert.throws(() => somarDiasUteis("2026-11-19", Infinity));
    assert.throws(() => somarDiasUteis("2026-02-30", 1));
  });
  it("preserva datas para 801 deslocamentos positivos e negativos", () => {
    for (let dias = -400; dias <= 400; dias++) {
      const destino = somarDiasUteis("2026-11-19", dias);
      assert.equal(somarDiasUteis(destino, -dias), "2026-11-19");
      assert.equal(diferencaDiasUteis("2026-11-19", destino), dias);
    }
  });
});
