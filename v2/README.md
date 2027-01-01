# COMMERCEbox V2

Copie isolée de l’app (ne modifie pas V1 à la racine du repo).

- **Auth** e-mail/mot de passe obligatoire
- **Cloud-first** : toujours pull cloud au démarrage avant affichage ; un drapeau local ne saute plus ce chargement ; échec = lecture seule
- **Verrou 1 appareil** (heartbeat cloud + prise forcée si appareil perdu)
- **Autosave cloud** debounced (~1,2 s) vers un projet Supabase Free dédié
- **Rechargement cloud** au focus / si révision en retard / après prise de session (+ 2ᵉ pull ~3 s)
- **Push seulement si édition locale** (pas de republication automatique après un pull)
- **Vues sync** : filtres / tris Plan · IMMAT · Marché · Tournées (scroll local)
- **Hors ligne** : lecture seule (pas de file locale)
- **Anti-écrasement** : refuse de pousser une base vide si un snapshot cloud existe ; en conflit le cloud gagne (CAS révision)
- **SYNC** : révision + « à jour » / « en retard » (n° affiché seulement après apply)
- **Secours** : export JSON manuel
- **Import one-shot** JSON v9 V1 → V2
- Stockage local préfixé `daf_v2_*` (pas de collision avec V1 sur le même domaine Pages)

## Docs

- [Guide utilisateur](docs/guide-utilisateur-v2.md)
- [SQL + RLS](docs/supabase-v2-rls.sql)
- [Compte lecteur (lecture seule)](docs/compte-lecteur.md)
- [Keep-alive Supabase (anti-pause Free)](docs/supabase-keepalive.md)

## Config cloud

Projet V2 déjà renseigné dans `index.html` (`URL_` + clé publishable `sb_publishable_…`).  
Client = `fetch` REST (pas supabase-js) — même modèle que V1 ; la publishable key suffit.

Keep-alive (cron GitHub) : secrets repo `SUPABASE_V2_URL` + `SUPABASE_V2_ANON_KEY` — voir [docs/supabase-keepalive.md](docs/supabase-keepalive.md).

SheetJS est chargé depuis `../xlsx.full.min.js` (partagé avec V1).
