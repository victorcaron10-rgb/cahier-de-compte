# Cahier de compte

Suivi comptable de l'activité d'infirmier libéral (EI, déclaration contrôlée 2035), en trésorerie. PWA hors ligne, sans compte : les données restent dans IndexedDB sur le téléphone. Remplace le tableur « Cahier de compte » à partir du 1er janvier 2027.

## Développement
```
npm install
npm run dev      # serveur local
npm test         # tests de la logique (données fictives en mémoire)
npm run build    # version de production dans dist/
```

## Structure
- `src/core/` : logique pure et testée (catégories, agrégats, projection, estimation de la déclaration, échéanciers, CSV)
- `src/db.ts` : base IndexedDB (Dexie), schéma versionné
- `src/screens/`, `src/app/` : écrans et composants

## Évolution du schéma
Ne jamais modifier `version(1)` dans `src/db.ts` : ajouter `version(2).stores(...).upgrade(...)`.
Pour le format d'export, incrémenter `SCHEMA_VERSION` et ajouter une migration dans `src/core/backup.ts`.
Ne jamais changer l'identifiant d'une catégorie (`src/core/categories.ts`) : il est dans les sauvegardes.
