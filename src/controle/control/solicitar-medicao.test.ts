import { expect, it } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "./fonte-obras.ts";
import type { ServicosMedicao } from "./contratos-medicao.ts";
import type { ArquivoMedicao, EvidenciaMedicao, Medicao } from "../entity/medicao.ts";
import { esquemaSolicitacaoMedicao } from "../entity/medicao.ts";
import {
  consultarMedicoes,
  solicitarMedicao,
  prepararEvidenciaMedicao,
  obterEvidenciaMedicao,
} from "./solicitar-medicao.ts";

const pdf = new TextEncoder().encode("%PDF-1.7\nconteudo\n%%EOF");
const id = () => crypto.randomUUID();
// Impressão determinística da porta em memória; a implementação SHA-256 fica na infra.
const imprimir = (s: string) => s;
function ambiente() {
  const u: UsuarioAutenticado = { id: id(), nome: "Integrante", email: null, perfis: ["padrao"] };
  let contexto: NonNullable<Awaited<ReturnType<ConsultaObrasPlanejamento["consultarContexto"]>>> = {
    codigo: "OBRA",
    nome: "Obra",
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    papeis: ["Integrante da equipe"],
    usuario: { id: u.id, ativo: true, administrador: false, gestor: false },
  };
  const atividade = {
    id: id(),
    codigo: "PEX-ATI-0001",
    etapaId: id(),
    nome: "Serviço",
    inicioPlanejado: "2026-01-01",
    terminoPlanejado: "2026-01-02",
    peso: 1,
    prioridade: "Normal" as const,
    responsavelId: u.id,
    progresso: 100,
    inicioReal: "2026-01-01",
    terminoReal: "2026-01-02" as string | undefined,
    cancelada: false,
  };
  let medicoes: Medicao[] = [],
    preparados: ArquivoMedicao[] = [],
    evidencias: EvidenciaMedicao[] = [],
    referencias: string[] = [];
  const objetos = new Map<string, Uint8Array>();
  let falha: "upload" | "metadado" | "vinculo" | "referencia" | undefined;
  const s: ServicosMedicao = {
    repo: {
      transacionar: async (f) => {
        const copia = structuredClone({ medicoes, preparados, evidencias, referencias });
        try {
          return await f();
        } catch (e) {
          ({ medicoes, preparados, evidencias, referencias } = copia);
          throw e;
        }
      },
      imprimir,
      comando: async (chave) => medicoes.find((m) => m.chaveComando === chave),
      listar: async (obra) => medicoes.filter((m) => m.obra === obra),
      preparados: async (obra, preparacao, autor) =>
        preparados.filter(
          (e) => e.obra === obra && e.preparacaoId === preparacao && e.autorId === autor,
        ),
      arquivoComando: async (chave) => preparados.find((e) => e.chaveComando === chave),
      preparar: async (d) => {
        if (falha === "metadado") throw new Error();
        preparados.push(d);
      },
      inserir: async (obra, autor, d, impressao) => {
        const m: Medicao = {
          id: id(),
          codigo: "MED-2026-001",
          obra,
          atividadeId: d.atividadeId,
          valorCentavos: d.valorCentavos,
          categoria: d.categoria,
          pedidoId: d.pedidoId,
          situacao: "Aguardando decisão",
          solicitanteId: autor,
          versao: 1,
          solicitadaEm: "2026-11-26T12:00:00Z",
          chaveComando: d.chaveComando,
          impressao,
        };
        medicoes.push(m);
        return m;
      },
      vincular: async (m, arquivos) => {
        for (const e of arquivos) {
          const { preparacaoId: _p, obra: _o, ...d } = e;
          void _p;
          void _o;
          evidencias.push({ ...d, medicaoId: m.id });
          if (falha === "vinculo") throw new Error();
        }
      },
      evidencias: async (obra) =>
        evidencias.filter((e) => medicoes.some((m) => m.id === e.medicaoId && m.obra === obra)),
    },
    obras: {
      consultarContexto: async (obra) =>
        obra === "OBRA" || obra === "OUTRA" ? contexto : undefined,
      listarContextos: async () => [contexto],
    },
    plano: {
      consultarReferenciasEap: async () => ({ tipo: "AcessoNegado" }),
      consultarPlano: async () => ({
        tipo: "PlanoDisponibilizado",
        plano: {
          codigoObra: "OBRA",
          etapas: [],
          atividades: [atividade],
          marcos: [],
          dependencias: [],
        },
      }),
      consultarIndicadores: async () => ({ tipo: "AcessoNegado" }),
    },
    referencias: {
      registrar: async (d) => {
        referencias.push(d.chave);
        if (falha === "referencia") throw new Error();
      },
    },
    arquivos: {
      limite: 1024,
      bucket: "evidencias",
      id,
      hash: (b) => Array.from(b).join(","),
      gravar: async (chave, b) => {
        objetos.set(chave, b);
        if (falha === "upload") throw new Error();
      },
      apagar: async (chave) => {
        objetos.delete(chave);
      },
      ler: async (chave) => {
        const b = objetos.get(chave);
        if (!b) throw new Error();
        return b;
      },
    },
  };
  const dados = {
    chaveComando: id(),
    atividadeId: atividade.id,
    valorCentavos: 12345,
    categoria: "Serviços",
    evidencias: [] as string[],
  };
  async function anexar(chave = id(), bytes = pdf, mime = "application/pdf") {
    const r = await prepararEvidenciaMedicao(s, u, "OBRA", dados.chaveComando, chave, bytes, mime);
    if (r.tipo === "EvidenciaPreparada" && !dados.evidencias.includes(r.id))
      dados.evidencias.push(r.id);
    return r;
  }
  return {
    s,
    u,
    dados,
    anexar,
    atividade,
    objetos,
    estado: () => ({ medicoes, preparados, evidencias, referencias }),
    contexto: (p: Partial<typeof contexto>) => {
      contexto = { ...contexto, ...p };
    },
    falhar: (f?: typeof falha) => {
      falha = f;
    },
  };
}

it("prepara sem criar medição e confirma origem, autoria, valor exato e evidência exclusiva", async () => {
  const a = ambiente();
  await a.anexar();
  expect(a.estado().medicoes).toHaveLength(0);
  const r = await solicitarMedicao(a.s, a.u, "OBRA", a.dados);
  expect(r.tipo).toBe("MedicaoSolicitada");
  expect(a.estado().medicoes[0]).toMatchObject({
    solicitanteId: a.u.id,
    situacao: "Aguardando decisão",
    valorCentavos: 12345,
    versao: 1,
  });
  expect(a.estado().evidencias).toHaveLength(1);
  expect(a.estado().referencias).toEqual([`Medicao:${a.estado().medicoes[0]!.id}`]);
  const lista = await consultarMedicoes(a.s, a.u, "OBRA");
  if (lista.tipo !== "MedicoesConsultadas") throw new Error(lista.tipo);
  expect(lista.medicoes[0]).not.toHaveProperty("impressao");
  expect(lista.evidencias[0]).not.toHaveProperty("chave");
});
it("repetir envio e confirmação retorna os mesmos ids sem duplicar", async () => {
  const a = ambiente(),
    chave = id();
  const e = await a.anexar(chave);
  expect(await a.anexar(chave)).toEqual(e);
  const r = await solicitarMedicao(a.s, a.u, "OBRA", a.dados);
  expect(await solicitarMedicao(a.s, a.u, "OBRA", a.dados)).toEqual(r);
  expect(a.estado().medicoes).toHaveLength(1);
  expect(a.estado().evidencias).toHaveLength(1);
  expect(a.objetos.size).toBe(1);
  expect((await solicitarMedicao(a.s, a.u, "OBRA", { ...a.dados, valorCentavos: 0 })).tipo).toBe(
    "ChaveReutilizada",
  );
});
it("confirmação independe da ordem dos arquivos e a chave inclui autor e Obra", async () => {
  const a = ambiente();
  await a.anexar();
  await a.anexar();
  const r = await solicitarMedicao(a.s, a.u, "OBRA", a.dados);
  expect(
    await solicitarMedicao(a.s, a.u, "OBRA", {
      ...a.dados,
      evidencias: [...a.dados.evidencias].reverse(),
    }),
  ).toEqual(r);
  expect((await solicitarMedicao(a.s, { ...a.u, id: id() }, "OBRA", a.dados)).tipo).toBe(
    "ChaveReutilizada",
  );
  expect((await solicitarMedicao(a.s, a.u, "OUTRA", a.dados)).tipo).toBe("ChaveReutilizada");
});
it.each(["upload", "metadado"] as const)(
  "falha %s compensa o objeto e permite repetir o arquivo",
  async (falha) => {
    const a = ambiente(),
      chave = id();
    a.falhar(falha);
    expect((await a.anexar(chave)).tipo).toBe("FalhaAoAnexar");
    expect(a.objetos.size).toBe(0);
    expect(a.estado().preparados).toHaveLength(0);
    a.falhar();
    expect((await a.anexar(chave)).tipo).toBe("EvidenciaPreparada");
  },
);
it.each(["vinculo", "referencia"] as const)(
  "falha %s desfaz confirmação e preserva preparação para reenvio",
  async (falha) => {
    const a = ambiente();
    await a.anexar();
    a.falhar(falha);
    expect((await solicitarMedicao(a.s, a.u, "OBRA", a.dados)).tipo).toBe("FalhaAoSolicitar");
    expect(a.estado().medicoes).toHaveLength(0);
    expect(a.estado().evidencias).toHaveLength(0);
    expect(a.estado().referencias).toHaveLength(0);
    expect(a.objetos.size).toBe(1);
    a.falhar();
    expect((await solicitarMedicao(a.s, a.u, "OBRA", a.dados)).tipo).toBe("MedicaoSolicitada");
  },
);
it("recusa arquivo adulterado, tipo falso, vazio e acima do limite", async () => {
  const a = ambiente();
  expect((await a.anexar(id(), pdf, "image/png")).tipo).toBe("EvidenciaInvalida");
  expect((await a.anexar(id(), new Uint8Array(), "application/pdf")).tipo).toBe(
    "EvidenciaInvalida",
  );
  const grande = new Uint8Array(1025);
  grande.set(pdf);
  expect((await a.anexar(id(), grande)).tipo).toBe("EvidenciaInvalida");
  await a.anexar();
  a.objetos.set(a.estado().preparados[0]!.chave, new TextEncoder().encode("%PDF-diferente"));
  expect((await solicitarMedicao(a.s, a.u, "OBRA", a.dados)).tipo).toBe("EvidenciasInvalidas");
  expect(a.estado().medicoes).toHaveLength(0);
});
it("preparação pertence ao autor, à Obra e à solicitação", async () => {
  const a = ambiente();
  await a.anexar();
  for (const [u, obra, dados] of [
    [{ ...a.u, id: id() }, "OBRA", a.dados],
    [a.u, "OUTRA", a.dados],
    [a.u, "OBRA", { ...a.dados, chaveComando: id() }],
  ] as const)
    expect((await solicitarMedicao(a.s, u, obra, dados)).tipo).toBe("EvidenciasInvalidas");
  expect(a.estado().medicoes).toHaveLength(0);
});
it("chave de arquivo não pode ser reutilizada com outro conteúdo ou autor", async () => {
  const a = ambiente(),
    chave = id();
  await a.anexar(chave);
  expect((await a.anexar(chave, new TextEncoder().encode("%PDF-novo"))).tipo).toBe(
    "ChaveReutilizada",
  );
  expect(
    (
      await prepararEvidenciaMedicao(
        a.s,
        { ...a.u, id: id() },
        "OBRA",
        a.dados.chaveComando,
        chave,
        pdf,
        "application/pdf",
      )
    ).tipo,
  ).toBe("ChaveReutilizada");
});
it("recusa atividade de outra Obra, cancelada ou não concluída", async () => {
  const a = ambiente();
  await a.anexar();
  expect((await solicitarMedicao(a.s, a.u, "OBRA", { ...a.dados, atividadeId: id() })).tipo).toBe(
    "AtividadeInvalida",
  );
  a.atividade.cancelada = true;
  expect((await solicitarMedicao(a.s, a.u, "OBRA", a.dados)).tipo).toBe("AtividadeCancelada");
  a.atividade.cancelada = false;
  a.atividade.progresso = 99;
  expect((await solicitarMedicao(a.s, a.u, "OBRA", a.dados)).tipo).toBe("ServicoNaoConcluido");
  a.atividade.progresso = 100;
  a.atividade.terminoReal = undefined;
  expect((await solicitarMedicao(a.s, a.u, "OBRA", a.dados)).tipo).toBe("ServicoNaoConcluido");
});
it("permite Integrante Padrão e técnico; recusa perfil sem vínculo, gestor e conta inativa para escrita", async () => {
  for (const papel of ["Integrante da equipe", "Responsável técnico"] as const) {
    const a = ambiente();
    a.contexto({ papeis: [papel] });
    await a.anexar();
    expect((await solicitarMedicao(a.s, a.u, "OBRA", a.dados)).tipo).toBe("MedicaoSolicitada");
  }
  for (const papeis of [[], ["Gestor da obra"], ["Cliente"]] as const) {
    const a = ambiente();
    a.contexto({ papeis });
    expect((await a.anexar()).tipo).toBe("AcessoNegado");
  }
  const a = ambiente();
  await a.anexar();
  a.contexto({ usuario: { id: a.u.id, ativo: false, administrador: true, gestor: false } });
  expect((await solicitarMedicao(a.s, a.u, "OBRA", a.dados)).tipo).toBe("AcessoNegado");
});
it.each(["Concluída", "Cancelada"] as const)(
  "Obra %s bloqueia novos uploads e confirmação, preserva consulta e repetição confirmada",
  async (situacao) => {
    const a = ambiente();
    await a.anexar();
    a.contexto({ situacao });
    expect((await a.anexar()).tipo).toBe("ObraEncerrada");
    expect((await solicitarMedicao(a.s, a.u, "OBRA", a.dados)).tipo).toBe("ObraEncerrada");
    a.contexto({ situacao: "Em execução" });
    const r = await solicitarMedicao(a.s, a.u, "OBRA", a.dados);
    a.contexto({ situacao });
    expect(await solicitarMedicao(a.s, a.u, "OBRA", a.dados)).toEqual(r);
    expect((await consultarMedicoes(a.s, a.u, "OBRA")).tipo).toBe("MedicoesConsultadas");
  },
);
it("pedido opcional não exige Compras; referência exige pedido aprovado, da Obra e com serviço", async () => {
  const a = ambiente();
  await a.anexar();
  const pedidoId = id();
  const dados = { ...a.dados, pedidoId };
  expect((await solicitarMedicao(a.s, a.u, "OBRA", dados)).tipo).toBe("ComprasIndisponivel");
  for (const p of [
    undefined,
    { id: pedidoId, obra: "OUTRA", situacao: "Aprovado", temServico: true },
    { id: pedidoId, obra: "OBRA", situacao: "Emitido", temServico: true },
    { id: pedidoId, obra: "OBRA", situacao: "Aprovado", temServico: false },
  ]) {
    a.s.pedidos = { consultar: async () => p };
    expect((await solicitarMedicao(a.s, a.u, "OBRA", dados)).tipo).toBe("PedidoInvalido");
  }
  a.s.pedidos = {
    consultar: async () => ({ id: pedidoId, obra: "OBRA", situacao: "Aprovado", temServico: true }),
  };
  expect((await solicitarMedicao(a.s, a.u, "OBRA", dados)).tipo).toBe("MedicaoSolicitada");
});
it("download exige autorização e verifica hash; upload posterior à confirmação é recusado", async () => {
  const a = ambiente();
  await a.anexar();
  await solicitarMedicao(a.s, a.u, "OBRA", a.dados);
  const e = a.estado().evidencias[0]!;
  expect((await obterEvidenciaMedicao(a.s, a.u, "OBRA", e.id))?.bytes).toEqual(pdf);
  expect(await obterEvidenciaMedicao(a.s, a.u, "OUTRA", e.id)).toBeUndefined();
  expect((await a.anexar()).tipo).toBe("SolicitacaoConfirmada");
  a.contexto({ papeis: [] });
  expect(await obterEvidenciaMedicao(a.s, a.u, "OBRA", e.id)).toBeUndefined();
  a.contexto({ papeis: ["Integrante da equipe"] });
  a.objetos.set(e.chave, new Uint8Array([1]));
  await expect(obterEvidenciaMedicao(a.s, a.u, "OBRA", e.id)).rejects.toThrow("Integridade");
});
it("limite de arquivos, valor seguro, categoria, ids e campos gerados são validados", async () => {
  const a = ambiente();
  await a.anexar();
  expect(esquemaSolicitacaoMedicao.safeParse({ ...a.dados, valorCentavos: 0 }).success).toBe(true);
  expect(
    esquemaSolicitacaoMedicao.safeParse({ ...a.dados, valorCentavos: Number.MAX_SAFE_INTEGER })
      .success,
  ).toBe(true);
  for (const p of [
    { valorCentavos: -1 },
    { valorCentavos: 1.5 },
    { valorCentavos: Number.MAX_SAFE_INTEGER + 1 },
    { categoria: "Inventada" },
    { atividadeId: "x" },
    { pedidoId: "x" },
    { evidencias: [] },
    { evidencias: [a.dados.evidencias[0], a.dados.evidencias[0]] },
    { solicitanteId: id() },
    { situacao: "Aprovada" },
  ])
    expect((await solicitarMedicao(a.s, a.u, "OBRA", { ...a.dados, ...p })).tipo).toBe(
      "CamposInvalidos",
    );
  for (let i = 1; i < 20; i++) await a.anexar();
  expect((await a.anexar()).tipo).toBe("LimiteEvidencias");
});
