# Self-hosting AssembleOS

## Option 1: Node.js directly

Requirements: Node.js 20 or newer. No `npm install` needed — there are zero
runtime dependencies.

```bash
git clone https://github.com/rafixbo/assembleos.git
cd assembleos
ASSEMBLEOS_SECRET="$(openssl rand -hex 32)" \
ASSEMBLEOS_ADMIN_PASSWORD="choose-a-strong-password" \
npm start
# open http://localhost:4173
```

## Option 2: Docker

```bash
docker run -d --name assembleos \
  -p 4173:4173 \
  -v assembleos-data:/data \
  -e ASSEMBLEOS_SECRET="$(openssl rand -hex 32)" \
  -e ASSEMBLEOS_ADMIN_PASSWORD="choose-a-strong-password" \
  ghcr.io/rafixbo/assembleos:latest
```

Or build locally: `docker build -t assembleos .`

## First login

Seeded accounts (change the admin password via the environment variable
before first boot; demo organizer/attendee accounts exist for exploration —
delete or re-password them for a real deployment):

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@assembleos.local` | value of `ASSEMBLEOS_ADMIN_PASSWORD` (default `assemble-admin`) |
| Organizer | `maya@example.org` | `organizer-demo` |
| Attendee | `demo@example.org` | `attendee-demo` |

## Behind a reverse proxy (HTTPS)

Run AssembleOS on localhost and put Caddy or nginx in front:

```caddyfile
events.example.org {
    reverse_proxy 127.0.0.1:4173
}
```

Server-Sent Events (`/api/stream`) work through standard proxies; if your
proxy buffers responses, disable buffering for that path.

## Backups

Everything lives in one JSON file (`ASSEMBLEOS_DATA`, default
`data/assembleos.json`). Copy it on a schedule:

```bash
cp data/assembleos.json "backups/assembleos-$(date +%F).json"
```

Writes are atomic (write-temp-then-rename), so a copy taken at any moment is
a consistent snapshot.

## Upgrades

`git pull` (or pull the new Docker image) and restart. The data file format
is additive; new collections default to empty.
