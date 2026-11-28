import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { paraErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import {
  esquemaBloqueioItem,
  esquemaMovimentoItem,
  type MovimentoItem,
} from "../entity/movimento-item.ts";
import {
  podeReservarItem,
  type ResultadoAgendaItem,
  type ServicosAgendaItens,
} from "./manter-agenda.ts";
export async function movimentarItem(
  s: ServicosAgendaItens,
  u: UsuarioAutenticado,
  obra: string,
  id: string,
  operacao: MovimentoItem,
  entrada: unknown,
): Promise<ResultadoAgendaItem> {
  try {
    return await s.repo.transacionar(async () => {
      const c =
        operacao === "Encerramento de bloqueio"
          ? await (s.obras.consultarContextoCompras?.(obra, u, true) ??
              s.obras.consultarContexto(obra, u, true))
          : await s.obras.consultarContexto(obra, u, true);
      if (
        !c?.usuario.ativo ||
        (operacao === "Encerramento de bloqueio"
          ? !(c.usuario.administrador || c.usuario.gestor)
          : !podeReservarItem(c))
      )
        return { tipo: "SemPermissao" };
      if (
        operacao !== "Encerramento de bloqueio" &&
        ["Concluída", "Cancelada"].includes(c.situacao)
      )
        return { tipo: "ObraEncerrada" };
      const v = esquemaMovimentoItem.safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
      const d = v.data,
        impressao = s.repo.imprimir({ obra, id, operacao, autor: u.id, dados: d });
      const anterior = await s.repo.comandoMovimento(d.chaveComando);
      const a = await s.repo.buscar(obra, id);
      if (!a) return { tipo: "ItemInvalido" };
      if (anterior)
        return anterior.agendaId === id &&
          anterior.autorId === u.id &&
          anterior.impressao === impressao
          ? { tipo: "Sucesso", operacao: a }
          : { tipo: "ChaveReutilizada" };
      if (
        a.versao !== d.versao ||
        a.situacao !== "Ativa" ||
        (operacao === "Encerramento de bloqueio" ? a.tipo !== "Bloqueio" : a.tipo !== "Alocação")
      )
        return { tipo: "ConflitoAgenda" };
      const item = await s.repo.item(a.itemId);
      if (!item) return { tipo: "ItemInvalido" };
      const hoje = s.repo.hoje();
      let dias: number | null = null;
      if (operacao === "Retirada") {
        if (!item.ativo || a.retiradaEm || a.devolvidaEm || hoje < a.inicio || hoje > a.fim)
          return { tipo: "ConflitoAgenda" };
        const agenda = await s.repo.agenda(a.itemId);
        if (
          agenda.some(
            (b) =>
              b.id !== a.id &&
              ((b.tipo === "Bloqueio" &&
                b.situacao === "Ativa" &&
                b.inicio <= hoje &&
                b.fim >= hoje) ||
                Boolean(b.retiradaEm && !b.devolvidaEm)),
          )
        )
          return { tipo: "ConflitoAgenda" };
      }
      if (operacao === "Devolução") {
        if (!a.retiradaEm || a.devolvidaEm) return { tipo: "ConflitoAgenda" };
        const ultimo = hoje < a.fim ? hoje : a.fim;
        dias =
          Math.floor(
            (Date.parse(`${ultimo}T00:00:00Z`) - Date.parse(`${a.inicio}T00:00:00Z`)) / 86400000,
          ) + 1;
        if (
          dias < 1 ||
          (a.origemItem === "proprio" &&
            (a.diariaCentavos === null ||
              !Number.isSafeInteger(Number(BigInt(dias) * BigInt(a.diariaCentavos)))))
        )
          return { tipo: "ValorExcedeLimite" };
      }
      const resultado = await s.repo.movimentar(a, operacao, u.id, d.chaveComando, impressao, dias);
      if (operacao === "Devolução" && a.origemItem === "proprio") {
        const plano = await s.plano.consultarPlano(u, obra);
        if (plano.tipo !== "PlanoDisponibilizado")
          throw new Error("Plano indisponível para conclusão");
        const atividade = plano.plano.atividades.find((p) => p.id === a.atividadeId);
        if (!atividade || a.diariaCentavos === null || dias === null)
          throw new Error("Origem financeira inválida");
        await s.custos.realizarAlocacao({
          alocacaoId: a.id,
          origem: "Ferramentas",
          obra,
          etapaId: atividade.etapaId,
          atividadeId: atividade.id,
          dias,
          diariaCentavos: a.diariaCentavos,
          data: hoje,
        });
      }
      return { tipo: "Sucesso", operacao: resultado };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
export async function bloquearItem(
  s: ServicosAgendaItens,
  u: UsuarioAutenticado,
  obra: string,
  entrada: unknown,
): Promise<ResultadoAgendaItem> {
  try {
    return await s.repo.transacionar(async () => {
      const c = await (s.obras.consultarContextoCompras?.(obra, u, true) ??
        s.obras.consultarContexto(obra, u, true));
      if (!c?.usuario.ativo || !(c.usuario.administrador || c.usuario.gestor))
        return { tipo: "SemPermissao" };
      const v = esquemaBloqueioItem.safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
      const d = v.data,
        impressao = s.repo.imprimir({ obra, tipo: "Bloqueio", autor: u.id, dados: d });
      const anterior = await s.repo.comando(d.chaveComando);
      if (anterior)
        return anterior.autorId === u.id && anterior.impressao === impressao
          ? { tipo: "Sucesso", operacao: anterior }
          : { tipo: "ChaveReutilizada" };
      const item = await s.repo.item(d.itemId);
      if (!item) return { tipo: "ItemInvalido" };
      return { tipo: "Sucesso", operacao: await s.repo.bloquear(u.id, d, item, impressao) };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
