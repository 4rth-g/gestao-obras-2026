import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ConsultaPanorama, ResultadoVinculos } from "../../control/obra-aplicacao.ts";
import { PAPEIS_OBRA, type PapelObra } from "../../entity/papel-obra.ts";
import { candidatosAGestor, eVinculoDoGestorResponsavel } from "../../entity/vinculo-obra.ts";
import {
  buscarUsuarios,
  buscarVinculos,
  caminhosVinculos,
  enviarVinculos,
} from "./cliente-obras.ts";
import { useVersaoLida } from "./versao-lida.ts";

/** Mensagem de cada resultado do UC-OBR-06. */
function mensagem(resultado: ResultadoVinculos): string {
  switch (resultado.tipo) {
    case "VinculosAlterados":
      return "Vínculos atualizados";
    case "UsuarioInativo":
      return "Só é possível vincular usuário com conta ativa";
    case "VinculoRepetido":
      return "O usuário já tem vínculo ativo com esse papel"; // A3
    case "GestorSemPerfil":
      return "O papel Gestor da obra exige perfil Gestor ou Administrador"; // A4
    case "RevogacaoDoGestorResponsavel":
      return "Designe outro gestor responsável antes de revogar este vínculo"; // A1
    case "GestorInvalido":
      return "Escolha um usuário com vínculo ativo de Gestor da obra"; // A2
    case "ObraEncerrada":
      return "Obra encerrada: os vínculos não podem ser alterados";
    case "Conflito":
      return "A obra foi alterada por outro usuário; os vínculos foram recarregados";
    case "SemPermissao":
      return "Você não tem permissão para manter os vínculos desta obra";
    case "ObraNaoEncontrada":
    case "UsuarioNaoEncontrado":
      return "Obra ou usuário não encontrado";
    case "FalhaAoGravar":
      return "Não foi possível gravar. Tente novamente.";
  }
}

/** T-OBR-5 Vínculos da obra (UC-OBR-06): vincular, revogar e designar o gestor responsável. */
export function VinculosObra({ obra }: { obra: ConsultaPanorama }) {
  const clienteQuery = useQueryClient();
  const consulta = useQuery({
    queryKey: [obra.codigo, "vinculos"],
    queryFn: () => buscarVinculos(obra.codigo),
  });
  const [texto, setTexto] = useState("");
  const [usuarioId, setUsuarioId] = useState("");
  const [papel, setPapel] = useState<PapelObra | "">("");
  const [novoGestorId, setNovoGestorId] = useState("");
  const versao = useVersaoLida(consulta.data?.versao);
  const busca = useMutation({ mutationFn: () => buscarUsuarios(obra.codigo, texto) });
  const operacao = useMutation({
    mutationFn: (pedido: { caminho: string; metodo: "POST" | "PUT"; corpo: object }) =>
      enviarVinculos(pedido.caminho, pedido.metodo, { ...pedido.corpo, versao: versao.versaoLida }),
    onSuccess: (resultado) => {
      if (resultado.tipo === "VinculosAlterados") versao.avancar();
    },
    onSettled: () => clienteQuery.invalidateQueries({ queryKey: [obra.codigo] }),
  });

  if (consulta.isPending) return <p>Carregando vínculos…</p>;
  if (consulta.isError) return <p role="alert">Não foi possível carregar os vínculos.</p>;
  const { vinculos, gestorId } = consulta.data;
  const candidatos = candidatosAGestor(vinculos, gestorId);

  return (
    <section aria-labelledby="titulo-vinculos">
      <h2 id="titulo-vinculos">Vínculos</h2>
      {operacao.data && (
        <p role={operacao.data.tipo === "VinculosAlterados" ? "status" : "alert"}>
          {mensagem(operacao.data)}
        </p>
      )}
      {operacao.isError && <p role="alert">Não foi possível gravar. Tente novamente.</p>}
      {versao.alteradaPorOutro && (
        <p role="alert">
          A obra foi alterada por outro usuário.{" "}
          <button type="button" onClick={versao.recarregar}>
            Recarregar
          </button>
        </p>
      )}

      <table aria-label="Vínculos ativos">
        <thead>
          <tr>
            <th scope="col">Usuário</th>
            <th scope="col">Papel</th>
            <th scope="col">Ação</th>
          </tr>
        </thead>
        <tbody>
          {vinculos.map((vinculo) => (
            <tr key={vinculo.id}>
              <td>
                {vinculo.nome}
                {eVinculoDoGestorResponsavel(vinculo, gestorId) && " (gestor responsável)"}
                {!vinculo.ativo && " — conta inativa"}
              </td>
              <td>{vinculo.papel}</td>
              <td>
                <button
                  type="button"
                  disabled={operacao.isPending}
                  onClick={() =>
                    operacao.mutate({
                      caminho: caminhosVinculos.revogar(obra.codigo, vinculo.id),
                      metodo: "POST",
                      corpo: {},
                    })
                  }
                >
                  Revogar
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <form
        onSubmit={(evento) => {
          evento.preventDefault();
          operacao.mutate({
            caminho: caminhosVinculos.vincular(obra.codigo),
            metodo: "POST",
            corpo: { usuarioId, papel },
          });
        }}
      >
        <h3>Vincular usuário</h3>
        <label>
          Buscar usuário (nome, login ou e-mail)
          <input value={texto} onChange={(evento) => setTexto(evento.target.value)} />
        </label>
        <button type="button" onClick={() => busca.mutate()} disabled={!texto.trim()}>
          Buscar
        </button>
        {busca.data && (
          <label>
            Usuário
            <select value={usuarioId} onChange={(evento) => setUsuarioId(evento.target.value)}>
              <option value="">Escolha…</option>
              {busca.data.map((encontrado) => (
                <option key={encontrado.id} value={encontrado.id} disabled={!encontrado.ativo}>
                  {encontrado.nome}
                  {!encontrado.ativo && " (conta inativa)"}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Papel
          <select value={papel} onChange={(evento) => setPapel(evento.target.value as PapelObra)}>
            <option value="">Escolha…</option>
            {PAPEIS_OBRA.map((opcao) => (
              <option key={opcao}>{opcao}</option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={!usuarioId || !papel || operacao.isPending}>
          Vincular
        </button>
      </form>

      <form
        onSubmit={(evento) => {
          evento.preventDefault();
          operacao.mutate({
            caminho: caminhosVinculos.designarGestor(obra.codigo),
            metodo: "PUT",
            corpo: { usuarioId: novoGestorId },
          });
        }}
      >
        <h3>Designar gestor responsável</h3>
        {candidatos.length === 0 ? (
          <p>Vincule outro usuário com o papel Gestor da obra antes de designar.</p>
        ) : (
          <>
            <label>
              Novo gestor responsável
              <select
                value={novoGestorId}
                onChange={(evento) => setNovoGestorId(evento.target.value)}
              >
                <option value="">Escolha…</option>
                {candidatos.map((candidatoId) => (
                  <option key={candidatoId} value={candidatoId}>
                    {vinculos.find((vinculo) => vinculo.usuarioId === candidatoId)?.nome}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" disabled={!novoGestorId || operacao.isPending}>
              Designar
            </button>
          </>
        )}
      </form>
    </section>
  );
}
