import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  identificarConflitosDatas,
  ordenarAtividades,
} from "../../src/planejamento/entity/dependencias.ts";
import { atividade, dependencia, plano } from "./dados.ts";

describe("Dependências (RF-PEX-11 a 15)", () => {
  it("ordena um grafo com ramos e atividades independentes", () => {
    const resultado = ordenarAtividades(
      ["C", "B", "A", "D"],
      [
        dependencia({ predecessoraId: "A", sucessoraId: "B" }),
        dependencia({ id: "d2", predecessoraId: "B", sucessoraId: "C" }),
      ],
    );
    assert.equal(resultado.tipo, "Ordenadas");
    if (resultado.tipo === "Ordenadas") {
      assert.ok(resultado.atividadeIds.indexOf("A") < resultado.atividadeIds.indexOf("B"));
      assert.ok(resultado.atividadeIds.indexOf("B") < resultado.atividadeIds.indexOf("C"));
      assert.ok(resultado.atividadeIds.includes("D"));
    }
  });
  it("detecta ciclo indireto e autorreferência", () => {
    const ida = dependencia({ predecessoraId: "A", sucessoraId: "B" });
    const volta = dependencia({ predecessoraId: "B", sucessoraId: "A" });
    assert.equal(ordenarAtividades(["A", "B"], [ida, volta]).tipo, "Ciclo");
    assert.equal(
      ordenarAtividades(["A"], [dependencia({ predecessoraId: "A", sucessoraId: "A" })]).tipo,
      "Ciclo",
    );
  });
  it("rejeita referência externa e identificadores repetidos", () => {
    assert.equal(ordenarAtividades(["atividade-1"], [dependencia()]).tipo, "GrafoInvalido");
    assert.equal(ordenarAtividades(["A", "A"], []).tipo, "GrafoInvalido");
    assert.deepEqual(ordenarAtividades([], []), { tipo: "Ordenadas", atividadeIds: [] });
  });
  it("TI de zero dias respeita o próximo dia útil", () => {
    const base = plano();
    assert.deepEqual(identificarConflitosDatas(base.atividades, base.dependencias), []);
    const conflitos = identificarConflitosDatas(
      [
        atividade(),
        atividade({
          id: "atividade-2",
          inicioPlanejado: "2026-11-06",
          terminoPlanejado: "2026-11-13",
        }),
      ],
      [dependencia()],
    );
    assert.equal(conflitos[0]?.dataMinima, "2026-11-09");
    assert.equal(conflitos[0]?.diferencaDiasUteis, 1);
  });
  for (const [tipo, campo, minima] of [
    ["Início-Início", "inicioPlanejado", "2026-11-04"],
    ["Término-Término", "terminoPlanejado", "2026-11-10"],
    ["Início-Término", "terminoPlanejado", "2026-11-04"],
  ] as const) {
    it(`verifica ${tipo} com defasagem de dois dias úteis`, () => {
      const conflitos = identificarConflitosDatas(
        [
          atividade(),
          atividade({
            id: "atividade-2",
            inicioPlanejado: "2026-11-02",
            terminoPlanejado: "2026-11-03",
          }),
        ],
        [dependencia({ tipo, defasagem: 2 })],
      );
      assert.equal(conflitos[0]?.campo, campo);
      assert.equal(conflitos[0]?.dataMinima, minima);
    });
  }
  it("admite antecipação sem alterar as datas", () => {
    const atividades = Object.freeze([
      Object.freeze(atividade()),
      Object.freeze(atividade({ id: "atividade-2", inicioPlanejado: "2026-11-05" })),
    ]);
    assert.deepEqual(identificarConflitosDatas(atividades, [dependencia({ defasagem: -2 })]), []);
    assert.equal(atividades[1]?.inicioPlanejado, "2026-11-05");
  });
  it("valida ordenação de 1.000 atividades e 2.994 dependências em até 5 s", () => {
    const ids = Array.from({ length: 1000 }, (_, indice) => `a${indice}`);
    const deps = ids.flatMap((id, indice) =>
      [1, 2, 3]
        .filter((passo) => indice + passo < ids.length)
        .map((passo) =>
          dependencia({
            id: `${indice}-${passo}`,
            predecessoraId: id,
            sucessoraId: `a${indice + passo}`,
          }),
        ),
    );
    const inicio = performance.now();
    const resultado = ordenarAtividades(ids, deps);
    assert.equal(resultado.tipo, "Ordenadas");
    assert.ok(performance.now() - inicio < 5000);
    assert.equal(deps.length, 2994);
  });
});
