# Relay from an empty AWS account to the first release

Use this guide for a fresh installation with up to 20 light users. Run local
commands in Bash from the Relay repository root. Commands marked **EC2** run
inside an SSH session. Replace example values throughout. The default GHCR namespace is ghcr.io/pradeep-10x. Forks should set
RELAY_REGISTRY in the EC2 .env to ghcr.io/ followed by the lowercase owner.

```text
Browser ── HTTPS ──► Nginx on Ubuntu ─┬─ /auth, pages, assets → Next.js :3000
                                     └─ /api/v1, /socket.io, /ready → Express :5000
                                                                         ├─ Neon PostgreSQL
                                                                         └─ Upstash Redis

GitHub Actions → build images → test with temporary Postgres and Redis
               → publish to GHCR → EC2 pulls images → migrate Neon → start and verify
```

## 1. Choose a region, budget and domain

Use Mumbai (ap-south-1) for a primarily Indian audience. Start with a
t3.micro (2 vCPUs, 1 GiB RAM) and 20 GiB gp3. Check the AWS launch estimate
and set an email budget in Billing → Budgets. Include the public IPv4 cost
and check Neon and Upstash usage separately. Budget alerts can arrive after
usage accrues. Choose a hostname you control, e.g. relay.example.com.
You can use your existing DNS provider. HTTPS is needed for refresh cookies.

## 2. Create the managed services

1. In Neon create a project named relay, select a nearby region, and choose
   an empty database on the production branch. Open Connect. Select the same
   database and role for both URLs. Copy the full pooled URL (host contains
   -pooler) and then turn pooling off and copy the direct URL. Preserve the
   query parameters including TLS options. The migration role needs permission
   to create tables, indexes and types. The first deploy applies the committed
   Prisma migrations. Skip manual schema creation.
2. In Upstash create a regional Redis database near EC2. In Connect → TCP
   copy just the rediss:// URL including the username, password, host and
   port. Relay uses ioredis and Socket.IO pub/sub. REST credentials alone
   cannot connect this client.
3. Keep all three URLs in a password manager until step 6. If you use provider
   IP allowlists, allow the Elastic IP from step 3. CI uses disposable services.
   Check the providers' usage dashboards after real users start working.

## 3. Launch one EC2 instance

In EC2 → Launch instance, select Ubuntu Server 24.04 LTS, x86-64, t3.micro,
and 20 GiB gp3. Name it relay-production. Create an RSA key pair named
relay-admin and download the PEM once. Select a public subnet in the default
VPC with an internet gateway. You can disable auto-assign public IPv4 if
you associate the Elastic IP immediately.

Create a dedicated security group called relay-web. Keep default outbound
access. Set inbound TCP 22 to My IP (/32), TCP 80 and 443 to 0.0.0.0/0.
Only Nginx needs public web ports. Record the security group ID (sg-...).
Launch, then in EC2 → Elastic IPs allocate one address and associate it
with this instance. Wait for the EC2 status checks to pass.

At your DNS provider create an A record named relay pointing at this Elastic
IP, TTL 300. Use DNS-only mode initially. Remove any stale AAAA record for
this hostname if the server has no IPv6. For an apex domain use @ instead.

**Local** — replace the example IP and hostname with your own. Repeat the
exports in new terminal tabs. The DNS lookup should show your Elastic IP.

```bash
export RELAY_IP=203.0.113.10
export RELAY_DOMAIN=relay.example.com
mkdir -p ~/.ssh
mv ~/Downloads/relay-admin.pem ~/.ssh/
chmod 600 ~/.ssh/relay-admin.pem
getent ahostsv4 "$RELAY_DOMAIN"
ssh -i ~/.ssh/relay-admin.pem ubuntu@"$RELAY_IP"
```

Verify the host key fingerprint against the SSH host key fingerprints in
EC2 → Monitor and troubleshoot → Get system log before accepting it.
If your home IP changes, update the My IP rule.

## 4. Prepare Ubuntu

**EC2** — check for ubuntu, x86_64 and about 1 GiB RAM. On a fresh host
with no swap, create 2 GiB swap for short memory spikes. Run the swap block
once. Skip it if swapon already lists a swap file.

```bash
whoami
uname -m
free -h
sudo swapon --show
df -h /
```

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

**EC2** — install Nginx, Certbot and Docker from Docker's Ubuntu repository.

```bash
sudo apt update
sudo apt install -y ca-certificates curl nginx certbot python3-certbot-nginx openssl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<'EOF'
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: noble
Components: stable
Architectures: amd64
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker nginx
sudo usermod -aG docker ubuntu
install -d -m 700 ~/relay
exit
```

**Local** — reconnect so the group membership takes effect.

```bash
ssh -i ~/.ssh/relay-admin.pem ubuntu@"$RELAY_IP"
```

**EC2** — confirm Docker runs without sudo. Use Compose 2.20.2 or newer.

```bash
docker version
docker compose version
sudo nginx -t
```

## 5. Copy the deployment files and enable HTTPS

**Local, second terminal** — run from the repo root with RELAY_IP and
RELAY_DOMAIN set as in step 3. Use the root compose.yaml for this deployment.

```bash
scp -i ~/.ssh/relay-admin.pem compose.yaml deploy/start.sh deploy/relay.conf deploy/env.example ubuntu@"$RELAY_IP":relay/
```

**EC2** — replace the hostname here too. Shell variables stay on the machine
where you set them. Wait for DNS to resolve to this instance before Certbot.

```bash
cd ~/relay
export RELAY_DOMAIN=relay.example.com
getent ahostsv4 "$RELAY_DOMAIN"
sed "s/relay.example.com/$RELAY_DOMAIN/g" relay.conf | sudo tee /etc/nginx/conf.d/relay.conf >/dev/null
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d "$RELAY_DOMAIN" --redirect
sudo certbot renew --dry-run
```

Enter a working email when prompted. A 502 at this stage is expected while
both app ports are empty. If certificate issuance fails, check the DNS A
record and inbound port 80 before continuing. The workflow only copies
compose.yaml and start.sh. Apply subsequent Nginx changes separately,
preserving the HTTPS settings Certbot installed.

## 6. Create production secrets once

**EC2** — run once in ~/relay. The guard preserves existing credentials.

```bash
cd ~/relay
umask 077
if [ ! -e .env ]; then
  cp env.example .env
  for key in JWT_ACCESS_SECRET JWT_REFRESH_SECRET; do
    echo "$key=$(openssl rand -hex 32)" >> .env
  done
fi
chmod 600 .env
nano .env
```

Set CLIENT_ORIGIN to your exact HTTPS origin without a trailing slash.
Uncomment DATABASE_URL (Neon pooled), DIRECT_URL (Neon direct) and
REDIS_URL (Upstash TCP). Replace the sample URLs completely and retain the
single quotes around each URL. Leave the generated JWT lines at the bottom.
Save with Ctrl+O, Enter, Ctrl+X. Keep credentials off GitHub and out of chat.

Optional Google login requires GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and
GOOGLE_REDIRECT_URI. Register the exact HTTPS /api/v1/auth/google/callback
URL with Google. For file storage fill all four R2 fields. Email and
password login can be tested first.

```bash
docker compose config --quiet
```

Success is silent. Plain docker compose config prints interpolated secrets.
Only the deployment files and .env are needed on EC2. The images are built
elsewhere, so the host can run without a source checkout.

## 7. First deployment with GitHub Container Registry

**GitHub** — push the workflow and Compose changes to master. Open Actions →
Relay and wait for the test job to pass. Copy the full release tag from the
run summary. Only successful master builds publish images. The deploy job
stays disabled until EC2_AUTO_DEPLOY is set to true. Keep SSH restricted to
your IP for the first deployment.

**Local** — copy the matching deployment files to the prepared server from
the same checkout. Leave the existing production .env on EC2.

```bash
scp -i ~/.ssh/relay-admin.pem compose.yaml deploy/start.sh ubuntu@"$RELAY_IP":relay/
```

**EC2** — for private packages use a GitHub personal access token (classic)
with only read:packages and an account that can read both packages. Use an
expiring token. See [GitHub's registry guide](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry).
Run login as the same user that runs Compose. Docker persists the login in
the user's Docker configuration. Enter the token at the password prompt.

```bash
docker login ghcr.io -u YOUR_GITHUB_USERNAME
cd ~/relay
export RELAY_TAG=PASTE_FULL_RELEASE_TAG
docker compose config --images
docker compose pull && bash start.sh
unset RELAY_TAG
```

Confirm both images show the same full release tag before pulling. The SSH
workflow uses this same registry login for future deployments.

The script runs Prisma migrations against DIRECT_URL in a temporary backend
container. It then starts both app containers, checks /ready and /auth and
records the tag in .env after success. The running backend uses DATABASE_URL.

## 8. Verify the release

**EC2**

```bash
cd ~/relay
docker compose ps
curl -fsS http://127.0.0.1:5000/ready
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/auth
docker stats --no-stream
free -h
```

Expect two healthy containers, ready database and Redis status, and HTTP 200.
The readiness endpoint reports application connection state. Exercise a real
database query too. **Local**, run:

```bash
curl -fsS "https://$RELAY_DOMAIN/ready"
curl -fsS -o /dev/null -w '%{http_code}\n' "https://$RELAY_DOMAIN/auth"
```

Register a user, create a workspace and project, add an issue, reload and
confirm it persists. Try a second browser session on a shared board. Check
memory again during a deploy and active use. Sustained swap usage, slow
responses or out-of-memory kills justify moving to t3.small.

## 9. Give GitHub Actions SSH access

GitHub's hosted runner has its own outbound IP. The existing workflow needs
a route to port 22. Below is one low-cost option using a temporary /32 rule
on the dedicated relay-web group. This requires the workflow edits in step
10 before merging to master. Restrict master changes to trusted maintainers.
The deployment key gives Docker access, which carries host-level privileges.

**Local** — create a dedicated key. Use an empty passphrase for this automated
key. Keep the administrator PEM separate.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/relay-actions -C relay-actions
ssh -i ~/.ssh/relay-admin.pem ubuntu@"$RELAY_IP" 'cat >> ~/.ssh/authorized_keys' < ~/.ssh/relay-actions.pub
ssh -i ~/.ssh/relay-admin.pem ubuntu@"$RELAY_IP" 'cat /etc/ssh/ssh_host_ed25519_key.pub'
```

In GitHub → repository → Settings → Secrets and variables → Actions, create
these repository **secrets**:

| Name | Value |
|---|---|
| EC2_HOST | Elastic IP alone |
| EC2_USER | ubuntu |
| EC2_SSH_KEY | Entire private file ~/.ssh/relay-actions including both boundary lines |
| EC2_KNOWN_HOSTS | One line containing the Elastic IP, a space, then ssh-ed25519 and the server's public key from the last command |

The known_hosts entry looks like `203.0.113.10 ssh-ed25519 AAAA...`.
Use the actual IP and key. Keep provider credentials in the EC2 .env.

## 10. Allow the deployment runner temporarily

**AWS console** — in IAM → Identity providers, add OpenID Connect if missing.
Use https://token.actions.githubusercontent.com and audience sts.amazonaws.com.
Create an IAM role for web identity named RelayGithubDeploy. Use your GitHub
organization or username, repository Relay and branch master. Confirm its
trust policy under Trust relationships. Replace ACCOUNT_ID with your 12-digit
AWS account number, and use the exact repository subject for master. For
legacy GitHub subjects this looks like:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": {
      "Federated": "arn:aws:iam::ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com"
    },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": {
        "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
        "token.actions.githubusercontent.com:sub": "repo:Pradeep-10x/Relay:ref:refs/heads/master"
      }
    }
  }]
}
```

For repositories using immutable subjects, use the exact owner and repo IDs
from GitHub's OIDC configuration. See [GitHub subject formats](https://docs.github.com/en/actions/reference/security/oidc).
Keep the branch restriction. Add an inline permissions policy under the role's
Permissions tab. Replace the region, account and group ID with your values.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["ec2:AuthorizeSecurityGroupIngress", "ec2:RevokeSecurityGroupIngress"],
    "Resource": "arn:aws:ec2:ap-south-1:ACCOUNT_ID:security-group/sg-EXAMPLE"
  }]
}
```

This role can change inbound rules on the chosen group. Use it only for this
instance. In GitHub Settings → Secrets and variables → Actions → Variables add
AWS_DEPLOY_ROLE (the role ARN), AWS_REGION (e.g. ap-south-1), and EC2_SG_ID.

**Local** — edit .github/workflows/main.yml before pushing. Under the
`deploy:` job at the same level as `needs:`, add:

```yaml
    permissions:
      contents: read
      id-token: write
```

Insert these two steps immediately before the existing Install tested images
and migrate step. The runner obtains short-lived AWS credentials and allows
its own public IPv4 address for SSH.

```yaml
      - uses: aws-actions/configure-aws-credentials@v5
        with:
          role-to-assume: ${{ vars.AWS_DEPLOY_ROLE }}
          aws-region: ${{ vars.AWS_REGION }}
      - name: Allow runner SSH
        id: ingress
        env:
          GROUP_ID: ${{ vars.EC2_SG_ID }}
        run: |
          ip=$(curl -4fsS https://checkip.amazonaws.com)
          aws ec2 authorize-security-group-ingress --group-id "$GROUP_ID" \
            --protocol tcp --port 22 --cidr "$ip/32"
          echo "ip=$ip" >> "$GITHUB_OUTPUT"
```

Append this final step to the deploy job, aligned with the other steps:

```yaml
      - name: Remove runner SSH rule
        if: always() && steps.ingress.outputs.ip != ''
        env:
          GROUP_ID: ${{ vars.EC2_SG_ID }}
          RUNNER_IP: ${{ steps.ingress.outputs.ip }}
        run: |
          aws ec2 revoke-security-group-ingress --group-id "$GROUP_ID" \
            --protocol tcp --port 22 --cidr "$RUNNER_IP/32"
```

After the first run or a hard cancellation, check the security group. Remove
any leftover runner SSH entry. AWS security group rules have no automatic TTL.

## 11. Enable automatic deployment

After steps 9 and 10, merge your temporary SSH access workflow changes into
master and verify CI. Under Settings → Secrets and variables → Actions →
Variables, set the repository variable EC2_AUTO_DEPLOY to true. Select
Actions → Relay → Run workflow → master. Check both jobs and repeat step 8.
The runner copies compose.yaml and start.sh over SSH. EC2 pulls both images
from GHCR using the commit tag and runs the deployment script. Application
credentials stay in ~/relay/.env. Set EC2_AUTO_DEPLOY to false to pause
automatic deployment while continuing to publish releases.

## 12. Operations and recovery

**EC2** — run from ~/relay. Inspect logs privately and redact credentials
or user data before sharing excerpts.

```bash
cd ~/relay
docker compose ps -a
docker compose logs --tail 80 backend
docker compose logs --tail 80 frontend
sudo tail -n 30 /var/log/nginx/error.log
docker system df
df -h /
free -h
```

| Symptom | First check |
|---|---|
| SSH timeout | IP, public subnet, port 22 source, runner rule |
| Permission denied (publickey) | ubuntu username and matching public key in authorized_keys |
| AWS role rejected | Exact GitHub subject, audience, trust policy, region and role ARN |
| 502 | Local /auth and /ready, container logs and Nginx upstream ports |
| Prisma migration failure | DIRECT_URL, selected database and migration history |
| Redis disconnected | rediss:// TCP credentials and Upstash access rules |
| Session fails after login | HTTPS, CLIENT_ORIGIN and browser cookies |
| OAuth or attachments fail | Optional Google or R2 settings from step 6 |

Update .env with nano, then use the Compose command below
to apply changed environment settings.

```bash
docker compose up -d --no-build --wait
```

Each deploy adds image tags. Check docker image ls regularly and retain
the current and previous working releases. Remove individual obsolete tags
with docker image rm after confirming which release is active. Check Neon
restore history before schema changes. On a failed release, inspect the
database migration status and images before rolling back. If both previous
images are still present and the schema is compatible, substitute the previous
successful Git commit SHA below.

```bash
RELAY_TAG=PREVIOUS_COMMIT_SHA bash start.sh
```

This reruns pending migrations from that image and restarts the applications.
It cannot undo a schema change. Production updates may briefly interrupt
traffic. On permanent shutdown, review the EC2 disk, release unused Elastic
IPs and review external provider plans for remaining charges.
