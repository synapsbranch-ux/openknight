# Railway

Template: <https://railway.com/deploy/openknight> (code `openknight`).

Two services in one project:

| Service | Source | Notes |
|---|---|---|
| `openknight` | this repo, `Dockerfile`, `railway.toml` | health check `/health`, one replica, public domain generated |
| `Postgres` | Railway PostgreSQL image + volume at `/var/lib/postgresql/data` | reached over the private network |

App variables (all pre-filled, nothing for the deployer to type):

```
NODE_ENV=production
DATABASE_URL=${{Postgres.DATABASE_URL}}
BETTER_AUTH_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
BETTER_AUTH_SECRET=${{secret(32)}}
APP_NAME=OpenKnight
ALLOW_REGISTRATION=true
```

`TRUST_PROXY` defaults to 1 on Railway. Optional: `DEFAULT_ELO`, `ELO_K_FACTOR`, `INVITE_EXPIRATION_MINUTES`, `APP_TAGLINE`, `SOURCE_URL` (see README).

## How the template was made

1. Deployed the app + Postgres in a project, then `railway templates create` (equivalent to the dashboard's *Generate Template*).
2. In the template editor, set the variable defaults above (the generated draft carries no values), then `railway templates publish`.

Railway does not support changing the template editor's variables through the CLI/GraphQL API; edit them in the dashboard editor.
Backups: enable volume backups for the Postgres service in the Railway dashboard (Settings → Backups).
