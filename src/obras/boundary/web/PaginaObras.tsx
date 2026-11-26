import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import type { ErrosDeCampo } from "../../../compartilhado/erros-de-campo.ts";
import type { DadosCadastroObra } from "../../entity/esquema-obra.ts";
import { buscarObras, enviarObra } from "./cliente-obras.ts";
import { useNomeUsuario } from "./nome-usuario.ts";
import { usePerfis } from "./perfis-usuario.ts";
import { FormularioObra } from "./FormularioObra.tsx";
import "./obras.css";

/** Tela de exemplo do módulo Obras: lista (TanStack Query) + cadastro (React Hook Form + Zod). */
export function PaginaObras() {
  const nomeUsuario = useNomeUsuario(); // gestor responsável (RF-OBR-13)
  const perfis = usePerfis();
  const podeCadastrar = perfis.includes("gestor") || perfis.includes("administrador");
  const consulta = useQuery({ queryKey: ["obras"], queryFn: buscarObras });
  const clienteQuery = useQueryClient();
  const [aviso, setAviso] = useState<string | null>(null);

  const cadastro = useMutation({ mutationFn: enviarObra });

  /** Devolve os erros por campo para o formulário marcar (A3, A4 do UC-OBR-01). */
  async function enviar(dados: DadosCadastroObra): Promise<ErrosDeCampo | undefined> {
    const resultado = await cadastro.mutateAsync(dados);
    switch (resultado.tipo) {
      case "Cadastrada":
        setAviso(`Obra ${resultado.codigo} cadastrada.`);
        await clienteQuery.invalidateQueries({ queryKey: ["obras"] });
        return undefined;
      case "CamposInvalidos":
        return resultado.erros;
      case "NomeEmUso":
        return { nome: `Já existe uma obra ativa chamada "${resultado.nome}".` };
      case "FalhaAoGravar":
        setAviso("Não foi possível gravar. Nada foi salvo; tente de novo.");
        return {}; // falhou: mantém o que foi digitado
      case "SemPermissao":
        setAviso(
          "Seu perfil de acesso não permite cadastrar obras (exige Gestor ou Administrador).",
        );
        return {}; // falhou: mantém o que foi digitado
    }
  }

  return (
    <section className="obr-pagina">
      <h1>Obras</h1>

      {podeCadastrar && ( // UC-OBR-01: perfil Gestor ou Administrador
        <FormularioObra rotulo="Cadastrar" limparAoConcluir aoEnviar={enviar} />
      )}
      {aviso && <p>{aviso}</p>}

      <h2 id="titulo-obras">Obras cadastradas</h2>
      {consulta.isPending && <p>Carregando…</p>}
      {consulta.isError && <p role="alert">Não foi possível carregar as obras.</p>}
      {consulta.data && (
        // Colunas na ordem do RF-OBR-13: código, nome, cidade, situação e gestor responsável.
        <table aria-labelledby="titulo-obras">
          <thead>
            <tr>
              <th scope="col">Código</th>
              <th scope="col">Nome</th>
              <th scope="col">Cidade</th>
              <th scope="col">Situação</th>
              <th scope="col">Gestor responsável</th>
            </tr>
          </thead>
          <tbody>
            {consulta.data.map((obra) => (
              <tr key={obra.codigo}>
                <td>
                  <Link to={`/obras/${obra.codigo}`}>{obra.codigo}</Link>
                </td>
                <td>{obra.nome}</td>
                <td>
                  {obra.cidade}/{obra.uf}
                </td>
                <td>{obra.situacao}</td>
                <td>{obra.gestorNome ?? nomeUsuario(obra.gestorId)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
