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

  async onModuleDestroy(): Promise<void> {
    await this.cliente.$disconnect();
  }
}
