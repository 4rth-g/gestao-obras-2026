import { paraErrosDeCampo, type ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import {
  esquemaConfirmarTransferencia,
  esquemaRegistrarEntrada,
  esquemaRegistrarTransferencia,
  normalizarQuantidade,
} from "../entity/esquema-movimentacao.ts";
import type {
  RepositorioMateriais,
  ResumoDeposito,
  TransferenciaPendente,
} from "./repositorio-materiais.ts";

export type ResultadoMovimentacao =
  | { tipo: "Registrada"; id: string }
  | { tipo: "Confirmada"; id: string }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo }
  | { tipo: "SemPermissao" }
  | { tipo: "ObraEncerrada"; situacao: string }
  | { tipo: "RegraNegocio"; mensagem: string }
  | { tipo: "FalhaAoGravar" };

export type ResultadoConsultaObra<T> = { tipo: "Autorizado"; dados: T } | { tipo: "SemPermissao" };

const SITUACOES_BLOQUEADAS = new Set(["Concluída", "Cancelada"]);
const PAPEIS_CONSULTA_OBRA = new Set([
  "Integrante da equipe",
  "Responsável técnico",
  "Responsável financeiro",
  "Cliente",
]);

/** RF-OBR-36: papel "Gestor da obra" só é válido com perfil global Gestor. */
export function podeMovimentarNaObra(contexto: {
  usuario: { ativo: boolean; gestor: boolean; administrador: boolean };
  papeis: readonly string[];
}): boolean {
  if (!contexto.usuario.ativo) return false;
  if (contexto.usuario.administrador) return true;
  if (contexto.papeis.includes("Gestor da obra") && contexto.usuario.gestor) return true;
  return contexto.papeis.includes("Integrante da equipe");
}

export function podeConsultarMateriaisNaObra(contexto: {
  usuario: { ativo: boolean; gestor: boolean; administrador: boolean };
  papeis: readonly string[];
}): boolean {
  if (!contexto.usuario.ativo) return false;
  if (contexto.usuario.administrador) return true;
  if (contexto.papeis.includes("Gestor da obra") && contexto.usuario.gestor) return true;
  return contexto.papeis.some((papel) => PAPEIS_CONSULTA_OBRA.has(papel));
}

export async function consultarDepositosDaObra(
  repo: RepositorioMateriais,
  obras: ConsultaObrasPlanejamento,
  usuario: UsuarioAutenticado,
  obraCodigo: string,
): Promise<ResultadoConsultaObra<readonly ResumoDeposito[]>> {
  const ctx = await obras.consultarContexto(obraCodigo, usuario, false);
  if (!ctx || !podeConsultarMateriaisNaObra(ctx)) return { tipo: "SemPermissao" };
  return { tipo: "Autorizado", dados: await repo.listarDepositosDaObra(obraCodigo) };
}

export async function consultarTransferenciasPendentesDaObra(
  repo: RepositorioMateriais,
  obras: ConsultaObrasPlanejamento,
  usuario: UsuarioAutenticado,
  obraCodigo: string,
): Promise<ResultadoConsultaObra<readonly TransferenciaPendente[]>> {
  const ctx = await obras.consultarContexto(obraCodigo, usuario, false);
  if (!ctx || !podeConsultarMateriaisNaObra(ctx)) return { tipo: "SemPermissao" };
  return { tipo: "Autorizado", dados: await repo.listarTransferenciasPendentes(obraCodigo) };
}

export async function registrarEntradaMaterial(
  repo: RepositorioMateriais,
  obras: ConsultaObrasPlanejamento,
  usuario: UsuarioAutenticado,
  entradaBruta: unknown,
): Promise<ResultadoMovimentacao> {
  const validacao = esquemaRegistrarEntrada.safeParse(entradaBruta);
  if (!validacao.success) {
    return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(validacao.error) };
  }
  const dados = {
    ...validacao.data,
    quantidade: normalizarQuantidade(validacao.data.quantidade),
  };

  try {
    return await repo.transacionar(async () => {
      const ctx = await obras.consultarContexto(dados.obraCodigo, usuario, true);
      if (!ctx || !podeMovimentarNaObra(ctx)) return { tipo: "SemPermissao" };
      if (SITUACOES_BLOQUEADAS.has(ctx.situacao)) {
        return { tipo: "ObraEncerrada", situacao: ctx.situacao };
      }

      const [deposito, material] = await Promise.all([
        repo.buscarDepositoPorId(dados.depositoId),
        repo.buscarMaterialPorId(dados.materialId),
      ]);

      if (!deposito || !deposito.ativo || deposito.obraCodigo !== dados.obraCodigo) {
        return { tipo: "RegraNegocio", mensagem: "Depósito inválido ou não pertence à obra." };
      }
      if (!material || material.situacao !== "Ativa") {
        return { tipo: "RegraNegocio", mensagem: "Material inativo ou não encontrado." };
      }

      const { id } = await repo.gravarEntrada(dados, usuario.id);
      return { tipo: "Registrada", id };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}

export async function registrarTransferenciaMaterial(
  repo: RepositorioMateriais,
  obras: ConsultaObrasPlanejamento,
  usuario: UsuarioAutenticado,
  entradaBruta: unknown,
): Promise<ResultadoMovimentacao> {
  const validacao = esquemaRegistrarTransferencia.safeParse(entradaBruta);
  if (!validacao.success) {
    return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(validacao.error) };
  }
  const dados = {
    ...validacao.data,
    quantidade: normalizarQuantidade(validacao.data.quantidade),
  };

  try {
    return await repo.transacionar(async () => {
      const ctx = await obras.consultarContexto(dados.obraCodigo, usuario, true);
      if (!ctx || !podeMovimentarNaObra(ctx)) return { tipo: "SemPermissao" };
      if (SITUACOES_BLOQUEADAS.has(ctx.situacao)) {
        return { tipo: "ObraEncerrada", situacao: ctx.situacao };
      }

      const [origem, destino, material] = await Promise.all([
        repo.buscarDepositoPorId(dados.depositoOrigemId),
        repo.buscarDepositoPorId(dados.depositoDestinoId),
        repo.buscarMaterialPorId(dados.materialId),
      ]);

      if (!origem || !origem.ativo || origem.obraCodigo !== dados.obraCodigo) {
        return { tipo: "RegraNegocio", mensagem: "Depósito de origem inválido para esta obra." };
      }
      if (!destino || !destino.ativo || destino.obraCodigo !== dados.obraCodigo) {
        return {
          tipo: "RegraNegocio",
          mensagem: "A transferência exige depósitos ativos da mesma obra.",
        };
      }
      if (!material || material.situacao !== "Ativa") {
        return { tipo: "RegraNegocio", mensagem: "Material inativo ou não encontrado." };
      }

      const saldoDisponivel = await repo.consultarSaldoDisponivel(
        dados.depositoOrigemId,
        dados.materialId,
      );
      if (dados.quantidade > saldoDisponivel) {
        return {
          tipo: "RegraNegocio",
          mensagem: `Saldo disponível insuficiente no depósito de origem (${saldoDisponivel}).`,
        };
      }

      const { id } = await repo.gravarTransferenciaEnvio(dados, usuario.id);
      return { tipo: "Registrada", id };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}

export async function confirmarRecebimentoTransferencia(
  repo: RepositorioMateriais,
  obras: ConsultaObrasPlanejamento,
  usuario: UsuarioAutenticado,
  obraCodigo: string,
  entradaBruta: unknown,
): Promise<ResultadoMovimentacao> {
  const validacao = esquemaConfirmarTransferencia.safeParse(entradaBruta);
  if (!validacao.success) {
    return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(validacao.error) };
  }

  try {
    return await repo.transacionar(async () => {
      const ctx = await obras.consultarContexto(obraCodigo, usuario, true);
      if (!ctx || !podeMovimentarNaObra(ctx)) return { tipo: "SemPermissao" };
      if (SITUACOES_BLOQUEADAS.has(ctx.situacao)) {
        return { tipo: "ObraEncerrada", situacao: ctx.situacao };
      }

      const res = await repo.confirmarRecebimentoTransferencia(
        obraCodigo,
        validacao.data,
        usuario.id,
      );
      if ("erro" in res) {
        const mensagens = {
          JaConfirmada: "Esta transferência já teve o recebimento confirmado.",
          OutraObra: "A transferência não pertence à obra informada.",
          NaoEncontrada: "Transferência não encontrada.",
        } as const;
        return { tipo: "RegraNegocio", mensagem: mensagens[res.erro] };
      }
      return { tipo: "Confirmada", id: validacao.data.movimentacaoId };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
