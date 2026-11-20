import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UsuarioAutenticado } from "../../src/compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento, ContextoObraPlanejamento } from "../../src/obras/api.ts";
import { cadastrarEtapa } from "../../src/planejamento/control/cadastrar-etapa.ts";
import {
  listarEtapas,
  listarObrasPlanejamento,
} from "../../src/planejamento/control/listar-etapas.ts";
import type {
  RepositorioEtapas,
  RegistroCadastroEtapa,
  TransacaoEtapas,
} from "../../src/planejamento/control/repositorio-etapas.ts";
import {
  esquemaDadosEtapa,
  normalizarNomeEtapa,
} from "../../src/planejamento/entity/esquema-etapa.ts";
import type { Etapa } from "../../src/planejamento/entity/tipos.ts";

const usuario: UsuarioAutenticado = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  nome: "Gestora",
  email: null,
  perfis: ["gestor"],
};
const dados = {
  nome: "Fundação",
  ordem: 1,
  peso: 1,
  inicioPlanejado: "2026-11-02",
  terminoPlanejado: "2026-11-30",
};
const contexto: ContextoObraPlanejamento = {
  codigo: "OBR-00001",
  nome: "Obra teste",
  inicioPrevisto: "2026-11-01",
  terminoPrevisto: "2026-12-31",
  situacao: "Em planejamento",
  usuario: { id: usuario.id, ativo: true, administrador: false, gestor: true },
  papeis: ["Gestor da obra"],
};

function ambiente(alteracoes: Partial<ContextoObraPlanejamento> = {}) {
  let estado: { etapas: Etapa[]; historico: RegistroCadastroEtapa[]; sequencia: number } = {
    etapas: [],
    historico: [],
    sequencia: 0,
  };
  let dentroDaTransacao = false;
  let bloquearConsultado = false;
  let falharHistorico = false;
  let invisivel = false;
  const obra = { ...contexto, ...alteracoes };
  const obras: ConsultaObrasPlanejamento = {
    consultarContexto: async (codigo, identidade, bloquear) => {
      assert.ok(dentroDaTransacao);
      assert.equal(identidade.id, usuario.id);
      bloquearConsultado = bloquear;
      return !invisivel && codigo === obra.codigo ? obra : undefined;
    },
    listarContextos: async () => [obra],
  };
  const repositorio: RepositorioEtapas = {
    async transacionar<T>(operacao: (tx: TransacaoEtapas) => Promise<T>): Promise<T> {
      const antes = structuredClone(estado);
      dentroDaTransacao = true;
      try {
        return await operacao({
          existeNome: async (_obra, nome) =>
            estado.etapas.some((e) => normalizarNomeEtapa(e.nome) === nome),
          proximoSequencial: async () => ++estado.sequencia,
          inserir: async (_obra, etapa) => {
            estado.etapas.push(etapa);
          },
          registrarHistorico: async (registro) => {
            if (falharHistorico) throw new Error("Falha simulada");
            estado.historico.push(registro);
          },
          listar: async () => [...estado.etapas],
        });
      } catch (erro) {
        estado = antes;
        throw erro;
      } finally {
        dentroDaTransacao = false;
      }
    },
  };
  let id = 0;
  const deps = {
    repositorio,
    obras,
    gerarId: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    agora: () => "2026-11-19T12:00:00Z",
  };
  return {
    deps,
    obra,
    get estado() {
      return estado;
    },
    get bloqueou() {
      return bloquearConsultado;
    },
    falhar: () => {
      falharHistorico = true;
    },
    ocultar: () => {
      invisivel = true;
    },
  };
}

describe("UC-PEX-01 adaptado para identidade Keycloak e repositório transacional", () => {
  it("cadastra etapa com código e autoria do servidor", async () => {
    const a = ambiente();
    const r = await cadastrarEtapa(a.deps, usuario, contexto.codigo, dados);
    assert.equal(r.tipo, "Cadastrada");
    if (r.tipo !== "Cadastrada") return;
    assert.equal(r.etapa.codigo, "PEX-ETA-001");
    assert.equal(a.bloqueou, true);
    assert.equal(a.estado.historico.length, 1);
    assert.equal(a.estado.historico[0]?.autorId, usuario.id);
    assert.deepEqual(a.estado.historico[0]?.etapa, r.etapa);
  });
  it("nega ausência de identidade antes de acessar o banco", async () => {
    const a = ambiente();
    assert.deepEqual(await cadastrarEtapa(a.deps, undefined, contexto.codigo, dados), {
      tipo: "NaoAutenticado",
    });
    assert.equal(a.estado.sequencia, 0);
  });
  for (const [nome, alteracao] of [
    ["Gestor global sem vínculo", { papeis: [] }],
    ["Gestor da obra sem perfil Gestor", { usuario: { ...contexto.usuario, gestor: false } }],
    ["Responsável técnico", { papeis: ["Responsável técnico"] }],
    ["Cliente", { papeis: ["Cliente"] }],
    ["conta inativa", { usuario: { ...contexto.usuario, ativo: false } }],
  ] as const) {
    it(`nega cadastro para ${nome}`, async () => {
      const a = ambiente(alteracao);
      assert.equal(
        (await cadastrarEtapa(a.deps, usuario, contexto.codigo, dados)).tipo,
        "AcessoNegado",
      );
      assert.equal(a.estado.etapas.length, 0);
    });
  }
  it("Administrador não precisa de vínculo por obra", async () => {
    const a = ambiente({
      papeis: [],
      usuario: { ...contexto.usuario, administrador: true, gestor: false },
    });
    assert.equal(
      (await cadastrarEtapa(a.deps, usuario, contexto.codigo, dados)).tipo,
      "Cadastrada",
    );
  });
  for (const situacao of ["Concluída", "Cancelada"] as const) {
    it(`bloqueia obra ${situacao}`, async () => {
      const a = ambiente({ situacao });
      assert.equal(
        (await cadastrarEtapa(a.deps, usuario, contexto.codigo, dados)).tipo,
        "ObraEncerrada",
      );
      assert.equal(a.estado.sequencia, 0);
    });
  }
  it("obra inexistente ou invisível não revela dados", async () => {
    const a = ambiente();
    a.ocultar();
    assert.equal(
      (await cadastrarEtapa(a.deps, usuario, contexto.codigo, dados)).tipo,
      "AcessoNegado",
    );
  });
  for (const campo of ["inicioPlanejado", "terminoPlanejado"] as const) {
    it(`recusa ${campo} fora da obra`, async () => {
      const a = ambiente();
      const entrada = {
        ...dados,
        [campo]: campo === "inicioPlanejado" ? "2026-10-01" : "2027-01-01",
      };
      const r = await cadastrarEtapa(a.deps, usuario, contexto.codigo, entrada);
      assert.equal(r.tipo, "CamposInvalidos");
      if (r.tipo === "CamposInvalidos") assert.ok(r.erros[campo]);
      assert.equal(a.estado.etapas.length, 0);
    });
  }
  it("nome único ignora acentos, caixa e espaços externos", async () => {
    const a = ambiente();
    await cadastrarEtapa(a.deps, usuario, contexto.codigo, dados);
    assert.equal(
      (await cadastrarEtapa(a.deps, usuario, contexto.codigo, { ...dados, nome: "  FUNDACAO  " }))
        .tipo,
      "NomeEmUso",
    );
    assert.equal(a.estado.sequencia, 1);
  });
  it("gera sequência sem usar contagem de etapas", async () => {
    const a = ambiente();
    await cadastrarEtapa(a.deps, usuario, contexto.codigo, dados);
    const r = await cadastrarEtapa(a.deps, usuario, contexto.codigo, {
      ...dados,
      nome: "Alvenaria",
    });
    assert.equal(r.tipo, "Cadastrada");
    if (r.tipo === "Cadastrada") assert.equal(r.etapa.codigo, "PEX-ETA-002");
  });
  it("falha no histórico reverte etapa e sequência no contrato do repositório", async () => {
    const a = ambiente();
    a.falhar();
    assert.equal(
      (await cadastrarEtapa(a.deps, usuario, contexto.codigo, dados)).tipo,
      "FalhaAoGravar",
    );
    assert.deepEqual(a.estado, { etapas: [], historico: [], sequencia: 0 });
  });
  it("técnico consulta, sem permissão para cadastrar", async () => {
    const a = ambiente({ papeis: ["Responsável técnico"] });
    const r = await listarEtapas(a.deps.repositorio, a.deps.obras, usuario, contexto.codigo);
    assert.equal(r.tipo, "Listadas");
    if (r.tipo === "Listadas") assert.equal(r.obra.podeCadastrar, false);
  });
  it("não inclui clientes na consulta detalhada de obras", async () => {
    const a = ambiente({ papeis: ["Cliente"] });
    const r = await listarObrasPlanejamento(a.deps.repositorio, a.deps.obras, usuario);
    assert.deepEqual(r, { tipo: "Listadas", obras: [] });
    assert.equal(
      (await listarEtapas(a.deps.repositorio, a.deps.obras, usuario, contexto.codigo)).tipo,
      "AcessoNegado",
    );
  });
  it("consulta da obra encerrada continua disponível", async () => {
    const a = ambiente({ situacao: "Concluída" });
    const r = await listarEtapas(a.deps.repositorio, a.deps.obras, usuario, contexto.codigo);
    assert.equal(r.tipo, "Listadas");
    if (r.tipo === "Listadas") assert.equal(r.obra.podeCadastrar, false);
  });
});

describe("Validação de entradas desconhecidas de Etapa", () => {
  for (const [campo, valor] of [
    ["ordem", 0],
    ["ordem", 1.2],
    ["ordem", 2147483648],
    ["peso", 0],
    ["peso", -1],
    ["peso", NaN],
    ["peso", Infinity],
    ["peso", 0.00001],
    ["peso", 100000000],
    ["nome", "ab"],
    ["nome", "x".repeat(121)],
    ["inicioPlanejado", "2026-02-30"],
    ["terminoPlanejado", "2026-10-31"],
  ] as const) {
    it(`recusa ${campo} = ${valor}`, () =>
      assert.equal(esquemaDadosEtapa.safeParse({ ...dados, [campo]: valor }).success, false));
  }
  for (const campo of ["id", "codigo", "autorId", "podeCadastrar"]) {
    it(`não aceita ${campo} fornecido pelo cliente`, () =>
      assert.equal(esquemaDadosEtapa.safeParse({ ...dados, [campo]: "forjado" }).success, false));
  }
  it("aceita limites válidos e quatro casas decimais", () =>
    assert.equal(
      esquemaDadosEtapa.safeParse({ ...dados, ordem: 2147483647, peso: 1.1234 }).success,
      true,
    ));
});
