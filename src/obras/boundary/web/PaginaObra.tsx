import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import type { ConsultaPanorama, ResultadoObra } from "../../control/obra-aplicacao.ts";
import type { SituacaoObra } from "../../entity/situacao-obra.ts";
import { buscarHistorico, buscarPanorama, enviarSituacao } from "./cliente-obras.ts";
import { formatarCep, formatarDocumento } from "../../entity/documento.ts";
import { useNomeUsuario } from "./nome-usuario.ts";
import { AlteracaoDadosGerais } from "./AlteracaoDadosGerais.tsx";
import { ResponsavelTecnico } from "./ResponsavelTecnico.tsx";
import { VinculosObra } from "./VinculosObra.tsx";
import "./obras.css";

/** Rótulos dos atributos do histórico, na ordem da tabela de operações da ERS. */
const ROTULOS_ATRIBUTOS: Record<string, string> = {
  anterior: "Situação anterior",
  nova: "Situação nova",
  justificativa: "Justificativa",
  usuario: "Usuário",
  papel: "Papel",
  gestorAnterior: "Gestor responsável anterior",
  gestorNovo: "Gestor responsável novo",
  campo: "Campo",
  valorAnterior: "Valor anterior",
  valorNovo: "Valor novo",
};

const ordemAtributo = (atributo: string) => {
  const posicao = Object.keys(ROTULOS_ATRIBUTOS).indexOf(atributo);
  return posicao === -1 ? Number.MAX_SAFE_INTEGER : posicao;
};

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

/** T-OBR-3 Panorama da obra (UC-OBR-03, RF-OBR-38), com acesso a T-OBR-4 e T-OBR-6. TelaObra das figuras 13 e 20. */
export function PaginaObra() {
  const { codigo = "" } = useParams();
  const nomeUsuario = useNomeUsuario();
  const consulta = useQuery({
    queryKey: [codigo, "panorama"],
    queryFn: () => buscarPanorama(codigo),
  });
  const [telaAberta, setTelaAberta] = useState<
    "dados" | "situacao" | "historico" | "vinculos" | "tecnico" | null
  >(null);
  const [aviso, setAviso] = useState<string | null>(null);

  if (consulta.isPending) return <p>Carregando…</p>;
  if (consulta.isError) return <p role="alert">Obra não encontrada ou sem acesso.</p>;
  const obra = consulta.data;

  return (
    <section className="obr-pagina">
      <h1>
        {obra.codigo} · {obra.nome}
      </h1>
      <p>
        {obra.tipo} · {obra.cidade}/{obra.uf} · Gestor responsável:{" "}
        {obra.gestorNome ?? nomeUsuario(obra.gestorId)} · Situação: <strong>{obra.situacao}</strong>
      </p>
      {obra.endereco && (
        <p>
          {obra.endereco.logradouro}, {obra.endereco.numero}
          {obra.endereco.complemento && ` – ${obra.endereco.complemento}`} – {obra.endereco.bairro}{" "}
          – {obra.cidade}/{obra.uf} – CEP {formatarCep(obra.endereco.cep)}
        </p>
      )}
      <div className="obr-acoes">
        {obra.transicoes.length > 0 && (
          <button type="button" onClick={() => setTelaAberta("situacao")}>
            Alterar situação
          </button>
        )}
        {obra.podeAlterarDados && obra.transicoes.length > 0 && (
          <button type="button" onClick={() => setTelaAberta("dados")}>
            Alterar dados gerais
          </button>
        )}
        {obra.podeAlterarDados && obra.transicoes.length > 0 && (
          <button type="button" onClick={() => setTelaAberta("tecnico")}>
            Responsável técnico
          </button>
        )}
        {obra.podeManterVinculos && (
          <button type="button" onClick={() => setTelaAberta("vinculos")}>
            Vínculos
          </button>
        )}
        {obra.podeConsultarHistorico && (
          <button type="button" onClick={() => setTelaAberta("historico")}>
            Histórico
          </button>
        )}
      </div>
      {aviso && <p role="status">{aviso}</p>}

      <dl className="obr-cartoes">
        <div>
          <dt>Início previsto · real</dt>
          <dd>
            {formatarData(obra.inicioPrevisto)} · {formatarData(obra.inicioReal)}
          </dd>
        </div>
        <div>
          <dt>Término previsto · real</dt>
          <dd>
            {formatarData(obra.terminoPrevisto)} · {formatarData(obra.terminoReal)}
          </dd>
        </div>
        <div>
          <dt>Proprietário</dt>
          <dd>
            {obra.proprietario?.nome ?? "—"}
            {obra.proprietario?.documento && (
              <small>{formatarDocumento(obra.proprietario.documento)}</small>
            )}
          </dd>
        </div>
        <div>
          <dt>Responsável técnico</dt>
          <dd>{obra.tecnicoNome ?? "—"}</dd>
        </div>
      </dl>

      <h2>Indicadores</h2>
      <ul className="obr-cartoes">
        {obra.indicadores.map((indicador) => (
          <li key={indicador.categoria}>
            <strong>{indicador.categoria}</strong>—<small>Informação indisponível no momento</small>
          </li>
        ))}
      </ul>

      {telaAberta === "situacao" && (
        <AlteracaoSituacao
          obra={obra}
          aoConcluir={(texto) => {
            setAviso(texto);
            setTelaAberta(null);
          }}
        />
      )}
      {telaAberta === "historico" && <HistoricoObra codigo={obra.codigo} />}
      {telaAberta === "vinculos" && <VinculosObra obra={obra} />}
      {telaAberta === "tecnico" && <ResponsavelTecnico obra={obra} />}
      {telaAberta === "dados" && (
        <AlteracaoDadosGerais
          obra={obra}
          aoConcluir={(texto) => {
            setAviso(texto);
            setTelaAberta(null);
          }}
        />
      )}
    </section>
  );
}

/**
 * T-OBR-4 Alteração de situação (UC-OBR-05): só as transições a partir da situação atual.
 * A obra lida ao abrir o formulário fica fixa até salvar ou recarregar: a versão enviada é a
 * do estado que o usuário viu (RF-OBR-20), mesmo que o panorama se atualize ao fundo.
 */
function AlteracaoSituacao({
  obra,
  aoConcluir,
}: {
  obra: ConsultaPanorama;
  aoConcluir: (mensagem: string) => void;
}) {
  const clienteQuery = useQueryClient();
  const [obraLida, setObraLida] = useState(obra);
  const alteradaPorOutro = obra.versao !== obraLida.versao;
  const [destino, setDestino] = useState<SituacaoObra | "">("");
  const [justificativa, setJustificativa] = useState("");
  const alteracao = useMutation({
    mutationFn: () =>
      enviarSituacao(obra.codigo, {
        destino: destino as SituacaoObra,
        justificativa,
        versao: obraLida.versao,
      }),
    onSuccess: (resultado) => {
      if (resultado.tipo === "Transicionada") aoConcluir(mensagem(resultado));
    },
    onSettled: () => clienteQuery.invalidateQueries({ queryKey: [obra.codigo] }),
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
          {obraLida.transicoes.map((situacao) => (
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
      {alteracao.data && alteracao.data.tipo !== "Transicionada" && (
        <p role="alert">{mensagem(alteracao.data)}</p>
      )}
      {alteracao.isError && <p role="alert">Não foi possível gravar. Tente novamente.</p>}
      {alteradaPorOutro && (
        <p role="alert">
          A obra foi alterada por outro usuário (situação atual: {obra.situacao}).{" "}
          <button
            type="button"
            onClick={() => {
              setObraLida(obra); // revalidação explícita: adota o estado novo
              setDestino("");
            }}
          >
            Recarregar a alteração
          </button>
        </p>
      )}
    </form>
  );
}

/** T-OBR-6 Histórico da obra, do mais recente para o mais antigo (RF-OBR-42). */
function HistoricoObra({ codigo }: { codigo: string }) {
  const nomeUsuario = useNomeUsuario();
  const consulta = useQuery({
    queryKey: [codigo, "historico"],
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
        {consulta.data.registros.map((registro) => (
          <tr key={registro.id}>
            <td>{new Date(registro.instante).toLocaleString("pt-BR")}</td>
            <td>{consulta.data.nomes[registro.autorId] ?? nomeUsuario(registro.autorId)}</td>
            <td>{registro.operacao}</td>
            <td>
              {Object.entries(registro.atributos ?? {})
                .filter(([, valor]) => valor !== null)
                .sort(([a], [b]) => ordemAtributo(a) - ordemAtributo(b))
                .map(
                  ([atributo, valor]) =>
                    `${ROTULOS_ATRIBUTOS[atributo] ?? atributo}: ${consulta.data.nomes[valor ?? ""] ?? valor}`,
                )
                .join(" · ")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
