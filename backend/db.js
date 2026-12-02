const { Pool } = require('pg');
require('dotenv').config();

const storageMode = String(process.env.STORAGE_MODE || 'supabase').toLowerCase();
const databaseUrl = process.env.DATABASE_URL;

if (['supabase', 'postgres'].includes(storageMode) && !databaseUrl) {
  throw new Error('DATABASE_URL is required when STORAGE_MODE is supabase');
}

const pool = new Pool({ connectionString: databaseUrl });

module.exports = pool;