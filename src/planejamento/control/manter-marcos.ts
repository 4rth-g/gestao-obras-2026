import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ContextoObraPlanejamento } from "../../obras/api.ts";
import { paraErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import {
  esquemaDadosMarco,
  esquemaEdicaoMarco,
  type MarcoPersistido,
  type DadosMarco,
  type FalhaMarcos,
} from "../entity/esquema-marco.ts";
import { esquemaVersao } from "../entity/esquema-manutencao.ts";
import {
  obraEncerrada,
  podeManterEtapas,
  podeConsultarEtapas,
  resumoObraPlanejamento,
} from "./permissoes-etapas.ts";
import type { DependenciasMarcos, TransacaoMarcos } from "./repositorio-marcos.ts";
function podeConsultar(c: ContextoObraPlanejamento) {
  return podeConsultarEtapas(c) || (c.usuario.ativo && c.papeis.includes("Cliente"));
}
async function validarVinculo(
  tx: TransacaoMarcos,
  obra: string,
  m: DadosMarco,
): Promise<Record<string, string> | undefined> {
  if (m.etapaId && !(await tx.temEtapa(obra, m.etapaId)))
    return { etapaId: "Selecione uma Etapa desta Obra." };
  if (m.atividadeId && !(await tx.temAtividade(obra, m.atividadeId)))
    return { atividadeId: "Selecione uma Atividade desta Obra." };
  return undefined;
}
export async function manterMarco(
  deps: DependenciasMarcos,
  u: UsuarioAutenticado | undefined,
  obra: string,
  acao: "cadastrar" | "editar" | "cancelar",
  entrada: unknown,
  id?: string,
): Promise<
  | { tipo: "Cadastrado"; marco: MarcoPersistido }
  | { tipo: "Alterado" | "Cancelado" | "JaCancelado" }
  | FalhaMarcos
> {
  if (!u?.id) return { tipo: "NaoAutenticado" };
  if (acao !== "cadastrar" && !z.uuid().safeParse(id).success)
    return { tipo: "CamposInvalidos", erros: { id: "Identificador inválido." } };
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      const contexto = await deps.obras.consultarContexto(obra, u, true);
      if (!contexto || !podeManterEtapas(contexto)) return { tipo: "AcessoNegado" };
      if (obraEncerrada(contexto)) return { tipo: "ObraEncerrada" };
      if (acao === "cancelar") {
        const v = esquemaVersao.safeParse(entrada);
        if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
        const antes = await tx.consultar(obra, id!);
        if (!antes) return { tipo: "NaoEncontrado" };
        if (antes.versao !== v.data.versao) return { tipo: "Conflito" };
        if (antes.cancelado) return { tipo: "JaCancelado" };
        const depois = { ...antes, cancelado: true, versao: antes.versao + 1 };
        if (!(await tx.alterar(obra, antes, depois))) return { tipo: "Conflito" };
        await tx.registrarHistorico({
          id: deps.gerarId(),
          obra,
          autorId: u.id,
          instante: deps.agora(),
          acao: "Marco cancelado",
          antes,
          depois,
        });
        return { tipo: "Cancelado" };
      }
      const validacao = (acao === "cadastrar" ? esquemaDadosMarco : esquemaEdicaoMarco).safeParse(
        entrada,
      );
      if (!validacao.success)
        return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(validacao.error) };
      const dados = validacao.data;
      let antes: MarcoPersistido | undefined;
      if (acao === "editar") {
        antes = await tx.consultar(obra, id!);
        if (!antes) return { tipo: "NaoEncontrado" };
        if (!("versao" in dados) || antes.versao !== dados.versao) return { tipo: "Conflito" };
        if (antes.cancelado) return { tipo: "MarcoCancelado" };
      }
      if (dados.data < contexto.inicioPrevisto || dados.data > contexto.terminoPrevisto)
        return {
          tipo: "CamposInvalidos",
          erros: { data: "A data do Marco deve estar dentro das datas previstas da Obra." },
        };
      const erro = await validarVinculo(tx, obra, dados);
      if (erro) return { tipo: "CamposInvalidos", erros: erro };
      const depois: MarcoPersistido = {
        id: antes?.id ?? deps.gerarId(),
        versao: antes ? antes.versao + 1 : 1,
        nome: dados.nome,
        data: dados.data,
        natureza: dados.natureza,
        cancelado: false,
        ...(dados.descricao ? { descricao: dados.descricao } : {}),
        ...(dados.etapaId ? { etapaId: dados.etapaId } : {}),
        ...(dados.atividadeId ? { atividadeId: dados.atividadeId } : {}),
      };
      if (antes) {
        if (!(await tx.alterar(obra, antes, depois))) return { tipo: "Conflito" };
      } else await tx.inserir(obra, depois);
      await tx.sincronizarReferencia(obra, depois.id, depois.etapaId);
      await tx.registrarHistorico({
        id: deps.gerarId(),
        obra,
        autorId: u.id,
        instante: deps.agora(),
        acao: antes ? "Marco alterado" : "Marco cadastrado",
        ...(antes ? { antes } : {}),
        depois,
      });
      return antes ? { tipo: "Alterado" } : { tipo: "Cadastrado", marco: depois };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
export async function listarMarcos(
  deps: DependenciasMarcos,
  u: UsuarioAutenticado | undefined,
  obra: string,
): Promise<{ tipo: "Listados"; marcos: readonly MarcoPersistido[] } | FalhaMarcos> {
  if (!u?.id) return { tipo: "NaoAutenticado" };
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      const c = await deps.obras.consultarContexto(obra, u, false);
      if (!c || !podeConsultar(c)) return { tipo: "AcessoNegado" };
      const marcos = await tx.listar(obra);
      return {
        tipo: "Listados",
        marcos: podeConsultarEtapas(c)
          ? marcos
          : marcos.map((m) => ({
              id: m.id,
              versao: m.versao,
              nome: m.nome,
              data: m.data,
              natureza: m.natureza,
              cancelado: m.cancelado,
              ...(m.descricao ? { descricao: m.descricao } : {}),
            })),
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" };
  }
}
export async function listarObrasMarcos(
  deps: DependenciasMarcos,
  u: UsuarioAutenticado | undefined,
) {
  if (!u?.id) return { tipo: "NaoAutenticado" as const };
  try {
    return await deps.repositorio.transacionar(async () => ({
      tipo: "ObrasListadas" as const,
      obras: (await deps.obras.listarContextos(u))
        .filter(podeConsultar)
        .map(resumoObraPlanejamento),
    }));
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
export async function listarApoiosMarcos(
  deps: DependenciasMarcos,
  u: UsuarioAutenticado | undefined,
  obra: string,
) {
  if (!u?.id) return { tipo: "NaoAutenticado" as const };
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      const c = await deps.obras.consultarContexto(obra, u, false);
      if (!c || !podeManterEtapas(c)) return { tipo: "AcessoNegado" as const };
      return { tipo: "ApoiosListados" as const, apoios: await tx.apoios(obra) };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
