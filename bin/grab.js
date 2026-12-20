#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { main } from '../src/cli.js';

main(process.argv.slice(2)).then((code) => {
  const exitCode = typeof code === 'number' ? code : 0;
  if (process.env.GRAB_RESULT_FILE) {
    try {
      writeFileSync(process.env.GRAB_RESULT_FILE, String(exitCode));
    } catch {}
  }
  process.exitCode = exitCode;
});
