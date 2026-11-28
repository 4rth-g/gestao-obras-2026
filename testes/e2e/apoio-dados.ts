import { randomInt } from "node:crypto";
/** Identidade sintética válida, sem reutilizar um CPF fixo entre execuções. */
export function gerarCpfTeste(): string {
  let base: string;
  do {
    base = String(randomInt(100000000, 999999999));
  } while (/^(.)\1+$/.test(base));
  const digitos = base.split("").map(Number);
  for (const n of [9, 10])
    digitos.push(((digitos.reduce((s, v, i) => s + v * (n + 1 - i), 0) * 10) % 11) % 10);
  return digitos.join("");
}
