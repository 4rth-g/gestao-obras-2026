import { expect, test } from "@jest/globals";

import { ehErroIdentificacaoDuplicada } from "./erro-identificacao-prisma.ts";

// UC-FER-01 / RF-FER-01:
// Identificar conflitos de unicidade durante o cadastro.

test("reconhece identificacao duplicada", () => {
  const erro = {
    code: "P2002",
    meta: {
      target: ["identificacao"],
    },
  };

  expect(ehErroIdentificacaoDuplicada(erro)).toBe(true);
});

test("nao confunde codigo duplicado com identificacao", () => {
  const erro = {
    code: "P2002",
    meta: {
      target: ["codigo"],
    },
  };

  expect(ehErroIdentificacaoDuplicada(erro)).toBe(false);
});

test("reconhece identificacao duplicada no Prisma 7", () => {
  const erro = {
    code: "P2002",
    meta: {
      driverAdapterError: {
        cause: {
          constraint: {
            fields: ['"identificacao"'],
          },
        },
      },
    },
  };

  expect(ehErroIdentificacaoDuplicada(erro)).toBe(true);
});
