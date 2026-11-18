/** Valores em dinheiro são sempre centavos inteiros (guia, seção 5): nunca use float para somar reais. */
export type Centavos = number & { readonly __centavos: unique symbol };

export function centavos(valor: number): Centavos {
  if (!Number.isSafeInteger(valor)) throw new RangeError(`Centavos devem ser inteiros: ${valor}`);
  return valor as Centavos;
}

export function deReais(reais: number): Centavos {
  return centavos(Math.round(reais * 100));
}

export function somar(...valores: Centavos[]): Centavos {
  return centavos(valores.reduce((total, v) => total + v, 0));
}

export function formatarReais(valor: Centavos): string {
  return (valor / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
