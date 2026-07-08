import { buildApp } from './app.js';
import { env } from './infrastructure/config/env.js';

async function main() {
  const app = await buildApp();

  try {
    await app.listen({ port: env.apiPort, host: env.apiHost });
    console.log(`API running at http://${env.apiHost}:${env.apiPort}`);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

main();
