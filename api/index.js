import { config } from '../src/config.js';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { upstash } from '../src/kv.js';

const app = createApp(openDb(upstash(), config.freeSearches));
export const GET = app;
export const POST = app;
