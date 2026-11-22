/** @jest-environment jsdom */
import { afterEach, expect, it, jest } from "@jest/globals";
import { buscarAtividades } from "./cliente-atividades.ts";
const fetchAnterior = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchAnterior;
});
it("mostra HTTP 502 de resposta vazia, em vez de expor erro de JSON", async () => {
  globalThis.fetch = jest.fn(async () => ({
    status: 502,
    json: async () => {
      throw new SyntaxError("Unexpected end of JSON input");
    },
  })) as never;
  await expect(buscarAtividades("OBR-00001")).rejects.toThrow("HTTP 502");
});
