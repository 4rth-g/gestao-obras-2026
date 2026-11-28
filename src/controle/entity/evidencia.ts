/** Tipos explícitos: não confiamos apenas no MIME enviado pelo navegador. */
export function identificarEvidencia(
  b: Uint8Array,
): { mime: string; tipo: "Foto" | "Documento" } | undefined {
  const inicia = (v: number[]) => v.every((n, i) => b[i] === n);
  if (inicia([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return { mime: "image/png", tipo: "Foto" };
  if (inicia([0xff, 0xd8, 0xff])) return { mime: "image/jpeg", tipo: "Foto" };
  if (inicia([0x47, 0x49, 0x46, 0x38]) && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61)
    return { mime: "image/gif", tipo: "Foto" };
  if (
    inicia([0x52, 0x49, 0x46, 0x46]) &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  )
    return { mime: "image/webp", tipo: "Foto" };
  if (inicia([0x25, 0x50, 0x44, 0x46, 0x2d])) return { mime: "application/pdf", tipo: "Documento" };
  return undefined;
}
