import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { paraErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import {
  esquemaDadosEtapa,
  normalizarNomeEtapa,
  type ResultadoCadastroEtapa,
} from "../entity/esquema-etapa.ts";
import type { Etapa } from "../entity/tipos.ts";
import { obraEncerrada, podeManterEtapas } from "./permissoes-etapas.ts";
import type { DependenciasCadastroEtapa } from "./repositorio-etapas.ts";

/** UC-PEX-01: validação, autorização, sequência, Etapa e histórico, numa única transação. */
export async function cadastrarEtapa(
  dependencias: DependenciasCadastroEtapa,
  usuario: UsuarioAutenticado | undefined,
  codigoObra: string,
  entrada: unknown,
): Promise<ResultadoCadastroEtapa> {
  if (!usuario?.id) return { tipo: "NaoAutenticado" };
  const validacao = esquemaDadosEtapa.safeParse(entrada);
  if (!validacao.success) {
    return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(validacao.error) };
  }
  const dados = validacao.data;
  try {
    return await dependencias.repositorio.transacionar<ResultadoCadastroEtapa>(async (tx) => {
      const contexto = await dependencias.obras.consultarContexto(codigoObra, usuario, true);
      // Não distingue obra inexistente de obra invisível ao usuário.
      if (!contexto || !podeManterEtapas(contexto)) return { tipo: "AcessoNegado" };
      if (obraEncerrada(contexto)) return { tipo: "ObraEncerrada" };

      const erros: Record<string, string> = {};
      if (dados.inicioPlanejado < contexto.inicioPrevisto) {
        erros.inicioPlanejado = "O início deve estar contido nas datas previstas da Obra.";
      }
      if (dados.terminoPlanejado > contexto.terminoPrevisto) {
        erros.terminoPlanejado = "O término deve estar contido nas datas previstas da Obra.";
      }
      if (Object.keys(erros).length > 0) return { tipo: "CamposInvalidos", erros };

      const nomeNormalizado = normalizarNomeEtapa(dados.nome);
      if (await tx.existeNome(codigoObra, nomeNormalizado)) return { tipo: "NomeEmUso" };
      const sequencial = await tx.proximoSequencial(codigoObra);
      if (!Number.isSafeInteger(sequencial) || sequencial < 1)
        throw new Error("Sequencial inválido.");
      const etapa: Etapa = {
        id: dependencias.gerarId(),
        codigo: `PEX-ETA-${String(sequencial).padStart(3, "0")}`,
        nome: dados.nome,
        ...(dados.descricao ? { descricao: dados.descricao } : {}),
        ordem: dados.ordem,
        peso: dados.peso,
        inicioPlanejado: dados.inicioPlanejado,
        terminoPlanejado: dados.terminoPlanejado,
      };
      await tx.inserir(codigoObra, etapa, nomeNormalizado);
      await tx.registrarHistorico({
        id: dependencias.gerarId(),
        codigoObra,
        autorId: usuario.id,
        etapa,
        instante: dependencias.agora(),
      });
      return { tipo: "Cadastrada", etapa };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
