export type EstadoTransferencia = Readonly<{
  id: string;
  obraCodigo: string;
  materialId: string;
  depositoOrigemId: string;
  depositoDestinoId: string;
  quantidade: number;
  confirmadaRecebimento: boolean;
  confirmadaPorId: string | null;
  confirmadaEm: Date | null;
}>;

/** Entidade de domínio (Figura 7 da P2): encapsula o recebimento e o vínculo com a Obra. */
export class Transferencia {
  private estado: EstadoTransferencia;

  constructor(estado: EstadoTransferencia) {
    this.estado = { ...estado };
  }

  get dados(): EstadoTransferencia {
    return this.estado;
  }

  confirmarRecebimento(
    obraCodigoAutorizada: string,
    confirmadaPorId: string,
    agora: Date = new Date(),
  ): { ok: true; estado: EstadoTransferencia } | { ok: false; erro: "OutraObra" | "JaConfirmada" } {
    if (this.estado.obraCodigo !== obraCodigoAutorizada) {
      return { ok: false, erro: "OutraObra" };
    }
    if (this.estado.confirmadaRecebimento) {
      return { ok: false, erro: "JaConfirmada" };
    }

    this.estado = {
      ...this.estado,
      confirmadaRecebimento: true,
      confirmadaPorId,
      confirmadaEm: agora,
    };

    return { ok: true, estado: this.estado };
  }
}
