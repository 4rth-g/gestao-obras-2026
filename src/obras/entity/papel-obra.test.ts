import { describe, expect, it } from "@jest/globals";
import { papelObraValido } from "./papel-obra.ts";

describe("papelObraValido", () => {
  it.each([
    "Gestor da obra",
    "Responsável técnico",
    "Responsável financeiro",
    "Integrante da equipe",
    "Cliente",
  ])("aceita o papel %s", (papel) => {
    expect(papelObraValido(papel)).toBe(true);
  });

  it.each([
    "gestor da obra",
    "responsável técnico",
    "responsável financeiro",
    "integrante da equipe",
    "cliente",
    "",
    "qualquer outro papel",
  ])("rejeita o papel %s", (papel) => {
    expect(papelObraValido(papel)).toBe(false);
  });
});
