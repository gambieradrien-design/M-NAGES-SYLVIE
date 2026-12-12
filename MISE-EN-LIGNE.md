# Mettre l'app en ligne avec GitHub Pages (gratuit, environ 10 minutes)

Tout se fait depuis un ordinateur, dans le navigateur. Rien à installer.

## 1. Créer le dépôt
1. Connecte-toi sur https://github.com
2. En haut à droite, clique sur **+**, puis **New repository**.
3. Nom du dépôt : `menages` (par exemple).
4. Coche **Public**. GitHub Pages gratuit l'exige. Seul le *code* de l'app est public : les ménages, les factures et les clients restent uniquement sur l'iPhone.
5. Clique sur **Create repository**.

## 2. Déposer les fichiers
1. Sur la page du dépôt, clique sur le lien **uploading an existing file**.
2. Dézippe `menage-app.zip`, puis fais glisser **le contenu** du dossier dans la page (pas le dossier lui-même) :
   `index.html`, `app.js`, `sw.js`, `manifest.webmanifest`, et les dossiers `icons/` et `vendor/`.
3. Clique sur **Commit changes**.

## 3. Activer GitHub Pages
1. Dans le dépôt, va dans **Settings**, puis **Pages** (menu de gauche).
2. Dans **Source**, choisis **Deploy from a branch**.
3. Dans **Branch**, choisis `main` et `/ (root)`, puis clique sur **Save**.
4. Attends 1 à 2 minutes. L'adresse s'affiche en haut de la page :
   `https://TON-PSEUDO.github.io/menages/`

## 4. Installer sur l'iPhone de ta belle-mère
1. Ouvre l'adresse dans **Safari** (pas Chrome).
2. Appuie sur **Partager** (le carré avec la flèche), puis **Sur l'écran d'accueil**, puis **Ajouter**.
3. Ouvre l'app avec la nouvelle icône, puis :
   - **Plus → Mes infos et tarifs** : nom, adresse, SIRET, IBAN. Les tarifs de 38 € et 5 € sont déjà remplis.
   - **Accueil → Ajouter ton client** : le propriétaire du Airbnb, avec son adresse.

## Bon à savoir
- **Les données sont sur l'iPhone** et non sur GitHub. Il faut faire une sauvegarde chaque mois (**Plus → Sauvegarde**) et l'envoyer par mail ou dans iCloud Drive. L'app le rappelle au bout de 30 jours.
- **Ne pas supprimer l'icône** de l'écran d'accueil sans avoir fait de sauvegarde : supprimer l'icône efface les données.
- **Mettre l'app à jour** : remplace les fichiers dans GitHub (Add file → Upload files). L'iPhone récupère la nouvelle version la prochaine fois que l'app est ouverte avec internet. Les données sont conservées.
