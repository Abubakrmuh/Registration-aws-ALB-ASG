// Runs the form across two servers, changing server on every request.
// Memory sessions must lose the form. DynamoDB sessions must finish it, even
// when one server stops halfway. Uses a local DynamoDB stand-in, so no AWS account.
// Run: npm test
const { spawn } = require('child_process');
const assert = require('assert');
const dynalite = require('dynalite');
const { DynamoDBClient, CreateTableCommand } = require('@aws-sdk/client-dynamodb');

const DB = 'http://127.0.0.1:4567';
const aws = { AWS_REGION: 'us-east-1', AWS_ACCESS_KEY_ID: 'local', AWS_SECRET_ACCESS_KEY: 'local', AWS_ENDPOINT_URL_DYNAMODB: DB };
Object.assign(process.env, aws);
const running = [];

async function start(port, env) {
  const p = spawn('node', ['server.js'], { cwd: `${__dirname}/..`, env: { ...process.env, PORT: port, ...env }, stdio: ['ignore', 'ignore', 'inherit'] });
  running.push(p);
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return p; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`server on ${port} did not start`);
}

// Sends one form step and returns where the app sends the visitor next.
function visitor() {
  let cookie = '';
  return async (port, path, body) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: body ? 'POST' : 'GET', redirect: 'manual',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: body && new URLSearchParams(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { to: res.headers.get('location'), html: await res.text(), status: res.status };
  };
}
const one = { name: 'Sample Person', email: 'sample@example.com' };
const two = { address: 'Sample street', city: 'Addis Ababa' };

(async () => {
  const [a, b] = [4101, 4102];
  await Promise.all([start(a, { SESSION_TABLE: '' }), start(b, { SESSION_TABLE: '' })]);
  let go = visitor();
  assert.equal((await go(a, '/step1', one)).to, '/step2');
  assert.equal((await go(b, '/step2', two)).to, '/step1');
  console.log('PASS memory: changing server loses the form');
  go = visitor();
  await go(a, '/step1', one);
  assert.equal((await go(a, '/step2', two)).to, '/step3');
  console.log('PASS memory: staying on one server (sticky) keeps the form');

  await new Promise((r) => dynalite({ createTableMs: 0 }).listen(4567, '127.0.0.1', r));
  await new DynamoDBClient({}).send(new CreateTableCommand({
    TableName: 'sessions', BillingMode: 'PAY_PER_REQUEST',
    AttributeDefinitions: [{ AttributeName: 'sid', AttributeType: 'S' }],
    KeySchema: [{ AttributeName: 'sid', KeyType: 'HASH' }],
  }));
  await new Promise((r) => setTimeout(r, 200));
  const [c, d] = [4103, 4104];
  const [first] = await Promise.all([start(c, { SESSION_TABLE: 'sessions' }), start(d, { SESSION_TABLE: 'sessions' })]);
  go = visitor();
  assert.equal((await go(c, '/step1', one)).to, '/step2');
  assert.equal((await go(d, '/step2', two)).to, '/step3');
  assert.equal((await go(c, '/step3', { password: 'sample' })).to, '/confirm');
  console.log('PASS DynamoDB: the form continues on another server');
  first.kill();
  await new Promise((r) => first.on('exit', r));
  assert.match((await go(d, '/confirm')).html, /Sample Person/);
  assert.equal((await go(d, '/confirm', {})).to, '/complete');
  assert.match((await go(d, '/complete')).html, /Welcome, Sample Person/);
  console.log('PASS DynamoDB: the form finishes after the first server stops');
  assert.equal((await visitor()(d, '/step2')).to, '/step1');
  console.log('PASS DynamoDB: a new visitor starts at step 1');
})().then(() => 0, (e) => { console.error('FAIL', e.message); return 1; }).then((code) => {
  running.forEach((p) => p.kill());
  process.exit(code);
});
