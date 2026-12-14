import { existsSync } from 'node:fs';

// Load backend/.env (Node >= 20.12). CI can provide env vars directly instead.
if (existsSync('.env')) process.loadEnvFile('.env');
