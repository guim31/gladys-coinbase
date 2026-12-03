# Coinbase

Suivez votre compte [Coinbase](https://www.coinbase.com) dans Gladys : le solde de chaque portefeuille, sa
valeur dans votre devise, le total du compte, et les cours que vous choisissez (BTC, ETH, SOL…).

Le compte est lu avec une **clé d'API en lecture seule** : l'intégration voit les soldes, elle ne peut jamais
acheter, vendre, envoyer ni retirer quoi que ce soit. Sans clé, seuls les cours publics sont lus. Non affiliée
à Coinbase.

> Développée sans compte Coinbase : l'intégration a été testée contre les cours publics de Coinbase et une
> simulation de son API de compte conforme à la documentation (requêtes signées vérifiées). Vos retours sont
> les bienvenus.

## Ce que vous obtenez

- Un **appareil par portefeuille non vide** (`Coinbase BTC Wallet`) : solde (disponible plus bloqué) et
  valeur dans la devise de valorisation, avec leur historique.
- Un appareil **total** : la valeur de tout le compte.
- Un **appareil par cours suivi** (`BTC/EUR (Coinbase)`) : une unité de la devise dans l'autre.
- Un **widget de tableau de bord** : le total, les portefeuilles avec leur valeur, les cours suivis. Chaque
  bloc peut être masqué.
- Un **déclencheur de scène** : le solde d'un portefeuille a changé (dépôt, achat, vente, récompense, retrait).
- Deux **actions de scène** : lire le compte en une phrase, lire n'importe quel cours.

## Prérequis

- Gladys Assistant 5.1 ou plus récent.
- Un accès à Internet depuis la machine de Gladys (l'intégration lit `api.coinbase.com`).
- Pour le compte : un compte Coinbase et une clé d'API en lecture seule (ci-dessous). Les cours ne demandent
  rien.

## Configuration

### Créer une clé d'API en lecture seule

1. Ouvrez la [Coinbase Developer Platform](https://portal.cdp.coinbase.com/projects/api-keys), connecté avec
   votre compte Coinbase, puis **API keys** → **Secret API keys** → **Create API key**.
2. Donnez-lui un nom (`Gladys`), choisissez le portefeuille (portfolio) à lire, et cochez **View** seulement.
   **Jamais Trade, jamais Transfer** : Gladys n'en a pas besoin, et l'intégration refuse une clé qui les a.
3. Choisissez l'algorithme de signature **ECDSA** : la documentation de l'application Coinbase le demande. Une
   clé Ed25519 est aussi acceptée (le SDK officiel de Coinbase signe avec), sans garantie.
4. Copiez l'**identifiant de la clé** (ou le nom `organizations/…/apiKeys/…` d'une clé ECDSA) et la **clé
   privée**, affichée une seule fois. Vous pouvez aussi télécharger le fichier JSON et coller tout son contenu
   comme clé privée.

L'intégration n'aura jamais besoin de plus que View : une clé capable de déplacer des fonds serait un risque si
votre Gladys était un jour compromis.

### Réglages

| Réglage                  | Effet                                                                                                     |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| Nom de la clé d'API      | L'identifiant de la clé (un UUID), ou `organizations/…/apiKeys/…` pour une clé ECDSA. Vide : cours seuls. |
| Clé privée de l'API      | Le secret de la clé (tout le bloc PEM, ou Ed25519 en base64), ou le fichier JSON téléchargé.              |
| Devise de valorisation   | EUR, USD, GBP, CHF, CAD, AUD ou JPY : les portefeuilles et le total y sont valorisés. EUR par défaut.     |
| Cours suivis             | Séparés par des virgules, 20 au plus : `BTC` (dans la devise de valorisation), `ETH-USD`, `BTC-ETH`.      |
| Fréquence de mise à jour | De 1 à 60 minutes (5 par défaut).                                                                         |
| Langue des textes        | Noms des fonctionnalités (à leur création) et textes envoyés aux scènes. Français par défaut.             |

Enregistrez, puis ouvrez l'onglet **Découverte** de l'intégration et créez les appareils voulus. Le bouton
**Tester la clé et lire le compte** lit tout d'un coup et dit ce que la clé peut voir.

## Appareils

| Appareil     | Fonctionnalité | Unité                                                                    |
| ------------ | -------------- | ------------------------------------------------------------------------ |
| Portefeuille | Solde          | bitcoin, ethereum, litecoin, dogecoin, euro, dollar, livre, sinon aucune |
| Portefeuille | Valeur         | la devise de valorisation (euro, dollar, livre, sinon aucune)            |
| Total        | Valeur totale  | la devise de valorisation                                                |
| Cours suivi  | Cours          | la devise de cotation                                                    |

Un portefeuille vidé après sa création continue d'afficher 0. Changer de devise de valorisation change l'unité
des valeurs (Gladys propose de mettre à jour les appareils) et crée de nouveaux appareils de cours (`BTC/USD`
n'est pas `BTC/EUR`).

## Widget de tableau de bord

Ajoutez le widget **Coinbase** à un tableau de bord. Il affiche le total, les portefeuilles du plus gros au plus
petit (8 au plus, avec le nom donné dans Gladys une fois créés ; touchez une ligne pour le disponible, le montant
bloqué et le cours) et les cours suivis. Dans les réglages du widget, **Blocs affichés** masque le total, les
portefeuilles ou les cours : ne gardez que les cours sur un écran que voient vos invités.

## Déclencheur de scène

**Coinbase : solde modifié**, avec deux filtres facultatifs : le sens (augmente, baisse) et la devise (`BTC`).
Variables : devise, nom du portefeuille, variation dans la devise, nouveau solde, variation et nouvelle valeur
dans la devise de valorisation, et une phrase toute prête. Le filtre de devise s'écrit en majuscules (`BTC`, pas `btc`). Les soldes sont gardés dans le stockage de
l'intégration : un changement survenu pendant un arrêt de Gladys est signalé une fois au redémarrage. La
première lecture d'une clé sert de point de départ et ne déclenche rien.

## Actions de scène

- **Coinbase : lire le compte** : le total et chaque portefeuille en une phrase, le total en nombre.
- **Coinbase : lire un cours** : n'importe quel cours, suivi ou non (`SOL`, `ETH-USD`), en nombre et en
  phrase.

## Exemples de scènes

- Quand le solde BTC augmente, envoyer un message avec la variable « Phrase à envoyer ou lire ».
- Chaque lundi à 8 h, lire le compte à voix haute avec l'action « lire le compte ».
- Quand le cours BTC/EUR dépasse 60 000, envoyer un message (une condition sur l'appareil de cours).

## Confidentialité et sécurité

- La clé privée est un champ secret : Gladys ne la réaffiche jamais. L'intégration ne l'écrit ni dans ses
  journaux ni dans son stockage.
- Son stockage (`/data`) ne garde qu'une empreinte du nom de la clé et le dernier solde de chaque portefeuille.
- Seules trois adresses de `api.coinbase.com` sont lues : les cours, les permissions de la clé et les
  portefeuilles. Rien n'est jamais écrit chez Coinbase.
- Une clé capable de trader ou de transférer est refusée, et le compte n'est pas lu avec elle.

## Source des données, conditions et limites d'usage

Les données viennent de l'[API Coinbase](https://docs.cdp.coinbase.com) : les cours publics de l'application
Coinbase (`/v2/exchange-rates`, 10 000 requêtes par heure et par adresse) et les adresses de compte d'Advanced
Trade (30 requêtes par seconde et par clé). Une lecture fait une requête par devise de cotation, plus deux
requêtes signées avec une clé : très loin des limites. Les cours sont indicatifs, pas pour passer des ordres.
Usage soumis aux [conditions de Coinbase](https://www.coinbase.com/legal/user_agreement). Non affiliée à
Coinbase.

## Dépannage

- **« Coinbase refuse la clé d'API »** : vérifiez le nom de la clé (l'identifiant complet) et la clé privée, et
  que la clé n'a pas été supprimée. L'horloge de la machine de Gladys doit être à l'heure (la signature vaut
  deux minutes).
- **« Cette clé d'API peut passer des ordres ou transférer des fonds »** : créez une nouvelle clé avec View
  seulement.
- **« La clé d'API est illisible »** : collez à nouveau la clé privée, en entier ; coller le fichier JSON
  fonctionne aussi.
- **Un portefeuille manque** : seuls les portefeuilles non vides du portfolio choisi pour la clé sont proposés.
- **Une valeur affiche « – »** : Coinbase ne donne pas de cours de cette devise dans la devise de valorisation ; le
  total ne la compte pas.
- Journaux détaillés : réglez `LOG_LEVEL=debug` sur l'intégration.

## Limites

- Un seul portfolio : celui pour lequel la clé a été créée.
- Les montants placés en staking et les actifs hors des portefeuilles de l'application Coinbase (application
  Coinbase Wallet, coffres d'autres portfolios) ne sont pas comptés.
- Pas d'ordre, pas d'historique des transactions, pas d'alerte de cours propre (utilisez une condition de scène
  sur un appareil de cours).
- Développée sans compte Coinbase : vos retours sont les bienvenus sur le forum ou dans les issues.
