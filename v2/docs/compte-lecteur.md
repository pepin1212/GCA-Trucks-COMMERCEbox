# Compte lecteur COMMERCEbox V2

Accès **lecture seule** au coffre cloud V2, pour les agents, sans export JSON à chaque fois.
L’app V2 en production **ne change pas**. V1 n’est pas concernée.

Ne jamais coller dans le chat : mot de passe, jeton, clé `service_role`, ni identifiant utilisateur réel.

## Ce que ça autorise

- Un **deuxième** compte Supabase V2 lit (`SELECT`) uniquement les lignes `v2_store` et `v2_parts` d’Alain.
- Ce compte **ne peut pas** `INSERT`, `UPDATE` ni `DELETE`.
- Il ne prend **pas** le verrou appareil, ne modifie **pas** `active_device_id` ni `heartbeat_at`.
- L’accès lecture/écriture d’Alain et le verrou 1 appareil restent inchangés.

## Ce que ça n’autorise pas

- Ouvrir `https://…/v2/` et se connecter avec le compte lecteur (l’app n’a pas de mode lecteur).
- Utiliser le mot de passe d’Alain, ni une clé `service_role`.
- Toute écriture cloud, « Forcer sync », réparation, import.

## Étapes pour Alain (une fois)

1. Ouvrir le projet Supabase **V2** (pas V1) → **Authentication** → **Users** → **Add user**.
2. Créer le compte lecteur (e-mail dédié + mot de passe). Cocher la confirmation e-mail si l’écran le propose, pour que le compte puisse se connecter.
3. **SQL Editor** → New query → coller `v2/docs/supabase-v2-reader.sql`.
4. Remplacer **uniquement** les deux placeholders :
   - `REMPLACER_PAR_EMAIL_OU_UUID_LECTEUR` par l’e-mail (ou l’uuid) du compte lecteur
   - `REMPLACER_PAR_EMAIL_OU_UUID_PROPRIETAIRE` par l’e-mail (ou l’uuid) du compte qui utilise l’app
5. **Run**. En cas d’erreur de placeholder, rien n’est accordé.
6. Enregistrer l’e-mail et le mot de passe **du lecteur** comme secrets Grok Build, depuis l’écran des secrets. Ne pas les coller dans le chat.
   Noms prévus pour les agents :
   - `COMMERCEBOX_V2_READER_EMAIL`
   - `COMMERCEBOX_V2_READER_PASSWORD`

Si `supabase-v2-rls.sql` est rejoué plus tard, rejouer ensuite `supabase-v2-reader.sql`.

## Lecture par un agent (GET seulement)

Quand les secrets existent, l’agent lance :

```bash
node v2/scripts/lecture-cloud-readonly.mjs --summary
node v2/scripts/lecture-cloud-readonly.mjs --out /tmp/commercebox-v2-lecture.json
```

Le script :
- lit les secrets d’environnement (jamais les arguments de ligne de commande) ;
- fait **un** `POST` Auth (`/auth/v1/token`) pour obtenir une session lecteur ;
- ensuite uniquement des **GET** : grant, `v2_store`, `v2_parts` ;
- n’appelle pas l’app V2, ne prend pas le verrou, n’écrit rien dans le coffre.

Sans secrets, le script s’arrête et demande de les configurer. Il n’affiche ni mot de passe ni jeton.

Procédure GET manuelle (mêmes règles) : voir le script. Interdit : `POST` / `PATCH` / `DELETE` sur `/rest/v1/v2_store` ou `/rest/v1/v2_parts`.
