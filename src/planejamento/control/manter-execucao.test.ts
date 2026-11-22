import { describe, it, expect } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ContextoObraPlanejamento } from "../../obras/api.ts";
import type { PlanoExecucao } from "../entity/tipos.ts";
import {
  esquemaResultadoExecucao,
  type AtualizacaoPersistida,
} from "../entity/esquema-execucao.ts";
import type { ServicosExecucao, TransacaoExecucao } from "./repositorio-execucao.ts";
import { consultarExecucao, consultarProgresso, salvarProgresso } from "./manter-execucao.ts";
const id = (): string => crypto.randomUUID();
function ambiente() {
  const u: UsuarioAutenticado = { id: id(), nome: "Gestor", email: null, perfis: ["gestor"] };
  const etapa = id(),
    outra = id(),
    a = id(),
    b = id();
  let plano: PlanoExecucao = {
    codigoObra: "OBR-1",
    etapas: [
      {
        id: etapa,
        codigo: "PEX-ETA-001",
        nome: "Fundação",
        ordem: 1,
        peso: 2,
        inicioPlanejado: "2027-01-04",
        terminoPlanejado: "2027-02-26",
      },
      {
        id: outra,
        codigo: "PEX-ETA-002",
        nome: "Outra",
        ordem: 2,
        peso: 1,
        inicioPlanejado: "2027-01-04",
        terminoPlanejado: "2027-02-26",
      },
    ],
    atividades: [
      {
        id: a,
        versao: 1,
        codigo: "PEX-ATI-0001",
        etapaId: etapa,
        nome: "Escavação",
        peso: 1,
        prioridade: "Normal",
        responsavelId: u.id,
        progresso: 0,
        cancelada: false,
        inicioPlanejado: "2027-01-04",
        terminoPlanejado: "2027-01-08",
      },
      {
        id: b,
        versao: 1,
        codigo: "PEX-ATI-0002",
        etapaId: etapa,
        nome: "Fundação concluída",
        peso: 3,
        prioridade: "Alta",
        responsavelId: id(),
        progresso: 100,
        inicioReal: "2027-01-04",
        terminoReal: "2027-01-08",
        cancelada: false,
        inicioPlanejado: "2027-01-04",
        terminoPlanejado: "2027-01-08",
      },
    ],
    marcos: [
      {
        id: id(),
        nome: "Entrega",
        natureza: "Entrega",
        data: "2027-02-26",
        etapaId: etapa,
        cancelado: false,
      },
    ],
    dependencias: [],
  };
  const c: ContextoObraPlanejamento = {
    codigo: "OBR-1",
    nome: "Obra",
    inicioPrevisto: "2027-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    usuario: { id: u.id, ativo: true, administrador: false, gestor: true },
    papeis: ["Gestor da obra"],
  };
  const op = {
    contexto: c as ContextoObraPlanejamento | undefined,
    falhar: false,
    cas: false,
    bloqueou: false,
  };
  let registros: AtualizacaoPersistida[] = [];
  let historico: string[] = [];
  let dentro = false;
  const deps: ServicosExecucao = {
    gerarId: id,
    agora: () => "2026-11-20T16:00:00Z",
    hoje: () => "2027-01-11",
    obras: {
      consultarContexto: async (_obra, _u, bloquear) => {
        expect(dentro).toBe(true);
        op.bloqueou = bloquear;
        return op.contexto;
      },
      listarContextos: async () => [c],
    },
    repositorio: {
      async transacionar<T>(f: (tx: TransacaoExecucao) => Promise<T>) {
        const antes = structuredClone({ plano, registros, historico });
        dentro = true;
        try {
          return await f({
            plano: async () => plano,
            historico: async (_obra, atividade) =>
              registros.filter((r) => r.atividadeId === atividade),
            gravar: async (_obra, a, depois, r, h) => {
              if (op.cas) return false;
              plano = {
                ...plano,
                atividades: plano.atividades.map((x) => (x.id === a.id ? depois : x)),
              };
              registros.push(r);
              if (op.falhar) throw new Error("Falha no histórico");
              historico.push(h);
              return true;
            },
          });
        } catch (e) {
          plano = antes.plano;
          registros = antes.registros;
          historico = antes.historico;
          throw e;
        } finally {
          dentro = false;
        }
      },
    },
  };
  const dados = { versao: 1, novoProgresso: 50, dataReferencia: "2027-01-05" };
  const salvar = (entrada: unknown = dados, atividade = a) =>
    salvarProgresso(deps, u, "OBR-1", atividade, entrada);
  return {
    deps,
    u,
    c,
    op,
    a,
    b,
    etapa,
    outra,
    dados,
    salvar,
    get plano() {
      return plano;
    },
    set plano(p: PlanoExecucao) {
      plano = p;
    },
    get registros() {
      return registros;
    },
    get historico() {
      return historico;
    },
  };
}
describe("Execução e progresso persistido", () => {
  it("grava primeiro início, autoria, origem manual e recálculo ponderado sem arredondar", async () => {
    const t = ambiente();
    const r = await t.salvar();
    expect(r.tipo).toBe("Atualizado");
    if (r.tipo !== "Atualizado") return;
    expect(r.atividade).toMatchObject({ versao: 2, progresso: 50, inicioReal: "2027-01-05" });
    expect(r.atualizacao).toMatchObject({
      versaoAtividade: 2,
      progressoAnterior: 0,
      novoProgresso: 50,
      autorId: t.u.id,
      origem: "Planejamento e Execução",
      dataReferencia: "2027-01-05",
    });
    expect(r.progressoEtapas[0]!.progresso).toBe(87.5);
    expect(r.indicadores.progressoGeral).toBeCloseTo(58.3333333333);
    expect(t.registros).toHaveLength(1);
    expect(t.historico).toHaveLength(1);
    expect(t.op.bloqueou).toBe(true);
    expect(esquemaResultadoExecucao.safeParse(r).success).toBe(true);
  });
  it("conclusão exige término válido, redução preserva início e histórico do término", async () => {
    const t = ambiente();
    expect((await t.salvar({ ...t.dados, novoProgresso: 100 })).tipo).toBe("CamposInvalidos");
    expect(
      (await t.salvar({ ...t.dados, novoProgresso: 100, terminoReal: "2027-01-04" })).tipo,
    ).toBe("CamposInvalidos");
    expect(
      (await t.salvar({ ...t.dados, novoProgresso: 100, terminoReal: "2027-01-08" })).tipo,
    ).toBe("Atualizado");
    const r = await t.salvar({
      ...t.dados,
      versao: 2,
      novoProgresso: 0,
      dataReferencia: "2027-01-09",
      justificativa: "Correção da medição registrada",
    });
    expect(r.tipo).toBe("Atualizado");
    if (r.tipo !== "Atualizado") return;
    expect(r.atividade.inicioReal).toBe("2027-01-05");
    expect(r.atividade.terminoReal).toBeUndefined();
    expect(r.atualizacao.terminoRealAnterior).toBe("2027-01-08");
    expect(r.atualizacao.progressoAnterior).toBe(100);
  });
  it.each([undefined, "curta", "x".repeat(501)])(
    "redução rejeita justificativa inválida: %s",
    async (justificativa) => {
      const t = ambiente();
      expect((await t.salvar({ ...t.dados, novoProgresso: 30, justificativa }, t.b)).tipo).toBe(
        "CamposInvalidos",
      );
      expect(t.registros).toEqual([]);
    },
  );
  it.each([10, 500])("aceita redução com justificativa de %s caracteres", async (n) => {
    const t = ambiente();
    expect(
      (await t.salvar({ ...t.dados, novoProgresso: 30, justificativa: "x".repeat(n) }, t.b)).tipo,
    ).toBe("Atualizado");
  });
  it.each([-1, 101, 12.345, NaN, Infinity, "50", null])(
    "rejeita progresso fora do contrato: %s",
    async (novoProgresso) => {
      const t = ambiente();
      expect((await t.salvar({ ...t.dados, novoProgresso })).tipo).toBe("CamposInvalidos");
    },
  );
  it.each([0, 100, 33.33])("aceita percentual suportado: %s", async (novoProgresso) => {
    const t = ambiente();
    expect(
      (
        await t.salvar({
          ...t.dados,
          novoProgresso,
          ...(novoProgresso === 100 ? { terminoReal: "2027-01-08" } : {}),
        })
      ).tipo,
    ).toBe("Atualizado");
  });
  it("zero sem início anterior não inventa data real", async () => {
    const t = ambiente();
    const r = await t.salvar({ ...t.dados, novoProgresso: 0 });
    if (r.tipo !== "Atualizado") throw new Error(r.tipo);
    expect(r.atividade.inicioReal).toBeUndefined();
  });
  it("nova medição preserva o primeiro início mesmo com referência retroativa", async () => {
    const t = ambiente();
    await t.salvar();
    const r = await t.salvar({
      ...t.dados,
      versao: 2,
      novoProgresso: 60,
      dataReferencia: "2027-01-04",
    });
    if (r.tipo !== "Atualizado") throw new Error(r.tipo);
    expect(r.atividade.inicioReal).toBe("2027-01-05");
  });
  it.each(["origem", "autorId", "instante", "chaveOrigem", "progressoAnterior"])(
    "não aceita campo de autoria/origem forjado: %s",
    async (campo) => {
      const t = ambiente();
      expect((await t.salvar({ ...t.dados, [campo]: "forjado" })).tipo).toBe("CamposInvalidos");
    },
  );
  it("falha no histórico desfaz versão, datas, progresso e registro", async () => {
    const t = ambiente();
    t.op.falhar = true;
    expect(await t.salvar()).toEqual({ tipo: "FalhaAoGravar" });
    expect(t.plano.atividades[0]).toMatchObject({ versao: 1, progresso: 0 });
    expect(t.plano.atividades[0]!.inicioReal).toBeUndefined();
    expect(t.registros).toEqual([]);
    expect(t.historico).toEqual([]);
  });
  it("rejeita versão antiga e CAS perdido sem registrar progresso", async () => {
    const t = ambiente();
    await t.salvar();
    expect(await t.salvar()).toEqual({ tipo: "Conflito" });
    expect(t.registros).toHaveLength(1);
    const outro = ambiente();
    outro.op.cas = true;
    expect(await outro.salvar()).toEqual({ tipo: "Conflito" });
    expect(outro.registros).toEqual([]);
  });
  it.each(["Concluída", "Cancelada"] as const)(
    "Obra %s bloqueia atualização mas permite consulta",
    async (situacao) => {
      const t = ambiente();
      t.op.contexto = { ...t.c, situacao };
      expect((await t.salvar()).tipo).toBe("ObraEncerrada");
      expect((await consultarExecucao(t.deps, t.u, "OBR-1")).tipo).toBe("ExecucaoConsultada");
    },
  );
  it("Atividade cancelada não recebe atualização e sai da média", async () => {
    const t = ambiente();
    t.plano = {
      ...t.plano,
      atividades: t.plano.atividades.map((a) =>
        a.id === t.b ? { ...a, cancelada: true, motivoCancelamento: "Cancelamento autorizado" } : a,
      ),
    };
    expect((await t.salvar(t.dados, t.b)).tipo).toBe("AtividadeCancelada");
    const r = await consultarExecucao(t.deps, t.u, "OBR-1");
    if (r.tipo !== "ExecucaoConsultada") throw new Error(r.tipo);
    expect(r.indicadores.progressoGeral).toBe(0);
    expect(r.situacoes[t.b]).toBe("Cancelada");
  });
  it.each(["Integrante da equipe", "Responsável técnico"] as const)(
    "responsável %s atualiza a própria, mas não outra Atividade",
    async (papel) => {
      const t = ambiente();
      t.op.contexto = { ...t.c, usuario: { ...t.c.usuario, gestor: false }, papeis: [papel] };
      expect((await t.salvar()).tipo).toBe("Atualizado");
      expect((await t.salvar(t.dados, t.b)).tipo).toBe("AcessoNegado");
    },
  );
  it.each(["Cliente", "Responsável financeiro"] as const)(
    "papel %s não atualiza mesmo se identificado como responsável",
    async (papel) => {
      const t = ambiente();
      t.op.contexto = { ...t.c, usuario: { ...t.c.usuario, gestor: false }, papeis: [papel] };
      expect((await t.salvar()).tipo).toBe("AcessoNegado");
    },
  );
  it("gestor sem papel da Obra e usuário inativo não atualizam", async () => {
    const t = ambiente();
    t.op.contexto = { ...t.c, papeis: [] };
    expect((await t.salvar()).tipo).toBe("AcessoNegado");
    t.op.contexto = { ...t.c, usuario: { ...t.c.usuario, ativo: false } };
    expect((await t.salvar()).tipo).toBe("AcessoNegado");
  });
  it("Administrador sem vínculo pode atualizar", async () => {
    const t = ambiente();
    t.op.contexto = {
      ...t.c,
      usuario: { ...t.c.usuario, administrador: true, gestor: false },
      papeis: [],
    };
    expect((await t.salvar(t.dados, t.b)).tipo).toBe("CamposInvalidos");
    expect(
      (await t.salvar({ ...t.dados, justificativa: "Correção pelo administrador" }, t.b)).tipo,
    ).toBe("Atualizado");
  });
  it("Cliente recebe só indicadores e Marcos resumidos", async () => {
    const t = ambiente();
    t.op.contexto = { ...t.c, usuario: { ...t.c.usuario, gestor: false }, papeis: ["Cliente"] };
    const r = await consultarExecucao(t.deps, t.u, "OBR-1");
    expect(r.tipo).toBe("ResumoExecucao");
    expect(r).not.toHaveProperty("plano");
    expect(r).not.toHaveProperty("progressoEtapas");
    if (r.tipo !== "ResumoExecucao") throw new Error(r.tipo);
    expect(r.marcos[0]).not.toHaveProperty("etapaId");
    expect(esquemaResultadoExecucao.safeParse(r).success).toBe(true);
    expect((await consultarProgresso(t.deps, t.u, "OBR-1", t.a)).tipo).toBe("AcessoNegado");
  });
  it("consulta apresenta situações, totais, permissões e histórico persistido", async () => {
    const t = ambiente();
    await t.salvar();
    const r = await consultarExecucao(t.deps, t.u, "OBR-1");
    if (r.tipo !== "ExecucaoConsultada") throw new Error(r.tipo);
    expect(r.situacoes[t.a]).toBe("Atrasada");
    expect(r.situacoes[t.b]).toBe("Concluída");
    expect(r.indicadores.atividadesAtrasadas).toBe(1);
    expect(r.podeAtualizarIds).toContain(t.a);
    const h = await consultarProgresso(t.deps, t.u, "OBR-1", t.a);
    expect(h).toMatchObject({
      tipo: "ProgressoConsultado",
      podeAtualizar: true,
      atualizacoes: [{ novoProgresso: 50 }],
    });
  });
  it("não autentica nem revela Obra ou Atividade sem acesso", async () => {
    const t = ambiente();
    expect((await salvarProgresso(t.deps, undefined, "OBR-1", t.a, t.dados)).tipo).toBe(
      "NaoAutenticado",
    );
    t.op.contexto = undefined;
    expect((await t.salvar()).tipo).toBe("AcessoNegado");
    t.op.contexto = t.c;
    expect((await t.salvar(t.dados, id())).tipo).toBe("NaoEncontrada");
    expect((await t.salvar(t.dados, "inválido")).tipo).toBe("NaoEncontrada");
  });
});
