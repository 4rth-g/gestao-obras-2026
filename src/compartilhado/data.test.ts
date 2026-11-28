import { expect, test } from "@jest/globals";
import { dataDeHoje } from "./data.ts";

test.each([
  ["2026-11-28T01:30:00Z", "2026-11-27"],
  ["2026-11-28T02:59:59.999Z", "2026-11-27"],
  ["2026-11-28T03:00:00Z", "2026-11-28"],
  ["2027-01-01T01:00:00Z", "2026-12-31"],
  ["2028-03-01T02:59:59Z", "2028-02-29"],
  ["2028-03-01T03:00:00Z", "2028-03-01"],
])("data civil de Brasília para %s", (instante, esperado) => {
  expect(dataDeHoje(new Date(instante))).toBe(esperado);
});
test("independe do fuso configurado no processo", () => {
  const anterior = process.env.TZ;
  try {
    for (const fuso of ["UTC", "Asia/Tokyo", "America/Los_Angeles"]) {
      process.env.TZ = fuso;
      expect(dataDeHoje(new Date("2026-11-28T01:30:00Z"))).toBe("2026-11-27");
    }
  } finally {
    if (anterior === undefined) delete process.env.TZ;
    else process.env.TZ = anterior;
  }
});
