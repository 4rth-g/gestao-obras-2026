// CPF, CNPJ e CEP (tabela de campos da ERS): informados com ou sem máscara, gravados só com
// dígitos e exibidos com máscara.

export const somenteDigitos = (texto: string) => texto.replace(/\D/g, "");

/** Dígito verificador pelo módulo 11, com os pesos dados. */
function digitoVerificador(digitos: string, pesos: number[]): number {
  const soma = pesos.reduce((total, peso, posicao) => total + Number(digitos[posicao]) * peso, 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** CPF: 11 dígitos, não todos iguais, com os dois dígitos verificadores corretos. */
export function cpfValido(texto: string): boolean {
  const cpf = somenteDigitos(texto);
  if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false;
  const primeiro = digitoVerificador(cpf, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const segundo = digitoVerificador(cpf, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return primeiro === Number(cpf[9]) && segundo === Number(cpf[10]);
}

/** CNPJ: 14 dígitos, não todos iguais, com os dois dígitos verificadores corretos. */
export function cnpjValido(texto: string): boolean {
  const cnpj = somenteDigitos(texto);
  if (cnpj.length !== 14 || /^(\d)\1+$/.test(cnpj)) return false;
  const primeiro = digitoVerificador(cnpj, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const segundo = digitoVerificador(cnpj, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return primeiro === Number(cnpj[12]) && segundo === Number(cnpj[13]);
}

/** "12345678909" → "123.456.789-09"; "11222333000181" → "11.222.333/0001-81". */
export function formatarDocumento(documento: string): string {
  return documento.length === 11
    ? documento.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
    : documento.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
}

/** "49000000" → "49000-000". */
export const formatarCep = (cep: string) => cep.replace(/(\d{5})(\d{3})/, "$1-$2");
