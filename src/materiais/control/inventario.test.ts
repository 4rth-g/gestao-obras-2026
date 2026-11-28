import { test, expect } from "@jest/globals";

import {
  consultarInventario,
  solicitarAjuste,
  decidirAjuste,
  definirMinimo,
  registrarSaidaInventario,
  type ServicosInventario,
  type RepositorioInventario,
} from "./inventario.ts";
import type { AjusteInventario } from "../entity/inventario.ts";
const id = () => crypto.randomUUID();
function ambiente() {
  const u = { id: id(), nome: "Operador", email: null, perfis: ["padrao" as const] },
    obra = "INV";
  const c = {
    codigo: obra,
    nome: obra,
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2027-01-01",
    situacao: "Em execução",
    papeis: ["Integrante da equipe"],
    usuario: { id: u.id, ativo: true, administrador: false, gestor: false },
  };
  const atividade = { id: id(), etapaId: id(), cancelada: false };
  const deposito = id(),
    material = id();
  const reservado = "3";
  let fisico = "10",
    ajustes: AjusteInventario[] = [],
    saidas: { id: string; chave: string; impressao: string }[] = [],
    falhar = false;
  const repo: RepositorioInventario = {
    consumos: async () => [],
    situacaoFinanceira: async () => "Pendente de valoração",
    transacionar: async (f) => {
      const antes = structuredClone({ fisico, ajustes, saidas });
      try {
        return await f();
      } catch (e) {
        fisico = antes.fisico;
        ajustes = antes.ajustes;
        saidas = antes.saidas;
        throw e;
      }
    },
    imprimir: JSON.stringify,
    expirar: async () => {},
    validar: async (o, d, m) => o === obra && d === deposito && m === material,
    saldos: async () => [
      {
        depositoId: deposito,
        deposito: "Depósito",
        materialId: material,
        descricao: "Material",
        unidade: "kg",
        fisico,
        reservado,
        disponivel: String(Number(fisico) - Number(reservado)),
        minimo: "2",
      },
    ],
    historico: async () => [],
    ajustes: async () => ajustes,
    comando: async (chave) => ajustes.find((a) => a.chaveComando === chave),
    solicitar: async (o, autor, d, impressao) => {
      const a = {
        id: id(),
        obraCodigo: o,
        depositoId: d.depositoId,
        materialId: d.materialId,
        saldoAnterior: fisico,
        saldoContado: d.saldoContado,
        justificativa: d.justificativa,
        situacao: "Pendente",
        versao: 1,
        solicitanteId: autor,
        decisorId: null,
        motivoDecisao: null,
        chaveComando: d.chaveComando,
        impressao,
        solicitadoEm: "2026-11-27",
      };
      ajustes.push(a);
      return a.id;
    },
    decidir: async (a, autor, decisao, motivo) => {
      a.situacao = decisao;
      a.versao++;
      a.decisorId = autor;
      a.motivoDecisao = motivo;
      if (decisao === "Aprovado") fisico = a.saldoContado;
    },
    minimo: async () => {},
    saidaAnterior: async (chave) => saidas.find((a) => a.chave === chave),
    reserva: async (chave) =>
      chave === reservaId
        ? {
            obraCodigo: obra,
            depositoId: deposito,
            materialId: material,
            atividadeId: atividade.id,
            restante: reservado,
            situacao: "Ativa",
          }
        : undefined,
    sair: async (_o, _u, d, impressao) => {
      fisico = String(Number(fisico) - Number(d.quantidade));
      const saida = { id: id(), chave: d.chaveComando, impressao };
      saidas.push(saida);
      return saida.id;
    },
  };
  const reservaId = id();
  const s: ServicosInventario = {
    custos: { receber: async () => {} },
    repo,
    obras: {
      consultarContexto: async () => c,
      listarContextos: async () => [c],
    } as unknown as ServicosInventario["obras"],
    plano: {
      consultarPlano: async () => ({
        tipo: "PlanoDisponibilizado",
        plano: { atividades: [atividade] },
      }),
    } as unknown as ServicosInventario["plano"],
    referencias: {
      registrar: async () => {
        if (falhar) throw new Error("Referência indisponível");
      },
    },
  };
  return {
    s,
    u,
    c,
    obra,
    deposito,
    material,
    atividade,
    reservaId,
    ajustes: () => ajustes,
    fisico: () => fisico,
    alterarSaldo: (n: string) => {
      fisico = n;
    },
    falhar: () => {
      falhar = true;
    },
    solicitar: () => ({
      chaveComando: id(),
      depositoId: deposito,
      materialId: material,
      saldoContado: "8",
      justificativa: "Contagem física",
    }),
    saida: () => ({
      chaveComando: id(),
      depositoId: deposito,
      materialId: material,
      atividadeId: atividade.id,
      quantidade: "1.125",
    }),
  };
}
test("ajuste pendente não muda saldo; aprovação muda uma única vez com replay", async () => {
  const t = ambiente(),
    d = t.solicitar();
  expect((await solicitarAjuste(t.s, t.u, t.obra, d)).tipo).toBe("Sucesso");
  expect(t.fisico()).toBe("10");
  expect((await solicitarAjuste(t.s, t.u, t.obra, d)).tipo).toBe("Sucesso");
  expect(t.ajustes()).toHaveLength(1);
  t.c.usuario.gestor = true;
  t.c.papeis = ["Gestor da obra"];
  const id = t.ajustes()[0]!.id,
    decisao = { versao: 1, decisao: "Aprovado", justificativa: "Conferência aprovada" };
  expect((await decidirAjuste(t.s, t.u, t.obra, id, decisao)).tipo).toBe("Sucesso");
  expect(t.fisico()).toBe("8");
  expect((await decidirAjuste(t.s, t.u, t.obra, id, decisao)).tipo).toBe("Sucesso");
});
test.each(["SaldoAlterado", "SaldoReservado"])(
  "aprovação recusa %s sem alterar saldo",
  async (tipo) => {
    const t = ambiente();
    await solicitarAjuste(t.s, t.u, t.obra, { ...t.solicitar(), saldoContado: "2" });
    t.c.usuario.administrador = true;
    if (tipo === "SaldoAlterado") t.alterarSaldo("11");
    expect(
      (
        await decidirAjuste(t.s, t.u, t.obra, t.ajustes()[0]!.id, {
          versao: 1,
          decisao: "Aprovado",
          justificativa: "Conferência",
        })
      ).tipo,
    ).toBe(tipo);
    expect(t.ajustes()[0]!.situacao).toBe("Pendente");
  },
);
test("reprovação preserva estoque e recusa alteração posterior", async () => {
  const t = ambiente();
  await solicitarAjuste(t.s, t.u, t.obra, t.solicitar());
  t.c.usuario.administrador = true;
  const id = t.ajustes()[0]!.id;
  expect(
    (
      await decidirAjuste(t.s, t.u, t.obra, id, {
        versao: 1,
        decisao: "Reprovado",
        justificativa: "Contagem incorreta",
      })
    ).tipo,
  ).toBe("Sucesso");
  expect(t.fisico()).toBe("10");
  expect(
    (
      await decidirAjuste(t.s, t.u, t.obra, id, {
        versao: 2,
        decisao: "Aprovado",
        justificativa: "Outra decisão",
      })
    ).tipo,
  ).toBe("Conflito");
});
test("Integrante pode solicitar e sair, mas não aprovar nem definir mínimo", async () => {
  const t = ambiente();
  await solicitarAjuste(t.s, t.u, t.obra, t.solicitar());
  expect(
    (
      await decidirAjuste(t.s, t.u, t.obra, t.ajustes()[0]!.id, {
        versao: 1,
        decisao: "Aprovado",
        justificativa: "Conferido",
      })
    ).tipo,
  ).toBe("SemPermissao");
  expect(
    (
      await definirMinimo(t.s, t.u, t.obra, {
        depositoId: t.deposito,
        materialId: t.material,
        estoqueMinimo: "2",
      })
    ).tipo,
  ).toBe("SemPermissao");
  expect((await registrarSaidaInventario(t.s, t.u, t.obra, t.saida())).tipo).toBe("Sucesso");
});
test.each(["Cliente", "Responsável técnico"])("%s: consulta conforme Tabela 83", async (papel) => {
  const t = ambiente();
  t.c.papeis = [papel];
  const r = await consultarInventario(t.s, t.u, t.obra);
  expect(r.tipo).toBe(papel === "Cliente" ? "Sucesso" : "SemPermissao");
  if (r.tipo === "Sucesso") {
    expect(r.podeSair).toBe(false);
    expect(r.podeAprovar).toBe(false);
  }
  expect((await solicitarAjuste(t.s, t.u, t.obra, t.solicitar())).tipo).toBe("SemPermissao");
});
test.each(["sem vínculo", "inativo", "encerrada"])("saída protege %s", async (caso) => {
  const t = ambiente();
  if (caso === "sem vínculo") t.c.papeis = [];
  if (caso === "inativo") t.c.usuario.ativo = false;
  if (caso === "encerrada") t.c.situacao = "Concluída";
  expect((await registrarSaidaInventario(t.s, t.u, t.obra, t.saida())).tipo).toBe(
    caso === "encerrada" ? "ObraEncerrada" : "SemPermissao",
  );
  expect(t.fisico()).toBe("10");
});
test("saída sem reserva respeita disponível e com reserva respeita restante", async () => {
  const t = ambiente();
  expect(
    (await registrarSaidaInventario(t.s, t.u, t.obra, { ...t.saida(), quantidade: "8" })).tipo,
  ).toBe("SaldoInsuficiente");
  expect(
    (
      await registrarSaidaInventario(t.s, t.u, t.obra, {
        ...t.saida(),
        reservaId: t.reservaId,
        quantidade: "3.0001",
      })
    ).tipo,
  ).toBe("SaldoInsuficiente");
  expect(
    (await registrarSaidaInventario(t.s, t.u, t.obra, { ...t.saida(), reservaId: id() })).tipo,
  ).toBe("ReservaInvalida");
});
test("saída idempotente preserva precisão e falha de referência reverte movimento", async () => {
  const t = ambiente(),
    d = t.saida();
  expect((await registrarSaidaInventario(t.s, t.u, t.obra, d)).tipo).toBe("Sucesso");
  expect((await registrarSaidaInventario(t.s, t.u, t.obra, d)).tipo).toBe("Sucesso");
  expect(t.fisico()).toBe("8.875");
  expect((await registrarSaidaInventario(t.s, t.u, t.obra, { ...d, quantidade: "2" })).tipo).toBe(
    "ChaveReutilizada",
  );
  t.falhar();
  expect((await registrarSaidaInventario(t.s, t.u, t.obra, t.saida())).tipo).toBe("FalhaAoGravar");
  expect(t.fisico()).toBe("8.875");
});
test.each(["-1", "1.00001", "NaN", "1e2"])("quantidade inválida %s", async (quantidade) => {
  const t = ambiente();
  expect(
    (await registrarSaidaInventario(t.s, t.u, t.obra, { ...t.saida(), quantidade })).tipo,
  ).toBe("CamposInvalidos");
});

test("falha do consumidor oficial de Orçamento reverte a saída", async () => {
  const t = ambiente();
  t.s.custos.receber = async () => {
    throw new Error("Destino indisponível");
  };
  expect((await registrarSaidaInventario(t.s, t.u, t.obra, t.saida())).tipo).toBe("FalhaAoGravar");
  expect(t.fisico()).toBe("10");
});
