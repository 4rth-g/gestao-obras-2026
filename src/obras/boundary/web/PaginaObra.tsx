import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import type { ConsultaPanorama, ResultadoObra } from "../../control/obra-aplicacao.ts";
import type { SituacaoObra } from "../../entity/situacao-obra.ts";
import { buscarHistorico, buscarPanorama, enviarSituacao } from "./cliente-obras.ts";
import { useNomeUsuario } from "./nome-usuario.ts";

/** "2026-02-05" → "05/02/2026"; vazio → "—". */
const formatarData = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");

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
      return "A obra foi alterada por outro usuário; a situação atual está acima"; // E1
    case "SemPermissao":
      return "Você não tem permissão para alterar a situação desta obra";
    case "ObraNaoEncontrada":
      return "Obra não encontrada";
    case "FalhaAoGravar":
      return "Não foi possível gravar. Tente novamente.";
  }
}

/** T-OBR-3 Panorama da obra (UC-OBR-03, RF-OBR-38), com acesso a T-OBR-4 e T-OBR-6. */
export function PaginaObra() {
  const { codigo = "" } = useParams();
  const nomeUsuario = useNomeUsuario();
  const consulta = useQuery({
    queryKey: ["obra", codigo],
    queryFn: () => buscarPanorama(codigo),
  });
  const [telaAberta, setTelaAberta] = useState<"situacao" | "historico" | null>(null);

  if (consulta.isPending) return <p>Carregando…</p>;
  if (consulta.isError) return <p role="alert">Obra não encontrada ou sem acesso.</p>;
  const obra = consulta.data;

  return (
    <section>
      <h1>
        {obra.codigo} · {obra.nome}
      </h1>
      <p>
        {obra.tipo} · {obra.cidade}/{obra.uf} · Gestor responsável: {nomeUsuario(obra.gestorId)} ·
        Situação: <strong>{obra.situacao}</strong>
      </p>
      <p>
        {obra.transicoes.length > 0 && (
          <button type="button" onClick={() => setTelaAberta("situacao")}>
            Alterar situação
          </button>
        )}{" "}
        {obra.podeConsultarHistorico && (
          <button type="button" onClick={() => setTelaAberta("historico")}>
            Histórico
          </button>
        )}
      </p>

      <dl>
        <dt>Início previsto · real</dt>
        <dd>
          {formatarData(obra.inicioPrevisto)} · {formatarData(obra.inicioReal)}
        </dd>
        <dt>Término previsto · real</dt>
        <dd>
          {formatarData(obra.terminoPrevisto)} · {formatarData(obra.terminoReal)}
        </dd>
        <dt>Responsável técnico</dt>
        <dd>{obra.tecnicoId ?? "—"}</dd>
      </dl>

      <h2>Indicadores</h2>
      <ul>
        {obra.indicadores.map((indicador) => (
          <li key={indicador.categoria}>
            {indicador.categoria}: — <small>Informação indisponível no momento</small>
          </li>
        ))}
      </ul>

      {telaAberta === "situacao" && <AlteracaoSituacao obra={obra} />}
      {telaAberta === "historico" && <HistoricoObra codigo={obra.codigo} />}
    </section>
  );
}

/** T-OBR-4 Alteração de situação (UC-OBR-05): só as transições a partir da situação atual. */
function AlteracaoSituacao({ obra }: { obra: ConsultaPanorama }) {
  const clienteQuery = useQueryClient();
  const [destino, setDestino] = useState<SituacaoObra | "">("");
  const [justificativa, setJustificativa] = useState("");
  const alteracao = useMutation({
    mutationFn: () =>
      enviarSituacao(obra.codigo, {
        destino: destino as SituacaoObra,
        justificativa,
        versao: obra.versao,
      }),
    onSettled: () => clienteQuery.invalidateQueries({ queryKey: ["obra", obra.codigo] }),
  });

  return (
    <form
      onSubmit={(evento) => {
        evento.preventDefault();
        alteracao.mutate();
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
      {alteracao.data && <p role="status">{mensagem(alteracao.data)}</p>}
    </form>
  );
}

/** T-OBR-6 Histórico da obra, do mais recente para o mais antigo (RF-OBR-42). */
function HistoricoObra({ codigo }: { codigo: string }) {
  const nomeUsuario = useNomeUsuario();
  const consulta = useQuery({
    queryKey: ["historico", codigo],
    queryFn: () => buscarHistorico(codigo),
  });
  if (consulta.isPending) return <p>Carregando histórico…</p>;
  if (consulta.isError) return <p role="alert">Não foi possível carregar o histórico.</p>;

  return (
    <table aria-label="Histórico da obra">
      <thead>
        <tr>
          <th scope="col">Data e hora</th>
          <th scope="col">Autor</th>
          <th scope="col">Operação</th>
          <th scope="col">Atributos</th>
        </tr>
      </thead>
      <tbody>
        {consulta.data.map((registro) => (
          <tr key={`${registro.instante}-${registro.operacao}`}>
            <td>{new Date(registro.instante).toLocaleString("pt-BR")}</td>
            <td>{nomeUsuario(registro.autorId)}</td>
            <td>{registro.operacao}</td>
            <td>
              {Object.entries(registro.atributos ?? {})
                .filter(([, valor]) => valor !== null)
                .map(([atributo, valor]) => `${atributo}: ${valor}`)
                .join("; ")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
