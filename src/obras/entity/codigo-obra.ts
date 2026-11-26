/** Código da obra no formato OBR-AAAA-NNN (RF-OBR-02): ano do cadastro e sequencial anual. */
export class CodigoObra {
  private constructor(
    private readonly ano: number,
    private readonly sequencial: number,
  ) {}

  static gerar(ano: number, sequencial: number): CodigoObra {
    // Ano com quatro dígitos.
    if (!Number.isInteger(ano) || ano > 9999 || ano < 1000) {
      throw new Error(`Ano inválido: ${ano}`);
    }
    // Sequencial inteiro, iniciado em 1.
    if (!Number.isInteger(sequencial) || sequencial < 1) {
      throw new Error(`Sequencial inválido: ${sequencial}`);
    }
    return new CodigoObra(ano, sequencial);
  }

  /** Texto gravado no banco; sequencial com no mínimo três dígitos. */
  texto(): string {
    return `OBR-${this.ano}-${this.sequencial.toString().padStart(3, "0")}`;
  }
}
