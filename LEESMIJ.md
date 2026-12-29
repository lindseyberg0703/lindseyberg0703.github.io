# Mijn planner

Mijn eigen levensplanner als webapp, met de Jellycat Journal erin.

- `index.html`: de planner
- `jellycat/`: de Jellycat Journal
- `shim.js`: de koppeling met de eigen database (Supabase). Bovenaan staan de Project URL en de publishable key.
- `sw.js`: zorgt dat foto's laden en dat de app ook zonder internet opent
- `setup.sql`: maakt de database aan (één keer plakken in Supabase bij SQL Editor)
- `import.html`: zet een exportbestand met gegevens en foto's over naar je account

In deze code staan geen persoonlijke gegevens. Alles wat je invult staat in je eigen Supabase-database, en alleen jij kunt dat na het inloggen zien.

## Op je telefoon zetten

Open de site in Safari, tik op het deelknopje en kies **Zet op beginscherm**.
