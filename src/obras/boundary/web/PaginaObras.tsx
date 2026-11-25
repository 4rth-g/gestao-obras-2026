import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "react-oidc-context";
import { Link } from "react-router";
import { esquemaObra, TIPOS_OBRA, UFS, type DadosObra } from "../../entity/esquema-obra.ts";
import { buscarObras, enviarObra } from "./cliente-obras.ts";

/** Usuário logado, como o token do Keycloak o descreve. */
type UsuarioLogado = { id: string | undefined; nome: string | undefined };

/**
 * Gestor responsável na lista (RF-OBR-13). O banco guarda só o id do Keycloak; o nome só é
 * conhecido quando o gestor é o próprio usuário logado.
 */
function descreverGestor(gestorId: string | null, usuarioLogado: UsuarioLogado): string {
  if (gestorId === null) return "—";
  if (gestorId === usuarioLogado.id) return usuarioLogado.nome ?? gestorId;
  return gestorId;
}

/** Tela de exemplo do módulo Obras: lista (TanStack Query) + cadastro (React Hook Form + Zod). */
export function PaginaObras() {
  const auth = useAuth();
  const usuarioLogado: UsuarioLogado = {
    id: auth.user?.profile.sub,
    nome: auth.user?.profile.name,
  };
  const consulta = useQuery({ queryKey: ["obras"], queryFn: buscarObras });
  const clienteQuery = useQueryClient();
  const [aviso, setAviso] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<DadosObra>({ resolver: zodResolver(esquemaObra) });

  const cadastro = useMutation({ mutationFn: enviarObra });

  async function enviar(dados: DadosObra) {
    const resultado = await cadastro.mutateAsync(dados);
    switch (resultado.tipo) {
      case "Cadastrada":
        setAviso(`Obra ${resultado.codigo} cadastrada.`);
        reset();
        await clienteQuery.invalidateQueries({ queryKey: ["obras"] });
        break;
      case "CamposInvalidos":
        for (const [campo, mensagem] of Object.entries(resultado.erros)) {
          setError(campo as keyof DadosObra, { message: mensagem });
        }
        break;
      case "NomeEmUso":
        setError("nome", { message: `Já existe uma obra ativa chamada "${resultado.nome}".` });
        break;
      case "FalhaAoGravar":
        setAviso("Não foi possível gravar. Nada foi salvo; tente de novo.");
        break;
      case "SemPermissao":
        setAviso(
          "Seu perfil de acesso não permite cadastrar obras (exige Gestor ou Administrador).",
        );
        break;
    }
  }

  return (
    <section>
      <h1>Obras</h1>

      <form onSubmit={handleSubmit(enviar)} noValidate>
        <label>
          Nome <input {...register("nome")} />
        </label>
        {errors.nome && <p role="alert">{errors.nome.message}</p>}

        <label>
          Tipo{" "}
          <select {...register("tipo")}>
            {TIPOS_OBRA.map((tipo) => (
              <option key={tipo}>{tipo}</option>
            ))}
          </select>
        </label>

        <label>
          Cidade <input {...register("cidade")} />
        </label>
        {errors.cidade && <p role="alert">{errors.cidade.message}</p>}

        <label>
          UF{" "}
          <select {...register("uf")}>
            {UFS.map((uf) => (
              <option key={uf}>{uf}</option>
            ))}
          </select>
        </label>

        <label>
          Início previsto <input type="date" {...register("inicioPrevisto")} />
        </label>
        <label>
          Término previsto <input type="date" {...register("terminoPrevisto")} />
        </label>
        {errors.terminoPrevisto && <p role="alert">{errors.terminoPrevisto.message}</p>}

        <button type="submit" disabled={isSubmitting}>
          Cadastrar
        </button>
      </form>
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
                <td>{descreverGestor(obra.gestorId, usuarioLogado)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
