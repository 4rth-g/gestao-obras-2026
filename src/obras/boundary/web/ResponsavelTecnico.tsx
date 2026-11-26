import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ResultadoCadastroProfissional } from "../../control/manter-profissionais.ts";
import type { ConsultaPanorama, ResultadoDadosGerais } from "../../control/obra-aplicacao.ts";
import { CONSELHOS, UFS, type DadosProfissionalTecnico } from "../../entity/esquema-obra.ts";
import {
  buscarProfissionais,
  enviarProfissional,
  enviarResponsavelTecnico,
} from "./cliente-obras.ts";
import { useVersaoLida } from "./versao-lida.ts";

const MENSAGENS_DADOS_GERAIS: Record<ResultadoDadosGerais["tipo"], string> = {
  DadosAlterados: "Responsável técnico atualizado",
  RetiradaNaoPermitida:
    "Em obra Em execução ou Paralisada o responsável técnico só pode ser substituído",
  ProfissionalNaoEncontrado: "Profissional técnico não encontrado",
  ObraNaoEncontrada: "Obra não encontrada",
  SemPermissao: "Você não tem permissão para alterar esta obra",
  ObraEncerrada: "Obra encerrada: os dados não podem ser alterados",
  Conflito: "A obra foi alterada por outro usuário; recarregue o panorama",
  FalhaAoGravar: "Não foi possível gravar. Tente novamente.",
};

const MENSAGENS_CADASTRO: Record<ResultadoCadastroProfissional["tipo"], string> = {
  ProfissionalCadastrado: "Profissional técnico cadastrado; busque-o para associar",
  CamposInvalidos: "Confira os campos do profissional",
  RegistroEmUso: "Já existe profissional com esse conselho, UF e número de registro",
  SemPermissao: "Cadastrar profissionais exige perfil Gestor ou Administrador",
  FalhaAoGravar: "Não foi possível gravar. Tente novamente.",
};

const PROFISSIONAL_VAZIO: DadosProfissionalTecnico = {
  nome: "",
  conselho: "CREA",
  uf: "SE",
  registro: "",
};

/** UC-OBR-04 (responsável técnico) com busca e cadastro de Profissional técnico (T-OBR-7). */
export function ResponsavelTecnico({ obra }: { obra: ConsultaPanorama }) {
  const clienteQuery = useQueryClient();
  const versao = useVersaoLida(obra.versao); // RF-OBR-20
  const [texto, setTexto] = useState("");
  const [novo, setNovo] = useState(PROFISSIONAL_VAZIO);
  const busca = useMutation({ mutationFn: () => buscarProfissionais(texto) });
  const cadastro = useMutation({ mutationFn: () => enviarProfissional(novo) });
  const definicao = useMutation({
    mutationFn: (profissionalId: string | null) =>
      enviarResponsavelTecnico(obra.codigo, profissionalId, versao.versaoLida),
    onSuccess: (resultado) => {
      if (resultado.tipo === "DadosAlterados") versao.avancar();
    },
    onSettled: () => clienteQuery.invalidateQueries({ queryKey: [obra.codigo] }),
  });

  const campo = (nome: keyof DadosProfissionalTecnico) => ({
    value: novo[nome],
    onChange: (evento: { target: { value: string } }) =>
      setNovo({ ...novo, [nome]: evento.target.value }),
  });

  return (
    <section aria-labelledby="titulo-tecnico">
      <h2 id="titulo-tecnico">Responsável técnico</h2>
      <p>Atual: {obra.tecnicoNome ?? "nenhum"}</p>
      {definicao.data && (
        <p role={definicao.data.tipo === "DadosAlterados" ? "status" : "alert"}>
          {MENSAGENS_DADOS_GERAIS[definicao.data.tipo]}
        </p>
      )}
      {versao.alteradaPorOutro && (
        <p role="alert">
          A obra foi alterada por outro usuário.{" "}
          <button type="button" onClick={versao.recarregar}>
            Recarregar
          </button>
        </p>
      )}
      {(busca.isError || cadastro.isError || definicao.isError) && (
        <p role="alert">Não foi possível falar com o servidor. Tente novamente.</p>
      )}
      {obra.tecnicoId && (
        <button type="button" onClick={() => definicao.mutate(null)}>
          Retirar responsável técnico
        </button>
      )}

      <form
        onSubmit={(evento) => {
          evento.preventDefault();
          busca.mutate();
        }}
      >
        <h3>Buscar profissional (nome ou número de registro)</h3>
        <label>
          Busca
          <input value={texto} onChange={(evento) => setTexto(evento.target.value)} />
        </label>
        <button type="submit" disabled={!texto.trim()}>
          Buscar
        </button>
        {busca.data?.length === 0 && <p>Nenhum profissional encontrado; cadastre abaixo.</p>}
        <ul>
          {busca.data?.map((profissional) => (
            <li key={profissional.id}>
              {profissional.nome} · {profissional.conselho}-{profissional.uf}{" "}
              {profissional.registro}{" "}
              <button
                type="button"
                disabled={definicao.isPending || profissional.id === obra.tecnicoId}
                onClick={() => definicao.mutate(profissional.id)}
              >
                Associar
              </button>
            </li>
          ))}
        </ul>
      </form>

      <form
        onSubmit={(evento) => {
          evento.preventDefault();
          cadastro.mutate();
        }}
      >
        <h3>Cadastrar profissional técnico</h3>
        <label>
          Nome
          <input {...campo("nome")} />
        </label>
        <label>
          Conselho
          <select {...campo("conselho")}>
            {CONSELHOS.map((conselho) => (
              <option key={conselho}>{conselho}</option>
            ))}
          </select>
        </label>
        <label>
          UF do registro
          <select {...campo("uf")}>
            {UFS.map((uf) => (
              <option key={uf}>{uf}</option>
            ))}
          </select>
        </label>
        <label>
          Número de registro
          <input {...campo("registro")} />
        </label>
        <button type="submit" disabled={cadastro.isPending}>
          Cadastrar
        </button>
        {cadastro.data && (
          <p role={cadastro.data.tipo === "ProfissionalCadastrado" ? "status" : "alert"}>
            {MENSAGENS_CADASTRO[cadastro.data.tipo]}
          </p>
        )}
      </form>
    </section>
  );
}
