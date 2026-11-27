import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ErrosDeCampo } from "../../../compartilhado/erros-de-campo.ts";
import {
  esquemaCadastroObra,
  TIPOS_OBRA,
  UFS,
  type DadosCadastroObra,
  type Proprietario,
} from "../../entity/esquema-obra.ts";
import { ProprietarioDaObra } from "./ProprietarioDaObra.tsx";

const CAMPOS_ENDERECO = [
  ["logradouro", "Logradouro"],
  ["numero", "Número (ou S/N)"],
  ["complemento", "Complemento (opcional)"],
  ["bairro", "Bairro"],
  ["cep", "CEP"],
] as const;

/**
 * T-OBR-2 Formulário da obra: dados gerais, endereço e proprietário, com as regras da tabela de
 * campos da ERS. Usado no cadastro (UC-OBR-01) e na alteração dos dados gerais (UC-OBR-04).
 * aoEnviar devolve os erros por campo vindos do servidor ({} quando falhou sem erro de campo),
 * ou nada se deu certo; só nesse caso o formulário é limpo.
 */
export function FormularioObra({
  inicial,
  proprietarioAtual,
  rotulo,
  limparAoConcluir = false,
  aoEnviar,
}: {
  inicial?: Partial<DadosCadastroObra>;
  proprietarioAtual?: Pick<Proprietario, "nome"> & { documento?: string };
  rotulo: string;
  limparAoConcluir?: boolean;
  aoEnviar: (dados: DadosCadastroObra) => Promise<ErrosDeCampo | undefined>;
}) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<DadosCadastroObra>({
    resolver: zodResolver(esquemaCadastroObra),
    ...(inicial ? { defaultValues: inicial } : {}),
  });

  // Muda a cada limpeza para a busca do proprietário recomeçar junto com o formulário.
  const [limpezas, setLimpezas] = useState(0);

  async function enviar(dados: DadosCadastroObra) {
    const erros = await aoEnviar(dados);
    for (const [campo, mensagem] of Object.entries(erros ?? {})) {
      setError(campo as keyof DadosCadastroObra, { message: mensagem });
    }
    if (!erros && limparAoConcluir) {
      reset();
      setLimpezas((total) => total + 1);
    }
  }

  return (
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

      {CAMPOS_ENDERECO.map(([campo, rotuloCampo]) => (
        <div key={campo}>
          <label>
            {rotuloCampo} <input {...register(campo)} />
          </label>
          {errors[campo] && <p role="alert">{errors[campo].message}</p>}
        </div>
      ))}

      <input type="hidden" {...register("proprietarioId")} />
      <ProprietarioDaObra
        key={limpezas}
        {...(proprietarioAtual ? { atual: proprietarioAtual } : {})}
        aoEscolher={(id) => setValue("proprietarioId", id, { shouldValidate: true })}
      />
      {errors.proprietarioId && <p role="alert">{errors.proprietarioId.message}</p>}

      <label>
        Início previsto <input type="date" {...register("inicioPrevisto")} />
      </label>
      <label>
        Término previsto <input type="date" {...register("terminoPrevisto")} />
      </label>
      {errors.terminoPrevisto && <p role="alert">{errors.terminoPrevisto.message}</p>}

      <label>
        Descrição (opcional) <textarea {...register("descricao")} />
      </label>
      {errors.descricao && <p role="alert">{errors.descricao.message}</p>}

      <button type="submit" disabled={isSubmitting}>
        {rotulo}
      </button>
    </form>
  );
}
