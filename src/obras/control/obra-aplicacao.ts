import { falha } from "../../compartilhado/resultado.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ResultadoTransicao } from "../entity/obra.ts";
import { pode } from "../entity/permissoes-obra.ts";
import { transicoesPossiveis, type SituacaoObra } from "../entity/situacao-obra.ts";
import type { PanoramaObra } from "../entity/esquema-obra.ts";
import { indicadoresVisiveis, type IndicadorObra } from "../entity/indicadores-obra.ts";
import type { RegistroHistorico, RepositorioObras } from "./repositorio-obras.ts";

/** Resultados das operações sobre uma obra existente (ResultadoObra da figura 13 da P2). */
export type ResultadoObra =
  | ResultadoTransicao
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "SemPermissao" }
  | { tipo: "Conflito" } // E1, RF-OBR-20: outro usuário alterou a obra antes
  | { tipo: "FalhaAoGravar" };

/** Panorama da obra (T-OBR-3) e o que o usuário pode fazer nele. */
export type ConsultaPanorama = PanoramaObra & {
  transicoes: SituacaoObra[]; // vazio se não pode alterar a situação (UC-OBR-05, passo 1)
  podeConsultarHistorico: boolean;
  indicadores: IndicadorObra[]; // categorias visíveis ao usuário (RF-OBR-39)
};

export type ResultadoHistorico =
  | { tipo: "Historico"; registros: RegistroHistorico[] }
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "SemPermissao" };

const dataDeHoje = () => new Date().toISOString().slice(0, 10);

/** ObraAplicacao (figuras 13 e 20 da P2): roteiro das operações que alteram uma obra. */
export class ObraAplicacao {
  constructor(
    private readonly obras: RepositorioObras,
    private readonly hoje: () => string = dataDeHoje,
  ) {}

  /** UC-OBR-03 Consultar panorama da obra; quem não pode consultar recebe "não encontrada". */
  async consultarPanorama(
    usuario: UsuarioAutenticado,
    codigo: string,
  ): Promise<ConsultaPanorama | undefined> {
    const panorama = await this.obras.obterPanorama(codigo);
    const papeis = panorama ? await this.obras.papeisDoUsuario(codigo, usuario.id) : [];
    if (!panorama || !pode(usuario, "Consultar obra", papeis)) return undefined;
    return {
      ...panorama,
      transicoes: pode(usuario, "Alterar dados e situação", papeis)
        ? transicoesPossiveis(panorama.situacao)
        : [],
      podeConsultarHistorico: pode(usuario, "Consultar histórico", papeis),
      indicadores: indicadoresVisiveis(usuario, papeis),
    };
  }

  /** Histórico da obra (T-OBR-6), do mais recente para o mais antigo (RF-OBR-42). */
  async consultarHistorico(
    usuario: UsuarioAutenticado,
    codigo: string,
  ): Promise<ResultadoHistorico> {
    const panorama = await this.consultarPanorama(usuario, codigo);
    if (!panorama) return falha("ObraNaoEncontrada");
    if (!panorama.podeConsultarHistorico) return falha("SemPermissao");
    return { tipo: "Historico", registros: await this.obras.listarHistorico(codigo) };
  }

  /** UC-OBR-05 Alterar situação da obra. */
  async alterarSituacao(
    usuario: UsuarioAutenticado,
    codigo: string,
    destino: SituacaoObra,
    justificativa: string | undefined,
    versao: number,
  ): Promise<ResultadoObra> {
    const obra = await this.obras.obterParaAtualizacao(codigo);
    if (!obra) return falha("ObraNaoEncontrada");
    const papeis = await this.obras.papeisDoUsuario(codigo, usuario.id);
    if (!pode(usuario, "Alterar dados e situação", papeis)) return falha("SemPermissao");
    if (obra.versao !== versao) return falha("Conflito");

    const resultado = obra.transicionar(destino, justificativa, this.hoje());
    if (resultado.tipo !== "Transicionada") return resultado; // A1, A2 ou transição inexistente

    try {
      const gravou = await this.obras.salvar(obra, {
        autorId: usuario.id,
        operacao: "Alteração de situação",
        atributos: {
          anterior: resultado.anterior,
          nova: resultado.nova,
          justificativa: justificativa?.trim() || null,
        },
      });
      return gravou ? resultado : falha("Conflito");
    } catch {
      return falha("FalhaAoGravar");
    }
  }
}
