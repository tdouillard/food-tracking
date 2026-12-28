const e=`# Changelog

Une version par changement visible par les utilisateurs, la plus récente en premier. Une nouveauté fait monter le numéro mineur (x.y.0), une correction fait monter le correctif (x.y.z). La documentation, la CI et les autres changements internes n’ont pas de version. La version en haut est celle de \`package.json\` ; l’appli l’affiche en bas de la page Réglages.

Les versions antérieures à 2.3.0 ont été numérotées après coup, à partir de l’historique des commits : l’appli n’affichait pas de version avant. Les numéros 1.0.0 et 2.0.0 étaient déjà dans \`package.json\` à leurs commits.

La source est CHANGELOG.md : ce fichier en est la traduction française.

## 2.5.0 - 2026-12-28

### Minor Changes

- Le panneau Nouveautés affiche les changements dans la langue de l’appli : anglais ou français.

## 2.4.0 - 2026-12-28

### Minor Changes

- Le numéro de version ouvre le panneau Nouveautés, avec les changements de chaque version.

### Patch Changes

- Vous restez connecté quand la session est renouvelée, y compris avec l’appli ouverte dans plusieurs onglets.
- Se déconnecter ne déconnecte que ce navigateur, pas vos autres appareils.

## 2.3.0 - 2026-12-27

### Minor Changes

- Réglages : la version de l’appli s’affiche en bas de la page.

## 2.2.4 - 2026-12-10

### Patch Changes

- Chercher un aliment : les produits qui ne donnent leurs valeurs que pour le produit préparé (pâtes, poudres…) reçoivent leurs valeurs nutritionnelles, et les résultats sans détail nutritionnel sont complétés. (\`0ad3b7e\`, \`9a954f9\`)

## 2.2.3 - 2026-12-09

### Patch Changes

- Thème sombre : le thème enregistré est appliqué avant l’affichage de la page, il n’y a donc aucun flash blanc à l’ouverture de l’appli. (\`1ddbb7c\`)

## 2.2.2 - 2026-12-06

### Patch Changes

- Withings : le premier import des pesées n’échoue plus avec une erreur d’autorisation, et il récupère tout l’historique. (\`f92a0b6\`, \`9f05b7b\`)
- Withings : un premier import échoué est relancé à la synchro suivante, et le nombre de pesées importées est le total réel. (\`f92a0b6\`, \`9f05b7b\`)

## 2.2.1 - 2026-12-06

### Patch Changes

- Withings : le retour de connexion répond au test d’accessibilité de Withings, pour qu’un compte puisse être relié. (\`2506538\`)

## 2.2.0 - 2026-12-06

### Minor Changes

- Se déconnecter passe par la page de déconnexion du Hub, puis par la connexion au Hub, puis revient sur l’appli. L’accès à l’appli est décidé par le Hub. (\`e57e336\`)

## 2.1.1 - 2026-12-06

### Patch Changes

- Withings : les fonctions qui demandent d’être connecté se relancent au lieu d’échouer au démarrage. (\`1cf7696\`)

## 2.1.0 - 2026-12-06

### Minor Changes

- Nouvelle apparence, sur le système de design partagé Pebble, et connexion avec le Hub. (\`8238b26\`)
- Ajouter un aliment se fait dans un volet, pour un repas d’une journée. (\`8238b26\`)
- Les objectifs quotidiens en calories, protéines, glucides et lipides se modifient dans les Réglages, à côté des valeurs suggérées. (\`8238b26\`)
- Withings : connectez un compte pour importer vos pesées. (\`8238b26\`)

## 2.0.0 - 2026-12-06

### Major Changes

- L’appli est organisée autour d’un objectif de perte de poids : un objectif quotidien de calories et des objectifs en protéines, glucides et lipides sont calculés à partir de votre profil et du rythme choisi. (\`d2335a3\`)
- La page Aujourd’hui affiche les calories restantes, les macronutriments, un court message du jour et vos séries (jours notés, et jours dans l’objectif). (\`d2335a3\`)
- La page Poids affiche une tendance lissée, le rythme en kg par semaine et la date prévue de votre objectif. (\`d2335a3\`)
- La page Progrès affiche les graphiques de calories sur 7 et 30 jours par rapport à votre objectif, et 14 badges. (\`d2335a3\`)
- Connectez-vous avec votre compte Hub pour synchroniser vos données entre vos appareils. Sans compte, les données restent sur cet appareil. (\`d2335a3\`)
- Les données de la version précédente sont transférées au premier lancement, et son export JSON peut encore être importé. (\`d2335a3\`)
- Anglais et français. (\`d2335a3\`)

## 1.1.0 - 2025-09-26

### Minor Changes

- Historique des repas avec un filtre, et les repas peuvent être modifiés. (\`5b87e98\`)
- Couleurs sombres quand l’appareil est en mode sombre. (\`5b87e98\`)

## 1.0.0 - 2025-09-25

### Major Changes

- La première version : suivi des repas avec la recherche de produits Open Food Facts, graphiques statistiques, export et import des données, et appli qui fonctionne hors ligne une fois installée. (\`07ec071\`)
`;export{e as default};
