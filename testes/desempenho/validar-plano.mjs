import process from "node:process";
import { performance } from "node:perf_hooks";
import { cpus, platform } from "node:os";
import assert from "node:assert/strict";
import { validarPlano } from "../../src/planejamento/entity/validar-plano.ts";
const uuid = (n) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const responsavel = uuid(2000),
  etapaId = uuid(1001);
const atividades = Array.from({ length: 1000 }, (_, i) => ({
  id: uuid(i + 1),
  codigo: `PEX-ATI-${String(i + 1).padStart(4, "0")}`,
  etapaId,
  nome: `Atividade ${i + 1}`,
  peso: 1,
  prioridade: "Normal",
  responsavelId: responsavel,
  progresso: 0,
  cancelada: false,
  inicioPlanejado: "2027-01-04",
  terminoPlanejado: "2027-01-08",
}));
const dependencias = [];
for (let i = 1; i < atividades.length; i++)
  for (let salto = 1; salto <= 3 && i >= salto; salto++)
    dependencias.push({
      id: uuid(3000 + dependencias.length),
      predecessoraId: atividades[i - salto].id,
      sucessoraId: atividades[i].id,
      tipo: "Início-Início",
      defasagem: 0,
    });
for (let i = 10; dependencias.length < 3000; i++)
  dependencias.push({
    id: uuid(3000 + dependencias.length),
    predecessoraId: atividades[0].id,
    sucessoraId: atividades[i].id,
    tipo: "Início-Início",
    defasagem: 0,
  });
assert.equal(dependencias.length, 3000);
const plano = {
  codigoObra: "DESEMPENHO",
  etapas: [
    {
      id: etapaId,
      codigo: "PEX-ETA-001",
      nome: "Etapa de referência",
      ordem: 1,
      peso: 1,
      inicioPlanejado: "2027-01-04",
      terminoPlanejado: "2027-01-08",
    },
  ],
  atividades,
  dependencias,
  marcos: [],
};
const contexto = {
  codigoObra: plano.codigoObra,
  inicioPrevisto: "2027-01-01",
  terminoPrevisto: "2027-12-31",
  usuariosComVinculoAtivo: [responsavel],
};
const amostras = [];
for (let i = 0; i < 20; i++) {
  const inicio = performance.now();
  const erros = validarPlano(plano, contexto);
  amostras.push(performance.now() - inicio);
  assert.deepEqual(erros, []);
}
const ordenadas = [...amostras].sort((a, b) => a - b),
  max = Math.max(...amostras),
  p90 = ordenadas[Math.ceil(ordenadas.length * 0.9) - 1];
process.stdout.write(
  JSON.stringify(
    {
      ensaio: "RNF-PEX-02 — domínio, referência local",
      atividades: 1000,
      dependencias: 3000,
      amostras: 20,
      incluiPrimeiraExecucao: true,
      node: process.version,
      sistema: platform(),
      cpu: cpus()[0]?.model,
      p90Ms: p90,
      maxMs: max,
      limiteMs: 5000,
      aprovado: max <= 5000,
      medicoesMs: amostras,
    },
    null,
    2,
  ) + "\n",
);
if (max > 5000) process.exitCode = 1;
