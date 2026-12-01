import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  await app.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
