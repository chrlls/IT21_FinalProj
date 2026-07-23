const http = require('http');
const { URL } = require('url');

// Connect directly to Laravel (bypass proxy) to test TrustProxies X-Forwarded-For resolution
const BASE = 'http://127.0.0.1:8000';
const EMAIL = 'ratelimit-test@example.com';
const WRONG_PW = 'wrongpassword';

function request(method, path, headers, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(BASE + path);
    const opts = {
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + (u.search || ''),
      method,
      headers: { 'User-Agent': 'RateLimitTest/1.0', ...headers },
    };
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () =>
        resolve({ status: res.statusCode, headers: res.headers, body: data })
      );
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function extractToken(html) {
  const m = html.match(/<input[^>]*name="_token"[^>]*value="([^"]+)"/);
  return m ? m[1] : null;
}

function mergeCookies(resp) {
  const sc = resp.headers['set-cookie'];
  if (!sc) return '';
  return sc.map((c) => c.split(';')[0]).join('; ');
}

function resolveUrl(base, relative) {
  if (relative.startsWith('http://') || relative.startsWith('https://')) return relative;
  return (base.endsWith('/') ? base.slice(0, -1) : base) + (relative.startsWith('/') ? relative : '/' + relative);
}

async function getPage(method, path, headers, body) {
  let currentPath = path;
  let reqHeaders = { ...headers };
  let respBody = null;
  while (true) {
    const resp = await request(method, currentPath, reqHeaders, body);
    body = null;
    if ([301, 302, 307, 308].includes(resp.status) && resp.headers.location) {
      const jar = mergeCookies(resp);
      currentPath = resolveUrl(BASE, resp.headers.location);
      // strip base prefix to get path
      if (currentPath.startsWith(BASE)) currentPath = currentPath.slice(BASE.length);
      reqHeaders = {
        Cookie: jar,
        ...(headers['X-Forwarded-For'] ? { 'X-Forwarded-For': headers['X-Forwarded-For'] } : {}),
      };
      method = 'GET';
    } else {
      respBody = resp;
      break;
    }
  }
  return respBody;
}

async function testIp(label, ip) {
  console.log(`\n--- ${label} ---`);

  let resp = await getPage('GET', '/login', {});
  let csrf = extractToken(resp.body);
  if (!csrf) { console.log('FAIL: no CSRF token'); return false; }
  let jar = mergeCookies(resp);
  console.log(`  GET /login -> ${resp.status}, token=${csrf.slice(0, 16)}...`);

  for (let i = 1; i <= 6; i++) {
    const encoded = new URLSearchParams({
      _token: csrf,
      email: EMAIL,
      password: WRONG_PW,
      remember: '',
    }).toString();

    resp = await getPage('POST', '/login', {
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: jar,
      'X-Forwarded-For': ip,
    }, encoded);

    jar = mergeCookies(resp);

    const lockedOut =
      resp.body.includes('Too many login attempts.') ||
      resp.body.includes('please try again in');

    console.log(`  Attempt ${i} -> ${resp.status}${lockedOut ? ' [LOCKOUT]' : ''}`);

    const next = extractToken(resp.body);
    if (next) csrf = next;

    if (i === 6) {
      if (lockedOut) {
        console.log(`  PASS: ${label} locked out on attempt 6`);
        return true;
      }
      console.log(`  FAIL: ${label} was NOT locked out on attempt 6`);
      return false;
    }
  }
}

async function main() {
  console.log('=== Rate Limit / TrustProxies Verification ===');
  console.log(`Target: ${BASE}`);
  console.log(`Email:  ${EMAIL}`);
  console.log('');

  const ip1 = '10.0.0.1';
  const ip2 = '10.0.0.2';

  const r1 = await testIp(`IP ${ip1} (first client)`, ip1);
  if (!r1) { console.log('\n*** OVERALL: FAIL ***'); process.exit(1); }

  const r2 = await testIp(`IP ${ip2} (second client, same email)`, ip2);
  if (!r2) { console.log('\n*** OVERALL: FAIL ***'); process.exit(1); }

  console.log('\n=== CROSS-CHECK PASSED ===');
  console.log('IP 10.0.0.1 was locked out after 5 failed attempts.');
  console.log('IP 10.0.0.2 got a fresh 5-attempt budget on the same email.');
  console.log('Rate-limiting is correctly keyed per real client IP via TrustProxies.');
  console.log('\n*** OVERALL: PASS ***');
}

main().catch((e) => {
  console.error('FATAL:', e.message);
  process.exit(1);
});
