import { loadConfig } from '../src/config/env.js';
import { DEFAULT_HOST_ACCOUNTS, hashPassword } from '../src/config/hosts.js';
import { createSupabaseRepository } from '../src/db/repository.js';

async function main() {
  const config = loadConfig();
  const repo = createSupabaseRepository(config);

  if (!repo.isConfigured()) {
    console.error(
      'ERROR: SUPABASE_SERVICE_ROLE_KEY is missing. Set it in .env before running seed:hosts.'
    );
    process.exitCode = 1;
    return;
  }

  console.log(`Seeding ${DEFAULT_HOST_ACCOUNTS.length} host accounts to ${config.supabaseUrl}...`);

  const records = await Promise.all(
    DEFAULT_HOST_ACCOUNTS.map(async (host) => ({
      email: host.email.toLowerCase().trim(),
      display_name: host.displayName,
      password_hash: await hashPassword(host.password),
      role: host.role,
      is_active: true,
      updated_at: new Date().toISOString(),
    }))
  );

  const inserted = await repo.upsertHostAccounts(records);
  console.log(`Successfully seeded/updated ${inserted.length} host accounts:`);
  for (const row of inserted) {
    console.log(`  - ${row.email} (${row.display_name})`);
  }
}

main().catch((err) => {
  console.error('Failed to seed host accounts:', err.message);
  process.exitCode = 1;
});
