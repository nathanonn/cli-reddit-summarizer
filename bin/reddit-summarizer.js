#!/usr/bin/env node

try {
  const { main } = await import('../dist/src/cli.js');
  await main(process.argv);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}
