import { expect, it } from "@jest/globals";
import { dataDeHoje } from "./data.ts";

it("à noite no Brasil ainda é o mesmo dia, embora em UTC já seja o seguinte", () => {
  process.env.TZ = "America/Maceio";
  expect(dataDeHoje(new Date("2026-11-27T01:30:00Z"))).toBe("2026-11-26");
  expect(dataDeHoje(new Date("2026-11-27T03:00:00Z"))).toBe("2026-11-27");
});
