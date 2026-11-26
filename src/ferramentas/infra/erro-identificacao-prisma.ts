

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null;
}

export function ehErroIdentificacaoDuplicada(
  erro: unknown
): boolean {
  if (!ehObjeto(erro) || erro.code !== "P2002") {
    return false;
  }

  const meta = erro.meta;
  if (!ehObjeto(meta)) return false;

  const adaptador = meta.driverAdapterError;
  const causa = ehObjeto(adaptador)
    ? adaptador.cause
    : undefined;

  const restricao = ehObjeto(causa)
    ? causa.constraint
    : undefined;

  const campos = Array.isArray(meta.target)
    ? meta.target
    : ehObjeto(restricao)
      ? restricao.fields
      : undefined;

  return Array.isArray(campos) &&
    campos.some(
      (campo) =>
        typeof campo === "string" &&
        campo.replace(/"/g, "") === "identificacao"
    );
}
