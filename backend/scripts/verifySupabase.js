import { loadConfig } from '../src/config/env.js';
import { createSupabaseRepository } from '../src/db/repository.js';

async function main() {
  const config = loadConfig();
  const repo = createSupabaseRepository(config);

  if (!repo.isConfigured()) {
    console.error('Supabase NOT configured: SUPABASE_SERVICE_ROLE_KEY is empty.');
    process.exitCode = 1;
    return;
  }

  console.log(`Checking Supabase connectivity at ${config.supabaseUrl}...`);
  const summary = await repo.getSummaryStats();
  const host1 = await repo.findHostByEmail('host1@nxgen.edu');

  console.log('Supabase check passed!');
  console.log('Registration summary:', summary);
  console.log('host1@nxgen.edu seeded:', Boolean(host1));
}

main().catch((err) => {
  console.error('Supabase verification failed:', err.message);
  process.exitCode = 1;
});
