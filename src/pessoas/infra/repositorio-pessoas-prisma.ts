import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { RepositorioPessoas } from "../control/manter-cadastros.ts";
import type { DadosPessoa, DadosEquipe, Funcao, Catalogo } from "../entity/cadastros.ts";
@Injectable()
export class RepositorioPessoasPrisma implements RepositorioPessoas {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(async () => {
      // Serializa alterações do catálogo e releitura de versão antes de gravar.
      await this.prisma.executor.$executeRaw`SELECT pg_advisory_xact_lock(734901)`;
      return f();
    });
  }
  async listar(): Promise<Catalogo> {
    const db = this.prisma.executor;
    const [pessoas, equipes, funcoes] = await Promise.all([
      db.pessoa.findMany({
        include: { identidade: true, qualificacoes: true },
        orderBy: { id: "asc" },
      }),
      db.equipe.findMany({
        include: { membros: { orderBy: [{ inicio: "asc" }, { id: "asc" }] } },
        orderBy: { nome: "asc" },
      }),
      db.funcao.findMany({ orderBy: { nome: "asc" } }),
    ]);
    return {
      pessoas: pessoas
        .filter((p) => p.identidade?.cpf && p.identidade.nome && !p.identidade.anonimizadoEm)
        .map((p) => {
          const diariaCentavos = Number(p.diaria.toFixed(2).replace(".", ""));
          if (!Number.isSafeInteger(diariaCentavos))
            throw new Error("Valor monetário fora do contrato.");
          return {
            id: p.id,
            nome: p.identidade!.nome!,
            cpf: p.identidade!.cpf!,
            funcaoId: p.funcaoId,
            diariaCentavos,
            ativo: p.ativo,
            versao: p.versao,
            qualificacoes: p.qualificacoes.map((q) => ({
              tipo: q.tipo,
              validade: q.validade?.toISOString().slice(0, 10) ?? null,
            })),
          };
        }),
      equipes: equipes.map((e) => ({
        id: e.id,
        nome: e.nome,
        liderId: e.liderId,
        ativo: e.ativo,
        versao: e.versao,
        membros: e.membros.filter((m) => !m.fim).map((m) => m.pessoaId),
        historico: e.membros.map((m) => ({
          pessoaId: m.pessoaId,
          inicio: m.inicio.toISOString(),
          fim: m.fim?.toISOString() ?? null,
        })),
      })),
      funcoes,
    };
  }
  async salvarPessoa(d: DadosPessoa, id?: string) {
    const db = this.prisma.executor;
    const diaria = `${Math.floor(d.diariaCentavos / 100)}.${String(d.diariaCentavos % 100).padStart(2, "0")}`;
    const comum = { funcaoId: d.funcaoId, diaria, ativo: d.ativo };
    const p = id
      ? await db.pessoa.update({ where: { id }, data: { ...comum, versao: { increment: 1 } } })
      : await db.pessoa.create({ data: comum });
    await db.pessoaIdentidade.upsert({
      where: { pessoaId: p.id },
      create: { pessoaId: p.id, nome: d.nome, cpf: d.cpf },
      update: { nome: d.nome, cpf: d.cpf },
    });
    await db.qualificacao.deleteMany({ where: { pessoaId: p.id } });
    await db.qualificacao.createMany({
      data: d.qualificacoes.map((q) => ({
        pessoaId: p.id,
        tipo: q.tipo,
        validade: q.validade ? new Date(`${q.validade}T00:00:00Z`) : null,
      })),
    });
    return p.id;
  }
  async salvarEquipe(d: DadosEquipe, id?: string) {
    const db = this.prisma.executor;
    const comum = { nome: d.nome, liderId: d.liderId, ativo: d.ativo };
    const e = id
      ? await db.equipe.update({ where: { id }, data: { ...comum, versao: { increment: 1 } } })
      : await db.equipe.create({ data: comum });
    const atuais = await db.membroEquipe.findMany({ where: { equipeId: e.id, fim: null } });
    const agora = new Date();
    await db.membroEquipe.updateMany({
      where: { equipeId: e.id, fim: null, pessoaId: { notIn: d.membros } },
      data: { fim: agora },
    });
    await db.membroEquipe.createMany({
      data: d.membros
        .filter((id) => !atuais.some((m) => m.pessoaId === id))
        .map((pessoaId) => ({ equipeId: e.id, pessoaId, inicio: agora })),
    });
    return e.id;
  }
  async salvarFuncao(d: Pick<Funcao, "nome" | "ativo">, id?: string) {
    const db = this.prisma.executor;
    const f = id
      ? await db.funcao.update({ where: { id }, data: { ...d, versao: { increment: 1 } } })
      : await db.funcao.create({ data: d });
    return f.id;
  }
}
