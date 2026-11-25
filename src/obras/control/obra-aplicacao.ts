import { falha } from "../../compartilhado/resultado.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ResultadoTransicao } from "../entity/obra.ts";
import { pode } from "../entity/permissoes-obra.ts";
import { transicoesPossiveis, type SituacaoObra } from "../entity/situacao-obra.ts";
import type { RepositorioObras } from "./repositorio-obras.ts";

/** Resultados das operações sobre uma obra existente (ResultadoObra da figura 13 da P2). */
export type ResultadoObra =
  | ResultadoTransicao
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "SemPermissao" }
  | { tipo: "Conflito" } // E1, RF-OBR-20: outro usuário alterou a obra antes
  | { tipo: "FalhaAoGravar" };

/** Dados da obra para a tela, com as transições que o usuário pode executar agora. */
export type ConsultaObra = {
  codigo: string;
  situacao: SituacaoObra;
  inicioReal: string | null;
  terminoReal: string | null;
  versao: number;
  transicoes: SituacaoObra[];
};

const dataDeHoje = () => new Date().toISOString().slice(0, 10);

/** ObraAplicacao (figuras 13 e 20 da P2): roteiro das operações que alteram uma obra. */
export class ObraAplicacao {
  constructor(
    private readonly obras: RepositorioObras,
    private readonly hoje: () => string = dataDeHoje,
  ) {}

  /** Obra que o usuário pode consultar; quem não pode recebe "não encontrada". */
  async consultar(usuario: UsuarioAutenticado, codigo: string): Promise<ConsultaObra | undefined> {
    const obra = await this.obras.obterParaAtualizacao(codigo);
    const papeis = obra ? await this.obras.papeisDoUsuario(codigo, usuario.id) : [];
    if (!obra || !pode(usuario, "Consultar obra", papeis)) return undefined;
    const podeAlterar = pode(usuario, "Alterar dados e situação", papeis);
    const { situacao, inicioReal, terminoReal, versao } = obra;
    const transicoes = podeAlterar ? transicoesPossiveis(situacao) : []; // UC-OBR-05, passo 1
    return { codigo, situacao, inicioReal, terminoReal, versao, transicoes };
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
