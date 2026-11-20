import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { paraErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import type { ResponsavelPlanejamento } from "../../obras/api.ts";
import { esquemaDadosAtividade, type FalhaAtividade } from "../entity/esquema-atividade.ts";
import type { Atividade } from "../entity/tipos.ts";
import { obraEncerrada, podeManterEtapas, podeConsultarEtapas } from "./permissoes-etapas.ts";
import type { DependenciasAtividades } from "./repositorio-atividades.ts";

export async function cadastrarAtividade(
  deps: DependenciasAtividades,
  usuario: UsuarioAutenticado | undefined,
  codigoObra: string,
  entrada: unknown,
): Promise<{ tipo: "Cadastrada"; atividade: Atividade } | FalhaAtividade> {
  if (!usuario?.id) return { tipo: "NaoAutenticado" };
  const validacao = esquemaDadosAtividade.safeParse(entrada);
  if (!validacao.success)
    return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(validacao.error) };
  const dados = validacao.data;
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      const contexto = await deps.obras.consultarContexto(codigoObra, usuario, true);
      if (!contexto || !podeManterEtapas(contexto)) return { tipo: "AcessoNegado" };
      if (obraEncerrada(contexto)) return { tipo: "ObraEncerrada" };
      const etapa = await tx.consultarEtapa(codigoObra, dados.etapaId);
      if (!etapa)
        return { tipo: "CamposInvalidos", erros: { etapaId: "Selecione uma Etapa desta Obra." } };
      const erros: Record<string, string> = {};
      if (dados.inicioPlanejado < etapa.inicioPlanejado)
        erros.inicioPlanejado = "O início deve estar dentro das datas da Etapa.";
      if (dados.terminoPlanejado > etapa.terminoPlanejado)
        erros.terminoPlanejado = "O término deve estar dentro das datas da Etapa.";
      const responsaveis = await deps.obras.listarResponsaveis(codigoObra, true);
      if (!responsaveis.some((pessoa) => pessoa.id === dados.responsavelId))
        erros.responsavelId = "O responsável precisa ter vínculo ativo nesta Obra.";
      if (Object.keys(erros).length) return { tipo: "CamposInvalidos", erros };
      const sequencia = await tx.proximoSequencial(codigoObra);
      if (!Number.isSafeInteger(sequencia) || sequencia < 1) throw new Error("Sequência inválida.");
      const atividade: Atividade = {
        ...dados,
        id: deps.gerarId(),
        codigo: `PEX-ATI-${String(sequencia).padStart(4, "0")}`,
        progresso: 0,
        cancelada: false,
      };
      await tx.inserir(codigoObra, atividade);
      await tx.registrarHistorico({
        id: deps.gerarId(),
        codigoObra,
        autorId: usuario.id,
        instante: deps.agora(),
        atividade,
      });
      return { tipo: "Cadastrada", atividade };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}

export async function consultarAtividades(
  deps: DependenciasAtividades,
  usuario: UsuarioAutenticado | undefined,
  codigoObra: string,
): Promise<{ tipo: "Listadas"; atividades: readonly Atividade[] } | FalhaAtividade> {
  if (!usuario?.id) return { tipo: "NaoAutenticado" };
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      const contexto = await deps.obras.consultarContexto(codigoObra, usuario, false);
      if (!contexto || !podeConsultarEtapas(contexto)) return { tipo: "AcessoNegado" };
      return { tipo: "Listadas", atividades: await tx.listar(codigoObra) };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" };
  }
}

export async function consultarResponsaveis(
  deps: DependenciasAtividades,
  usuario: UsuarioAutenticado | undefined,
  codigoObra: string,
): Promise<
  | { tipo: "ResponsaveisListados"; responsaveis: readonly ResponsavelPlanejamento[] }
  | FalhaAtividade
> {
  if (!usuario?.id) return { tipo: "NaoAutenticado" };
  try {
    return await deps.repositorio.transacionar(async () => {
      const contexto = await deps.obras.consultarContexto(codigoObra, usuario, false);
      if (!contexto || !podeManterEtapas(contexto)) return { tipo: "AcessoNegado" };
      return {
        tipo: "ResponsaveisListados",
        responsaveis: await deps.obras.listarResponsaveis(codigoObra, false),
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" };
  }
}
