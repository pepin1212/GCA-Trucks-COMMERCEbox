# Keep-alive Supabase V2 (anti-pause Free)

Le plan Free pause un projet après **7 jours sans activité** sur la base.
Comme sur GCA-démo, un workflow GitHub Actions interroge PostgREST **chaque jour** pour compter comme activité Postgres.

## Workflow

Fichier : `.github/workflows/supabase-v2-keepalive.yml`

- Cron : `0 7 * * *` (07:00 UTC)
- Déclenchement manuel : Actions → **Supabase V2 Keep-Alive** → Run workflow
- Requête : `GET /rest/v1/v2_store?select=user_id&limit=1` (pas `/auth/v1/health`)

## Secrets GitHub à définir

Dans le dépôt **GCA-Trucks-COMMERCEbox** → Settings → Secrets and variables → Actions :

| Secret | Valeur |
|--------|--------|
| `SUPABASE_V2_URL` | URL du projet V2, ex. `https://….supabase.co` |
| `SUPABASE_V2_ANON_KEY` | Clé publishable `sb_publishable_…` **ou** anon JWT legacy |

Noms préfixés `V2` pour ne pas confondre avec un éventuel coffre V1.
Ne jamais committer ces valeurs dans le code.

## Après merge

1. Ajouter les deux secrets (valeurs du dashboard Supabase projet V2).
2. Lancer une fois le workflow à la main pour vérifier HTTP 200.
3. Laisser le cron tourner.

`APP_BUILD` n’est pas concerné (pas de changement app).
