import { useFocarItemPlano } from "./useFocarItemPlano.ts";
import { MarcosPlano } from "./MarcosPlano.tsx";
import { AcoesEstrutura } from "./AcoesEstrutura.tsx";
import { AtividadesPlano } from "./AtividadesPlano.tsx";
import { useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "react-oidc-context";
import { buscarEtapas, buscarObrasPlanejamento } from "./cliente-etapas.ts";
import { FormularioEtapa } from "./FormularioEtapa.tsx";
import "./planejamento.css";

export function PaginaPlanejamento() {
  const auth = useAuth();
  const usuarioId = auth.user?.profile.sub ?? "";
  const [parametros, setParametros] = useSearchParams();
  const selecionada = parametros.get("obra") ?? "";
  const selecionar = (codigo: string) => setParametros({ obra: codigo }, { replace: true });
  const obras = useQuery({
    queryKey: ["planejamento", usuarioId, "obras"],
    queryFn: buscarObrasPlanejamento,
    enabled: !!usuarioId,
  });
  const codigo = obras.data?.some((obra) => obra.codigo === selecionada)
    ? selecionada
    : (obras.data?.[0]?.codigo ?? "");
  const etapas = useQuery({
    queryKey: ["planejamento", usuarioId, "etapas", codigo],
    queryFn: () => buscarEtapas(codigo),
    enabled: !!usuarioId && !!codigo,
  });
  useFocarItemPlano(etapas.data, "etapa");
  const obra = etapas.data?.obra;
  const proximaOrdem =
    (etapas.data?.etapas.reduce((maior, etapa) => Math.max(maior, etapa.ordem), 0) ?? 0) + 1;
  return (
    <div className="pex-pagina">
      <h1>Planejamento e Execução</h1>
      {obras.isPending && <p role="status">Carregando obras…</p>}
      {obras.error && (
        <p role="alert">
          {obras.error.message}{" "}
          <button type="button" onClick={() => void obras.refetch()}>
            Tentar novamente
          </button>
        </p>
      )}
      {obras.data?.length === 0 && (
        <p>
          Nenhuma obra disponível para seu acesso. O módulo Obras deve registrar seu vínculo para
          liberar o planejamento.
        </p>
      )}
      {!!obras.data?.length && (
        <div className="pex-campo">
          <label htmlFor="pex-obra">Obra</label>
          <select
            id="pex-obra"
            value={codigo}
            onChange={(evento) => selecionar(evento.target.value)}
          >
            {obras.data.map((item) => (
              <option key={item.codigo} value={item.codigo}>
                {item.codigo} — {item.nome}
              </option>
            ))}
          </select>
        </div>
      )}
      {codigo && etapas.isPending && <p role="status">Carregando etapas…</p>}
      {etapas.error && (
        <p role="alert">
          {etapas.error.message}{" "}
          <button type="button" onClick={() => void etapas.refetch()}>
            Tentar novamente
          </button>
        </p>
      )}
      {obra && (
        <>
          <p>
            {obra.situacao} · {obra.inicioPrevisto} a {obra.terminoPrevisto}
          </p>
          {obra.podeCadastrar ? (
            <FormularioEtapa
              key={`${usuarioId}:${codigo}`}
              obra={obra}
              usuarioId={usuarioId}
              proximaOrdem={proximaOrdem}
            />
          ) : (
            <p>Consulta: seu acesso ou a situação da obra não permite cadastrar etapas.</p>
          )}
          <section aria-labelledby="etapas-cadastradas">
            <h2 id="etapas-cadastradas">Etapas cadastradas</h2>
            {etapas.data?.etapas.length === 0 ? (
              <p>A obra ainda não possui etapas.</p>
            ) : (
              <ul className="pex-etapas">
                {etapas.data?.etapas.map((etapa) => (
                  <li key={etapa.id} id={`etapa-${etapa.id}`}>
                    <strong>
                      {etapa.codigo} — {etapa.nome}
                    </strong>
                    <p>
                      Ordem {etapa.ordem} · Peso {etapa.peso} · {etapa.inicioPlanejado} a{" "}
                      {etapa.terminoPlanejado}
                    </p>
                    {etapa.descricao && <p>{etapa.descricao}</p>}
                    {obra.podeCadastrar && (
                      <AcoesEstrutura
                        obra={codigo}
                        usuarioId={usuarioId}
                        item={etapa}
                        tipo="etapas"
                        etapas={etapas.data?.etapas ?? []}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <AtividadesPlano
            key={`${usuarioId}:${codigo}`}
            codigo={codigo}
            usuarioId={usuarioId}
            etapas={etapas.data?.etapas ?? []}
            podeCadastrar={obra.podeCadastrar}
          />
          <MarcosPlano
            key={`marcos:${usuarioId}:${codigo}`}
            obra={codigo}
            usuarioId={usuarioId}
            podeManter={obra.podeCadastrar}
            inicio={obra.inicioPrevisto}
            termino={obra.terminoPrevisto}
          />
        </>
      )}
    </div>
  );
}
