import { AcoesEstrutura } from "./AcoesEstrutura.tsx";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { esquemaDadosAtividade, type DadosAtividade } from "../../entity/esquema-atividade.ts";
import { PRIORIDADES, type Etapa } from "../../entity/tipos.ts";
import { buscarAtividades, buscarResponsaveis, enviarAtividade } from "./cliente-atividades.ts";

type Props = {
  codigo: string;
  usuarioId: string;
  etapas: readonly Etapa[];
  podeCadastrar: boolean;
};
export function AtividadesPlano(props: Props) {
  const atividades = useQuery({
    queryKey: ["planejamento", props.usuarioId, "atividades", props.codigo],
    queryFn: () => buscarAtividades(props.codigo),
  });
  const focou = useRef(false);
  useEffect(() => {
    const destino = window.location.hash.slice(1);
    if (!focou.current && /^atividade-[0-9a-f-]+$/i.test(destino)) {
      const elemento = document.getElementById(destino);
      if (elemento) {
        elemento.scrollIntoView({ block: "center" });
        elemento.focus({ preventScroll: true });
        focou.current = true;
      }
    }
  }, [atividades.data]);
  return (
    <section aria-labelledby="pex-atividades">
      <h2 id="pex-atividades">Atividades</h2>
      {props.podeCadastrar &&
        (props.etapas.length ? (
          <FormularioAtividade {...props} />
        ) : (
          <p>Cadastre uma Etapa para incluir Atividades.</p>
        ))}
      {atividades.isPending && <p role="status">Carregando Atividades…</p>}
      {atividades.error && (
        <p role="alert">
          {atividades.error.message}{" "}
          <button type="button" onClick={() => void atividades.refetch()}>
            Tentar novamente
          </button>
        </p>
      )}
      {atividades.data?.length === 0 && <p>A Obra ainda não possui Atividades.</p>}
      <ul className="pex-etapas">
        {atividades.data?.map((a) => (
          <li key={a.id} id={`atividade-${a.id}`} tabIndex={-1}>
            <strong>
              {a.codigo} — {a.nome}
            </strong>
            <p>
              Etapa: {props.etapas.find((e) => e.id === a.etapaId)?.nome ?? a.etapaId} ·{" "}
              {a.inicioPlanejado} a {a.terminoPlanejado}
            </p>
            <p>
              Prioridade {a.prioridade} · Peso {a.peso} · Progresso {a.progresso}%
            </p>
            <p>Responsável: {a.responsavelId}</p>
            {a.descricao && <p>{a.descricao}</p>}
            {a.cancelada && <p>Atividade cancelada · {a.motivoCancelamento}</p>}
            {props.podeCadastrar && (
              <AcoesEstrutura
                obra={props.codigo}
                usuarioId={props.usuarioId}
                item={a}
                tipo="atividades"
                etapas={props.etapas}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
function FormularioAtividade({ codigo, usuarioId, etapas }: Props) {
  const [mensagem, setMensagem] = useState("");
  const cache = useQueryClient();
  const responsaveis = useQuery({
    queryKey: ["planejamento", usuarioId, "responsaveis", codigo],
    queryFn: () => buscarResponsaveis(codigo),
  });
  const etapaInicial = etapas[0];
  const defaults: DadosAtividade = {
    etapaId: etapaInicial?.id ?? "",
    nome: "",
    descricao: "",
    peso: 1,
    prioridade: "Normal",
    responsavelId: "",
    inicioPlanejado: etapaInicial?.inicioPlanejado ?? "",
    terminoPlanejado: etapaInicial?.terminoPlanejado ?? "",
  };
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<DadosAtividade>({
    resolver: zodResolver(esquemaDadosAtividade),
    defaultValues: defaults,
  });
  const envio = useMutation({
    mutationFn: (dados: DadosAtividade) => enviarAtividade(codigo, dados),
    onError: (erro: Error) => setMensagem(erro.message),
    onSuccess: async (r) => {
      if (r.tipo === "Cadastrada") {
        reset(defaults);
        setMensagem(`Atividade ${r.atividade.codigo} cadastrada.`);
        await cache.invalidateQueries({
          queryKey: ["planejamento", usuarioId, "atividades", codigo],
        });
      } else if (r.tipo === "CamposInvalidos") {
        for (const [campo, message] of Object.entries(r.erros))
          if (
            [
              "etapaId",
              "nome",
              "descricao",
              "peso",
              "prioridade",
              "responsavelId",
              "inicioPlanejado",
              "terminoPlanejado",
            ].includes(campo)
          )
            setError(campo as keyof DadosAtividade, { message });
        setMensagem("Confira os campos indicados.");
        await cache.invalidateQueries({
          queryKey: ["planejamento", usuarioId, "responsaveis", codigo],
        });
      } else
        setMensagem(
          r.tipo === "ObraEncerrada"
            ? "A Obra foi encerrada e não permite cadastrar Atividades."
            : "Não foi possível cadastrar. Seus dados foram mantidos para nova tentativa.",
        );
    },
  });
  const campos = [
    { campo: "nome", label: "Nome da atividade", tipo: "text" },
    { campo: "peso", label: "Peso da atividade", tipo: "number" },
    { campo: "inicioPlanejado", label: "Início planejado da atividade", tipo: "date" },
    { campo: "terminoPlanejado", label: "Término planejado da atividade", tipo: "date" },
  ] as const;
  const erro = (campo: keyof DadosAtividade) =>
    errors[campo] && (
      <span id={`ati-erro-${campo}`} role="alert">
        {errors[campo]?.message}
      </span>
    );
  const acessibilidade = (campo: keyof DadosAtividade) => ({
    "aria-invalid": !!errors[campo],
    "aria-describedby": errors[campo] ? `ati-erro-${campo}` : undefined,
  });
  return (
    <section aria-labelledby="nova-atividade">
      <h3 id="nova-atividade">Cadastrar atividade</h3>
      {responsaveis.isPending && <p role="status">Carregando responsáveis…</p>}
      {responsaveis.error && (
        <p role="alert">
          {responsaveis.error.message}{" "}
          <button type="button" onClick={() => void responsaveis.refetch()}>
            Tentar novamente
          </button>
        </p>
      )}
      {responsaveis.data?.length === 0 && (
        <p>É necessário registrar um vínculo ativo em Obras antes de atribuir uma Atividade.</p>
      )}
      <form
        noValidate
        onSubmit={handleSubmit((dados) => {
          setMensagem("");
          envio.mutate(dados);
        })}
      >
        <fieldset disabled={envio.isPending || !responsaveis.data?.length}>
          <legend>Dados da atividade</legend>
          <div className="pex-campo">
            <label htmlFor="ati-etapa">Etapa da atividade</label>
            <select id="ati-etapa" {...register("etapaId")} {...acessibilidade("etapaId")}>
              {etapas.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.codigo} — {e.nome}
                </option>
              ))}
            </select>
            {erro("etapaId")}
          </div>
          {campos.map(({ campo, label, tipo }) => (
            <div className="pex-campo" key={campo}>
              <label htmlFor={`ati-${campo}`}>{label}</label>
              <input
                id={`ati-${campo}`}
                type={tipo}
                required
                maxLength={campo === "nome" ? 160 : undefined}
                step={campo === "peso" ? "0.0001" : undefined}
                {...register(campo, { valueAsNumber: tipo === "number" })}
                {...acessibilidade(campo)}
              />
              {erro(campo)}
            </div>
          ))}
          <div className="pex-campo">
            <label htmlFor="ati-prioridade">Prioridade da atividade</label>
            <select
              id="ati-prioridade"
              {...register("prioridade")}
              {...acessibilidade("prioridade")}
            >
              {PRIORIDADES.map((prioridade) => (
                <option key={prioridade}>{prioridade}</option>
              ))}
            </select>
            {erro("prioridade")}
          </div>
          <div className="pex-campo">
            <label htmlFor="ati-responsavel">Responsável pela atividade</label>
            <select
              id="ati-responsavel"
              {...register("responsavelId")}
              {...acessibilidade("responsavelId")}
            >
              <option value="">Selecione um usuário vinculado</option>
              {responsaveis.data?.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} — {r.papeis.join(", ")}
                </option>
              ))}
            </select>
            {erro("responsavelId")}
          </div>
          <div className="pex-campo">
            <label htmlFor="ati-descricao">Descrição da atividade (opcional)</label>
            <textarea
              id="ati-descricao"
              maxLength={2000}
              {...register("descricao")}
              {...acessibilidade("descricao")}
            />
            {erro("descricao")}
          </div>
          <div className="pex-acoes">
            <button type="submit">
              {envio.isPending ? "Salvando atividade…" : "Cadastrar atividade"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isDirty || window.confirm("Descartar os dados não salvos desta Atividade?")) {
                  reset(defaults);
                  setMensagem("");
                }
              }}
            >
              Cancelar atividade
            </button>
          </div>
        </fieldset>
      </form>
      {mensagem && <p role="status">{mensagem}</p>}
    </section>
  );
}
