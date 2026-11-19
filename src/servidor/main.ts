import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module.ts";
import { lerAmbiente } from "./config.ts";

const ambiente = lerAmbiente();
const app = await NestFactory.create(AppModule);
app.enableShutdownHooks();

// Documentação OpenAPI (Plano de Projeto, cap. 5) em http://localhost:3000/api/docs
const openapi = new DocumentBuilder()
  .setTitle("Sistema Web de Gestão de Obras")
  .setVersion("0.1.0")
  .addBearerAuth()
  .build();
SwaggerModule.setup("api/docs", app, () => SwaggerModule.createDocument(app, openapi));

await app.listen(ambiente.PORTA_API, "127.0.0.1");
