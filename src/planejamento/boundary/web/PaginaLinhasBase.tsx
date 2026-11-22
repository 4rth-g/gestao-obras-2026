import { useQuery } from "@tanstack/react-query";
import { useAuth } from "react-oidc-context";
import { useSearchParams } from "react-router";
import { buscarObrasPlanejamento } from "./cliente-etapas.ts";
import { LinhasBasePlano } from "./LinhasBasePlano.tsx";
import "./planejamento.css";
export function PaginaLinhasBase() {
  const auth = useAuth();
  const usuarioId = auth.user?.profile.sub ?? "";
  const [parametros, setParametros] = useSearchParams();
  const selecionada = parametros.get("obra");
  const obras = useQuery({
    queryKey: ["planejamento", usuarioId, "obras"],
    queryFn: buscarObrasPlanejamento,
    enabled: !!usuarioId,
  });
  const obra = obras.data?.find((o) => o.codigo === selecionada) ?? obras.data?.[0];
  return (
    <div className="pex-pagina">
      <h1>Linhas de base</h1>
      {obras.isPending && <p role="status">Carregando Obras…</p>}
      {obras.error && (
        <p role="alert">
          {obras.error.message}
          <button type="button" onClick={() => void obras.refetch()}>
            Tentar novamente
          </button>
        </p>
      )}
      {obras.data?.length === 0 && <p>Nenhuma Obra disponível para consultar Linhas de base.</p>}
      {obra && (
        <>
          <div className="pex-campo">
            <label htmlFor="linhas-base-obra">Obra das linhas de base</label>
            <select
              id="linhas-base-obra"
              value={obra.codigo}
              onChange={(e) => setParametros({ obra: e.target.value }, { replace: true })}
            >
              {obras.data?.map((o) => (
                <option key={o.codigo} value={o.codigo}>
                  {o.codigo} — {o.nome}
                </option>
              ))}
            </select>
          </div>
          <p>{obra.situacao}</p>
          {!obra.podeCadastrar && (
            <p>Consulta: seu acesso ou a situação da Obra não permite manutenção.</p>
          )}
          <LinhasBasePlano
            key={`${usuarioId}:${obra.codigo}`}
            obra={obra.codigo}
            usuarioId={usuarioId}
            podeAprovar={obra.podeCadastrar}
          />
        </>
      )}
    </div>
  );
}
