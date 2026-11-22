import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  esquemaDadosEtapa,
  type DadosEtapa,
  type ObraParaPlanejamento,
} from "../../entity/esquema-etapa.ts";
import { enviarEtapa } from "./cliente-etapas.ts";

type Props = { obra: ObraParaPlanejamento; usuarioId: string; proximaOrdem: number };

export function FormularioEtapa({ obra, usuarioId, proximaOrdem }: Props) {
  const [mensagem, setMensagem] = useState("");
  const cache = useQueryClient();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<DadosEtapa>({
    resolver: zodResolver(esquemaDadosEtapa),
    defaultValues: {
      nome: "",
      descricao: "",
      ordem: proximaOrdem,
      peso: 1,
      inicioPlanejado: obra.inicioPrevisto,
      terminoPlanejado: obra.terminoPrevisto,
    },
  });
  const envio = useMutation({
    mutationFn: (dados: DadosEtapa) => enviarEtapa(obra.codigo, dados),
    onSuccess: async (resultado) => {
      switch (resultado.tipo) {
        case "Cadastrada":
          reset({
            nome: "",
            descricao: "",
            ordem: proximaOrdem + 1,
            peso: 1,
            inicioPlanejado: obra.inicioPrevisto,
            terminoPlanejado: obra.terminoPrevisto,
          });
          setMensagem(`Etapa ${resultado.etapa.codigo} cadastrada.`);
          await cache.invalidateQueries({
            queryKey: ["planejamento", usuarioId, "etapas", obra.codigo],
          });
          return;
        case "CamposInvalidos":
          for (const [campo, mensagem] of Object.entries(resultado.erros)) {
            if (
              [
                "nome",
                "descricao",
                "ordem",
                "peso",
                "inicioPlanejado",
                "terminoPlanejado",
              ].includes(campo)
            )
              setError(campo as keyof DadosEtapa, { message: mensagem });
          }
          setMensagem("Confira os campos indicados.");
          return;
        case "NomeEmUso":
          setError("nome", { message: "Já existe uma etapa com este nome na obra." });
          setMensagem("Confira o nome da etapa.");
          return;
        case "ObraEncerrada":
          setMensagem("A obra foi encerrada e não permite cadastrar etapas.");
          return;
        default:
          setMensagem("Não foi possível cadastrar. Seus dados foram mantidos para nova tentativa.");
      }
    },
    onError: (erro: Error) => setMensagem(erro.message),
  });
  const campos = [
    { campo: "nome", rotulo: "Nome da etapa", tipo: "text" },
    { campo: "ordem", rotulo: "Ordem", tipo: "number" },
    { campo: "peso", rotulo: "Peso", tipo: "number" },
    { campo: "inicioPlanejado", rotulo: "Início planejado", tipo: "date" },
    { campo: "terminoPlanejado", rotulo: "Término planejado", tipo: "date" },
  ] as const;
  return (
    <section aria-labelledby="nova-etapa">
      <h2 id="nova-etapa">Cadastrar etapa</h2>
      <form
        noValidate
        onSubmit={handleSubmit((dados) => {
          setMensagem("");
          envio.mutate(dados);
        })}
      >
        <fieldset disabled={envio.isPending}>
          <legend>Dados da etapa</legend>
          {campos.map(({ campo, rotulo, tipo }) => (
            <div className="pex-campo" key={campo}>
              <label htmlFor={`etapa-${campo}`}>{rotulo}</label>
              <input
                id={`etapa-${campo}`}
                type={tipo}
                required
                maxLength={campo === "nome" ? 120 : undefined}
                step={campo === "peso" ? "0.0001" : undefined}
                min={
                  campo === "ordem"
                    ? 1
                    : campo === "peso"
                      ? "0.0001"
                      : tipo === "date"
                        ? obra.inicioPrevisto
                        : undefined
                }
                max={tipo === "date" ? obra.terminoPrevisto : undefined}
                aria-invalid={!!errors[campo]}
                aria-describedby={errors[campo] ? `erro-${campo}` : undefined}
                {...register(campo, { valueAsNumber: tipo === "number" })}
              />
              {errors[campo] && (
                <span id={`erro-${campo}`} role="alert">
                  {errors[campo]?.message}
                </span>
              )}
            </div>
          ))}
          <div className="pex-campo">
            <label htmlFor="etapa-descricao">Descrição (opcional)</label>
            <textarea id="etapa-descricao" {...register("descricao")} />
          </div>
          <div className="pex-acoes">
            <button type="submit">{envio.isPending ? "Salvando…" : "Cadastrar etapa"}</button>
            <button
              type="button"
              onClick={() => {
                if (!isDirty || window.confirm("Descartar os dados não salvos desta etapa?")) {
                  reset();
                  setMensagem("");
                }
              }}
            >
              Cancelar
            </button>
          </div>
        </fieldset>
      </form>
      {mensagem && <p role="status">{mensagem}</p>}
    </section>
  );
}
