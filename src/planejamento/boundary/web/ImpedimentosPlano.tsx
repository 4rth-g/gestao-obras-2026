import { useQuery } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import { esquemaConsultaImpedimentos } from "../../entity/esquema-integracao.ts";
export function ImpedimentosPlano({ obra, usuarioId }: { obra: string; usuarioId: string }) {
  const consulta = useQuery({
    queryKey: ["planejamento", usuarioId, "impedimentos", obra],
    queryFn: async () => {
      const r = await requisitar(
        `/api/planejamento/obras/${encodeURIComponent(obra)}/impedimentos`,
      );
      if (!r.ok)
        throw new Error(
          r.status === 403
            ? "Seu acesso não permite consultar impedimentos."
            : "Não foi possível consultar os impedimentos.",
        );
      return esquemaConsultaImpedimentos.parse(await r.json());
    },
  });
  return (
    <section aria-label="Impedimentos">
      <h2>Impedimentos</h2>
      <p>
        A consulta não reserva, confirma, cancela ou altera recursos. Impedimentos não reprogramam
        datas nem mudam o progresso automaticamente.
      </p>
      {consulta.isPending && <p role="status">Consultando impedimentos…</p>}
      {consulta.error && (
        <p role="alert">
          {consulta.error.message}{" "}
          <button type="button" onClick={() => void consulta.refetch()}>
            Tentar consultar impedimentos novamente
          </button>
        </p>
      )}
      {consulta.data && (
        <>
          <p>Consulta concluída em {consulta.data.consultadoEm}</p>
          <h3>Disponibilidade de recursos</h3>
          {consulta.data.fontes.map((f) => (
            <div key={f.origem}>
              <h4>{f.origem}</h4>
              {f.situacao === "Indisponivel" ? (
                <p role="status">
                  Consulta indisponível: {f.motivo} A ausência de impedimentos não foi confirmada.
                </p>
              ) : f.impedimentos.length === 0 ? (
                <p>Nenhum impedimento informado pela fonte nesta consulta.</p>
              ) : (
                <ul>
                  {f.impedimentos.map((i) => (
                    <li key={JSON.stringify([i.chaveOrigem, i.atividadeId, i.recurso.id])}>
                      <strong>
                        {i.tipo}: {i.recurso.nome}
                      </strong>
                      <p>
                        Atividade: {i.atividadeId} · Período: {i.inicio} a {i.termino} · Origem:{" "}
                        {f.origem}
                      </p>
                      <p>{i.descricao}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          <h3>Eventos recebidos de Controle Operacional</h3>
          {consulta.data.eventos.length === 0 ? (
            <p>Nenhum evento de impedimento recebido para esta Obra.</p>
          ) : (
            <ul>
              {consulta.data.eventos.map((i) => (
                <li key={i.id}>
                  <strong>
                    {i.tipo === "OcorrenciaPrazo"
                      ? "Ocorrência com impacto em prazo"
                      : "Medição reprovada"}
                  </strong>
                  <p>{i.descricao}</p>
                  <p>
                    {i.atividadeId
                      ? `Atividade: ${i.atividadeId}`
                      : i.etapaId
                        ? `Etapa: ${i.etapaId}`
                        : "Obra inteira"}{" "}
                    · Período: {i.inicio} a {i.termino}
                  </p>
                  <p>
                    Origem: {i.origem} · Referência: {i.chaveOrigem}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            disabled={consulta.isFetching}
            onClick={() => void consulta.refetch()}
          >
            Atualizar impedimentos
          </button>
        </>
      )}
    </section>
  );
}
