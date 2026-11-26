
import test from "node:test";
import assert from "node:assert/strict";

import { ehErroIdentificacaoDuplicada } from
  "./erro-identificacao-prisma.ts";

test("reconhece identificacao duplicada", () => {
  const erro = {
    code: "P2002",
    meta: {
      target: ["identificacao"],
    },
  };

  assert.equal(
    ehErroIdentificacaoDuplicada(erro),
    true
  );
});

test("nao confunde codigo duplicado com identificacao", () => {
  const erro = {
    code: "P2002",
    meta: {
      target: ["codigo"],
    },
  };

  assert.equal(
    ehErroIdentificacaoDuplicada(erro),
    false
  );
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

  assert.equal(
    ehErroIdentificacaoDuplicada(erro),
    true
  );
});
