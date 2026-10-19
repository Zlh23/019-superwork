import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function fixture(summary = 'A concise project feature summary.') {
  return {
    name: 'cache-fixture',
    summaryMarkdown: 'A small project for embedding cache tests.',
    sourceOwnership: {},
    environments: [{
      name: 'Backend',
      overview: { dependencies: 'Runtime dependency', communication: 'Local API', startup: 'Start the service' },
      domains: [{
        name: 'Search',
        introMarkdown: 'Semantic retrieval domain.',
        aspects: [{
          aspect: 'Vector Cache',
          featureGroups: [
            { title: 'Persistence', features: [{ summary, descriptionMarkdown: 'Reuse embeddings by document hash.' }] },
            { title: 'Interface', features: [{ summary: 'search(query)', descriptionMarkdown: 'Search the project.' }] },
          ],
        }],
      }],
    }],
  };
}

function runSearch(project, baseUrl, cacheDir) {
  const script = `
    const { searchProject } = await import('./src/Gateway/searchProject.ts');
    const result = await searchProject('cache-fixture', JSON.parse(process.env.SEARCH_FIXTURE), 'main', 'cache test query', undefined, 5);
    process.stdout.write(JSON.stringify(result));
  `;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      '--import', path.join(backendRoot, 'node_modules/tsx/dist/loader.mjs'),
      '--input-type=module', '--eval', script,
    ], {
      cwd: backendRoot,
      env: {
        ...process.env,
        TSX_TSCONFIG_PATH: path.join(backendRoot, 'tsconfig.json'),
        SEARCH_FIXTURE: JSON.stringify(project),
        ALPHA_EMBEDDING_BASE_URL: baseUrl,
        ALPHA_EMBEDDING_CACHE_DIR: cacheDir,
        ALPHA_EMBEDDING_BATCH_SIZE: '8',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code !== 0) reject(new Error(`search child failed (${code}): ${stderr}`));
      else resolve(JSON.parse(stdout));
    });
  });
}

test('persists document vectors across processes and re-embeds changed document hashes only', async (t) => {
  const cacheDir = await mkdtemp(path.join(os.tmpdir(), 'alpha-embedding-cache-'));
  const requests = { documentTexts: [], queryCount: 0 };
  const server = createServer(async (request, response) => {
    if (request.url === '/health') {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ready: true }));
      return;
    }
    if (request.url === '/info') {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        model: 'Qwen/Qwen3-Embedding-4B', revision: 'cache-test-revision', dimensions: 2560,
      }));
      return;
    }
    if (request.url !== '/v1/embeddings' || request.method !== 'POST') {
      response.writeHead(404).end();
      return;
    }
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw);
    const inputs = Array.isArray(body.input) ? body.input : [body.input];
    if (body.input_type === 'document') requests.documentTexts.push(...inputs);
    else requests.queryCount += 1;
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      data: inputs.map((_, index) => {
        const embedding = Array(2560).fill(0);
        embedding[index % embedding.length] = 1;
        return { index, embedding };
      }),
    }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(cacheDir, { recursive: true, force: true });
  });

  const first = await runSearch(fixture(), baseUrl, cacheDir);
  assert.equal(first.retrievalMode, 'hybrid');
  const initialDocumentEmbeddingCount = requests.documentTexts.length;
  assert.ok(initialDocumentEmbeddingCount > 0);
  assert.equal(requests.queryCount, 1);

  const second = await runSearch(fixture(), baseUrl, cacheDir);
  assert.equal(second.retrievalMode, 'hybrid');
  assert.equal(requests.documentTexts.length, initialDocumentEmbeddingCount, 'a fresh process should reuse persisted document vectors');
  assert.equal(requests.queryCount, 2, 'query vectors remain request-specific');

  const changed = await runSearch(fixture('A changed summary that requires a new document embedding.'), baseUrl, cacheDir);
  assert.equal(changed.retrievalMode, 'hybrid');
  assert.ok(requests.documentTexts.length > initialDocumentEmbeddingCount, 'changed content should be sent for embedding');
  assert.ok(requests.documentTexts.length < initialDocumentEmbeddingCount * 2, 'unchanged documents should continue using their cached vectors');

  const namespaces = await readdir(cacheDir);
  assert.equal(namespaces.length, 1);
  const namespace = path.join(cacheDir, namespaces[0]);
  const cacheFiles = await readdir(namespace);
  assert.equal(cacheFiles.length, initialDocumentEmbeddingCount);
  assert.equal((await stat(namespace)).mode & 0o777, 0o700);
  assert.equal((await stat(path.join(namespace, cacheFiles[0]))).mode & 0o777, 0o600);
  const serializedCache = await Promise.all(cacheFiles.map((file) => readFile(path.join(namespace, file), 'utf8')));
  assert.ok(serializedCache.every((record) => !record.includes('A concise project feature summary.')),
    'cache files store hashes and vectors, not plaintext project descriptions');
});
