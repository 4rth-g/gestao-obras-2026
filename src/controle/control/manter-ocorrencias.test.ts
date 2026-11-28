import { it, expect } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "./fonte-obras.ts";
import type {
  ServicosOcorrencia,
  ArquivosEvidencia,
  EntregaOcorrencia,
} from "./contratos-ocorrencia.ts";
import type { Ocorrencia, EvidenciaOcorrencia, HistoricoOcorrencia } from "../entity/ocorrencia.ts";
import {
  registrarOcorrencia,
  consultarOcorrencias,
  mudarSituacaoOcorrencia,
  reenviarImpactos,
  reprocessarPendencias,
} from "./manter-ocorrencias.ts";
import { anexarEvidencia, obterEvidencia } from "./manter-evidencias.ts";
const id = () => crypto.randomUUID();
function ambiente() {
  const usuario: UsuarioAutenticado = {
    id: id(),
    nome: "Admin",
    email: null,
    perfis: ["administrador"],
  };
  const etapaId = id(),
    atividadeId = id();
  const c: NonNullable<Awaited<ReturnType<ConsultaObrasPlanejamento["consultarContexto"]>>> = {
    codigo: "OBRA",
    nome: "Obra",
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    papeis: [],
    usuario: { id: usuario.id, ativo: true, administrador: true, gestor: false },
  };
  const plano = {
    codigoObra: "OBRA",
    etapas: [
      {
        id: etapaId,
        codigo: "PEX-ETA-001",
        nome: "Fundação",
        ordem: 1,
        peso: 1,
        inicioPlanejado: "2026-01-01",
        terminoPlanejado: "2027-12-31",
      },
    ],
    atividades: [
      {
        id: atividadeId,
        etapaId,
        codigo: "PEX-ATI-0001",
        nome: "Escavação",
        peso: 1,
        prioridade: "Normal" as const,
        responsavelId: usuario.id,
        progresso: 0,
        cancelada: false,
        inicioPlanejado: "2026-11-26",
        terminoPlanejado: "2026-12-01",
      },
    ],
    dependencias: [],
    marcos: [],
  };
  let linhas: Ocorrencia[] = [],
    anexos: EvidenciaOcorrencia[] = [],
    historico: HistoricoOcorrencia[] = [];
  const eventos: unknown[] = [];
  let entregas: EntregaOcorrencia[] = [];
  let falha = false;
  const s: ServicosOcorrencia = {
    repo: {
      entregas: async (obra) => entregas.filter((e) => e.obra === obra),
      pendentes: async () => entregas.filter((e) => !e.entregue),
      agendar: async (ocorrenciaId, obra, destino, usuario, evento) => {
        const e = {
          id: id(),
          ocorrenciaId,
          obra,
          destino,
          usuario,
          evento,
          tentativas: 0,
          entregue: false,
        };
        entregas.push(e);
        return e;
      },
      entregue: async (id) => {
        const e = entregas.find((e) => e.id === id)!;
        e.entregue = true;
        e.tentativas++;
      },
      adiar: async (id) => {
        entregas.find((e) => e.id === id)!.tentativas++;
      },
      tentar: async (op) => {
        const copia = structuredClone({ entregas, eventos });
        try {
          return await op();
        } catch (e) {
          entregas = copia.entregas;
          eventos.splice(0, eventos.length, ...copia.eventos);
          throw e;
        }
      },
      transacionar: async (f) => {
        const copia = structuredClone({ linhas, anexos, historico, entregas, eventos });
        try {
          return await f();
        } catch (e) {
          linhas = copia.linhas;
          anexos = copia.anexos;
          historico = copia.historico;
          entregas = copia.entregas;
          eventos.splice(0, eventos.length, ...copia.eventos);
          throw e;
        }
      },
      imprimir: (v) => v,
      agora: () => "2026-11-26T12:00:00Z",
      hoje: () => "2026-11-26",
      listar: async (obra) => linhas.filter((o) => o.obra === obra),
      comando: async (chave) => linhas.find((o) => o.chaveComando === chave),
      inserir: async (obra, autorId, d, impressao) => {
        const o: Ocorrencia = {
          ...d,
          id: id(),
          codigo: `OC-2026-${linhas.length + 1}`,
          obra,
          autorId,
          impressao,
          dataReferencia: "2026-11-26",
          registradaEm: "2026-11-26T12:00:00Z",
          situacao: "Aberta",
          versao: 1,
        };
        linhas.push(o);
        return o;
      },
      mudar: async (o, situacao, autorId) => {
        o.situacao = situacao;
        o.versao++;
        historico.push({
          id: id(),
          ocorrenciaId: o.id,
          versao: o.versao,
          situacao,
          autorId,
          instante: "2026-11-26T12:00:00Z",
        });
      },
      historico: async () => historico,
      evidencias: async () => anexos,
      anexar: async (e) => {
        if (falha) throw new Error("Falha no metadado");
        const a = { ...e, registradaEm: "2026-11-26T12:00:00Z" };
        anexos.push(a);
        return a;
      },
    },
    obras: { consultarContexto: async () => c, listarContextos: async () => [c] },
    plano: {
      consultarReferenciasEap: async () => ({ tipo: "AcessoNegado" }),
      consultarPlano: async () => ({ tipo: "PlanoDisponibilizado", plano }),
      consultarIndicadores: async () => ({ tipo: "AcessoNegado" }),
    },
    planejamento: {
      preparar: async () => {},
      receber: async (_u, e) => {
        eventos.push(e);
        return {
          tipo: "ImpedimentoRecebido",
          impedimento: {
            id: id(),
            tipo: "OcorrenciaPrazo",
            obra: "OBRA",
            atividadeId,
            chaveOrigem: "OC-2026-1",
            descricao: "Prazo",
            inicio: "2026-11-26",
            termino: "2026-11-27",
            autorId: usuario.id,
            instante: "2026-11-26T12:00:00Z",
            origem: "Controle Operacional da Obra",
          },
        };
      },
    },
    pessoas: {
      receber: async (_u, e) => {
        eventos.push(e);
        return { tipo: "SolicitacaoRecebida", id: id() };
      },
    },
    referencias: { registrar: async () => {} },
  };
  const dados = {
    chaveComando: id(),
    atividadeId,
    categoria: "Mão de obra",
    gravidade: "Alta",
    descricao: "Falta de pessoal no canteiro",
    impactoDias: 2,
    impactoCentavos: 0,
    indisponibilidadePessoal: true,
  };
  const objetos = new Map<string, Uint8Array>();
  const arquivos: ArquivosEvidencia = {
    limite: 1024,
    bucket: "testes",
    id,
    hash: (b) => Array.from(b).join(","),
    gravar: async (chave, b) => {
      objetos.set(chave, b);
    },
    apagar: async (chave) => {
      objetos.delete(chave);
    },
    ler: async (chave) => objetos.get(chave)!,
  };
  return {
    s,
    usuario,
    c,
    plano,
    dados,
    etapaId,
    atividadeId,
    linhas: () => linhas,
    anexos: () => anexos,
    eventos,
    entregas: () => entregas,
    arquivos,
    objetos,
    falharMetadado: () => {
      falha = true;
    },
  };
}
it("registra e repassa ocorrência real a Pessoas e Planejamento uma única vez", async () => {
  const f = ambiente();
  const r = await registrarOcorrencia(f.s, f.usuario, "OBRA", f.dados);
  expect(r.tipo).toBe("OcorrenciaRegistrada");
  expect(f.eventos).toHaveLength(2);
  expect(await registrarOcorrencia(f.s, f.usuario, "OBRA", f.dados)).toEqual(r);
  expect(f.linhas()).toHaveLength(1);
  expect(f.eventos).toHaveLength(2);
});
it("aceita alvo Obra e Etapa sem inventar Atividade, mas mão de obra exige Atividade", async () => {
  const f = ambiente();
  const geral = { ...f.dados, atividadeId: undefined, indisponibilidadePessoal: false };
  expect((await registrarOcorrencia(f.s, f.usuario, "OBRA", geral)).tipo).toBe(
    "OcorrenciaRegistrada",
  );
  expect(f.eventos[0]).not.toHaveProperty("atividadeId");
  const etapa = { ...geral, chaveComando: id(), etapaId: f.etapaId };
  expect((await registrarOcorrencia(f.s, f.usuario, "OBRA", etapa)).tipo).toBe(
    "OcorrenciaRegistrada",
  );
  expect(f.eventos[1]).toMatchObject({ etapaId: f.etapaId });
  expect(
    (
      await registrarOcorrencia(f.s, f.usuario, "OBRA", {
        ...geral,
        indisponibilidadePessoal: true,
      })
    ).tipo,
  ).toBe("CamposInvalidos");
});
it("E1: confirma a origem com repasses pendentes e reenvia sem duplicar os já entregues", async () => {
  const f = ambiente();
  f.s.pessoas.receber = async () => {
    throw new Error("PES indisponível");
  };
  const d = { ...f.dados, impactoCentavos: 1 };
  expect((await registrarOcorrencia(f.s, f.usuario, "OBRA", d)).tipo).toBe("OcorrenciaRegistrada");
  expect(f.linhas()).toHaveLength(1);
  expect(f.entregas().filter((e) => !e.entregue)).toHaveLength(2);
  expect(f.eventos).toHaveLength(1); // PEX entregue, PES e ORC pendentes.
  const recebidos: unknown[] = [];
  f.s.financeiro = {
    receber: async (_u, e) => {
      recebidos.push(e);
    },
  };
  f.s.pessoas.receber = async () => ({ tipo: "SolicitacaoRecebida", id: id() });
  await reprocessarPendencias(f.s);
  expect(f.entregas().every((e) => e.entregue)).toBe(true);
  expect(recebidos).toHaveLength(1);
  await reprocessarPendencias(f.s);
  expect(recebidos).toHaveLength(1);
  expect(f.eventos).toHaveLength(1);
  expect((await registrarOcorrencia(f.s, f.usuario, "OBRA", d)).tipo).toBe("OcorrenciaRegistrada");
  expect(f.entregas()).toHaveLength(3);
  expect((await reenviarImpactos(f.s, f.usuario, "OBRA", f.linhas()[0]!.id)).tipo).toBe(
    "RepassesConsultados",
  );
});
it("repasse financeiro exige consumidor e não se confunde com custo realizado", async () => {
  const f = ambiente();
  const recebidos: unknown[] = [];
  f.s.financeiro = {
    receber: async (_u, e) => {
      recebidos.push(e);
    },
  };
  expect(
    (await registrarOcorrencia(f.s, f.usuario, "OBRA", { ...f.dados, impactoCentavos: 12345 }))
      .tipo,
  ).toBe("OcorrenciaRegistrada");
  expect(recebidos[0]).toMatchObject({ estimativaCentavos: 12345, mensagem: f.dados.descricao });
});
it("Integrante registra mas não muda situação; Gestor só consulta", async () => {
  const f = ambiente();
  Object.assign(f.c.usuario, { administrador: false });
  Object.assign(f.c, { papeis: ["Integrante da equipe"] });
  expect((await registrarOcorrencia(f.s, f.usuario, "OBRA", f.dados)).tipo).toBe(
    "OcorrenciaRegistrada",
  );
  expect(
    (
      await mudarSituacaoOcorrencia(f.s, f.usuario, "OBRA", f.linhas()[0]!.id, {
        versao: 1,
        situacao: "Em análise",
      })
    ).tipo,
  ).toBe("AcessoNegado");
  Object.assign(f.c.usuario, { gestor: true });
  Object.assign(f.c, { papeis: ["Gestor da obra"] });
  expect(
    (await registrarOcorrencia(f.s, f.usuario, "OBRA", { ...f.dados, chaveComando: id() })).tipo,
  ).toBe("AcessoNegado");
  expect((await consultarOcorrencias(f.s, f.usuario, "OBRA")).tipo).toBe("OcorrenciasConsultadas");
});
it("Cliente, conta inativa e ausência de identidade não recebem detalhe", async () => {
  const f = ambiente();
  Object.assign(f.c.usuario, { administrador: false });
  Object.assign(f.c, { papeis: ["Cliente"] });
  expect((await consultarOcorrencias(f.s, f.usuario, "OBRA")).tipo).toBe("AcessoNegado");
  Object.assign(f.c.usuario, { administrador: true, ativo: false });
  expect((await registrarOcorrencia(f.s, f.usuario, "OBRA", f.dados)).tipo).toBe("AcessoNegado");
  expect((await consultarOcorrencias(f.s, undefined, "OBRA")).tipo).toBe("AcessoNegado");
});
it("sequência de situação e versão impedem salto e formulário obsoleto", async () => {
  const f = ambiente();
  await registrarOcorrencia(f.s, f.usuario, "OBRA", f.dados);
  const id = f.linhas()[0]!.id;
  expect(
    (await mudarSituacaoOcorrencia(f.s, f.usuario, "OBRA", id, { versao: 1, situacao: "Fechada" }))
      .tipo,
  ).toBe("TransicaoInvalida");
  expect(
    (
      await mudarSituacaoOcorrencia(f.s, f.usuario, "OBRA", id, {
        versao: 1,
        situacao: "Em análise",
      })
    ).tipo,
  ).toBe("SituacaoAlterada");
  expect(
    (
      await mudarSituacaoOcorrencia(f.s, f.usuario, "OBRA", id, {
        versao: 1,
        situacao: "Resolvida",
      })
    ).tipo,
  ).toBe("Conflito");
});
it("correção cria novo fato e não altera o original", async () => {
  const f = ambiente();
  await registrarOcorrencia(f.s, f.usuario, "OBRA", f.dados);
  const original = structuredClone(f.linhas()[0]);
  expect(
    (
      await registrarOcorrencia(f.s, f.usuario, "OBRA", {
        ...f.dados,
        chaveComando: id(),
        corrigeId: original!.id,
        descricao: "Correção do relato original",
      })
    ).tipo,
  ).toBe("OcorrenciaRegistrada");
  expect(f.linhas()[0]).toEqual(original);
  expect(f.linhas()).toHaveLength(2);
});
it("recusa alvos externos, correção externa e Obra encerrada", async () => {
  const f = ambiente();
  expect(
    (await registrarOcorrencia(f.s, f.usuario, "OBRA", { ...f.dados, atividadeId: id() })).tipo,
  ).toBe("AlvoInvalido");
  expect(
    (await registrarOcorrencia(f.s, f.usuario, "OBRA", { ...f.dados, corrigeId: id() })).tipo,
  ).toBe("CorrecaoInvalida");
  Object.assign(f.c, { situacao: "Concluída" });
  expect((await registrarOcorrencia(f.s, f.usuario, "OBRA", f.dados)).tipo).toBe("ObraEncerrada");
});
it("arquivo validado é armazenado fora do banco, com hash, reenvio e leitura autorizada", async () => {
  const f = ambiente();
  await registrarOcorrencia(f.s, f.usuario, "OBRA", f.dados);
  const o = f.linhas()[0]!;
  const chave = id(),
    bytes = new TextEncoder().encode("%PDF-1.4\nTeste");
  const a = await anexarEvidencia(
    f.s,
    f.arquivos,
    f.usuario,
    "OBRA",
    o.id,
    chave,
    bytes,
    "application/pdf",
  );
  expect(a.tipo).toBe("EvidenciaAnexada");
  expect(
    await anexarEvidencia(
      f.s,
      f.arquivos,
      f.usuario,
      "OBRA",
      o.id,
      chave,
      bytes,
      "application/pdf",
    ),
  ).toEqual(a);
  expect(f.objetos.size).toBe(1);
  expect(await obterEvidencia(f.s, f.arquivos, f.usuario, "OBRA", f.anexos()[0]!.id)).toMatchObject(
    { bytes },
  );
});
it("evidência inválida ou metadado recusado não deixa objeto confirmado", async () => {
  const f = ambiente();
  await registrarOcorrencia(f.s, f.usuario, "OBRA", f.dados);
  const o = f.linhas()[0]!;
  expect(
    (
      await anexarEvidencia(
        f.s,
        f.arquivos,
        f.usuario,
        "OBRA",
        o.id,
        id(),
        new TextEncoder().encode("<html>"),
        "image/png",
      )
    ).tipo,
  ).toBe("EvidenciaInvalida");
  f.falharMetadado();
  expect(
    (
      await anexarEvidencia(
        f.s,
        f.arquivos,
        f.usuario,
        "OBRA",
        o.id,
        id(),
        new TextEncoder().encode("%PDF-1.4"),
        "application/pdf",
      )
    ).tipo,
  ).toBe("FalhaAoAnexar");
  expect(f.objetos.size).toBe(0);
  expect(f.anexos()).toHaveLength(0);
});

it("timeout após o S3 aceitar o objeto também tenta compensação", async () => {
  const f = ambiente();
  await registrarOcorrencia(f.s, f.usuario, "OBRA", f.dados);
  const gravar = f.arquivos.gravar;
  f.arquivos.gravar = async (...args) => {
    await gravar(...args);
    throw new Error("Resposta do S3 perdida após aceite");
  };
  const r = await anexarEvidencia(
    f.s,
    f.arquivos,
    f.usuario,
    "OBRA",
    f.linhas()[0]!.id,
    id(),
    new TextEncoder().encode("%PDF-1.4"),
    "application/pdf",
  );
  expect(r.tipo).toBe("FalhaAoAnexar");
  expect(f.objetos.size).toBe(0);
  expect(f.anexos()).toHaveLength(0);
});
it("evidência com tamanho acima do limite, MIME divergente ou hash adulterado é recusada", async () => {
  const f = ambiente();
  await registrarOcorrencia(f.s, f.usuario, "OBRA", f.dados);
  const o = f.linhas()[0]!;
  for (const [bytes, mime] of [
    [new TextEncoder().encode("%PDF-1.4" + "x".repeat(1024)), "application/pdf"],
    [new TextEncoder().encode("%PDF-1.4"), "image/png"],
  ] as const) {
    expect(
      (await anexarEvidencia(f.s, f.arquivos, f.usuario, "OBRA", o.id, id(), bytes, mime)).tipo,
    ).toBe("EvidenciaInvalida");
  }
  await anexarEvidencia(
    f.s,
    f.arquivos,
    f.usuario,
    "OBRA",
    o.id,
    id(),
    new TextEncoder().encode("%PDF-1.4"),
    "application/pdf",
  );
  const e = f.anexos()[0]!;
  f.objetos.set(e.chave, new TextEncoder().encode("%PDF-1.5"));
  await expect(obterEvidencia(f.s, f.arquivos, f.usuario, "OBRA", e.id)).rejects.toThrow(
    "Integridade",
  );
  Object.assign(f.c.usuario, { administrador: false });
  Object.assign(f.c, { papeis: ["Cliente"] });
  expect(await obterEvidencia(f.s, f.arquivos, f.usuario, "OBRA", e.id)).toBeUndefined();
});

it("falha ao persistir a entrega impede confirmar a origem isoladamente", async () => {
  const f = ambiente();
  f.s.repo.agendar = async () => {
    throw new Error("Outbox indisponível");
  };
  expect((await registrarOcorrencia(f.s, f.usuario, "OBRA", f.dados)).tipo).toBe(
    "FalhaNaIntegracaoOuGravacao",
  );
  expect(f.linhas()).toHaveLength(0);
  expect(f.entregas()).toHaveLength(0);
  expect(f.eventos).toHaveLength(0);
});
