import { AsyncLocalStorage } from "node:async_hooks";
import type { Prisma } from "./prisma/gerado/client.ts";
import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { lerAmbiente } from "./config.ts";
import { PrismaClient } from "./prisma/gerado/client.ts";

/**
 * Acesso ao PostgreSQL via Prisma. Os repositórios (infra/ de cada módulo) recebem este
 * serviço por injeção e usam `prisma.cliente`. Composição, não herança: o serviço CONTÉM
 * um PrismaClient em vez de estendê-lo.
 */
@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly cliente = new PrismaClient({
    adapter: new PrismaPg({ connectionString: lerAmbiente().DATABASE_URL }),
  });

  private readonly transacao = new AsyncLocalStorage<Prisma.TransactionClient>();

  get executor(): Prisma.TransactionClient | PrismaClient {
    return this.transacao.getStore() ?? this.cliente;
  }

  /** Integrações síncronas precisam participar da transação já aberta na origem. */
  exigirTransacao(): void {
    if (!this.transacao.getStore())
      throw new Error("Integração exige uma transação de origem ativa.");
  }

  async transacionar<T>(operacao: () => Promise<T>, timeoutMs = 5000): Promise<T> {
    if (this.transacao.getStore()) return operacao();
    return this.cliente.$transaction((tx) => this.transacao.run(tx, operacao), {
      // O protocolo de bloqueio por Obra depende de reler o estado após adquirir o lock.
      isolationLevel: "ReadCommitted",
      timeout: timeoutMs,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.cliente.$disconnect();
  }
}
