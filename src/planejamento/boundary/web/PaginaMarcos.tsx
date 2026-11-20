import { useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "react-oidc-context";
import { buscarObrasMarcos } from "./cliente-marcos.ts";
import { MarcosPlano } from "./MarcosPlano.tsx";
import "./planejamento.css";
export function PaginaMarcos() {
  const auth = useAuth();
  const usuarioId = auth.user?.profile.sub ?? "";
  const [parametros, setParametros] = useSearchParams();
  const selecionada = parametros.get("obra") ?? "";
  const setSelecionada = (obra: string) => setParametros({ obra }, { replace: true });
  const obras = useQuery({
    queryKey: ["planejamento", usuarioId, "obras-marcos"],
    queryFn: buscarObrasMarcos,
    enabled: !!usuarioId,
  });
  const obra = obras.data?.find((o) => o.codigo === selecionada) ?? obras.data?.[0];
  return (
    <div className="pex-pagina">
      <h1>Marcos</h1>
      {obras.isPending && <p role="status">Carregando Obras…</p>}
      {obras.error && (
        <p role="alert">
          {obras.error.message}
          <button type="button" onClick={() => void obras.refetch()}>
            Tentar novamente
          </button>
        </p>
      )}
      {obras.data?.length === 0 && <p>Nenhuma Obra disponível para consultar Marcos.</p>}
      {obra && (
        <>
          <div className="pex-campo">
            <label htmlFor="marcos-obra">Obra dos marcos</label>
            <select
              id="marcos-obra"
              value={obra.codigo}
              onChange={(e) => setSelecionada(e.target.value)}
            >
              {obras.data?.map((o) => (
                <option key={o.codigo} value={o.codigo}>
                  {o.codigo} — {o.nome}
                </option>
              ))}
            </select>
          </div>
          <p>
            {obra.situacao} · {obra.inicioPrevisto} a {obra.terminoPrevisto}
          </p>
          {!obra.podeCadastrar && (
            <p>Consulta de Marcos: a situação da Obra ou seu acesso não permite manutenção.</p>
          )}
          <MarcosPlano
            key={`${usuarioId}:${obra.codigo}`}
            obra={obra.codigo}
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
