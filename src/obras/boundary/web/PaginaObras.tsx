import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { esquemaObra, TIPOS_OBRA, UFS, type DadosObra } from "../../entity/esquema-obra.ts";
import { buscarObras, enviarObra } from "./cliente-obras.ts";

/** Tela de exemplo do módulo Obras: lista (TanStack Query) + cadastro (React Hook Form + Zod). */
export function PaginaObras() {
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
    const r = await cadastro.mutateAsync(dados);
    switch (r.tipo) {
      case "Cadastrada":
        setAviso(`Obra ${r.codigo} cadastrada.`);
        reset();
        await clienteQuery.invalidateQueries({ queryKey: ["obras"] });
        break;
      case "CamposInvalidos":
        for (const [campo, mensagem] of Object.entries(r.erros)) {
          setError(campo as keyof DadosObra, { message: mensagem });
        }
        break;
      case "NomeEmUso":
        setError("nome", { message: `Já existe uma obra ativa chamada "${r.nome}".` });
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
            {TIPOS_OBRA.map((t) => (
              <option key={t}>{t}</option>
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

      <h2>Obras cadastradas</h2>
      {consulta.isPending && <p>Carregando…</p>}
      {consulta.isError && <p role="alert">Não foi possível carregar as obras.</p>}
      {consulta.data && (
        <ul>
          {consulta.data.map((o) => (
            <li key={o.codigo}>
              {o.codigo} — {o.nome} ({o.cidade}/{o.uf})
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
