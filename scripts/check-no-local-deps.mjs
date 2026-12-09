import { readFile } from 'node:fs/promises';

const manifestPaths = ['package.json', 'package-lock.json'];
const localSpecifier = /^(?:file:|link:)/i;
const localPath = /^(?:[A-Za-z]:[\\/]|\\\\|\/|\.\.?[\\/])/;
const issues = [];

for (const path of manifestPaths) {
  let content;

  try {
    content = await readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  } catch (error) {
    issues.push(`${path}: could not read (${error.message})`);
    continue;
  }

  let manifest;
  try {
    manifest = JSON.parse(content);
  } catch (error) {
    issues.push(`${path}: invalid JSON (${error.message})`);
    continue;
  }

  if (path === 'package.json') {
    for (const section of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
      for (const [name, specifier] of Object.entries(manifest[section] ?? {})) {
        if (typeof specifier === 'string' && (localSpecifier.test(specifier) || localPath.test(specifier))) {
          issues.push(`${path}: ${section}.${name} uses local path "${specifier}"`);
        }
      }
    }
    continue;
  }

  for (const [key, entry] of Object.entries(manifest.packages ?? {})) {
    const values = [entry?.version, entry?.resolved].filter((value) => typeof value === 'string');
    if (entry?.link === true || values.some((value) => localSpecifier.test(value) || localPath.test(value))) {
      issues.push(`${path}: packages["${key}"] uses a local path`);
    }
  }

  const visitLegacyDependencies = (dependencies, parent = 'dependencies') => {
    for (const [name, entry] of Object.entries(dependencies ?? {})) {
      const location = `${parent}.${name}`;
      for (const value of [entry?.version, entry?.resolved]) {
        if (typeof value === 'string' && (localSpecifier.test(value) || localPath.test(value))) {
          issues.push(`${path}: ${location} uses local path "${value}"`);
        }
      }
      visitLegacyDependencies(entry?.dependencies, `${location}.dependencies`);
    }
  };
  visitLegacyDependencies(manifest.dependencies);
}

if (issues.length > 0) {
  console.error('Local dependency references found:');
  for (const issue of issues) console.error(`- ${issue}`);
  process.exitCode = 1;
} else {
  console.log('No local dependency references found in package.json or package-lock.json.');
}


