import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { criarLinhaBase, compararLinhaBase } from "../../src/planejamento/entity/linha-base.ts";
import {
  cancelarAtividade,
  verificarExclusaoEtapa,
} from "../../src/planejamento/entity/estrutura-plano.ts";
import { validarPlano } from "../../src/planejamento/entity/validar-plano.ts";
import type {
  Atividade,
  Dependencia,
  Etapa,
  Marco,
  PlanoExecucao,
} from "../../src/planejamento/api.ts";
import { atividade, contexto, dadosLinha, dependencia, etapa, plano } from "./dados.ts";

describe("Validação do plano (tabela 58 e RF-PEX-17/18)", () => {
  it("aceita plano coerente e não cria dependência pela ordem de etapas", () => {
    assert.deepEqual(validarPlano(plano(), contexto), []);
    assert.deepEqual(validarPlano(plano({ etapas: [etapa({ ordem: 5 })] }), contexto), []);
  });
  it("recusa contexto de outra Obra", () => {
    assert.ok(
      validarPlano(plano(), { ...contexto, codigoObra: "outra" }).some(
        (erro) => erro.codigo === "OBRA_DIVERGENTE",
      ),
    );
  });
  it("valida o plano completo com 1.000 atividades e 2.994 dependências em até 5 s", () => {
    const atividades = Array.from({ length: 1000 }, (_, indice) =>
      atividade({
        id: `atividade-${indice + 1}`,
        codigo: `PEX-ATI-${String(indice + 1).padStart(4, "0")}`,
      }),
    );
    const dependencias = atividades.flatMap((item, indice) =>
      [1, 2, 3]
        .filter((passo) => indice + passo < atividades.length)
        .map((passo) =>
          dependencia({
            id: `dependencia-${indice}-${passo}`,
            predecessoraId: item.id,
            sucessoraId: `atividade-${indice + passo + 1}`,
            tipo: "Início-Início",
          }),
        ),
    );
    const inicio = performance.now();
    assert.deepEqual(validarPlano(plano({ atividades, dependencias }), contexto), []);
    assert.ok(performance.now() - inicio < 5000);
  });
  for (const alteracao of [
    { nome: "ab" },
    { peso: 0 },
    { peso: Infinity },
    { ordem: 1.5 },
    { inicioPlanejado: "2026-10-30" },
    { terminoPlanejado: "2027-01-01" },
    { inicioPlanejado: "2026-02-30" },
    { codigo: "PEX-ETA-000" },
  ] satisfies Partial<Etapa>[]) {
    it(`recusa etapa inválida: ${JSON.stringify(alteracao)}`, () => {
      assert.ok(
        validarPlano(plano({ etapas: [etapa(alteracao)] }), contexto).some(
          (erro) => erro.entidade === "Etapa",
        ),
      );
    });
  }
  it("rejeita nomes de etapas repetidos após normalização", () => {
    const erros = validarPlano(
      plano({ etapas: [etapa(), etapa({ id: "e2", codigo: "PEX-ETA-002", nome: " FUNDACAO " })] }),
      contexto,
    );
    assert.ok(erros.some((erro) => erro.itemId === "e2" && erro.campo === "nome"));
  });
  for (const alteracao of [
    { etapaId: "fora-do-plano" },
    { responsavelId: "sem-vinculo" },
    { nome: "ab" },
    { descricao: "a".repeat(2001) },
    { peso: -1 },
    { progresso: 101 },
    { inicioPlanejado: "2026-11-07", terminoPlanejado: "2026-11-08" },
    { inicioPlanejado: "2026-10-30" },
    { progresso: 100 },
    { cancelada: true, motivoCancelamento: "curta" },
    { inicioReal: "2026-11-04", terminoReal: "2026-11-03", progresso: 100 },
  ] satisfies Partial<Atividade>[]) {
    it(`recusa atividade inválida: ${Object.keys(alteracao).join(", ")}`, () => {
      const erros = validarPlano(
        plano({ atividades: [atividade(alteracao)], dependencias: [] }),
        contexto,
      );
      assert.ok(erros.some((erro) => erro.entidade === "Atividade"));
    });
  }
  it("recusa identificadores e códigos repetidos", () => {
    const erros = validarPlano(
      plano({ atividades: [atividade(), atividade()], dependencias: [] }),
      contexto,
    );
    assert.ok(erros.some((erro) => erro.codigo === "IDENTIFICADOR_INVALIDO"));
    assert.ok(erros.some((erro) => erro.codigo === "CODIGO_INVALIDO"));
  });
  for (const alteracao of [
    { predecessoraId: "atividade-2" },
    { sucessoraId: "outra-obra" },
    { defasagem: 0.5 },
  ] satisfies Partial<Dependencia>[]) {
    it(`rejeita dependência inválida: ${JSON.stringify(alteracao)}`, () => {
      assert.ok(
        validarPlano(plano({ dependencias: [dependencia(alteracao)] }), contexto).some(
          (erro) => erro.codigo === "DEPENDENCIA_INVALIDA",
        ),
      );
    });
  }
  it("identifica ciclo indireto e conflito temporal sem reprogramar", () => {
    const base = plano({
      dependencias: [
        dependencia(),
        dependencia({ id: "d2", predecessoraId: "atividade-2", sucessoraId: "atividade-1" }),
      ],
    });
    const erros = validarPlano(base, contexto);
    assert.ok(erros.some((erro) => erro.codigo === "CICLO_DEPENDENCIAS"));
    assert.ok(erros.some((erro) => erro.codigo === "CONFLITO_DATAS"));
    assert.equal(base.atividades[0]?.inicioPlanejado, "2026-11-02");
  });
  it("devolve problema quando a defasagem sai do calendário, sem derrubar a consulta", () => {
    const erros = validarPlano(
      plano({ dependencias: [dependencia({ defasagem: Number.MAX_SAFE_INTEGER })] }),
      contexto,
    );
    assert.ok(erros.some((erro) => erro.codigo === "DEFASAGEM_FORA_DO_CALENDARIO"));
  });
  for (const alteracao of [
    { data: "2027-01-01" },
    { etapaId: "inexistente" },
    { etapaId: "etapa-1", atividadeId: "atividade-1" },
  ] satisfies Partial<Marco>[]) {
    it(`recusa marco inválido: ${JSON.stringify(alteracao)}`, () => {
      const base = plano();
      const marco = base.marcos[0];
      assert.ok(marco);
      assert.ok(
        validarPlano({ ...base, marcos: [{ ...marco, ...alteracao }] }, contexto).some(
          (erro) => erro.entidade === "Marco",
        ),
      );
    });
  }
});

describe("Linhas de base (RF-PEX-17 a 22)", () => {
  it("copia todos os itens e bloqueia alterações inclusive em runtime", () => {
    const original = plano();
    const resultado = criarLinhaBase(original, contexto, dadosLinha);
    assert.equal(resultado.tipo, "Aprovada");
    if (resultado.tipo !== "Aprovada") return;
    assert.deepEqual(resultado.linhaBase.plano, original);
    assert.notEqual(resultado.linhaBase.plano.atividades[0], original.atividades[0]);
    assert.ok(Object.isFrozen(resultado.linhaBase));
    assert.ok(Object.isFrozen(resultado.linhaBase.plano.marcos[0]));
    const vigente = {
      ...original,
      atividades: original.atividades.map((item) => ({ ...item, nome: "Novo nome" })),
    };
    assert.equal(resultado.linhaBase.plano.atividades[0]?.nome, "Preparar terreno");
    assert.equal(vigente.atividades[0]?.nome, "Novo nome");
    assert.throws(() => {
      (resultado.linhaBase.plano.atividades as Atividade[]).push(atividade());
    });
    assert.throws(() => {
      (resultado.linhaBase.plano.etapas[0] as { nome: string }).nome = "Alterada";
    });
  });
  it("não aprova plano vazio, inválido ou sem atividades não canceladas", () => {
    assert.equal(
      criarLinhaBase(
        plano({ etapas: [], atividades: [], dependencias: [], marcos: [] }),
        contexto,
        dadosLinha,
      ).tipo,
      "PlanoInvalido",
    );
    assert.equal(
      criarLinhaBase(
        plano({
          atividades: [
            atividade({ cancelada: true, motivoCancelamento: "Cancelamento justificado." }),
          ],
          dependencias: [],
        }),
        contexto,
        dadosLinha,
      ).tipo,
      "PlanoInvalido",
    );
    assert.equal(
      criarLinhaBase(plano(), contexto, { ...dadosLinha, numero: 0 }).tipo,
      "PlanoInvalido",
    );
    assert.equal(
      criarLinhaBase(plano(), contexto, { ...dadosLinha, nome: "ab" }).tipo,
      "PlanoInvalido",
    );
  });
  it("compara datas, duração e escopo, sem tratar progresso como mudança de plano", () => {
    const original = plano();
    const resultado = criarLinhaBase(original, contexto, dadosLinha);
    assert.equal(resultado.tipo, "Aprovada");
    if (resultado.tipo !== "Aprovada") return;
    const alterado = plano({
      atividades: [
        atividade({ terminoPlanejado: "2026-11-05" }),
        atividade({ id: "nova", codigo: "PEX-ATI-0003" }),
      ],
      dependencias: [],
    });
    const diferencas = compararLinhaBase(resultado.linhaBase, alterado);
    assert.ok(
      diferencas.some(
        (item) => item.itemId === "atividade-1" && item.campos.includes("duracaoDiasUteis"),
      ),
    );
    assert.ok(
      diferencas.some((item) => item.itemId === "atividade-2" && item.alteracao === "Removido"),
    );
    assert.ok(diferencas.some((item) => item.itemId === "nova" && item.alteracao === "Adicionado"));
    const apenasExecucao: PlanoExecucao = {
      ...original,
      atividades: original.atividades.map((item) => ({
        ...item,
        progresso: 20,
        inicioReal: "2026-11-02",
      })),
    };
    assert.deepEqual(compararLinhaBase(resultado.linhaBase, apenasExecucao), []);
    assert.throws(() =>
      compararLinhaBase(resultado.linhaBase, { ...original, codigoObra: "outra" }),
    );
  });
});

describe("Cancelamento e exclusão (RF-PEX-04 e 07)", () => {
  it("exige justificativa e preserva os dados da atividade cancelada", () => {
    const original = Object.freeze(atividade({ progresso: 30 }));
    assert.equal(cancelarAtividade(original, "curta").tipo, "JustificativaInvalida");
    const resultado = cancelarAtividade(original, "Serviço deixou de ser necessário.");
    assert.equal(resultado.tipo, "Cancelada");
    if (resultado.tipo !== "Cancelada") return;
    assert.equal(resultado.atividade.progresso, 30);
    assert.equal(resultado.atividade.codigo, original.codigo);
    assert.equal(original.cancelada, false);
    assert.equal(
      cancelarAtividade(resultado.atividade, "Outra justificativa.").tipo,
      "JaCancelada",
    );
  });
  it("protege etapas com atividade, referência externa, marco ou linha de base", () => {
    const vazio = plano({ atividades: [], dependencias: [], marcos: [] });
    assert.equal(verificarExclusaoEtapa("etapa-1", vazio, [], false).tipo, "Permitida");
    assert.equal(verificarExclusaoEtapa("etapa-1", plano(), [], false).tipo, "Rejeitada");
    assert.equal(verificarExclusaoEtapa("etapa-1", vazio, [], true).tipo, "Rejeitada");
    assert.equal(
      verificarExclusaoEtapa("etapa-1", { ...vazio, marcos: plano().marcos }, [], false).tipo,
      "Rejeitada",
    );
    const resultado = criarLinhaBase(plano(), contexto, dadosLinha);
    assert.equal(resultado.tipo, "Aprovada");
    if (resultado.tipo === "Aprovada") {
      assert.equal(
        verificarExclusaoEtapa("etapa-1", vazio, [resultado.linhaBase], false).tipo,
        "Rejeitada",
      );
    }
    assert.equal(verificarExclusaoEtapa("inexistente", vazio, [], false).tipo, "Rejeitada");
  });
});
