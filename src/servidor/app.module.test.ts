import { RECEBIMENTO_ALERTAS_FINANCEIROS_CONTROLE } from "../orcamento/api.ts";
import { afterAll, beforeAll, expect, test } from "@jest/globals";
import { Test } from "@nestjs/testing";
import {
  FONTES_DISPONIBILIDADE_PLANEJAMENTO,
  type FonteDisponibilidade,
} from "../planejamento/api.ts";
import { AppModule } from "./app.module.ts";
import { PrismaService } from "./prisma.service.ts";
import { ArmazenamentoService } from "./armazenamento.service.ts";
const valores = {
  DATABASE_URL: "postgres://teste:teste@127.0.0.1:5432/teste",
  S3_ENDPOINT: "http://127.0.0.1:8333",
  S3_BUCKET: "teste",
  S3_ACCESS_KEY: "teste",
  S3_SECRET_KEY: "teste",
  OIDC_EMISSOR: "http://127.0.0.1:8080/realms/teste",
  OIDC_AUDIENCIA: "teste",
};
const anteriores = new Map<string, string | undefined>();
beforeAll(() => {
  for (const [k, v] of Object.entries(valores)) {
    anteriores.set(k, process.env[k]);
    process.env[k] = v;
  }
});
afterAll(() => {
  for (const [k, v] of anteriores) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
test("a composição real dos módulos resolve os contratos de integração sem conectar infraestrutura", async () => {
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ executor: {}, cliente: {}, transacionar: async (f: () => Promise<unknown>) => f() })
    .overrideProvider(ArmazenamentoService)
    .useValue({})
    .compile();
  try {
    expect(modulo.get(AppModule)).toBeDefined();
    expect(modulo.get(RECEBIMENTO_ALERTAS_FINANCEIROS_CONTROLE)).toBeDefined();
    const fontes = modulo.get<readonly FonteDisponibilidade[]>(FONTES_DISPONIBILIDADE_PLANEJAMENTO);
    expect(fontes.map((f) => f.origem)).toEqual([
      "Pessoas e Equipes",
      "Materiais e Estoque",
      "Ferramentas e Maquinário",
    ]);
    expect(new Set(fontes).size).toBe(3);
  } finally {
    await modulo.close();
  }
});
