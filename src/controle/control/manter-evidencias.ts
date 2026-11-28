import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { autorizarOcorrencia } from "./manter-ocorrencias.ts";
import type { ServicosOcorrencia, ArquivosEvidencia } from "./contratos-ocorrencia.ts";
import { identificarEvidencia } from "../entity/evidencia.ts";
export async function anexarEvidencia(
  s: ServicosOcorrencia,
  arquivos: ArquivosEvidencia,
  u: UsuarioAutenticado | undefined,
  obra: string,
  ocorrenciaId: string,
  chaveComando: string,
  buffer: Uint8Array,
  mime: string,
) {
  if (!z.uuid().safeParse(ocorrenciaId).success || !z.uuid().safeParse(chaveComando).success)
    return { tipo: "CamposInvalidos" as const };
  const tipo = identificarEvidencia(buffer);
  if (!tipo || tipo.mime !== mime || buffer.length === 0 || buffer.length > arquivos.limite)
    return { tipo: "EvidenciaInvalida" as const };
  let objetoNovo: string | undefined;
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizarOcorrencia(s, u, obra, "registrar");
      if (!c || !u) return { tipo: "AcessoNegado" as const };
      const o = (await s.repo.listar(obra)).find((o) => o.id === ocorrenciaId);
      if (!o) return { tipo: "NaoEncontrada" as const };
      const hash = arquivos.hash(buffer);
      const anterior = (await s.repo.evidencias(obra)).find((e) => e.chaveComando === chaveComando);
      if (anterior)
        return anterior.ocorrenciaId === ocorrenciaId &&
          anterior.hash === hash &&
          anterior.autorId === u.id
          ? { tipo: "EvidenciaAnexada" as const, id: anterior.id }
          : { tipo: "ChaveReutilizada" as const };
      if (c.situacao === "Concluída" || c.situacao === "Cancelada")
        return { tipo: "ObraEncerrada" as const };
      const id = arquivos.id(),
        chave = `ocorrencias/${id}`;
      objetoNovo = chave;
      // Mesmo um timeout pode acontecer depois de o S3 aceitar o objeto.
      await arquivos.gravar(chave, buffer, mime);
      await s.repo.anexar({
        id,
        ocorrenciaId,
        chaveComando,
        repositorio: arquivos.bucket,
        chave,
        tipo: tipo.tipo,
        mime,
        tamanho: buffer.length,
        hash,
        autorId: u.id,
      });
      return { tipo: "EvidenciaAnexada" as const, id };
    });
  } catch {
    if (objetoNovo)
      try {
        await arquivos.apagar(objetoNovo);
      } catch {
        /* Objeto órfão requer reconciliação operacional; não há metadado confirmado. */
      }
    return { tipo: "FalhaAoAnexar" as const };
  }
}
export async function obterEvidencia(
  s: ServicosOcorrencia,
  arquivos: ArquivosEvidencia,
  u: UsuarioAutenticado | undefined,
  obra: string,
  id: string,
) {
  const e = await s.repo.transacionar(async () => {
    if (!(await autorizarOcorrencia(s, u, obra, "ler"))) return undefined;
    return (await s.repo.evidencias(obra)).find((e) => e.id === id);
  });
  if (!e) return undefined;
  const bytes = await arquivos.ler(e.chave);
  if (bytes.length !== e.tamanho || arquivos.hash(bytes) !== e.hash)
    throw new Error("Integridade do arquivo divergente");
  return { bytes, mime: e.mime };
}
