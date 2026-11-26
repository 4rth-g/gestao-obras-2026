import { expect, test } from "@jest/globals";
import { diariaParaCentavos, diariaParaDecimal } from "./diaria.ts";

// UC-FER-01 / RF-FER-01 — Precisão monetária.
test("preserva diaria comum", () => {
  expect(diariaParaCentavos(80.29)).toBe(8029);
  expect(diariaParaDecimal(80.29)).toBe("80.29");
});

test("preserva centavos em valor extremo", () => {
  expect(diariaParaCentavos(80000000000000.1)).toBe(8000000000000010);

  expect(diariaParaDecimal(80000000000000.1)).toBe("80000000000000.10");
});

test("rejeita mais de duas casas decimais", () => {
  expect(() => diariaParaCentavos(0.001)).toThrow(RangeError);
});

test("rejeita centavos acima do limite seguro", () => {
  expect(() => diariaParaCentavos(90071992547409.92)).toThrow(RangeError);
});

test("preserva diaria ausente", () => {
  expect(diariaParaDecimal(null)).toBeNull();
});
