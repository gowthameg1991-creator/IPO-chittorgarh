'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { getIstDateParts, formatIsoDate } = require('./ipo-data');

const DOCKER_OUTPUT_DIRECTORY = '/ipo-output';

function resolveOutputDirectory(outputArgument, projectRoot, platform = process.platform) {
  const defaultDirectory = path.resolve(projectRoot, 'data', 'daily');
  if (outputArgument === undefined) return defaultDirectory;

  if (platform !== 'win32' && outputArgument === DOCKER_OUTPUT_DIRECTORY) {
    return DOCKER_OUTPUT_DIRECTORY;
  }
  if (path.isAbsolute(outputArgument) || outputArgument.includes('\0')) {
    throw new Error('Output directory must be the project data/daily directory or the fixed /ipo-output Docker mount.');
  }
  const resolved = path.resolve(projectRoot, outputArgument);
  if (resolved !== defaultDirectory) {
    throw new Error('Output directory must be data/daily; arbitrary output paths are not allowed.');
  }
  return resolved;
}

function snapshotFilename(now = new Date(), uniqueId = randomUUID()) {
  const parts = getIstDateParts(now);
  const date = formatIsoDate(parts);
  const time = `${String(parts.hour).padStart(2, '0')}-${String(parts.minute).padStart(2, '0')}-${String(parts.second).padStart(2, '0')}-${String(now.getMilliseconds()).padStart(3, '0')}`;
  return `ipo-open-mainboard-${date}_${time}_IST-${uniqueId.slice(0, 8)}.json`;
}

async function writeSnapshot(outputDirectory, snapshot, now = new Date()) {
  await fs.mkdir(outputDirectory, { recursive: true });
  const filename = snapshotFilename(now);
  const destination = path.join(outputDirectory, filename);
  const temporary = path.join(outputDirectory, `.${filename}.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
    await fs.rename(temporary, destination);
  } catch (error) {
    try {
      await fs.rm(temporary, { force: true });
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], `Could not write IPO JSON snapshot or clean up its temporary file: ${error.message}`);
    }
    throw new Error(`Could not write IPO JSON snapshot: ${error.message}`);
  }
  return destination;
}

module.exports = { DOCKER_OUTPUT_DIRECTORY, resolveOutputDirectory, snapshotFilename, writeSnapshot };
