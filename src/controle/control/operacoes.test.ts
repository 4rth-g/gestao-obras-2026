import { test, expect } from "@jest/globals";

import {
  decidirMedicao,
  complementarMedicao,
  consultarPainel,
  registrarResiduo,
  mudarResiduo,
  anexarResiduo,
  obterEvidenciaResiduo,
  type ServicosOperacionais,
} from "./operacoes.ts";
import type { Residuo, EvidenciaResiduo } from "../entity/operacoes.ts";
import type { Medicao, ArquivoMedicao } from "../entity/medicao.ts";
const id = () => crypto.randomUUID(),
  pdf = new TextEncoder().encode("%PDF-1.7\nconteudo\n%%EOF"),
  hash = (b: Uint8Array) => Array.from(b).join("-");
function ambiente() {
  const u = { id: id(), nome: "Técnico", email: null, perfis: ["padrao" as const] },
    obra = "CTL";
  const c = {
    codigo: obra,
    nome: obra,
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2027-01-01",
    situacao: "Em execução",
    papeis: ["Responsável técnico"],
    usuario: { id: u.id, ativo: true, gestor: false, administrador: false },
  };
  const atividade = { id: id(), etapaId: id(), cancelada: false };
  let m: Medicao = {
    id: id(),
    codigo: "MED-2026-001",
    obra,
    atividadeId: atividade.id,
    valorCentavos: 12345,
    categoria: "Serviços",
    situacao: "Aguardando decisão",
    solicitanteId: u.id,
    versao: 1,
    chaveComando: id(),
    impressao: "x",
    solicitadaEm: "2026-11-27T00:00:00Z",
  };
  const preparados: ArquivoMedicao[] = [];
  let residuos: Residuo[] = [],
    evidencias: EvidenciaResiduo[] = [],
    decisoes: { id: string; impressao: string; chave: string }[] = [],
    custos: unknown[] = [],
    ocorrencias: unknown[] = [],
    impedimentos: unknown[] = [],
    historico: unknown[] = [],
    falhar = "",
    fornecedorAtivo = true;
  const objetos = new Map<string, Uint8Array>();
  const s: ServicosOperacionais = {
    repo: {
      transacionar: async (f) => {
        const antes = structuredClone({
          m,
          residuos,
          evidencias,
          decisoes,
          custos,
          ocorrencias,
          impedimentos,
          historico,
        });
        try {
          return await f();
        } catch (e) {
          ({ m, residuos, evidencias, decisoes, custos, ocorrencias, impedimentos, historico } =
            antes);
          throw e;
        }
      },
      hoje: () => "2026-11-27",
      imprimir: JSON.stringify,
      comando: async (chave) => decisoes.find((d) => d.chave === chave),
      decidir: async (_o, id, _autor, chave, impressao, _v, situacao, _motivo) => {
        if (falhar === "decisao") throw new Error();
        m.situacao = situacao as Medicao["situacao"];
        m.versao++;
        decisoes.push({ id, impressao, chave });
      },
      historicoMedicoes: async () => [],
      residuos: async () => residuos,
      residuoComando: async (chave) => residuos.find((r) => r.chaveComando === chave),
      inserirResiduo: async (o, autor, d, impressao) => {
        const r: Residuo = {
          ...d,
          id: id(),
          codigo: "RES-2026-001",
          obraCodigo: o,
          atividadeId: d.atividadeId ?? null,
          etapaId: d.etapaId ?? null,
          transportadorId: d.transportadorId ?? null,
          autorId: autor,
          situacao: "Aguardando coleta",
          versao: 1,
          impressao,
          registradoEm: "2026-11-27",
        };
        residuos.push(r);
        return r;
      },
      situacaoResiduo: async (r, _autor, situacao) => {
        r.situacao = situacao;
        r.versao++;
      },
      historicoResiduos: async () => [],
      evidencias: async () => evidencias,
      anexar: async (e) => {
        if (falhar === "anexo") throw new Error();
        evidencias.push(e);
      },
      andamentos: async () => [],
    },
    medicoes: {
      listar: async () => [m],
      preparados: async (_o: string, p: string, a: string) =>
        preparados.filter((e) => e.preparacaoId === p && e.autorId === a),
      vincular: async () => {
        historico.push("anexo");
      },
    } as unknown as ServicosOperacionais["medicoes"],
    ocorrencias: {
      listar: async () => [{ situacao: "Aberta", descricao: "Dado confidencial" }],
      inserir: async (_o: string, _u: string, d: unknown) => {
        ocorrencias.push(d);
        return { id: id() };
      },
    } as unknown as ServicosOperacionais["ocorrencias"],
    obras: {
      consultarContexto: async () => c,
      listarContextos: async () => [c],
    } as unknown as ServicosOperacionais["obras"],
    plano: {
      consultarPlano: async () => ({
        tipo: "PlanoDisponibilizado",
        plano: { atividades: [atividade], etapas: [{ id: atividade.etapaId }] },
      }),
    } as unknown as ServicosOperacionais["plano"],
    referencias: { registrar: async () => {} },
    planejamento: {
      preparar: async () => {},
      receber: async (_u: unknown, e: unknown) => {
        if (falhar === "planejamento") throw new Error();
        impedimentos.push(e);
        return { tipo: "ImpedimentoRecebido" };
      },
    } as unknown as ServicosOperacionais["planejamento"],
    custos: {
      realizar: async (e) => {
        if (falhar === "custo") throw new Error();
        custos.push(e);
      },
    },
    transportadores: { ativo: async () => fornecedorAtivo, listar: async () => [] },
    arquivos: {
      id,
      bucket: "teste",
      limite: 1024,
      hash,
      gravar: async (k, b) => {
        objetos.set(k, b);
      },
      apagar: async (k) => {
        objetos.delete(k);
      },
      ler: async (k) => {
        const b = objetos.get(k);
        if (!b) throw new Error();
        return b;
      },
    },
  };
  return {
    s,
    u,
    obra,
    c,
    atividade,
    medicao: () => m,
    residuos: () => residuos,
    evidencias: () => evidencias,
    custos: () => custos,
    ocorrencias: () => ocorrencias,
    impedimentos: () => impedimentos,
    objetos,
    falhar: (v: string) => {
      falhar = v;
    },
    fornecedor: (v: boolean) => {
      fornecedorAtivo = v;
    },
    decisao: () => ({ chaveComando: id(), versao: 1, decisao: "Aprovada", justificativa: "" }),
    residuo: () => ({
      chaveComando: id(),
      classe: "Classe II A",
      atividadeId: atividade.id,
      quantidade: "2.125",
      unidade: "kg",
      destinacao: "Reciclagem",
      transporteExterno: false,
    }),
    preparar: (chave: string) => {
      const e = {
        id: id(),
        preparacaoId: chave,
        obra,
        autorId: u.id,
        chaveComando: id(),
        repositorio: "teste",
        chave: id(),
        tipo: "Documento" as const,
        mime: "application/pdf",
        tamanho: pdf.length,
        hash: hash(pdf),
      };
      preparados.push(e);
      objetos.set(e.chave, pdf);
      return e;
    },
  };
}
test("aprovação gera custo com categoria/valor/atividade, replay não duplica", async () => {
  const t = ambiente(),
    d = t.decisao(),
    id = t.medicao().id;
  expect((await decidirMedicao(t.s, t.u, t.obra, id, d)).tipo).toBe("Sucesso");
  expect((await decidirMedicao(t.s, t.u, t.obra, id, d)).tipo).toBe("Sucesso");
  expect(t.custos()).toHaveLength(1);
  expect(t.custos()[0]).toMatchObject({
    medicaoId: id,
    atividadeId: t.atividade.id,
    valorCentavos: 12345,
    categoria: "Serviços",
  });
  expect(t.medicao().situacao).toBe("Aprovada");
  expect(
    (await decidirMedicao(t.s, t.u, t.obra, id, { ...d, justificativa: "Outro comando" })).tipo,
  ).toBe("ChaveReutilizada");
});
test("reprovação gera ocorrência técnica e impedimento vinculados", async () => {
  const t = ambiente();
  expect(
    (
      await decidirMedicao(t.s, t.u, t.obra, t.medicao().id, {
        ...t.decisao(),
        decisao: "Reprovada",
        justificativa: "Refazer acabamento",
      })
    ).tipo,
  ).toBe("Sucesso");
  expect(t.ocorrencias()[0]).toMatchObject({
    categoria: "Técnico/Projeto",
    atividadeId: t.atividade.id,
  });
  expect(t.impedimentos()[0]).toMatchObject({
    tipo: "MedicaoReprovada",
    atividadeId: t.atividade.id,
  });
  expect(t.custos()).toHaveLength(0);
});
test.each(["Reprovada", "Complementação solicitada"])("%s exige justificativa", async (decisao) => {
  const t = ambiente();
  expect(
    (
      await decidirMedicao(t.s, t.u, t.obra, t.medicao().id, {
        ...t.decisao(),
        decisao,
        justificativa: "   ",
      })
    ).tipo,
  ).toBe("CamposInvalidos");
  expect(t.medicao().versao).toBe(1);
});
test.each(["custo", "planejamento", "decisao"])(
  "falha em %s reverte decisão e efeitos",
  async (falha) => {
    const t = ambiente();
    t.falhar(falha);
    expect(
      (
        await decidirMedicao(t.s, t.u, t.obra, t.medicao().id, {
          ...t.decisao(),
          decisao: falha === "planejamento" ? "Reprovada" : "Aprovada",
          justificativa: "Teste de rollback",
        })
      ).tipo,
    ).toBe("FalhaAoGravar");
    expect(t.medicao().situacao).toBe("Aguardando decisão");
    expect(t.custos()).toHaveLength(0);
    expect(t.ocorrencias()).toHaveLength(0);
    expect(t.impedimentos()).toHaveLength(0);
  },
);
test.each(["Integrante da equipe", "Gestor da obra", "Cliente"])("%s não decide", async (papel) => {
  const t = ambiente();
  t.c.papeis = [papel];
  t.c.usuario.gestor = true;
  expect((await decidirMedicao(t.s, t.u, t.obra, t.medicao().id, t.decisao())).tipo).toBe(
    "SemPermissao",
  );
});
test.each(["Aprovada", "Reprovada", "Complementação solicitada"])(
  "estado %s não aceita outra decisão",
  async (situacao) => {
    const t = ambiente();
    t.medicao().situacao = situacao as Medicao["situacao"];
    expect((await decidirMedicao(t.s, t.u, t.obra, t.medicao().id, t.decisao())).tipo).toBe(
      "Conflito",
    );
  },
);
test("complementação verifica propriedade/integridade e devolve à fila", async () => {
  const t = ambiente();
  t.medicao().situacao = "Complementação solicitada";
  const chave = id(),
    e = t.preparar(chave),
    d = { chaveComando: chave, versao: 1, evidencias: [e.id] };
  t.objetos.set(e.chave, new Uint8Array([1]));
  expect((await complementarMedicao(t.s, t.u, t.obra, t.medicao().id, d)).tipo).toBe(
    "EvidenciaInvalida",
  );
  t.objetos.set(e.chave, pdf);
  expect(
    (await complementarMedicao(t.s, t.u, t.obra, t.medicao().id, { ...d, evidencias: [id()] }))
      .tipo,
  ).toBe("EvidenciaInvalida");
  expect((await complementarMedicao(t.s, t.u, t.obra, t.medicao().id, d)).tipo).toBe("Sucesso");
  expect(t.medicao().situacao).toBe("Aguardando decisão");
  expect((await complementarMedicao(t.s, t.u, t.obra, t.medicao().id, d)).tipo).toBe("Sucesso");
});
test("Cliente recebe somente totais, sem descrições/arquivos/ids", async () => {
  const t = ambiente();
  t.c.papeis = ["Cliente"];
  expect(await consultarPainel(t.s, t.u, t.obra)).toEqual({
    tipo: "Sucesso",
    resumido: true,
    resumo: { ocorrenciasAbertas: 1, medicoesAguardando: 1 },
  });
  expect((await registrarResiduo(t.s, t.u, t.obra, t.residuo())).tipo).toBe("SemPermissao");
});
test("sem vínculo ou conta inativa não recebe painel", async () => {
  const t = ambiente();
  t.c.papeis = [];
  expect((await consultarPainel(t.s, t.u, t.obra)).tipo).toBe("SemPermissao");
  t.c.papeis = ["Responsável técnico"];
  t.c.usuario.ativo = false;
  expect((await consultarPainel(t.s, t.u, t.obra)).tipo).toBe("SemPermissao");
});
test("resíduo com transporte exige transportador ativo e MTR PDF íntegro", async () => {
  const t = ambiente(),
    d = { ...t.residuo(), transporteExterno: true, transportadorId: id() };
  expect((await registrarResiduo(t.s, t.u, t.obra, d)).tipo).toBe("MtrInvalido");
  t.fornecedor(false);
  expect(
    (await registrarResiduo(t.s, t.u, t.obra, d, { bytes: pdf, mime: "application/pdf" })).tipo,
  ).toBe("TransportadorInvalido");
  t.fornecedor(true);
  expect(
    (await registrarResiduo(t.s, t.u, t.obra, d, { bytes: pdf, mime: "application/pdf" })).tipo,
  ).toBe("Sucesso");
  expect(
    (await registrarResiduo(t.s, t.u, t.obra, d, { bytes: pdf, mime: "application/pdf" })).tipo,
  ).toBe("Sucesso");
  expect(t.residuos()).toHaveLength(1);
  expect(t.evidencias()).toHaveLength(1);
  const e = t.evidencias()[0]!;
  expect((await obterEvidenciaResiduo(t.s, t.u, t.obra, e.id))?.mime).toBe("application/pdf");
});
test("falha ao gravar MTR reverte resíduo e compensa objeto", async () => {
  const t = ambiente();
  t.falhar("anexo");
  expect(
    (
      await registrarResiduo(
        t.s,
        t.u,
        t.obra,
        { ...t.residuo(), transporteExterno: true, transportadorId: id() },
        { bytes: pdf, mime: "application/pdf" },
      )
    ).tipo,
  ).toBe("FalhaAoGravar");
  expect(t.residuos()).toHaveLength(0);
  expect(t.objetos.size).toBe(0);
});
test("situação do resíduo só avança na ordem e destino é final", async () => {
  const t = ambiente();
  await registrarResiduo(t.s, t.u, t.obra, t.residuo());
  const r = t.residuos()[0]!;
  expect(
    (await mudarResiduo(t.s, t.u, t.obra, r.id, { versao: 1, situacao: "Destinado" })).tipo,
  ).toBe("Conflito");
  expect(
    (await mudarResiduo(t.s, t.u, t.obra, r.id, { versao: 1, situacao: "Em transporte" })).tipo,
  ).toBe("Sucesso");
  expect(
    (await mudarResiduo(t.s, t.u, t.obra, r.id, { versao: 2, situacao: "Destinado" })).tipo,
  ).toBe("Sucesso");
  expect(
    (await anexarResiduo(t.s, t.u, t.obra, r.id, id(), { bytes: pdf, mime: "application/pdf" }))
      .tipo,
  ).toBe("ObraEncerrada");
});
test.each(["Classe III", "Perigoso", ""])("classe inválida %s", async (classe) => {
  const t = ambiente();
  expect((await registrarResiduo(t.s, t.u, t.obra, { ...t.residuo(), classe })).tipo).toBe(
    "CamposInvalidos",
  );
});
