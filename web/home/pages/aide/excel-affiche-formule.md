title: Excel affiche la formule au lieu du résultat : 5 solutions
description: Votre cellule Excel montre =SOMME(A1:A5) au lieu du total ? Les 5 causes, comment les reconnaître et les corriger, même sur toute une colonne.
updated: 2026-12-16
same: excel-formule
---
# Excel affiche la formule au lieu du résultat

Dans 9 cas sur 10, c’est l’une de ces deux raisons : l’affichage des formules est activé (toutes les cellules montrent leur formule), ou la cellule est au format **Texte** (une seule cellule ou une colonne est touchée). Voici les cinq causes, de la plus fréquente à la plus rare, et comment corriger chacune.

## Reconnaître la cause en 10 secondes

| Ce que vous voyez | Cause probable |
|---|---|
| Toutes les formules de la feuille sont visibles, les colonnes sont plus larges | 1. Affichage des formules activé |
| Une cellule ou une colonne, souvent avec un petit triangle vert | 2. Cellule au format Texte |
| La formule commence par une apostrophe dans la barre de formule | 3. Apostrophe devant |
| La formule commence par une espace, ou sans le signe = | 4. Signe = absent ou mal placé |
| Le résultat s’affiche mais ne change plus | Ce n’est pas ce problème : voir plus bas, calcul manuel |

## 1. L’affichage des formules est activé

Allez dans l’onglet **Formules** et cliquez sur **Afficher les formules** pour le désactiver. Sur un clavier anglais (QWERTY), le raccourci est Ctrl + ` ; on l’active souvent sans le vouloir. Ce réglage ne touche que la feuille ouverte.

## 2. La cellule est au format Texte

Excel prend alors tout ce que vous tapez pour du texte, même une formule.

1. Sélectionnez la cellule.
2. **Accueil**, zone **Nombre** : choisissez **Standard**.
3. Cliquez dans la barre de formule, puis appuyez sur **Entrée** : changer le format ne suffit pas, il faut valider la formule une nouvelle fois.

**Pour toute une colonne :** sélectionnez-la, mettez-la en **Standard**, puis **Données** › **Convertir** › **Terminer**. Excel revalide toutes les cellules d’un coup.

Une colonne importée d’un autre logiciel ou d’un fichier CSV arrive souvent au format Texte : c’est la cause la plus courante sur des données copiées.

## 3. Une apostrophe devant la formule

Une apostrophe (') au début dit à Excel « ceci est du texte ». Elle ne se voit pas dans la cellule, seulement dans la barre de formule. Supprimez-la et appuyez sur **Entrée**.

## 4. Le signe = manque, ou quelque chose le précède

Une formule doit commencer exactement par **=**. Une espace avant, ou un mot comme « Total =SOMME(…) », la transforme en texte. Corrigez le début, puis **Entrée**.

## 5. La formule est écrite comme du texte par un autre outil

Une formule collée depuis un PDF, un e-mail ou une page web peut contenir des guillemets typographiques ou une espace insécable. Retapez le début de la formule à la main.

## Ce qui ressemble à ce problème mais n’en est pas un

- **Le résultat ne se met pas à jour :** le calcul est en manuel. **Formules** › **Options de calcul** › **Automatique**.
- **La cellule affiche ####### :** la colonne est trop étroite. Élargissez-la.
- **La cellule affiche #NOM? ou #VALEUR! :** la formule est bien calculée, mais elle contient une erreur.

## Ou laissez Lemai vous montrer

Dans l’application Lemai pour [Mac ou Windows](/download/), demandez « Excel affiche ma formule au lieu du résultat » et choisissez le guide en direct : un curseur montre chaque clic sur votre écran, et vous cliquez vous-même. Dans le [navigateur](/app/), vous recevez les étapes écrites. Gratuit jusqu’à 20 questions par jour. Plus d’idées sur [Excel avec l’IA](/ia/excel/).

## Questions

### Pourquoi changer le format en Standard ne change rien ?

Parce qu’Excel ne recalcule pas une cellule tant qu’on ne la valide pas. Cliquez dans la barre de formule et appuyez sur Entrée, ou utilisez Données › Convertir pour une colonne entière.

### Comment corriger toute une colonne d’un coup ?

Sélectionnez la colonne, format Standard, puis Données › Convertir › Terminer.

### Est-ce pareil dans Excel sur Mac et sur le web ?

Oui pour les causes et les solutions. Sur Mac, le raccourci d’affichage des formules est Cmd + `.

### Pourquoi ça revient à chaque import ?

Le fichier source met la colonne en texte. Avant d’importer, mettez les colonnes de destination en Standard, ou utilisez Données › À partir d’un fichier texte/CSV pour choisir le type de chaque colonne.
