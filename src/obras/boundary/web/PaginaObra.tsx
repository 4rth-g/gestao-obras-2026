import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import type { ResultadoObra } from "../../control/obra-aplicacao.ts";
import type { SituacaoObra } from "../../entity/situacao-obra.ts";
import { buscarObra, enviarSituacao } from "./cliente-obras.ts";

/** Mensagem de cada resultado do UC-OBR-05 (textos da ERS quando ela os define). */
function mensagem(resultado: ResultadoObra): string {
  switch (resultado.tipo) {
    case "Transicionada":
      return `Situação alterada para ${resultado.nova}`;
    case "SemResponsavelTecnico":
      return "Associe o responsável técnico antes de iniciar a obra"; // A1
    case "JustificativaCurta":
      return "A justificativa deve ter no mínimo 10 caracteres"; // A2
    case "TransicaoNaoPermitida":
      return "Essa transição não é permitida a partir da situação atual";
    case "Conflito":
      return "A obra foi alterada por outro usuário; a situação atual está abaixo"; // E1
    case "SemPermissao":
      return "Você não tem permissão para alterar a situação desta obra";
    case "ObraNaoEncontrada":
      return "Obra não encontrada";
    case "FalhaAoGravar":
      return "Não foi possível gravar. Tente novamente.";
  }
}

/** Página da obra: situação, datas reais e alteração de situação (UC-OBR-05, T-OBR-4). */
export function PaginaObra() {
  const { codigo = "" } = useParams();
  const consulta = useQuery({ queryKey: ["obra", codigo], queryFn: () => buscarObra(codigo) });
  const clienteQuery = useQueryClient();
  const alteracao = useMutation({
    mutationFn: (dados: { destino: SituacaoObra; justificativa: string; versao: number }) =>
      enviarSituacao(codigo, dados),
    onSettled: () => clienteQuery.invalidateQueries({ queryKey: ["obra", codigo] }),
  });
  const [destino, setDestino] = useState<SituacaoObra | "">("");
  const [justificativa, setJustificativa] = useState("");

  if (consulta.isPending) return <p>Carregando…</p>;
  if (consulta.isError) return <p role="alert">Obra não encontrada ou sem acesso.</p>;
  const obra = consulta.data;

  return (
    <section>
      <h1>Obra {obra.codigo}</h1>
      <dl>
        <dt>Situação</dt>
        <dd>{obra.situacao}</dd>
        <dt>Início real</dt>
        <dd>{obra.inicioReal ?? "—"}</dd>
        <dt>Término real</dt>
        <dd>{obra.terminoReal ?? "—"}</dd>
      </dl>

      {obra.transicoes.length > 0 && (
        <form
          onSubmit={(evento) => {
            evento.preventDefault();
            if (destino) alteracao.mutate({ destino, justificativa, versao: obra.versao });
          }}
        >
          <h2>Alterar situação</h2>
          <label>
            Nova situação{" "}
            <select
              value={destino}
              onChange={(evento) => setDestino(evento.target.value as SituacaoObra)}
            >
              <option value="">Escolha…</option>
              {obra.transicoes.map((situacao) => (
                <option key={situacao}>{situacao}</option>
              ))}
            </select>
          </label>
          <label>
            Justificativa{" "}
            <textarea
              value={justificativa}
              onChange={(evento) => setJustificativa(evento.target.value)}
            />
          </label>
          <button type="submit" disabled={!destino || alteracao.isPending}>
            Confirmar
          </button>
        </form>
      )}

      {alteracao.data && <p role="status">{mensagem(alteracao.data)}</p>}
    </section>
  );
}
