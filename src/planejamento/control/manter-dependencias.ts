import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { paraErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import {
  esquemaDadosDependencia,
  esquemaEdicaoDependencia,
  type DependenciaPersistida,
  type FalhaDependencias,
  type CoerenciaDependencias,
} from "../entity/esquema-dependencia.ts";
import { esquemaVersao } from "../entity/esquema-manutencao.ts";
import { ordenarAtividades } from "../entity/dependencias.ts";
import { avaliarCoerenciaDependencias } from "../entity/coerencia-dependencias.ts";
import type { Atividade } from "../entity/tipos.ts";
import { obraEncerrada, podeManterEtapas, podeConsultarEtapas } from "./permissoes-etapas.ts";
import type { ServicosDependencias } from "./repositorio-dependencias.ts";
export async function manterDependencia(
  deps: ServicosDependencias,
  u: UsuarioAutenticado | undefined,
  obra: string,
  acao: "cadastrar" | "editar" | "excluir",
  entrada: unknown,
  id?: string,
): Promise<
  | { tipo: "Cadastrada"; dependencia: DependenciaPersistida }
  | { tipo: "Alterada" | "Excluida" }
  | FalhaDependencias
> {
  if (!u?.id) return { tipo: "NaoAutenticado" };
  if (acao !== "cadastrar" && !z.uuid().safeParse(id).success)
    return { tipo: "CamposInvalidos", erros: { id: "Identificador inválido." } };
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      const contexto = await deps.obras.consultarContexto(obra, u, true);
      if (!contexto || !podeManterEtapas(contexto)) return { tipo: "AcessoNegado" };
      if (obraEncerrada(contexto)) return { tipo: "ObraEncerrada" };
      const v = (
        acao === "excluir"
          ? esquemaVersao
          : acao === "editar"
            ? esquemaEdicaoDependencia
            : esquemaDadosDependencia
      ).safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
      const plano = await tx.plano(obra);
      let antes: DependenciaPersistida | undefined;
      if (acao !== "cadastrar") {
        antes = plano.dependencias.find((d) => d.id === id);
        if (!antes) return { tipo: "NaoEncontrada" };
        if (!("versao" in v.data) || antes.versao !== v.data.versao) return { tipo: "Conflito" };
      }
      if (acao === "excluir" && antes) {
        if (!(await tx.excluir(obra, antes))) return { tipo: "Conflito" };
        await tx.registrarHistorico({
          id: deps.gerarId(),
          obra,
          autorId: u.id,
          instante: deps.agora(),
          acao: "Dependência excluída",
          antes,
        });
        return { tipo: "Excluida" };
      }
      if (!("predecessoraId" in v.data))
        return {
          tipo: "CamposInvalidos",
          erros: { predecessoraId: "Informe os campos da Dependência." },
        };
      const dados = v.data;
      const ids = new Set(plano.atividades.map((a) => a.id));
      const erros: Record<string, string> = {};
      if (!ids.has(dados.predecessoraId))
        erros.predecessoraId = "Selecione uma Atividade desta Obra.";
      if (!ids.has(dados.sucessoraId)) erros.sucessoraId = "Selecione uma Atividade desta Obra.";
      if (Object.keys(erros).length) return { tipo: "CamposInvalidos", erros };
      const depois: DependenciaPersistida = {
        id: antes?.id ?? deps.gerarId(),
        versao: antes ? antes.versao + 1 : 1,
        predecessoraId: dados.predecessoraId,
        sucessoraId: dados.sucessoraId,
        tipo: dados.tipo,
        defasagem: dados.defasagem,
      };
      const candidatas = [...plano.dependencias.filter((d) => d.id !== depois.id), depois];
      const ordem = ordenarAtividades([...ids], candidatas);
      if (ordem.tipo === "Ciclo") return { tipo: "Ciclo", atividadeIds: [...ordem.atividadeIds] };
      if (ordem.tipo === "GrafoInvalido")
        return { tipo: "CamposInvalidos", erros: { predecessoraId: ordem.mensagem } };
      if (avaliarCoerenciaDependencias(plano.atividades, [depois]).foraCalendario.length)
        return {
          tipo: "CamposInvalidos",
          erros: { defasagem: "A defasagem produz data fora do calendário suportado." },
        };
      if (antes) {
        if (!(await tx.alterar(obra, antes, depois))) return { tipo: "Conflito" };
      } else await tx.inserir(obra, depois);
      await tx.registrarHistorico({
        id: deps.gerarId(),
        obra,
        autorId: u.id,
        instante: deps.agora(),
        acao: antes ? "Dependência alterada" : "Dependência cadastrada",
        ...(antes ? { antes } : {}),
        depois,
      });
      return antes ? { tipo: "Alterada" } : { tipo: "Cadastrada", dependencia: depois };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
export async function listarDependencias(
  deps: ServicosDependencias,
  u: UsuarioAutenticado | undefined,
  obra: string,
): Promise<
  | {
      tipo: "Listadas";
      dependencias: readonly DependenciaPersistida[];
      atividades: readonly Atividade[];
      coerencia: CoerenciaDependencias;
    }
  | FalhaDependencias
> {
  if (!u?.id) return { tipo: "NaoAutenticado" };
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      const c = await deps.obras.consultarContexto(obra, u, false);
      if (!c || !podeConsultarEtapas(c)) return { tipo: "AcessoNegado" };
      const plano = await tx.plano(obra);
      return {
        tipo: "Listadas",
        ...plano,
        coerencia: avaliarCoerenciaDependencias(plano.atividades, plano.dependencias),
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" };
  }
}
