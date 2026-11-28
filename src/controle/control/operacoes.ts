import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
export { CONSULTA_OBRAS_PLANEJAMENTO } from "../../obras/api.ts";
import type {
  ConsultaPlanejamento,
  RegistroReferenciasEtapa,
  RecebimentoControlePlanejamento,
} from "../../planejamento/api.ts";
export {
  CONSULTA_PLANEJAMENTO,
  REGISTRO_REFERENCIAS_ETAPA,
  RECEBIMENTO_CONTROLE_PLANEJAMENTO,
} from "../../planejamento/api.ts";
import type { CustosMedicao } from "../../orcamento/api.ts";
export { CUSTOS_MEDICAO } from "../../orcamento/api.ts";
import type { ConsultaTransportadores } from "../../compras/api.ts";
export { CONSULTA_TRANSPORTADORES } from "../../compras/api.ts";
import type { RepositorioMedicoes } from "./contratos-medicao.ts";
import type { RepositorioOcorrencias, ArquivosEvidencia } from "./contratos-ocorrencia.ts";
import { identificarEvidencia } from "../entity/evidencia.ts";
import {
  esquemaDecisaoMedicao,
  esquemaComplementarMedicao,
  esquemaResiduo,
  esquemaSituacaoResiduo,
  type Residuo,
  type EvidenciaResiduo,
} from "../entity/operacoes.ts";
import { z } from "zod";
export const REPOSITORIO_OPERACIONAL = Symbol("RepositorioOperacional");
export interface RepositorioOperacional {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  hoje(): string;
  imprimir(d: unknown): string;
  comando(chave: string): Promise<{ impressao: string; id: string } | undefined>;
  decidir(
    obra: string,
    id: string,
    autor: string,
    chave: string,
    impressao: string,
    versao: number,
    situacao: string,
    motivo: string,
    ocorrenciaId?: string,
  ): Promise<void>;
  historicoMedicoes(obra: string): Promise<
    {
      id: string;
      medicaoId: string;
      situacao: string;
      justificativa: string;
      autorId: string;
      instante: string;
      ocorrenciaId: string | null;
    }[]
  >;
  residuos(obra: string): Promise<Residuo[]>;
  residuoComando(chave: string): Promise<Residuo | undefined>;
  inserirResiduo(
    obra: string,
    autor: string,
    d: z.infer<typeof esquemaResiduo>,
    impressao: string,
  ): Promise<Residuo>;
  situacaoResiduo(r: Residuo, autor: string, situacao: string): Promise<void>;
  historicoResiduos(
    obra: string,
  ): Promise<
    { id: string; residuoId: string; situacao: string; autorId: string; instante: string }[]
  >;
  evidencias(obra: string): Promise<EvidenciaResiduo[]>;
  anexar(e: EvidenciaResiduo): Promise<void>;
  andamentos(obra: string): Promise<
    {
      id: string;
      atividadeId: string;
      progresso: string;
      dataReferencia: string;
      observacao: string | null;
    }[]
  >;
}
export type ServicosOperacionais = {
  repo: RepositorioOperacional;
  medicoes: RepositorioMedicoes;
  ocorrencias: RepositorioOcorrencias;
  obras: ConsultaObrasPlanejamento;
  plano: ConsultaPlanejamento;
  referencias: RegistroReferenciasEtapa;
  planejamento: RecebimentoControlePlanejamento;
  custos: CustosMedicao;
  transportadores: ConsultaTransportadores;
  arquivos: ArquivosEvidencia;
};
async function autorizar(
  s: ServicosOperacionais,
  u: UsuarioAutenticado,
  obra: string,
  acao: "ler" | "decidir" | "registrar",
) {
  if (!obra.trim() || obra.length > 20) return undefined;
  const c = await s.obras.consultarContexto(obra, u, true);
  if (!c?.usuario.ativo) return undefined;
  const tecnico = c.papeis.includes("Responsável técnico"),
    integrante = c.papeis.includes("Integrante da equipe"),
    gestor = c.usuario.gestor && c.papeis.includes("Gestor da obra"),
    cliente = c.papeis.includes("Cliente");
  return c.usuario.administrador ||
    tecnico ||
    (acao !== "decidir" && integrante) ||
    (acao === "ler" && (gestor || cliente))
    ? { ...c, resumido: !c.usuario.administrador && !tecnico && !integrante && !gestor }
    : undefined;
}
const encerrada = (c: { situacao: string }) => ["Concluída", "Cancelada"].includes(c.situacao);
export async function decidirMedicao(
  s: ServicosOperacionais,
  u: UsuarioAutenticado,
  obra: string,
  id: string,
  entrada: unknown,
) {
  const v = esquemaDecisaoMedicao.safeParse(entrada);
  if (!v.success)
    return {
      tipo: "CamposInvalidos" as const,
      campos: v.error.issues.map((i) => ({ campo: i.path.join("."), mensagem: i.message })),
    };
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizar(s, u, obra, "decidir");
      if (!c) return { tipo: "SemPermissao" as const };
      const d = v.data,
        impressao = s.repo.imprimir({ obra, id, autor: u.id, ...d }),
        antigo = await s.repo.comando(d.chaveComando);
      if (antigo)
        return antigo.impressao === impressao
          ? { tipo: "Sucesso" as const, id: antigo.id }
          : { tipo: "ChaveReutilizada" as const };
      if (encerrada(c)) return { tipo: "ObraEncerrada" as const };
      const m = (await s.medicoes.listar(obra)).find((m) => m.id === id);
      if (!m) return { tipo: "NaoEncontrado" as const };
      if (m.versao !== d.versao || m.situacao !== "Aguardando decisão")
        return { tipo: "Conflito" as const };
      const plano = await s.plano.consultarPlano(u, obra);
      if (plano.tipo !== "PlanoDisponibilizado") return { tipo: "SemPermissao" as const };
      const a = plano.plano.atividades.find((a) => a.id === m.atividadeId);
      if (!a) return { tipo: "AtividadeInvalida" as const };
      let ocorrenciaId: string | undefined;
      if (d.decisao === "Aprovada")
        await s.custos.realizar({
          medicaoId: id,
          obra,
          atividadeId: a.id,
          etapaId: a.etapaId,
          pedidoId: m.pedidoId,
          categoria: m.categoria,
          valorCentavos: m.valorCentavos,
          data: s.repo.hoje(),
        });
      if (d.decisao === "Reprovada") {
        const o = await s.ocorrencias.inserir(
          obra,
          u.id,
          {
            chaveComando: d.chaveComando,
            atividadeId: a.id,
            categoria: "Técnico/Projeto",
            gravidade: "Média",
            descricao: `Medição ${m.codigo} reprovada: ${d.justificativa}`.slice(0, 2000),
            impactoDias: 0,
            impactoCentavos: 0,
            indisponibilidadePessoal: false,
          },
          impressao,
        );
        ocorrenciaId = o.id;
        await s.referencias.registrar({
          obra,
          etapaId: a.etapaId,
          origem: "Externa",
          chave: `Ocorrencia:${o.id}`,
        });
        await s.planejamento.receber(u, {
          tipo: "MedicaoReprovada",
          obra,
          atividadeId: a.id,
          chaveOrigem: `Medicao:${id}`,
          descricao: d.justificativa,
          inicio: s.repo.hoje(),
          termino: s.repo.hoje(),
        });
      }
      await s.repo.decidir(
        obra,
        id,
        u.id,
        d.chaveComando,
        impressao,
        m.versao,
        d.decisao,
        d.justificativa,
        ocorrenciaId,
      );
      return { tipo: "Sucesso" as const, id };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
export async function complementarMedicao(
  s: ServicosOperacionais,
  u: UsuarioAutenticado,
  obra: string,
  id: string,
  entrada: unknown,
) {
  const v = esquemaComplementarMedicao.safeParse(entrada);
  if (!v.success) return { tipo: "CamposInvalidos" as const };
  const d = { ...v.data, evidencias: [...v.data.evidencias].sort() };
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizar(s, u, obra, "registrar");
      if (!c) return { tipo: "SemPermissao" as const };
      const impressao = s.repo.imprimir({ obra, id, autor: u.id, ...d }),
        antigo = await s.repo.comando(d.chaveComando);
      if (antigo)
        return antigo.impressao === impressao
          ? { tipo: "Sucesso" as const, id }
          : { tipo: "ChaveReutilizada" as const };
      if (encerrada(c)) return { tipo: "ObraEncerrada" as const };
      const m = (await s.medicoes.listar(obra)).find((m) => m.id === id);
      if (!m) return { tipo: "NaoEncontrado" as const };
      if (m.versao !== d.versao || m.situacao !== "Complementação solicitada")
        return { tipo: "Conflito" as const };
      const preparados = await s.medicoes.preparados(obra, d.chaveComando, u.id),
        arquivos = d.evidencias.map((id) => preparados.find((e) => e.id === id));
      if (arquivos.some((e) => !e)) return { tipo: "EvidenciaInvalida" as const };
      for (const e of arquivos) {
        if (!e) throw new Error("Evidência ausente");
        const bytes = await s.arquivos.ler(e.chave);
        if (bytes.length !== e.tamanho || s.arquivos.hash(bytes) !== e.hash)
          return { tipo: "EvidenciaInvalida" as const };
      }
      await s.medicoes.vincular(
        m,
        arquivos.filter((e) => e !== undefined),
      );
      await s.repo.decidir(
        obra,
        id,
        u.id,
        d.chaveComando,
        impressao,
        m.versao,
        "Aguardando decisão",
        "Evidências complementadas",
      );
      return { tipo: "Sucesso" as const, id };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
export async function consultarPainel(
  s: ServicosOperacionais,
  u: UsuarioAutenticado,
  obra: string,
) {
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizar(s, u, obra, "ler");
      if (!c) return { tipo: "SemPermissao" as const };
      const ocorrencias = await s.ocorrencias.listar(obra),
        medicoes = await s.medicoes.listar(obra);
      const abertas = ocorrencias.filter(
          (o) => o.situacao === "Aberta" || o.situacao === "Em análise",
        ),
        aguardando = medicoes.filter((m) => m.situacao === "Aguardando decisão");
      const resumo = { ocorrenciasAbertas: abertas.length, medicoesAguardando: aguardando.length };
      if (c.resumido) return { tipo: "Sucesso" as const, resumido: true as const, resumo };
      const p = await s.plano.consultarPlano(u, obra);
      return {
        tipo: "Sucesso" as const,
        resumido: false as const,
        resumo,
        ocorrencias: abertas.map((o) => ({
          id: o.id,
          codigo: o.codigo,
          descricao: o.descricao,
          situacao: o.situacao,
        })),
        medicoes: aguardando.map((m) => ({
          id: m.id,
          codigo: m.codigo,
          valorCentavos: m.valorCentavos,
          situacao: m.situacao,
        })),
        andamentos: await s.repo.andamentos(obra),
        residuos: (await s.repo.residuos(obra)).map(({ impressao: _i, chaveComando: _c, ...r }) => {
          void _i;
          void _c;
          return r;
        }),
        historicoResiduos: await s.repo.historicoResiduos(obra),
        historicoMedicoes: await s.repo.historicoMedicoes(obra),
        evidencias: (await s.repo.evidencias(obra)).map(
          ({ id, residuoId, tipo, mime, tamanho, hash }) => ({
            id,
            residuoId,
            tipo,
            mime,
            tamanho,
            hash,
          }),
        ),
        atividades: p.tipo === "PlanoDisponibilizado" ? p.plano.atividades : [],
        etapas: p.tipo === "PlanoDisponibilizado" ? p.plano.etapas : [],
        podeRegistrar:
          c.usuario.administrador ||
          c.papeis.some((p) => p === "Responsável técnico" || p === "Integrante da equipe"),
        encerrada: encerrada(c),
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
export type ArquivoOperacional = { bytes: Uint8Array; mime: string };
function validarArquivo(s: ServicosOperacionais, a: ArquivoOperacional, pdf = false) {
  const t = identificarEvidencia(a.bytes);
  return t &&
    t.mime === a.mime &&
    (!pdf || t.tipo === "Documento") &&
    a.bytes.length > 0 &&
    a.bytes.length <= s.arquivos.limite
    ? t
    : undefined;
}
export async function registrarResiduo(
  s: ServicosOperacionais,
  u: UsuarioAutenticado,
  obra: string,
  entrada: unknown,
  mtr?: ArquivoOperacional,
) {
  const v = esquemaResiduo.safeParse(entrada);
  if (!v.success) return { tipo: "CamposInvalidos" as const };
  const d = v.data;
  if ((d.transporteExterno && !mtr) || (mtr && !validarArquivo(s, mtr, true)))
    return { tipo: "MtrInvalido" as const };
  let objeto: string | undefined;
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizar(s, u, obra, "registrar");
      if (!c) return { tipo: "SemPermissao" as const };
      const hash = mtr ? s.arquivos.hash(mtr.bytes) : null,
        impressao = s.repo.imprimir({ obra, autor: u.id, ...d, hash }),
        antigo = await s.repo.residuoComando(d.chaveComando);
      if (antigo)
        return antigo.impressao === impressao
          ? { tipo: "Sucesso" as const, id: antigo.id }
          : { tipo: "ChaveReutilizada" as const };
      if (encerrada(c)) return { tipo: "ObraEncerrada" as const };
      const p = await s.plano.consultarPlano(u, obra);
      if (p.tipo !== "PlanoDisponibilizado") return { tipo: "SemPermissao" as const };
      const atividade = d.atividadeId
        ? p.plano.atividades.find((a) => a.id === d.atividadeId && !a.cancelada)
        : undefined;
      if (
        (d.atividadeId && !atividade) ||
        (d.etapaId && !p.plano.etapas.some((e) => e.id === d.etapaId))
      )
        return { tipo: "ReferenciaInvalida" as const };
      if (d.transportadorId && !(await s.transportadores.ativo(d.transportadorId)))
        return { tipo: "TransportadorInvalido" as const };
      const residuo = await s.repo.inserirResiduo(obra, u.id, d, impressao);
      if (mtr && hash) {
        const id = s.arquivos.id(),
          chave = `residuos/${id}`;
        objeto = chave;
        await s.arquivos.gravar(chave, mtr.bytes, mtr.mime);
        await s.repo.anexar({
          id,
          residuoId: residuo.id,
          tipo: "Documento",
          mime: mtr.mime,
          tamanho: mtr.bytes.length,
          hash,
          chave,
          repositorio: s.arquivos.bucket,
          autorId: u.id,
          chaveComando: d.chaveComando,
        });
      }
      await s.referencias.registrar({
        obra,
        etapaId: atividade?.etapaId ?? d.etapaId!,
        origem: "Externa",
        chave: `Residuo:${residuo.id}`,
      });
      return { tipo: "Sucesso" as const, id: residuo.id };
    });
  } catch {
    if (objeto)
      try {
        await s.arquivos.apagar(objeto);
      } catch {
        /* Objeto preservado para reconciliação. */
      }
    return { tipo: "FalhaAoGravar" as const };
  }
}
export async function mudarResiduo(
  s: ServicosOperacionais,
  u: UsuarioAutenticado,
  obra: string,
  id: string,
  entrada: unknown,
) {
  const v = esquemaSituacaoResiduo.safeParse(entrada);
  if (!v.success) return { tipo: "CamposInvalidos" as const };
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizar(s, u, obra, "registrar");
      if (!c) return { tipo: "SemPermissao" as const };
      const r = (await s.repo.residuos(obra)).find((r) => r.id === id);
      if (!r) return { tipo: "NaoEncontrado" as const };
      const d = v.data;
      if (r.versao === d.versao + 1 && r.situacao === d.situacao)
        return { tipo: "Sucesso" as const, id };
      if (encerrada(c)) return { tipo: "ObraEncerrada" as const };
      if (
        r.versao !== d.versao ||
        (r.situacao === "Aguardando coleta"
          ? d.situacao !== "Em transporte"
          : r.situacao !== "Em transporte" || d.situacao !== "Destinado")
      )
        return { tipo: "Conflito" as const };
      await s.repo.situacaoResiduo(r, u.id, d.situacao);
      return { tipo: "Sucesso" as const, id };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
export async function anexarResiduo(
  s: ServicosOperacionais,
  u: UsuarioAutenticado,
  obra: string,
  id: string,
  chaveComando: string,
  arquivo: ArquivoOperacional,
) {
  if (!z.uuid().safeParse(chaveComando).success || !validarArquivo(s, arquivo))
    return { tipo: "EvidenciaInvalida" as const };
  let objeto: string | undefined;
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizar(s, u, obra, "registrar");
      if (!c) return { tipo: "SemPermissao" as const };
      const r = (await s.repo.residuos(obra)).find((r) => r.id === id);
      if (!r) return { tipo: "NaoEncontrado" as const };
      const hash = s.arquivos.hash(arquivo.bytes),
        antigo = (await s.repo.evidencias(obra)).find((e) => e.chaveComando === chaveComando);
      if (antigo)
        return antigo.residuoId === id && antigo.autorId === u.id && antigo.hash === hash
          ? { tipo: "Sucesso" as const, id: antigo.id }
          : { tipo: "ChaveReutilizada" as const };
      if (encerrada(c) || r.situacao === "Destinado") return { tipo: "ObraEncerrada" as const };
      const evidenciaId = s.arquivos.id(),
        chave = `residuos/${evidenciaId}`,
        tipo = validarArquivo(s, arquivo)!;
      objeto = chave;
      await s.arquivos.gravar(chave, arquivo.bytes, arquivo.mime);
      await s.repo.anexar({
        id: evidenciaId,
        residuoId: id,
        tipo: tipo.tipo,
        mime: arquivo.mime,
        tamanho: arquivo.bytes.length,
        hash,
        chave,
        repositorio: s.arquivos.bucket,
        autorId: u.id,
        chaveComando,
      });
      return { tipo: "Sucesso" as const, id: evidenciaId };
    });
  } catch {
    if (objeto)
      try {
        await s.arquivos.apagar(objeto);
      } catch {
        /* Reconciliação. */
      }
    return { tipo: "FalhaAoGravar" as const };
  }
}
export async function obterEvidenciaResiduo(
  s: ServicosOperacionais,
  u: UsuarioAutenticado,
  obra: string,
  id: string,
) {
  const e = await s.repo.transacionar(async () => {
    const c = await autorizar(s, u, obra, "ler");
    if (!c || c.resumido) return undefined;
    return (await s.repo.evidencias(obra)).find((e) => e.id === id);
  });
  if (!e) return undefined;
  const bytes = await s.arquivos.ler(e.chave);
  if (bytes.length !== e.tamanho || s.arquivos.hash(bytes) !== e.hash)
    throw new Error("Evidência divergente");
  return { bytes, mime: e.mime };
}
