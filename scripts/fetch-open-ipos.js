#!/usr/bin/env node
'use strict';

const path = require('node:path');
const { collectOpenIpos } = require('../src/ipo-fetcher');
const { resolveOutputDirectory, writeSnapshot } = require('../src/ipo-output');

function parseArguments(args) {
  let outputDirectory;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '--help' || argument === '-h') return { help: true };
    if (argument === '--output-dir') {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) throw new Error('--output-dir requires a value.');
      outputDirectory = value;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }
  return { outputDirectory };
}

function printHelp() {
  console.log([
    'Fetch currently open mainboard IPOs and write a JSON snapshot.',
    '',
    'Usage:',
    '  npm run ipo:fetch',
    '  node scripts/fetch-open-ipos.js',
    '  node scripts/fetch-open-ipos.js --output-dir /ipo-output',
    '',
    'The only supported alternate output directory is the fixed /ipo-output Docker mount.',
  ].join('\n'));
}

async function main(args = process.argv.slice(2)) {
  const options = parseArguments(args);
  if (options.help) {
    printHelp();
    return;
  }
  const projectRoot = path.resolve(__dirname, '..');
  const outputDirectory = resolveOutputDirectory(options.outputDirectory, projectRoot);
  const snapshot = await collectOpenIpos();
  const outputPath = await writeSnapshot(outputDirectory, snapshot);
  console.log(`Saved ${snapshot.openIpos.length} currently open mainboard IPO(s): ${outputPath}`);
}

if (require.main === module) {
  main().catch(error => {
    console.error(`IPO JSON generation failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { main, parseArguments };
