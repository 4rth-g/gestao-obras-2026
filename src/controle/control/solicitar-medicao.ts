import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { esquemaSolicitacaoMedicao } from "../entity/medicao.ts";
import { identificarEvidencia } from "../entity/evidencia.ts";
import type { ServicosMedicao } from "./contratos-medicao.ts";

async function autorizar(
  s: ServicosMedicao,
  u: UsuarioAutenticado | undefined,
  obra: string,
  escrita: boolean,
) {
  if (!u?.id || !obra.trim() || obra.length > 20) return undefined;
  const c = await s.obras.consultarContexto(obra, u, true);
  if (!c?.usuario.ativo) return undefined;
  const podeSolicitar =
    c.usuario.administrador ||
    c.papeis.some((p) => p === "Responsável técnico" || p === "Integrante da equipe");
  return podeSolicitar || (!escrita && c.usuario.gestor && c.papeis.includes("Gestor da obra"))
    ? { ...c, podeSolicitar }
    : undefined;
}
const encerrada = (situacao: string) => situacao === "Concluída" || situacao === "Cancelada";

export async function consultarMedicoes(
  s: ServicosMedicao,
  u: UsuarioAutenticado | undefined,
  obra: string,
) {
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizar(s, u, obra, false);
      if (!c || !u) return { tipo: "AcessoNegado" as const };
      const p = await s.plano.consultarPlano(u, obra);
      if (p.tipo !== "PlanoDisponibilizado") return { tipo: "AcessoNegado" as const };
      return {
        tipo: "MedicoesConsultadas" as const,
        medicoes: (await s.repo.listar(obra)).map(({ impressao: _i, chaveComando: _c, ...m }) => {
          void _i;
          void _c;
          return m;
        }),
        evidencias: (await s.repo.evidencias(obra)).map(
          ({ id, medicaoId, tipo, mime, tamanho, hash }) => ({
            id,
            medicaoId,
            tipo,
            mime,
            tamanho,
            hash,
          }),
        ),
        atividades: p.plano.atividades,
        podeSolicitar: c.podeSolicitar,
        podeDecidir: c.usuario.administrador || c.papeis.includes("Responsável técnico"),
        encerrada: encerrada(c.situacao),
        pedidosConectados: !!s.pedidos,
        limiteArquivo: s.arquivos.limite,
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}

/** O arquivo é enviado antes da confirmação, sem criar medição pendente de decisão.
 * A preparação é durável e só pode ser consumida por seu autor, na mesma Obra. */
export async function prepararEvidenciaMedicao(
  s: ServicosMedicao,
  u: UsuarioAutenticado | undefined,
  obra: string,
  preparacaoId: string,
  chaveComando: string,
  buffer: Uint8Array,
  mime: string,
) {
  if (!z.uuid().safeParse(preparacaoId).success || !z.uuid().safeParse(chaveComando).success)
    return { tipo: "CamposInvalidos" as const };
  const tipo = identificarEvidencia(buffer);
  if (!tipo || tipo.mime !== mime || !buffer.length || buffer.length > s.arquivos.limite)
    return { tipo: "EvidenciaInvalida" as const };
  let objetoNovo: string | undefined;
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizar(s, u, obra, true);
      if (!c || !u) return { tipo: "AcessoNegado" as const };
      const hash = s.arquivos.hash(buffer);
      const anterior = await s.repo.arquivoComando(chaveComando);
      if (anterior)
        return anterior.preparacaoId === preparacaoId &&
          anterior.obra === obra &&
          anterior.autorId === u.id &&
          anterior.hash === hash
          ? { tipo: "EvidenciaPreparada" as const, id: anterior.id }
          : { tipo: "ChaveReutilizada" as const };
      if (encerrada(c.situacao)) return { tipo: "ObraEncerrada" as const };
      if (await s.repo.comando(preparacaoId)) return { tipo: "SolicitacaoConfirmada" as const };
      if ((await s.repo.preparados(obra, preparacaoId, u.id)).length >= 20)
        return { tipo: "LimiteEvidencias" as const };
      const id = s.arquivos.id(),
        chave = `medicoes/${id}`;
      objetoNovo = chave;
      await s.arquivos.gravar(chave, buffer, mime);
      await s.repo.preparar({
        id,
        preparacaoId,
        chaveComando,
        obra,
        autorId: u.id,
        repositorio: s.arquivos.bucket,
        chave,
        tipo: tipo.tipo,
        mime,
        tamanho: buffer.length,
        hash,
      });
      return { tipo: "EvidenciaPreparada" as const, id };
    });
  } catch {
    if (objetoNovo)
      try {
        await s.arquivos.apagar(objetoNovo);
      } catch {
        /* Reconciliação operacional de objetos órfãos. */
      }
    return { tipo: "FalhaAoAnexar" as const };
  }
}

export async function solicitarMedicao(
  s: ServicosMedicao,
  u: UsuarioAutenticado | undefined,
  obra: string,
  entrada: unknown,
) {
  const v = esquemaSolicitacaoMedicao.safeParse(entrada);
  if (!v.success)
    return {
      tipo: "CamposInvalidos" as const,
      campos: v.error.issues.map((i) => ({ campo: i.path.join("."), mensagem: i.message })),
    };
  const d = { ...v.data, evidencias: [...v.data.evidencias].sort() };
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizar(s, u, obra, true);
      if (!c || !u) return { tipo: "AcessoNegado" as const };
      const impressao = s.repo.imprimir(JSON.stringify({ obra, autor: u.id, ...d }));
      const anterior = await s.repo.comando(d.chaveComando);
      if (anterior)
        return anterior.impressao === impressao
          ? { tipo: "MedicaoSolicitada" as const, id: anterior.id, codigo: anterior.codigo }
          : { tipo: "ChaveReutilizada" as const };
      if (encerrada(c.situacao)) return { tipo: "ObraEncerrada" as const };
      const p = await s.plano.consultarPlano(u, obra);
      if (p.tipo !== "PlanoDisponibilizado") return { tipo: "AcessoNegado" as const };
      const a = p.plano.atividades.find((a) => a.id === d.atividadeId);
      if (!a) return { tipo: "AtividadeInvalida" as const };
      if (a.cancelada) return { tipo: "AtividadeCancelada" as const };
      if (a.progresso !== 100 || !a.terminoReal) return { tipo: "ServicoNaoConcluido" as const };
      if (d.pedidoId) {
        if (!s.pedidos) return { tipo: "ComprasIndisponivel" as const };
        const pedido = await s.pedidos.consultar(u, obra, d.pedidoId);
        if (
          !pedido ||
          pedido.id !== d.pedidoId ||
          pedido.obra !== obra ||
          pedido.situacao !== "Aprovado" ||
          !pedido.temServico
        )
          return { tipo: "PedidoInvalido" as const };
      }
      const preparados = await s.repo.preparados(obra, d.chaveComando, u.id);
      const arquivos = d.evidencias.map((id) => preparados.find((e) => e.id === id));
      if (arquivos.some((e) => !e)) return { tipo: "EvidenciasInvalidas" as const };
      // Verifica a presença e integridade antes de confirmar os metadados definitivos.
      for (const e of arquivos) {
        if (!e) throw new Error("Evidência ausente");
        const bytes = await s.arquivos.ler(e.chave);
        if (bytes.length !== e.tamanho || s.arquivos.hash(bytes) !== e.hash)
          return { tipo: "EvidenciasInvalidas" as const };
      }
      const m = await s.repo.inserir(obra, u.id, d, impressao);
      await s.repo.vincular(
        m,
        arquivos.filter((e) => e !== undefined),
      );
      await s.referencias.registrar({
        obra,
        etapaId: a.etapaId,
        origem: "Externa",
        chave: `Medicao:${m.id}`,
      });
      return { tipo: "MedicaoSolicitada" as const, id: m.id, codigo: m.codigo };
    });
  } catch {
    return { tipo: "FalhaAoSolicitar" as const };
  }
}

export async function obterEvidenciaMedicao(
  s: ServicosMedicao,
  u: UsuarioAutenticado | undefined,
  obra: string,
  id: string,
) {
  if (!z.uuid().safeParse(id).success) return undefined;
  const e = await s.repo.transacionar(async () => {
    if (!(await autorizar(s, u, obra, false))) return undefined;
    return (await s.repo.evidencias(obra)).find((e) => e.id === id);
  });
  if (!e) return undefined;
  const bytes = await s.arquivos.ler(e.chave);
  if (bytes.length !== e.tamanho || s.arquivos.hash(bytes) !== e.hash)
    throw new Error("Integridade divergente");
  return { bytes, mime: e.mime };
}
