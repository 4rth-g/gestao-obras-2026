import { it, expect } from "@jest/globals";
import type { ContextoObraPlanejamento } from "../../obras/api.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { consultarHistorico, listarObrasHistorico } from "./consultar-historico.ts";
import type { ServicosHistorico } from "./repositorio-historico.ts";
function ambiente() {
  const u: UsuarioAutenticado = {
    id: crypto.randomUUID(),
    nome: "Gestor",
    email: null,
    perfis: ["gestor"],
  };
  const contexto: ContextoObraPlanejamento = {
    codigo: "OBR-1",
    nome: "Obra",
    inicioPrevisto: "2027-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    usuario: { id: u.id, ativo: true, administrador: false, gestor: true },
    papeis: ["Gestor da obra"],
  };
  const op = {
    contexto: contexto as ContextoObraPlanejamento | undefined,
    consultou: false,
    falhar: false,
    cursorValido: true,
  };
  const registros = Array.from({ length: 51 }, (_, i) => ({
    id: crypto.randomUUID(),
    autorId: u.id,
    instante: "2026-11-20T18:00:00Z",
    acao: "Etapa alterada",
    dados: { antes: { nome: `Antes ${i}` }, depois: { nome: `Depois ${i}` } },
  }));
  let dentro = false;
  const deps: ServicosHistorico = {
    obras: {
      consultarContexto: async (_o, _u, b) => {
        expect(dentro).toBe(true);
        expect(b).toBe(true);
        return op.contexto;
      },
      listarContextos: async () => (op.contexto ? [op.contexto] : []),
    },
    repositorio: {
      transacionar: async (f) => {
        dentro = true;
        try {
          return await f({
            listar: async (obra, _cursor, tamanho) => {
              expect(obra).toBe("OBR-1");
              expect(tamanho).toBe(50);
              op.consultou = true;
              if (op.falhar) throw new Error("Banco indisponível");
              return op.cursorValido ? registros : undefined;
            },
          });
        } finally {
          dentro = false;
        }
      },
    },
  };
  return { u, deps, contexto, op, registros };
}
it("pagina 50 entradas e usa o último UUID exibido como cursor", async () => {
  const t = ambiente();
  const r = await consultarHistorico(t.deps, t.u, "OBR-1", {});
  expect(r.tipo).toBe("HistoricoConsultado");
  if (r.tipo !== "HistoricoConsultado") throw new Error(r.tipo);
  expect(r.registros).toHaveLength(50);
  expect(r.proximaPagina).toBe(t.registros[49]!.id);
  expect(r.registros[0]!.campos).toEqual([{ nome: "Nome", antes: "Antes 0", depois: "Depois 0" }]);
});
it("última página não oferece cursor, inclusive quando tem exatamente 50", async () => {
  const t = ambiente();
  t.registros.pop();
  const r = await consultarHistorico(t.deps, t.u, "OBR-1", {});
  expect(r).toMatchObject({ tipo: "HistoricoConsultado", proximaPagina: null });
});
it("histórico vazio permanece uma consulta válida", async () => {
  const t = ambiente();
  t.registros.length = 0;
  expect(await consultarHistorico(t.deps, t.u, "OBR-1", {})).toEqual({
    tipo: "HistoricoConsultado",
    registros: [],
    proximaPagina: null,
  });
});
it.each(["Responsável técnico", "Gestor da obra"] as const)(
  "permite histórico a %s ativo",
  async (papel) => {
    const t = ambiente();
    t.op.contexto = { ...t.contexto, papeis: [papel] };
    expect((await consultarHistorico(t.deps, t.u, "OBR-1", {})).tipo).toBe("HistoricoConsultado");
    expect(await listarObrasHistorico(t.deps, t.u)).toMatchObject({
      tipo: "ObrasHistoricoListadas",
      obras: [{ codigo: "OBR-1" }],
    });
  },
);
it("Administrador sem vínculo pode consultar", async () => {
  const t = ambiente();
  t.op.contexto = {
    ...t.contexto,
    usuario: { ...t.contexto.usuario, administrador: true, gestor: false },
    papeis: [],
  };
  expect((await consultarHistorico(t.deps, t.u, "OBR-1", {})).tipo).toBe("HistoricoConsultado");
});
it.each(["Integrante da equipe", "Cliente", "Responsável financeiro"] as const)(
  "nega %s antes de consultar registros e não lista sua Obra",
  async (papel) => {
    const t = ambiente();
    t.op.contexto = { ...t.contexto, papeis: [papel] };
    expect((await consultarHistorico(t.deps, t.u, "OBR-1", {})).tipo).toBe("AcessoNegado");
    expect(t.op.consultou).toBe(false);
    expect(await listarObrasHistorico(t.deps, t.u)).toEqual({
      tipo: "ObrasHistoricoListadas",
      obras: [],
    });
  },
);
it("não confunde Gestor global com vínculo de Gestor da Obra", async () => {
  const t = ambiente();
  t.op.contexto = { ...t.contexto, papeis: [] };
  expect((await consultarHistorico(t.deps, t.u, "OBR-1", {})).tipo).toBe("AcessoNegado");
  t.op.contexto = { ...t.contexto, usuario: { ...t.contexto.usuario, gestor: false } };
  expect((await consultarHistorico(t.deps, t.u, "OBR-1", {})).tipo).toBe("AcessoNegado");
});
it("conta inativa, ausência de vínculo e identidade ausente não revelam registros", async () => {
  const t = ambiente();
  t.op.contexto = { ...t.contexto, usuario: { ...t.contexto.usuario, ativo: false } };
  expect((await consultarHistorico(t.deps, t.u, "OBR-1", {})).tipo).toBe("AcessoNegado");
  t.op.contexto = undefined;
  expect((await consultarHistorico(t.deps, t.u, "OBR-1", {})).tipo).toBe("AcessoNegado");
  expect((await consultarHistorico(t.deps, undefined, "OBR-1", {})).tipo).toBe("NaoAutenticado");
});
it.each(["Concluída", "Cancelada"] as const)(
  "consulta da Obra %s continua permitida",
  async (situacao) => {
    const t = ambiente();
    t.op.contexto = { ...t.contexto, situacao };
    expect((await consultarHistorico(t.deps, t.u, "OBR-1", {})).tipo).toBe("HistoricoConsultado");
  },
);
it.each([{ antesDe: "inválido" }, { antesDe: [crypto.randomUUID()] }, { limite: 10000 }])(
  "rejeita paginação desconhecida: %s",
  async (query) => {
    const t = ambiente();
    expect((await consultarHistorico(t.deps, t.u, "OBR-1", query)).tipo).toBe("CamposInvalidos");
    expect(t.op.consultou).toBe(false);
  },
);
it("cursor fora da Obra não revela qual registro existe", async () => {
  const t = ambiente();
  t.op.cursorValido = false;
  expect(
    (await consultarHistorico(t.deps, t.u, "OBR-1", { antesDe: crypto.randomUUID() })).tipo,
  ).toBe("CamposInvalidos");
});
it("falha na leitura vira erro consultável", async () => {
  const t = ambiente();
  t.op.falhar = true;
  expect(await consultarHistorico(t.deps, t.u, "OBR-1", {})).toEqual({ tipo: "FalhaAoConsultar" });
});
