import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { paraErrosDeCampo, type ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import {
  esquemaAlocacaoItem,
  esquemaReservaItem,
  sobrepoeAgenda,
  situacaoAtualItem,
  type OperacaoAgendaItem,
} from "../entity/agenda-item.ts";
import type {
  ConsultaObrasPlanejamento,
  ConsultaPlanejamento,
  ConsultaDisponibilidadePessoas,
  ConsultaOperadoresPessoas,
  ContextoObraPlanejamento,
  RegistroReferenciasEtapa,
  RepositorioAgendaItens,
  RegistroCustos,
} from "./contratos-agenda.ts";
export type ServicosAgendaItens = {
  repo: RepositorioAgendaItens;
  obras: ConsultaObrasPlanejamento;
  plano: ConsultaPlanejamento;
  disponibilidade: ConsultaDisponibilidadePessoas;
  operadores: ConsultaOperadoresPessoas;
  custos: RegistroCustos;
  referencias: RegistroReferenciasEtapa;
};
export type ResultadoAgendaItem =
  | { tipo: "Sucesso"; operacao: OperacaoAgendaItem }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo }
  | {
      tipo:
        | "SemPermissao"
        | "ObraEncerrada"
        | "ItemInvalido"
        | "AtividadeInvalida"
        | "ConflitoAgenda"
        | "OperadorIndisponivel"
        | "QualificacoesAusentes"
        | "ChaveReutilizada"
        | "FalhaAoGravar"
        | "ValorExcedeLimite";
    };
export function podeAlocarItem(c: ContextoObraPlanejamento) {
  return (
    c.usuario.ativo &&
    (c.usuario.administrador || (c.usuario.gestor && c.papeis.includes("Gestor da obra")))
  );
}
export function podeReservarItem(c: ContextoObraPlanejamento) {
  return podeAlocarItem(c) || (c.usuario.ativo && c.papeis.includes("Integrante da equipe"));
}
export function podeConsultarAgendaItem(c: ContextoObraPlanejamento) {
  return podeReservarItem(c) || (c.usuario.ativo && c.usuario.gestor);
}
export async function registrarAgendaItem(
  s: ServicosAgendaItens,
  u: UsuarioAutenticado,
  obra: string,
  tipo: "Reserva" | "Alocação",
  entrada: unknown,
): Promise<ResultadoAgendaItem> {
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (!c || !(tipo === "Reserva" ? podeReservarItem(c) : podeAlocarItem(c)))
        return { tipo: "SemPermissao" };
      if (["Concluída", "Cancelada"].includes(c.situacao)) return { tipo: "ObraEncerrada" };
      const v = (tipo === "Reserva" ? esquemaReservaItem : esquemaAlocacaoItem).safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
      const d = {
        ...v.data,
        operadorId:
          "operadorId" in v.data && typeof v.data.operadorId === "string"
            ? v.data.operadorId
            : null,
      };
      const impressao = s.repo.imprimir({ obra, tipo, autor: u.id, dados: d });
      const anterior = await s.repo.comando(d.chaveComando);
      if (anterior)
        return anterior.obraCodigo === obra &&
          anterior.autorId === u.id &&
          anterior.impressao === impressao
          ? { tipo: "Sucesso", operacao: anterior }
          : { tipo: "ChaveReutilizada" };
      const item = await s.repo.item(d.itemId);
      if (!item?.ativo || (item.origem === "proprio" && item.diariaCentavos === null))
        return { tipo: "ItemInvalido" };
      if (d.operadorId && item.tipo !== "equipamento") return { tipo: "ItemInvalido" };
      const plano = await s.plano.consultarPlano(u, obra);
      if (plano.tipo !== "PlanoDisponibilizado") return { tipo: "SemPermissao" };
      const atividade = plano.plano.atividades.find((a) => a.id === d.atividadeId && !a.cancelada);
      if (!atividade) return { tipo: "AtividadeInvalida" };
      const conflitos = (await s.repo.agenda(item.id)).filter(
        (a) => a.situacao === "Ativa" && sobrepoeAgenda(a, d),
      );
      const substituida =
        tipo === "Alocação"
          ? conflitos.find(
              (a) =>
                a.tipo === "Reserva" &&
                a.obraCodigo === obra &&
                a.atividadeId === d.atividadeId &&
                a.inicio === d.inicio &&
                a.fim === d.fim,
            )
          : undefined;
      if (conflitos.some((a) => a.id !== substituida?.id)) return { tipo: "ConflitoAgenda" };
      if (d.operadorId) {
        const pessoa = await s.disponibilidade.consultar(u, obra, d.operadorId, {
          inicio: d.inicio,
          fim: d.fim,
        });
        if (
          pessoa.tipo !== "DisponibilidadeConsultada" ||
          !pessoa.ativa ||
          pessoa.conflitos.some((p) => p.atividadeId !== atividade.id)
        )
          return { tipo: "OperadorIndisponivel" };
        if (
          item.qualificacoes.some(
            (tipo) =>
              !pessoa.qualificacoes.some(
                (q) => q.tipo === tipo && (q.validade === null || q.validade >= d.fim),
              ),
          )
        )
          return { tipo: "QualificacoesAusentes" };
      }
      if (substituida) await s.repo.substituir(substituida.id, u.id);
      const operacao = await s.repo.inserir(
        tipo,
        obra,
        u.id,
        d,
        item,
        impressao,
        substituida?.id ?? null,
      );
      await s.referencias.registrar({
        obra,
        etapaId: atividade.etapaId,
        origem: "Externa",
        chave: `agenda-item:${operacao.id}`,
      });
      return { tipo: "Sucesso", operacao };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}

export async function consultarAgendaItens(
  s: ServicosAgendaItens,
  u: UsuarioAutenticado,
  obra: string,
  itemId?: string,
) {
  return s.repo.transacionar(async () => {
    const c = await (s.obras.consultarContextoCompras?.(obra, u, true) ??
      s.obras.consultarContexto(obra, u, true));
    if (!c || !podeConsultarAgendaItem(c)) return { tipo: "SemPermissao" as const };
    const encerrada = ["Concluída", "Cancelada"].includes(c.situacao);
    const podeReservar = podeReservarItem(c) && !encerrada,
      podeAlocar = podeAlocarItem(c) && !encerrada;
    const itens = await s.repo.itens(),
      agenda = await s.repo.agendaTodos();
    const plano = podeReservar ? await s.plano.consultarPlano(u, obra) : undefined;
    return {
      tipo: "AgendaConsultada" as const,
      podeReservar,
      podeAlocar,
      podeBloquear: c.usuario.ativo && (c.usuario.administrador || c.usuario.gestor),
      itens: itens.map((i) => ({
        id: i.id,
        codigo: i.codigo,
        descricao: i.descricao,
        categoria: i.categoria,
        tipo: i.tipo,
        ativo: i.ativo,
        situacao: situacaoAtualItem(
          agenda.filter((a) => a.itemId === i.id),
          s.repo.hoje(),
        ),
      })),
      agenda: itemId ? agenda.filter((a) => a.itemId === itemId) : [],
      historico: itemId ? await s.repo.historico(itemId) : [],
      atividades:
        plano?.tipo === "PlanoDisponibilizado"
          ? plano.plano.atividades
              .filter((a) => !a.cancelada)
              .map((a) => ({ id: a.id, codigo: a.codigo, nome: a.nome }))
          : [],
      operadores: podeAlocar ? await s.operadores.listar(u, obra) : [],
    };
  });
}
