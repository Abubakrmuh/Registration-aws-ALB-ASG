# Sticky Session Registration Demo

A 3-step registration form (name/email → address → password → confirm) that
stores progress in an **in-memory session** on whichever EC2 instance handles
the request. Each page shows the serving instance's private IP and session ID,
so you can visually confirm whether sticky sessions are keeping you pinned to
one instance across the flow.

- Sticky sessions **ON** → same instance IP shown on every step, form completes normally.
- Sticky sessions **OFF** → IP may change mid-flow, and if it does, the app
  redirects you back to Step 1 because the new instance never saw your earlier
  session data. That's the failure sticky sessions exist to prevent.

## 1. Push this code to your own GitHub repo

```bash
cd registration-app
git init
git add .
git commit -m "Initial commit - sticky session registration demo"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPO.git
git push -u origin main
```

## 2. Point the deploy script at your repo

Edit `deploy/user-data.sh` and replace the placeholder:

```
GITHUB_REPO="https://github.com/YOUR-USERNAME/YOUR-REPO.git"
```

## 3. Deploy on AWS (ELB + ASG + Target Group)

1. **Target group** — Create one (or reuse your existing one). Protocol HTTP,
   port 80, health check path `/health` (this app exposes that route so the
   ALB can confirm it's actually serving, not just that the OS is up).
2. **Launch template** — Create a new one (or a new version of your existing
   one). Paste the full contents of `deploy/user-data.sh` into the User data
   field. Keep the same AMI (Amazon Linux 2023), instance type, and security
   group (port 80 inbound from the ALB's SG, port 22 from Instance Connect).
3. **Auto Scaling Group** — Attach it to the launch template, select the same
   subnets/AZs as your ALB, attach to the target group from step 1, turn on
   ELB health checks, set desired/min/max capacity.
4. **Load balancer** — Reuse your existing ALB, or create one with an
   HTTP:80 listener forwarding to the target group.
5. **Enable sticky sessions** — Target group → Attributes → Edit → turn on
   Stickiness → "Load balancer generated cookie" → set a duration (e.g. 1 hour) → Save.
6. Browse to the ALB's DNS name and walk through the registration flow. Watch
   the instance banner at the top of each page.
7. **To see it fail on purpose**, go back and turn stickiness OFF, then repeat
   the flow with several browser refreshes/new tabs between steps — with
   multiple instances behind the ALB you should eventually see the session
   break.

## 4. Pushing updates later

After changing code locally:

```bash
git add .
git commit -m "describe your change"
git push
```

Then either:
- Launch new ASG instances (they'll `git clone` fresh code automatically via
  User Data), or
- SSH/Instance Connect into a running instance and run `deploy/redeploy.sh`
  to pull and restart in place.

## Local testing (optional)

```bash
npm install
PORT=3000 npm start
```

Visit `http://localhost:3000`. Outside of EC2, the instance-IP banner falls
back to your machine's hostname since there's no instance metadata service
to query.

## DynamoDB sessions (this branch)

Sticky sessions keep a visitor on one server, but if that server stops, the form
is lost. With `SESSION_TABLE` set, sessions are kept in a DynamoDB table
(`session-store.js`), so any server can continue the form and sticky sessions are
no longer needed. Without it, the app works exactly as described above.

- Test on your own computer, without an AWS account: `npm install && npm test`.
- `deploy/cloudformation.yaml` creates everything: load balancer, Auto Scaling
  group, DynamoDB table and a role that can only use that table. It has been
  checked with `cfn-lint` but not yet deployed. AWS charges for the load balancer
  and servers while they run. Delete the stack to stop the cost.
