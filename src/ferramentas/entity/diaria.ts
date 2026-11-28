import { centavos, type Centavos } from "../../compartilhado/dinheiro.ts";

// UC-FER-01 / RF-FER-01:
// Converter diária para centavos sem multiplicar números decimais.
export function diariaParaCentavos(valor: number): Centavos {
  const texto = String(valor);
  const partes = /^(\d+)(?:\.(\d{1,2}))?$/.exec(texto);

  if (!partes) {
    throw new RangeError("Diária deve ter no máximo duas casas decimais");
  }

  const reais = BigInt(partes[1]!);
  const fracao = BigInt((partes[2] ?? "").padEnd(2, "0"));
  const total = reais * 100n + fracao;

  if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Diária excede o limite seguro de centavos");
  }

  return centavos(Number(total));
}

// UC-FER-01 / RF-FER-01:
// Gerar string decimal exata para o Prisma.
export function diariaParaDecimal(diaria: number | null | undefined): string | null {
  if (diaria == null) return null;

  const total = BigInt(diariaParaCentavos(diaria));

  const reais = total / 100n;
  const fracao = String(total % 100n).padStart(2, "0");

  return `${reais}.${fracao}`;
}
