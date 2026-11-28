import type { ConsumoMaterialFinanceiro, RecebimentoSaidasMateriais } from "../../orcamento/api.ts";
export { RECEBIMENTO_SAIDAS_MATERIAIS } from "../../orcamento/api.ts";
import type { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
export { CONSULTA_OBRAS_PLANEJAMENTO } from "../../obras/api.ts";
import type { ConsultaPlanejamento, RegistroReferenciasEtapa } from "../../planejamento/api.ts";
export { CONSULTA_PLANEJAMENTO, REGISTRO_REFERENCIAS_ETAPA } from "../../planejamento/api.ts";
import type {
  AjusteInventario,
  SaldoInventario,
  MovimentoInventario,
} from "../entity/inventario.ts";
import {
  esquemaSolicitarAjuste,
  esquemaDecidirAjuste,
  esquemaSaidaInventario,
  esquemaMinimoInventario,
} from "../entity/inventario.ts";
import { unidades4 } from "../../compartilhado/decimal-exato.ts";
import { podeConsultarMateriaisNaObra, podeMovimentarNaObra } from "./movimentar-materiais.ts";
export const REPOSITORIO_INVENTARIO = Symbol("RepositorioInventario");
export interface RepositorioInventario {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  imprimir(d: unknown): string;
  expirar(obra: string): Promise<void>;
  validar(obra: string, deposito: string, material: string): Promise<boolean>;
  saldos(obra: string): Promise<SaldoInventario[]>;
  historico(obra: string): Promise<MovimentoInventario[]>;
  ajustes(obra: string): Promise<AjusteInventario[]>;
  comando(chave: string): Promise<AjusteInventario | undefined>;
  solicitar(
    obra: string,
    autor: string,
    d: z.infer<typeof esquemaSolicitarAjuste>,
    impressao: string,
  ): Promise<string>;
  decidir(
    a: AjusteInventario,
    autor: string,
    decisao: "Aprovado" | "Reprovado",
    motivo: string,
  ): Promise<void>;
  minimo(d: z.infer<typeof esquemaMinimoInventario>): Promise<void>;
  situacaoFinanceira(id: string): Promise<string>;
  consumos(id: string): Promise<ConsumoMaterialFinanceiro[]>;
  saidaAnterior(chave: string): Promise<{ id: string; impressao: string } | undefined>;
  reserva(id: string): Promise<
    | {
        obraCodigo: string;
        depositoId: string;
        materialId: string;
        atividadeId: string;
        restante: string;
        situacao: string;
      }
    | undefined
  >;
  sair(
    obra: string,
    autor: string,
    d: z.infer<typeof esquemaSaidaInventario>,
    impressao: string,
  ): Promise<string>;
}
export type ServicosInventario = {
  custos: RecebimentoSaidasMateriais;
  repo: RepositorioInventario;
  obras: ConsultaObrasPlanejamento;
  plano: ConsultaPlanejamento;
  referencias: RegistroReferenciasEtapa;
};
const encerrada = (s: string) => s === "Concluída" || s === "Cancelada";
export async function consultarInventario(
  s: ServicosInventario,
  u: UsuarioAutenticado,
  obra: string,
) {
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (!c || !podeConsultarMateriaisNaObra(c)) return { tipo: "SemPermissao" as const };
      await s.repo.expirar(obra);
      return {
        tipo: "Sucesso" as const,
        saldos: await s.repo.saldos(obra),
        historico: await s.repo.historico(obra),
        ajustes: await s.repo.ajustes(obra),
        podeSolicitar: c.usuario.administrador || c.papeis.includes("Integrante da equipe"),
        podeAprovar:
          c.usuario.administrador || (c.usuario.gestor && c.papeis.includes("Gestor da obra")),
        podeSair: podeMovimentarNaObra(c),
        encerrada: encerrada(c.situacao),
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
export async function solicitarAjuste(
  s: ServicosInventario,
  u: UsuarioAutenticado,
  obra: string,
  entrada: unknown,
) {
  const v = esquemaSolicitarAjuste.safeParse(entrada);
  if (!v.success) return { tipo: "CamposInvalidos" as const };
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (
        !c?.usuario.ativo ||
        !(c.usuario.administrador || c.papeis.includes("Integrante da equipe"))
      )
        return { tipo: "SemPermissao" as const };
      const d = v.data,
        impressao = s.repo.imprimir({ obra, autor: u.id, ...d }),
        anterior = await s.repo.comando(d.chaveComando);
      if (anterior)
        return anterior.impressao === impressao
          ? { tipo: "Sucesso" as const, id: anterior.id }
          : { tipo: "ChaveReutilizada" as const };
      if (encerrada(c.situacao)) return { tipo: "ObraEncerrada" as const };
      if (!(await s.repo.validar(obra, d.depositoId, d.materialId)))
        return { tipo: "ReferenciaInvalida" as const };
      return { tipo: "Sucesso" as const, id: await s.repo.solicitar(obra, u.id, d, impressao) };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
export async function decidirAjuste(
  s: ServicosInventario,
  u: UsuarioAutenticado,
  obra: string,
  id: string,
  entrada: unknown,
) {
  const v = esquemaDecidirAjuste.safeParse(entrada);
  if (!v.success) return { tipo: "CamposInvalidos" as const };
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (
        !c?.usuario.ativo ||
        !(c.usuario.administrador || (c.usuario.gestor && c.papeis.includes("Gestor da obra")))
      )
        return { tipo: "SemPermissao" as const };
      const a = (await s.repo.ajustes(obra)).find((a) => a.id === id);
      if (!a) return { tipo: "NaoEncontrado" as const };
      const d = v.data;
      if (
        a.versao === d.versao + 1 &&
        a.situacao === d.decisao &&
        a.decisorId === u.id &&
        a.motivoDecisao === d.justificativa
      )
        return { tipo: "Sucesso" as const, id };
      if (encerrada(c.situacao)) return { tipo: "ObraEncerrada" as const };
      if (a.versao !== d.versao || a.situacao !== "Pendente") return { tipo: "Conflito" as const };
      await s.repo.expirar(obra);
      if (d.decisao === "Aprovado") {
        if (!(await s.repo.validar(obra, a.depositoId, a.materialId)))
          return { tipo: "ReferenciaInvalida" as const };
        const saldo = (await s.repo.saldos(obra)).find(
          (x) => x.depositoId === a.depositoId && x.materialId === a.materialId,
        );
        if (unidades4(a.saldoContado) === unidades4(a.saldoAnterior))
          return { tipo: "SemAlteracao" as const };
        if (unidades4(saldo?.fisico ?? "0") !== unidades4(a.saldoAnterior))
          return { tipo: "SaldoAlterado" as const };
        if (unidades4(a.saldoContado) < unidades4(saldo?.reservado ?? "0"))
          return { tipo: "SaldoReservado" as const };
      }
      await s.repo.decidir(a, u.id, d.decisao, d.justificativa);
      return { tipo: "Sucesso" as const, id };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
export async function definirMinimo(
  s: ServicosInventario,
  u: UsuarioAutenticado,
  obra: string,
  entrada: unknown,
) {
  const v = esquemaMinimoInventario.safeParse(entrada);
  if (!v.success) return { tipo: "CamposInvalidos" as const };
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (
        !c?.usuario.ativo ||
        !(c.usuario.administrador || (c.usuario.gestor && c.papeis.includes("Gestor da obra")))
      )
        return { tipo: "SemPermissao" as const };
      if (encerrada(c.situacao)) return { tipo: "ObraEncerrada" as const };
      if (!(await s.repo.validar(obra, v.data.depositoId, v.data.materialId)))
        return { tipo: "ReferenciaInvalida" as const };
      await s.repo.minimo(v.data);
      return { tipo: "Sucesso" as const };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
export async function registrarSaidaInventario(
  s: ServicosInventario,
  u: UsuarioAutenticado,
  obra: string,
  entrada: unknown,
) {
  const v = esquemaSaidaInventario.safeParse(entrada);
  if (!v.success) return { tipo: "CamposInvalidos" as const };
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (!c || !podeMovimentarNaObra(c)) return { tipo: "SemPermissao" as const };
      const d = v.data,
        impressao = s.repo.imprimir({ obra, autor: u.id, ...d }),
        anterior = await s.repo.saidaAnterior(d.chaveComando);
      if (anterior)
        return anterior.impressao === impressao
          ? {
              tipo: "Sucesso" as const,
              id: anterior.id,
              situacaoFinanceira: await s.repo.situacaoFinanceira(anterior.id),
            }
          : { tipo: "ChaveReutilizada" as const };
      if (encerrada(c.situacao)) return { tipo: "ObraEncerrada" as const };
      if (!(await s.repo.validar(obra, d.depositoId, d.materialId)))
        return { tipo: "ReferenciaInvalida" as const };
      const plano = await s.plano.consultarPlano(u, obra);
      if (plano.tipo !== "PlanoDisponibilizado") return { tipo: "SemPermissao" as const };
      const a = plano.plano.atividades.find((a) => a.id === d.atividadeId && !a.cancelada);
      if (!a) return { tipo: "AtividadeInvalida" as const };
      await s.repo.expirar(obra);
      let limite: string;
      if (d.reservaId) {
        const reserva = await s.repo.reserva(d.reservaId);
        if (
          !reserva ||
          reserva.obraCodigo !== obra ||
          reserva.depositoId !== d.depositoId ||
          reserva.materialId !== d.materialId ||
          reserva.atividadeId !== d.atividadeId ||
          !["Ativa", "Parcialmente atendida"].includes(reserva.situacao)
        )
          return { tipo: "ReservaInvalida" as const };
        limite = reserva.restante;
      } else {
        limite =
          (await s.repo.saldos(obra)).find(
            (x) => x.depositoId === d.depositoId && x.materialId === d.materialId,
          )?.disponivel ?? "0";
      }
      if (unidades4(d.quantidade) > unidades4(limite))
        return { tipo: "SaldoInsuficiente" as const, limite };
      const id = await s.repo.sair(obra, u.id, d, impressao);
      await s.custos.receber({
        etapaId: a.etapaId,
        consumos: await s.repo.consumos(id),
        movimentacaoId: id,
        obra,
        atividadeId: d.atividadeId,
        materialId: d.materialId,
        quantidade: d.quantidade,
      });
      await s.referencias.registrar({
        obra,
        etapaId: a.etapaId,
        origem: "Externa",
        chave: `Saida:${id}`,
      });
      return {
        tipo: "Sucesso" as const,
        id,
        situacaoFinanceira: await s.repo.situacaoFinanceira(id),
      };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
