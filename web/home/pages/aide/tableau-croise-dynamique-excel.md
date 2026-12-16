title: Tableau croisé dynamique Excel en 5 étapes, avec exemple
description: Créer un tableau croisé dynamique dans Excel pas à pas : préparer les données, glisser les champs, changer Somme en Nombre, actualiser. Exemple avec des ventes en dirhams.
updated: 2026-12-16
same: tcd
---
# Faire un tableau croisé dynamique dans Excel

Un tableau croisé dynamique résume un long tableau en quelques clics : le total des ventes par ville, le nombre de commandes par mois, la moyenne par vendeur. Sélectionnez vos données, **Insertion** › **Tableau croisé dynamique**, puis glissez les champs dans les zones Lignes et Valeurs. Voici le détail, avec un exemple.

## L’exemple

Un commerce note chaque vente sur une ligne :

| Date | Ville | Produit | Vendeur | Montant (DH) |
|---|---|---|---|---|
| 02/12/2026 | Casablanca | Caftan | Salma | 1 200 |
| 02/12/2026 | Rabat | Babouches | Youssef | 350 |
| 03/12/2026 | Casablanca | Babouches | Salma | 300 |
| 04/12/2026 | Marrakech | Caftan | Youssef | 1 450 |

On veut le total par ville, puis par ville et par produit.

## 1. Préparer les données

- Une ligne de titres en haut, un titre par colonne, sans cellule vide.
- Pas de ligne de total ni de ligne vide au milieu.
- Les montants en nombres, pas en texte (sinon Excel les compte au lieu de les additionner).

Conseil : cliquez dans le tableau, puis **Accueil** › **Mettre sous forme de tableau**. Les nouvelles lignes seront alors prises en compte automatiquement.

## 2. Insérer le tableau croisé

Cliquez dans vos données, **Insertion** › **Tableau croisé dynamique**. Vérifiez la plage proposée, choisissez **Nouvelle feuille de calcul**, puis **OK**.

## 3. Glisser les champs

Le volet **Champs de tableau croisé dynamique** s’ouvre à droite, avec quatre zones :

| Zone | À quoi elle sert | Dans l’exemple |
|---|---|---|
| Lignes | Une ligne par valeur | Ville |
| Colonnes | Une colonne par valeur | Produit |
| Valeurs | Le calcul | Montant (DH) |
| Filtres | Filtrer tout le tableau | Vendeur |

Glissez **Ville** dans Lignes et **Montant (DH)** dans Valeurs : vous avez le total par ville. Ajoutez **Produit** dans Colonnes pour croiser ville et produit.

## 4. Changer le calcul

Excel fait une **Somme** des nombres. Pour compter les ventes ou faire une moyenne : cliquez sur le champ dans Valeurs › **Paramètres des champs de valeurs** › choisissez **Nombre** ou **Moyenne**. Dans la même fenêtre, **Format de nombre** permet d’afficher les dirhams sans décimales.

Pour regrouper les dates par mois : clic droit sur une date du tableau croisé › **Grouper** › **Mois**.

## 5. Actualiser après un changement

Le tableau croisé ne se met pas à jour tout seul. Après avoir modifié ou ajouté des données : clic droit dans le tableau croisé › **Actualiser**.

## Les erreurs fréquentes

- **« Nombre de Montant » au lieu de « Somme » :** une cellule de la colonne est vide ou en texte. Corrigez-la, puis actualisez.
- **Les nouvelles lignes n’apparaissent pas :** la plage ne les inclut pas. Utilisez un tableau (étape 1), ou **Analyse du tableau croisé dynamique** › **Changer la source de données**.
- **« Le nom de champ n’est pas valide » :** une colonne n’a pas de titre.

## Ou laissez Lemai vous montrer

Dans l’application Lemai pour [Mac ou Windows](/download/), demandez « fais un tableau croisé dynamique des ventes par ville » : le guide en direct montre chaque clic sur votre écran. Vous pouvez aussi envoyer votre fichier dans le chat et demander l’analyse directement. Plus d’idées sur [Excel avec l’IA](/ia/excel/).

## Questions

### Quelle différence entre un tableau croisé et un filtre ?

Un filtre cache des lignes. Un tableau croisé calcule : il additionne, compte ou fait la moyenne par groupe.

### Peut-on faire un graphique à partir du tableau croisé ?

Oui. Cliquez dans le tableau croisé, puis Insertion › Graphique croisé dynamique.

### Est-ce que ça marche dans Excel sur Mac et sur le web ?

Oui, avec les mêmes zones et presque les mêmes menus.

### Le tableau croisé modifie-t-il mes données ?

Non. Il les lit seulement ; vos données d’origine restent telles quelles.
