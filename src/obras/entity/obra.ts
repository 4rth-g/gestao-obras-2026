import { buscarTransicao, type SituacaoObra } from "./situacao-obra.ts";

/** Resultados de Obra.transicionar (UC-OBR-05): um caso para cada saída do caso de uso. */
export type ResultadoTransicao =
  | { tipo: "Transicionada"; anterior: SituacaoObra; nova: SituacaoObra }
  | { tipo: "TransicaoNaoPermitida" } // RF-OBR-21
  | { tipo: "SemResponsavelTecnico" } // A1, RF-OBR-22
  | { tipo: "JustificativaCurta" }; // A2, RF-OBR-23

/** Resultados de Obra.definirResponsavelTecnico (UC-OBR-04). */
export type ResultadoResponsavelTecnico =
  | { tipo: "ResponsavelDefinido"; anterior: string | null; novo: string | null }
  | { tipo: "RetiradaNaoPermitida" }; // RF-OBR-18

/** Estado da obra lido do banco. Só muda pelos métodos da classe Obra. */
export type EstadoObra = {
  readonly codigo: string;
  situacao: SituacaoObra;
  tecnicoId: string | null; // Profissional técnico responsável (RF-OBR-09)
  inicioReal: string | null; // data ISO (AAAA-MM-DD)
  terminoReal: string | null;
  /** Versão lida do banco; a gravação recusa se outro usuário alterou antes (RF-OBR-20). */
  readonly versao: number;
};

/** Obra (figura 1 da P2): a situação muda somente pelas transições da ERS. */
export class Obra {
  private readonly estado: EstadoObra;

  constructor(estado: EstadoObra) {
    this.estado = { ...estado }; // cópia: quem criou a Obra não altera o estado por fora
  }

  /**
   * Associa, substitui ou retira o responsável técnico. Em obra Em execução ou Paralisada ele
   * só pode ser substituído, nunca retirado (RF-OBR-18).
   */
  definirResponsavelTecnico(profissionalId: string | null): ResultadoResponsavelTecnico {
    const emAndamento = ["Em execução", "Paralisada"].includes(this.estado.situacao);
    if (profissionalId === null && emAndamento) return { tipo: "RetiradaNaoPermitida" };
    const anterior = this.estado.tecnicoId;
    this.estado.tecnicoId = profissionalId;
    return { tipo: "ResponsavelDefinido", anterior, novo: profissionalId };
  }

  /**
   * Altera a situação pelas transições da ERS (RF-OBR-21 a 25). As recusas vêm antes de
   * qualquer mudança: uma transição recusada deixa a obra como estava.
   * @param hoje data ISO da operação; vem de fora para que o teste controle a data.
   */
  transicionar(
    destino: SituacaoObra,
    justificativa: string | undefined,
    hoje: string,
  ): ResultadoTransicao {
    const transicao = buscarTransicao(this.estado.situacao, destino);
    if (!transicao) {
      return { tipo: "TransicaoNaoPermitida" }; // RF-OBR-21
    }
    if (transicao.condicao === "Responsável técnico associado" && this.estado.tecnicoId === null) {
      return { tipo: "SemResponsavelTecnico" }; // A1, RF-OBR-22
    }
    if (transicao.condicao === "Justificativa" && (justificativa ?? "").trim().length < 10) {
      return { tipo: "JustificativaCurta" }; // A2, RF-OBR-23
    }

    const anterior = this.estado.situacao;
    this.estado.situacao = destino;
    if (destino === "Em execução" && this.estado.inicioReal === null) {
      this.estado.inicioReal = hoje; // RF-OBR-24: só na primeira vez
    }
    if (destino === "Concluída") {
      this.estado.terminoReal = hoje; // RF-OBR-25
    }
    return { tipo: "Transicionada", anterior, nova: destino };
  }

  get codigo(): string {
    return this.estado.codigo;
  }

  get situacao(): SituacaoObra {
    return this.estado.situacao;
  }

  get tecnicoId(): string | null {
    return this.estado.tecnicoId;
  }

  get inicioReal(): string | null {
    return this.estado.inicioReal;
  }

  get terminoReal(): string | null {
    return this.estado.terminoReal;
  }

  get versao(): number {
    return this.estado.versao;
  }
}
