import { buildApp } from './app.js';

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
const app = await buildApp({ dbFilename: process.env.DB_PATH ?? 'data/app.db' });

try {
  await app.listen({ port, host });
  console.log(`设备借用系统已启动：http://${host}:${port}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
