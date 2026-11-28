import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { unidades4 } from "../../compartilhado/decimal-exato.ts";
import { paraErrosDeCampo, type ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import {
  esquemaReservarMaterial,
  esquemaCancelarReserva,
  type ReservaMaterial,
} from "../entity/reserva-material.ts";
import { podeMovimentarNaObra, podeConsultarMateriaisNaObra } from "./movimentar-materiais.ts";
import type {
  ConsultaObrasPlanejamento,
  ConsultaPlanejamento,
  RegistroReferenciasEtapa,
  RepositorioReservasMaterial,
} from "./contratos-reservas.ts";
export type ServicosReservasMaterial = {
  repo: RepositorioReservasMaterial;
  obras: ConsultaObrasPlanejamento;
  plano: ConsultaPlanejamento;
  referencias: RegistroReferenciasEtapa;
};
export type ResultadoReservaMaterial =
  | { tipo: "Sucesso"; reserva: ReservaMaterial }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo }
  | {
      tipo:
        | "SemPermissao"
        | "ObraEncerrada"
        | "NaoEncontrada"
        | "Conflito"
        | "SaldoInsuficiente"
        | "FalhaAoGravar";
    }
  | { tipo: "RegraNegocio"; mensagem: string };
export async function reservarMaterial(
  s: ServicosReservasMaterial,
  u: UsuarioAutenticado,
  obra: string,
  entrada: unknown,
): Promise<ResultadoReservaMaterial> {
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (!c || !podeMovimentarNaObra(c)) return { tipo: "SemPermissao" };
      if (["Concluída", "Cancelada"].includes(c.situacao)) return { tipo: "ObraEncerrada" };
      const v = esquemaReservarMaterial.safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
      const d = v.data,
        impressao = s.repo.imprimir({ obra, autor: u.id, dados: d });
      await s.repo.expirar(obra);
      const anterior = await s.repo.comando(d.chaveComando);
      if (anterior)
        return anterior.obraCodigo === obra &&
          anterior.responsavelId === u.id &&
          anterior.impressao === impressao
          ? { tipo: "Sucesso", reserva: anterior }
          : { tipo: "Conflito" };
      if (d.validade < s.repo.hoje())
        return { tipo: "CamposInvalidos", erros: { validade: "Validade anterior ao dia atual" } };
      if (!(await s.repo.materialDeposito(obra, d.depositoId, d.materialId)))
        return {
          tipo: "RegraNegocio",
          mensagem: "Material ou depósito inativo, inexistente ou de outra obra",
        };
      const plano = await s.plano.consultarPlano(u, obra);
      if (plano.tipo !== "PlanoDisponibilizado") return { tipo: "SemPermissao" };
      const atividade = plano.plano.atividades.find((a) => a.id === d.atividadeId);
      if (!atividade || atividade.cancelada)
        return { tipo: "RegraNegocio", mensagem: "Atividade inexistente ou cancelada" };
      if (unidades4(d.quantidade) > unidades4(await s.repo.disponivel(d.depositoId, d.materialId)))
        return { tipo: "SaldoInsuficiente" };
      const r = await s.repo.inserir(obra, u.id, d, impressao);
      await s.referencias.registrar({
        obra,
        etapaId: atividade.etapaId,
        origem: "Externa",
        chave: `reserva-material:${r.id}`,
      });
      return { tipo: "Sucesso", reserva: r };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
export async function cancelarReservaMaterial(
  s: ServicosReservasMaterial,
  u: UsuarioAutenticado,
  obra: string,
  id: string,
  entrada: unknown,
): Promise<ResultadoReservaMaterial> {
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (!c || !podeMovimentarNaObra(c)) return { tipo: "SemPermissao" };
      if (["Concluída", "Cancelada"].includes(c.situacao)) return { tipo: "ObraEncerrada" };
      const v = esquemaCancelarReserva.safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
      await s.repo.expirar(obra);
      const r = await s.repo.buscar(obra, id);
      if (!r) return { tipo: "NaoEncontrada" };
      if (r.situacao === "Cancelada" && r.versao === v.data.versao + 1)
        return { tipo: "Sucesso", reserva: r };
      if (r.versao !== v.data.versao || !["Ativa", "Parcialmente atendida"].includes(r.situacao))
        return { tipo: "Conflito" };
      return { tipo: "Sucesso", reserva: await s.repo.cancelar(r, u.id) };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
export async function consultarReservasMaterial(
  s: ServicosReservasMaterial,
  u: UsuarioAutenticado,
  obra: string,
) {
  return s.repo.transacionar(async () => {
    const c = await s.obras.consultarContexto(obra, u, true);
    if (!c || !podeConsultarMateriaisNaObra(c)) return { tipo: "SemPermissao" as const };
    await s.repo.expirar(obra);
    return {
      tipo: "Sucesso" as const,
      reservas: await s.repo.listar(obra),
      historico: await s.repo.historico(obra),
      podeOperar: podeMovimentarNaObra(c) && !["Concluída", "Cancelada"].includes(c.situacao),
    };
  });
}
