const express = require('express');
const session = require('express-session');
const path = require('path');
const os = require('os');
const http = require('http');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// IMPORTANT FOR THE LAB:
// This uses the default in-memory session store. Session data lives ONLY on
// the instance that created it. If the load balancer sends the next request
// to a different instance, that instance has never heard of this session,
// and the multi-step form breaks. This is intentional -- it's what makes
// sticky sessions necessary to observe in this demo.
app.use(session({
  secret: 'sticky-session-demo-secret-change-me',
  resave: false,
  saveUninitialized: true,
  cookie: { maxAge: 1000 * 60 * 30 } // 30 minutes
}));

// Fetch this instance's private IP from EC2 instance metadata (IMDSv2).
// Falls back to the OS hostname when metadata isn't reachable (e.g. local dev).
function getInstanceIp() {
  return new Promise((resolve) => {
    const tokenReq = http.request(
      {
        host: '169.254.169.254',
        path: '/latest/api/token',
        method: 'PUT',
        headers: { 'X-aws-ec2-metadata-token-ttl-seconds': '21600' },
        timeout: 500,
      },
      (tokenRes) => {
        let token = '';
        tokenRes.on('data', (chunk) => (token += chunk));
        tokenRes.on('end', () => {
          const ipReq = http.request(
            {
              host: '169.254.169.254',
              path: '/latest/meta-data/local-ipv4',
              method: 'GET',
              headers: { 'X-aws-ec2-metadata-token': token },
              timeout: 500,
            },
            (ipRes) => {
              let ip = '';
              ipRes.on('data', (chunk) => (ip += chunk));
              ipRes.on('end', () => resolve(ip || os.hostname()));
            }
          );
          ipReq.on('error', () => resolve(os.hostname()));
          ipReq.end();
        });
      }
    );
    tokenReq.on('error', () => resolve(os.hostname()));
    tokenReq.end();
  });
}

// Attach instance IP + session id to every response so views can display them
app.use(async (req, res, next) => {
  res.locals.instanceIp = await getInstanceIp();
  res.locals.sessionId = req.sessionID;
  next();
});

app.get('/', (req, res) => res.redirect('/step1'));

// Step 1: name + email
app.get('/step1', (req, res) => {
  res.render('step1', { data: req.session.step1 || {} });
});
app.post('/step1', (req, res) => {
  req.session.step1 = { name: req.body.name, email: req.body.email };
  res.redirect('/step2');
});

// Step 2: address (requires step1 session data to exist)
app.get('/step2', (req, res) => {
  if (!req.session.step1) return res.redirect('/step1');
  res.render('step2', { data: req.session.step2 || {} });
});
app.post('/step2', (req, res) => {
  if (!req.session.step1) return res.redirect('/step1');
  req.session.step2 = { address: req.body.address, city: req.body.city };
  res.redirect('/step3');
});

// Step 3: password (requires step2 session data to exist)
app.get('/step3', (req, res) => {
  if (!req.session.step2) return res.redirect('/step1');
  res.render('step3', {});
});
app.post('/step3', (req, res) => {
  if (!req.session.step2) return res.redirect('/step1');
  req.session.step3 = { passwordSet: true };
  res.redirect('/confirm');
});

// Confirmation: shows everything collected so far
app.get('/confirm', (req, res) => {
  if (!req.session.step1 || !req.session.step2 || !req.session.step3) {
    return res.redirect('/step1');
  }
  res.render('confirm', { step1: req.session.step1, step2: req.session.step2 });
});
app.post('/confirm', (req, res) => {
  if (!req.session.step1) return res.redirect('/step1');
  req.session.registeredAt = new Date().toISOString();
  res.redirect('/complete');
});

app.get('/complete', (req, res) => {
  if (!req.session.step1) return res.redirect('/step1');
  res.render('complete', {
    step1: req.session.step1,
    registeredAt: req.session.registeredAt,
  });
});

// Simple health check endpoint for the ALB target group
app.get('/health', (req, res) => res.status(200).send('OK'));

app.listen(PORT, () => console.log(`Registration demo listening on port ${PORT}`));
