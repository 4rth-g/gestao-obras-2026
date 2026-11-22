import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { paraErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import { esquemaAprovarLinhaBase, type ResultadoLinhasBase } from "../entity/esquema-linha-base.ts";
import { criarLinhaBase, compararLinhaBase } from "../entity/linha-base.ts";
import { podeManterEtapas, podeConsultarEtapas, obraEncerrada } from "./permissoes-etapas.ts";
import type { ServicosLinhasBase } from "./repositorio-linhas-base.ts";
export async function operarLinhasBase(
  deps: ServicosLinhasBase,
  u: UsuarioAutenticado | undefined,
  obra: string,
  acao: "previa" | "aprovar" | "listar" | "comparar",
  entrada?: unknown,
  id?: string,
): Promise<ResultadoLinhasBase> {
  if (!u?.id) return { tipo: "NaoAutenticado" };
  if (acao === "comparar" && !z.uuid().safeParse(id).success) return { tipo: "NaoEncontrada" };
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      // Bloqueia a Obra ANTES das leituras, inclusive na prévia e comparação.
      const c = await deps.obras.consultarContexto(obra, u, true);
      if (
        !c ||
        !(acao === "aprovar" || acao === "previa" ? podeManterEtapas(c) : podeConsultarEtapas(c))
      )
        return { tipo: "AcessoNegado" };
      if ((acao === "aprovar" || acao === "previa") && obraEncerrada(c))
        return { tipo: "ObraEncerrada" };
      if (acao === "listar")
        return { tipo: "LinhasListadas", linhas: [...(await tx.listar(obra))] };
      if (acao === "comparar") {
        const linha = await tx.consultar(obra, id!);
        if (!linha) return { tipo: "NaoEncontrada" };
        const vigente = (await tx.estado(obra)).plano;
        return {
          tipo: "Comparacao",
          linhaBase: linha,
          vigente,
          diferencas: [...compararLinhaBase(linha, vigente)],
        };
      }
      const dados = acao === "aprovar" ? esquemaAprovarLinhaBase.safeParse(entrada) : undefined;
      if (dados && !dados.success)
        return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(dados.error) };
      const estado = await tx.estado(obra);
      const responsaveis = await deps.obras.listarResponsaveis(obra, true);
      const contexto = {
        codigoObra: obra,
        inicioPrevisto: c.inicioPrevisto,
        terminoPrevisto: c.terminoPrevisto,
        usuariosComVinculoAtivo: responsaveis.map((r) => r.id).sort(),
      };
      const revisao = deps.revisar(estado, contexto);
      const resultado = criarLinhaBase(estado.plano, contexto, {
        id: deps.gerarId(),
        numero: estado.ultimoNumero + 1,
        nome: dados?.success ? dados.data.nome : "Prévia de validação",
        autorId: u.id,
        instante: deps.agora(),
      });
      if (acao === "previa")
        return {
          tipo: "Previa",
          revisao,
          plano: estado.plano,
          problemas: resultado.tipo === "PlanoInvalido" ? [...resultado.problemas] : [],
        };
      if (dados?.success && dados.data.revisao !== revisao) return { tipo: "Conflito" };
      if (resultado.tipo === "PlanoInvalido")
        return { tipo: "PlanoInvalido", problemas: [...resultado.problemas] };
      await tx.inserir(obra, resultado.linhaBase, deps.gerarId());
      return { tipo: "Aprovada", linhaBase: resultado.linhaBase };
    });
  } catch {
    return { tipo: acao === "aprovar" ? "FalhaAoGravar" : "FalhaAoConsultar" };
  }
}
