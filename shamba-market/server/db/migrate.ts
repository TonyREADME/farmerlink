import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { pool } from './pool.js';

const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');

await pool.query(sql);

console.log('SHAMBA MARKET database schema is ready.');

await pool.end();