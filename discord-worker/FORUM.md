# Forum HN sur D1

Le site `forum.html` conserve les comptes Firebase Google/Discord. Tous les sujets et messages sont dans Cloudflare D1. La lecture publique ne lit pas Firestore. Chaque publication vérifie le compte, les bans de compte/IP et le captcha via le Worker existant. Les recherches de profils/rôles/bans consomment encore quelques lectures Firebase à la publication. Le plan Workers Free et D1 Free sont partagés avec les autres services du compte, pas illimités.

## Activation

1. Depuis `discord-worker`, créer la base : `npx wrangler d1 create hn-forum`.
2. Ajouter la liaison D1 à `wrangler.jsonc` (conserver les autres liaisons et secrets déployés) : `"d1_databases": [{"binding":"FORUM_DB","database_name":"hn-forum","database_id":"IDENTIFIANT_RETOURNE","migrations_dir":"migrations"}]`.
3. Appliquer le schéma : `npx wrangler d1 migrations apply hn-forum --remote`.
4. Déployer le Worker en conservant ses variables, secrets et liaisons existants. La présence d'autres services de mail doit être vérifiée dans la version active avant toute mise à jour.
5. Vérifier un GET `/api/forum/topics` avec `Origin: https://heivoli-network.fr`, puis publier les fichiers du site et le lien Forum.

Aucune facturation payante n'est requise pour la création de cette base dans les quotas gratuits. Ne pas activer un forfait payant automatiquement.

## Fonctions

Cinq catégories, 20 sujets/réponses par page, messages texte de 2 500 caractères, sujets de 100 caractères, délai atomique de 30 secondes entre envois. Tous les membres peuvent créer des sujets et répondre aux sujets ouverts. La création est limitée à un sujet toutes les 5 minutes par compte, y compris après masquage, avec un contrôle atomique côté serveur. Les administrateurs et modérateurs vérifiés peuvent fermer, rouvrir et masquer. Le chat général partagé affiche les 50 derniers messages et se rafraîchit toutes les 15 secondes ; il conserve le délai de 30 secondes entre publications. Les membres peuvent signaler un sujet, une réponse ou un message du chat (motif obligatoire, 30 secondes entre signalements, un signalement par cible et compte). La file privée de signalements et leur traitement sont réservés aux modérateurs et vérifiés côté serveur. Appliquer aussi la migration `0002_community.sql` avant de publier cette mise à jour. Le masquage est réversible dans la base et journalisé. Aucune adresse IP brute, aucun e-mail et aucun jeton de connexion n'est stocké dans D1. L'empreinte de connexion privée est conservée dans le contrôle de fréquence pour les bans existants (historique utilisable 30 jours). Les noms d'auteur sont des instantanés au moment de publier ; les liens mènent au profil HN.

L'aperçu du design est disponible en local à `forum.html?apercu=1` (aucun faux sujet ni membre créé). Les permissions et écritures sont testées avec SQLite réel dans `tests/forum.test.js`. Aucune donnée de test n'est ajoutée en production.
