// Normalização de nomes para comparação (RF-OBR-04).
export function normalizarNome(nome: string): string {
  return nome
    .trim()
    .replace(/\s+/g, " ") // junta espaços repetidos, inclusive tab e quebra de linha
    .normalize("NFD") // separa a letra do acento ("é" vira "e" + acento)
    .replace(/[\u0300-\u036f]/g, "") // remove os acentos separados pelo NFD
    .toLowerCase();
}
