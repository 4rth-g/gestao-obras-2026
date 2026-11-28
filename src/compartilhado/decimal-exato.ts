/** Quantidades e preços com quatro casas; arredondamento monetário por item, sem float. */
export function unidades4(valor: string): bigint {
  if (!/^\d{1,14}(?:\.\d{1,4})?$/.test(valor)) throw new RangeError("Decimal inválido");
  const [inteiro = "0", fracao = ""] = valor.split(".");
  return BigInt(inteiro) * 10000n + BigInt(fracao.padEnd(4, "0"));
}

export function decimal4(valor: bigint): string {
  if (valor < 0n) throw new RangeError("Quantidade negativa");
  return `${valor / 10000n}.${String(valor % 10000n).padStart(4, "0")}`;
}

export function totalItemCentavos(quantidade: string, preco: string): number {
  const resultado = (unidades4(quantidade) * unidades4(preco) + 500000n) / 1000000n;
  const numero = Number(resultado);
  if (!Number.isSafeInteger(numero)) throw new RangeError("Total excede os centavos seguros");
  return numero;
}

export function decimalDeCentavos(valor: number): string {
  if (!Number.isSafeInteger(valor)) throw new RangeError("Centavos inválidos");
  const n = BigInt(valor);
  const abs = n < 0n ? -n : n;
  return `${n < 0n ? "-" : ""}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}

export function centavosDeDecimal(valor: string): number {
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(valor)) throw new RangeError("Valor monetário inválido");
  const negativo = valor.startsWith("-");
  const [inteiro = "0", fracao = ""] = valor.replace(/^-/, "").split(".");
  const n = Number(
    (BigInt(inteiro) * 100n + BigInt(fracao.padEnd(2, "0"))) * (negativo ? -1n : 1n),
  );
  if (!Number.isSafeInteger(n)) throw new RangeError("Valor excede os centavos seguros");
  return n;
}
