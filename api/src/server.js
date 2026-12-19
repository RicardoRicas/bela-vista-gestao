import { criarApp } from './app.js';
import { config } from './lib/config.js';
import { migrate } from '../db/migrate.js';

await migrate();
const app = await criarApp();
await app.listen({ port: config.port, host: '0.0.0.0' });
