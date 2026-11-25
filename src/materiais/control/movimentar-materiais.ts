import { paraErrosDeCampo, type ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import {
  calcularSaldoReserva,
  esquemaConfirmarTransferencia,
  esquemaRegistrarEntrada,
  esquemaRegistrarSaida,
  esquemaRegistrarTransferencia,
} from "../entity/esquema-movimentacao.ts";
import type { ConsultaPlanejamento } from "./fonte-planejamento.ts";
import type { PublicadorSaidaOrcamento } from "./integracao-orcamento.ts";
import type { RepositorioMateriais } from "./repositorio-materiais.ts";

export type ResultadoMovimentacao =
  | { tipo: "Registrada"; id: string }
  | { tipo: "Confirmada"; id: string }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo }
  | { tipo: "SemPermissao" }
  | { tipo: "ObraEncerrada"; situacao: string }
  | { tipo: "RegraNegocio"; mensagem: string }
  | { tipo: "FalhaAoGravar" };

const SITUACOES_BLOQUEADAS = new Set(["Concluída", "Cancelada"]);

function podeMovimentarNaObra(contexto: {
  usuario: { ativo: boolean; administrador: boolean };
  papeis: readonly string[];
}): boolean {
  if (!contexto.usuario.ativo) return false;
  if (contexto.usuario.administrador) return true;
  return (
    contexto.papeis.includes("Gestor da obra") ||
    contexto.papeis.includes("Integrante da equipe")
  );
}

function atividadeExisteNoPlano(plano: unknown, atividadeId: string): boolean {
  if (!plano || typeof plano !== "object") return false;
  const obj = plano as Record<string, unknown>;
  if (Array.isArray(obj.atividades)) {
    const achou = obj.atividades.some(
      (a) =>
        typeof a === "object" &&
        a !== null &&
        (a as Record<string, unknown>).id === atividadeId,
    );
    if (achou) return true;
  }
  if (Array.isArray(obj.etapas)) {
    for (const etapa of obj.etapas) {
      if (etapa && typeof etapa === "object") {
        const ativs = (etapa as Record<string, unknown>).atividades;
        if (
          Array.isArray(ativs) &&
          ativs.some(
            (a) =>
              typeof a === "object" &&
              a !== null &&
              (a as Record<string, unknown>).id === atividadeId,
          )
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function dataHojeISO(): string {
  return new Date().toISOString().slice(0, 10);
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
  const dados = validacao.data;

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

export async function registrarSaidaMaterial(
  repo: RepositorioMateriais,
  obras: ConsultaObrasPlanejamento,
  planejamento: ConsultaPlanejamento,
  orcamento: PublicadorSaidaOrcamento,
  usuario: UsuarioAutenticado,
  entradaBruta: unknown,
): Promise<ResultadoMovimentacao> {
  const validacao = esquemaRegistrarSaida.safeParse(entradaBruta);
  if (!validacao.success) {
    return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(validacao.error) };
  }
  const dados = validacao.data;
  const reservaId =
    dados.reservaId && dados.reservaId.length > 0 ? dados.reservaId : undefined;

  try {
    return await repo.transacionar(async () => {
      const ctx = await obras.consultarContexto(dados.obraCodigo, usuario, true);
      if (!ctx || !podeMovimentarNaObra(ctx)) return { tipo: "SemPermissao" };
      if (SITUACOES_BLOQUEADAS.has(ctx.situacao)) {
        return { tipo: "ObraEncerrada", situacao: ctx.situacao };
      }

      const [deposito, material, resPlano] = await Promise.all([
        repo.buscarDepositoPorId(dados.depositoId),
        repo.buscarMaterialPorId(dados.materialId),
        planejamento.consultarPlano(usuario, dados.obraCodigo),
      ]);

      if (!deposito || !deposito.ativo || deposito.obraCodigo !== dados.obraCodigo) {
        return { tipo: "RegraNegocio", mensagem: "Depósito inválido ou não pertence à obra." };
      }
      if (!material || material.situacao !== "Ativa") {
        return { tipo: "RegraNegocio", mensagem: "Material inativo ou não encontrado." };
      }
      if (
        resPlano.tipo !== "PlanoDisponibilizado" ||
        !atividadeExisteNoPlano(resPlano.plano, dados.atividadeId)
      ) {
        return {
          tipo: "RegraNegocio",
          mensagem: "A atividade informada não existe no plano desta obra.",
        };
      }

      if (reservaId) {
        const reserva = await repo.buscarReservaPorId(reservaId);
        if (
          !reserva ||
          reserva.obraCodigo !== dados.obraCodigo ||
          reserva.depositoId !== dados.depositoId ||
          reserva.materialId !== dados.materialId ||
          reserva.atividadeId !== dados.atividadeId
        ) {
          return {
            tipo: "RegraNegocio",
            mensagem: "Reserva incompatível com o depósito, material ou atividade selecionados.",
          };
        }
        if (reserva.situacao !== "Ativa" && reserva.situacao !== "Parcialmente atendida") {
          return {
            tipo: "RegraNegocio",
            mensagem: `Reserva em situação "${reserva.situacao}" não pode ser atendida.`,
          };
        }
        if (reserva.validade < dataHojeISO()) {
          return { tipo: "RegraNegocio", mensagem: "A reserva selecionada está expirada." };
        }
        const saldoReserva = calcularSaldoReserva(
          reserva.quantidadeReservada,
          reserva.quantidadeAtendida,
        );
        if (dados.quantidade > saldoReserva) {
          return {
            tipo: "RegraNegocio",
            mensagem: `Quantidade superior ao saldo restante da reserva (${saldoReserva}).`,
          };
        }
      } else {
        const saldoDisponivel = await repo.consultarSaldoDisponivel(
          dados.depositoId,
          dados.materialId,
        );
        if (dados.quantidade > saldoDisponivel) {
          return {
            tipo: "RegraNegocio",
            mensagem: `Saldo disponível insuficiente no depósito (${saldoDisponivel}).`,
          };
        }
      }

      const { id, registradaEm } = await repo.gravarSaida(
        {
          obraCodigo: dados.obraCodigo,
          depositoId: dados.depositoId,
          materialId: dados.materialId,
          atividadeId: dados.atividadeId,
          reservaId,
          quantidade: dados.quantidade,
          observacao: dados.observacao,
        },
        usuario.id,
      );

      await orcamento.publicarSaida({
        movimentacaoId: id,
        obraCodigo: dados.obraCodigo,
        materialId: dados.materialId,
        quantidade: dados.quantidade,
        atividadeId: dados.atividadeId,
        registradaEm,
      });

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
  const dados = validacao.data;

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

      const res = await repo.confirmarRecebimentoTransferencia(validacao.data, usuario.id);
      if ("erro" in res) {
        return {
          tipo: "RegraNegocio",
          mensagem:
            res.erro === "JaConfirmada"
              ? "Esta transferência já teve o recebimento confirmado."
              : "Transferência não encontrada.",
        };
      }
      return { tipo: "Confirmada", id: validacao.data.movimentacaoId };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}