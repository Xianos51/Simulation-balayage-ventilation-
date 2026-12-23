# ROADMAP — Simulateur de balayage de ventilation

Projet : `Xianos51/Simulation-balayage-ventilation-` (GitHub, public)
Dernière mise à jour : 2026-12-23

---

## 1. Contexte et contraintes

- **Usage pro (bureau d'études CVC)** : vérifier qu'une pièce est bien ventilée et bien
  chauffée / refroidie par l'air (la ventilation est le vecteur de chauffage/refroidissement).
  À terme : plusieurs pièces, voire un bâtiment.
- **Contrainte dure** : aucune installation possible sur le PC de travail (ni Python, ni
  logiciel, ni extension). La solution doit tourner **dans un navigateur seul**.
- **Le temps de calcul n'est pas un problème** tant qu'il reste raisonnable (quelques minutes max).
- On veut quelque chose de **solide physiquement** : les flux affichés doivent être
  représentatifs de la réalité (jets qui pénètrent, retour d'air vers les reprises,
  recirculations, zones mortes, stratification thermique).

## 2. Arbitrage déploiement (décision actée)

| Option | Avantage | Inconvénient | Verdict |
|---|---|---|---|
| A. Fichier HTML unique en local (`file://`) | zéro install, fonctionne offline | à transférer à la main (mail/USB), pas d'URL de partage | retenu comme **mode offline** |
| B. **GitHub Pages** sur ce repo | zéro install côté client (navigateur seul), URL partageable, versionné, gratuit | nécessite d'activer Pages une fois dans les settings du repo | **retenu comme canal principal** |
| C. Netlify / Vercel / autre hébergeur | rien de plus que B | compte externe, friction, dépendance | écarté |

**Conséquence technique** : le livrable reste un **fichier HTML 100 % autonome** (script
inline, zéro dépendance CDN, pas de modules ES, pas de Web Worker externe, pas de `fetch`
de fichiers locaux) → il marche aussi bien en `file://` que servi par Pages.

**Activation de Pages** (à faire une fois, 2 clics) :
`Settings → Pages → Deploy from a branch → <branche par défaut> → dossier racine (/) → Save`.
URL résultante : `https://xianos51.github.io/Simulation-balayage-ventilation-/`

## 3. Audit phase 0 (fait le 2026-11-21)

Le modèle lagrangien d'origine (particules émises une fois à t=0) a été rejoué
numériquement (portage fidèle Python/NumPy, résultats dans le scratchpad de session
`audit-balayage/`) :

- le jet meurt en < 2 m (décroissance en temps, pas en distance ; pas d'entraînement) ;
- vitesse moyenne dans la zone d'occupation (z < 1,8 m) ≈ **0 m/s** ;
- pas de conservation de la masse (aspiration locale en sphère autour des reprises,
  aucun champ de retour) → 68 % d'air renouvelé en 1 h à ACH 2,9 contre 94 % théorique ;
- biais transitoire (émission unique à t=0) : heat map « jeune » là où une particule est
  passée une seule fois → « 100 % du volume ≥ 100 % » affiché à tort ;
- code mort (`env.extMain` / `env.vd` jamais définis), dt non physique (pas de CFL),
  `Math.random()` non seedé, un seul fichier non testable.

**Décision** : on abandonne le lagrangien « particules libres » pour les métriques et on
passe à un **modèle eulérien résolu en régime permanent sur grille**.

## 4. Phase 1 (terminée le 2026-11-21 — livrée en local dans `index.html`) — moteur eulérien permanent + quick wins

### P0 — quick wins
- seed RNG configurable (runs reproductibles) ;
- autosave `localStorage`, export/import JSON du scénario, config encodée dans l'URL (hash) ;
- suppression du code mort.

### P1 — physique (cœur de la phase 1)
- Grille eulérienne 3D (résolution réglable, défaut ≈ 0,25 m), cellules solides = mobilier.
- **Champ de vitesse hybride** :
  - écoulement potentiel : ∇²φ = sources (soufflage) − puits (reprise), parois en Neumann
    (v·n = 0), résolu par SOR ;
  - **jets analytiques** superposés : loi en 1/x (jet rond, K ≈ 6,2), en 1/√x (jet plan/fente),
    expansion conique du profil gaussien, noyau potentiel ~6·d0 ;
  - **projection de Helmholtz** finale : on projette le champ hybride pour garantir
    exactement ∇·v = S (conservation de la masse) et v·n = 0 aux parois/obstacles.
- **Âge de l'air en permanent** : v·∇a = 1 + ∇·(ν_t ∇a), a = 0 aux cellules de soufflage,
  résolu directement (pas de transitoire) → taux de balayage local = τ_nominal / a × 100 %.
- **Température en permanent** : v·∇T = ∇·(α_t ∇T), T = T_soufflage aux soufflages,
  parois adiabatiques + **couplage flottabilité Boussinesq faible** (2 itérations) →
  stratification réaliste (chauffage = air chaud qui monte, refroidissement = air froid qui descend).
- ν_t (diffusion turbulente) modèle algébrique : ν_t = ν_t0 + c·|v|·min(dist_paroi, L_car/10).

### Métriques
- τ nominal, ACH, âge moyen volumique, **ERE / taux de balayage moyen** = τN / âge moyen ;
- taux de balayage local (heat map), % du volume ≥ 100 %, **% du volume avec âge > 2 τN (zones mortes)** ;
- **vitesse moyenne dans la zone d'occupation** (z < 1,8 m, réglable) — critère de confort ;
- **température moyenne dans la zone d'occupation** ;
- indicateur de court-circuit soufflage → reprise.

### Visualisation
- Heat map 2D par tranche z, au choix : taux de balayage / âge / température / vitesse.
- Vue 3D : lignes de courant advectées par le champ résolu (interpolation trilinéaire),
  colorées par vitesse ou par âge.
- Rapport HTML imprimable : config, métriques, heat map + vue 3D, méthodologie et limites.

### Validation prévue (cas de référence)
1. Conservation de la masse : ‖∇·v − S‖ ≈ 0, flux nul aux parois.
2. Écoulement piston (soufflage sur toute une paroi, reprise à l'opposé) : ERE ≈ 2 (200 %).
3. Mélange parfait (soufflage/reprises bien répartis, ν_t élevé) : âge ≈ τN partout, ERE ≈ 1.
4. Jet libre : profil v_m(s) conforme à la loi en 1/x ; le jet pénètre la pièce.
5. Pièce longue (20 m) : gradient d'âge du jet vers le fond de pièce.
6. Thermique : soufflage chaud → stratification chaude en haut ; soufflage froid → froid en bas.

### Validation mesurée (2026-11-21, moteur JS exécuté headless via V8, grille 0,25 m)

| Cas | Résultat | Attendu | Verdict |
|---|---|---|---|
| Conservation de la masse (2 cas) | résidu max ‖∇·v − S‖ = 5,8e-8 et 8,8e-8 | ~1e-7 | OK |
| Cas 1 : 2 diffuseurs plafond Ø250, 90 m³/h chacun, reprise plafond, 2 tables (6×4×2,6 m, Tsouf 16 °C) | τN = 1248 s (ACH 2,88), âge moyen 637 s, **ERE 196 %**, 100 % du volume balayé ≥ 100 %, 0 % de zone morte, bilan reprise 643 s, T pièce 17,2–20 °C (froid en bas), v max 0,72 m/s (≈ v0 bouche) | ERE ~200 % (piston) pour cette config | OK |
| Cas 2 : fente murale 2 m, 250 m³/h, chauffage Tsouf 30 °C, reprise opposée | τN = 899 s (ACH 4,0), âge moyen 782 s, ERE 115 %, **bilan reprise 862 s ≈ τN (96 %)** — bilan théorique = τN, 77 % du volume ≥ 100 %, T 20–29 °C | bilan = τN, ERE ~100–150 % en mélange | OK |
| Temps de calcul (V8, grille 24×16×10) | ~6–7 s pour la résolution complète (potentiel + projection + 2×(âge + température)) | « raisonnable » | OK |

Bugs trouvés et corrigés pendant la mise au point du moteur JS : voisin z+ du stencil
Poisson (`idx(i,j,k)` au lieu de `idx(i,j,k+1)`) ; levée de la constante d'intégration du
Neumann par soustraction de la moyenne (et non `p[0]=0`, qui cassait l'équation au coin) ;
accumulation des jets remplacée par la contribution du point le plus proche (sinon v > v0) ;
étalement des sources/reprises restreint à la géométrie réelle de l'ouverture (couche mince)
sinon le bilan aux reprises est faux ; pas de diffusion aux faces des ouvertures (condition
de sortie) ; critère d'arrêt du transport sur fenêtre de 1000 balayages (dmax non monotone) ;
ordonnancement red-black pour diviser le temps de calcul par ~2.

## 5. Phase 2 (terminée le 2026-11-21 — livrée en local dans `index.html`)

### P2.1 — Calcul non bloquant : Web Worker inline (Blob)
- Le moteur eulérien tourne dans un **Web Worker créé via `Blob`** (compatible `file://`,
  zéro fichier externe) : l'interface reste fluide pendant les ~6–7 s de calcul.
- Le code du worker est généré à partir des fonctions du moteur sérialisées via `.toString()`
  (zéro duplication de code source) + orchestration `postMessage`.
- Pause / reprise / arrêt communiqués par messages (`pause` / `resume` / `stop`).

### P2.2 — Scénarios nommés
- Sauvegarde de configurations nommées dans `localStorage` (`balayage-scenarios-v2`) :
  enregistrer / charger / supprimer, horodatées.

### P2.3 — Historique des runs
- Chaque résolution réussie est archivée dans `localStorage` (`balayage-history-v2`,
  30 dernières) avec l'état complet + métriques + convergence + avertissements.
- Rechargeable en un clic ; boutons **A** / **B** pour pré-sélectionner dans la comparaison.

### P2.4 — Comparaison côte à côte de deux runs
- Tableau comparatif des métriques clés (τN, ACH, âge moyen, ERE, % balayé, % zones mortes,
  vitesse/température en zone d'occupation, bilan aux reprises, résidu de divergence)
  avec **delta coloré** (vert = mieux, rouge = moins bien).
- Sélection : run actuel ou n'importe quel run de l'historique.

### P2.5 — Export CSV des champs 3D
- `champs-3d-balayage.csv` : x, y, z, âge (s), taux de balayage (%), température (°C),
  vx, vy, vz, |v| (m/s), flag solide — pour analyse externe (Python, Excel, ParaView…).

### P2.6 — Effet Coanda explicite
- Dans `addJets()` : si le jet démarre à moins de 2 mailles d'une paroi et quasi
  parallèlement à celle-ci (|d·n| < sin 20°), il reste **collé à la paroi**
  (direction projetée sur le plan + composante d'adhérence 0,06), jusqu'à ce que
  sa vitesse tombe sous v0/2 (détachement). Couvre le cas classique du diffuseur
  plafond soufflant horizontalement le long du plafond.

### P2.7 — Fenêtres sur les parois + température extérieure + jets calibrés fabricant (2026-11-22, avant la phase 3)
- **Température extérieure `Text`** dans la pièce (défaut 5 °C) ; compatibilité ascendante :
  `normalizeState()` remet Text = Tamb et `windows = []` pour les anciens scénarios (localStorage/JSON/URL).
- **Fenêtres** = rectangles sur les 4 murs verticaux (mur, pos le long du mur, allège z, larg × haut,
  **U en W/m²K**, **infiltration q en m³/h** optionnelle), éditables au clavier et déplaçables à la
  souris (traits ambrés en vue de dessus, rectangles ambrés en vue 3D).
- Moteur (`buildWindowData()` appelé entre `buildGrid()` et `computeSources()`) :
  - faces de mur fenêtre → condition de Robin avec **Text à U** (les autres parois restent h = 2 W/m²K vers Tamb) ;
  - infiltration q > 0 → entrée d'air neuf (âge 0, **T = Text**) répartie sur les cellules adjacentes,
    `dirValT` par cellule ; **débit extrait total = soufflage + infiltration** (conservation de la masse),
    τN = V/(Q soufflage + Q infiltration) ;
  - métriques : **depWin** = Σ U·(T−Text)·S (conduction vitrage, cellules sans infiltration) et
    **depInf** = Qinf·ρcp·(Tamb−Text) (déperdition par renouvellement), affichées en stat, comparaison et rapport.
- **v0 et portée fabricant par bouche** : si renseignées, le jet analytique démarre à v0 et son noyau est
  calibré pour que v max = vTerm (réglable, défaut 0,25 m/s) à s = portée (rond : sCore = portée·vTerm/v0 ;
  fente : sCore = portée·(vTerm/v0)² ; clamp [dim, …]) ; sinon v0 = Q/(0,65·section) et sCore = 6,2·d.
  v0/portée affichées (auto vs fabricant) sous chaque bouche et dans le rapport.
- Tests headless (code worker exécuté en sandbox V8, 2026-11-22) : portée check exacte (4,0 m / 6,0 m) ;
  fenêtre + infiltration 30 m³/h à Text = 5 °C → depInf = 150,8 W = Qinf·1206·15 exact, τN = V/(Q+Qinf) exact,
  résidu div ~6e-8 ; fenêtre sans infiltration → depWin = 38 W (conduction) ; scénario legacy sans les
  nouveaux champs → aucun changement (depWin = depInf = 0).
- **Non-régression res 0,25 validée (2026-11-22, calcul découpé en étapes persistées hors worker à cause
  de la deadline du bac à sable)** — config ROADMAP cas 1, ancien schéma (sans fenêtres/Text/v0/portée) :
  τN = 1248 s et ACH = 2,88 **exacts**, ERE = 181 % (vs 196 % le 2026-11-21), âge moyen = 691 s (vs 637),
  bilan reprise = 696 s (vs 643), 100 % du volume balayé ≥ 100 %, 0 % de zone morte, résidu ∇·v = 5,8e-8,
  T zone d'occupation = 18,35 °C (T min 16 = Tsouf aux cellules de soufflage, T max 19,45). L'écart ERE/âge
  vs 2026-11-21 vient d'une **correction** : les cellules de soufflage sont maintenant à T = Tsouf dans le
  champ de température (Dirichlet explicite via `dirValT`), elles étaient à Tamb avant — la flottabilité
  couplée en passe 2 est donc légèrement différente. Aucun changement sur la masse/l'âge hors couplage.

## 6. Phase 3 — partie livrée le 2026-11-26 (fichier unique, moteur JS/Worker)

Livrable : `index.html` (toujours un seul fichier autonome, zéro dépendance). Toutes les
nouvelles physiques sont **opt-in ou neutres par défaut** : avec les réglages par défaut,
les métriques de référence restent celles de la phase 2 (voir validation ci-dessous).

### P3.1 — Couplage flottabilité multi-passes réglable (`nCoupl`, section 6)
- Remplace le couplage fixe « 2 passes » par une boucle flottabilité → projection → âge →
  température, réglable de 2 (comportement historique, défaut) à 8 passes.
- 5 passes renforcent la stratification (écart haut-bas mesuré : 0,44 K → 1,13 K en
  chauffage plafond 30 °C) et conservent le résidu de divergence ~1e-8.

### P3.2 — Sillage des obstacles (option `wake`, section 6)
- Déficit de vitesse (jusqu'à 70 %) dans un cône élargi (demi-angle ~8,5°) en aval de
  chaque meuble, sur une longueur ~2,5× la plus grande dimension ; direction = écoulement
  amont moyen autour de la boîte ; puis re-projection de Helmholtz (masse conservée,
  résidu inchangé). Opt-in (plus lent, modèle simplifié).

### P3.3 — Apports internes + rayonnement de parois
- **Charge thermique par élément de mobilier** (`charge (W)`, négatif = source de froid) :
  répartie sur les cellules fluides au contact, source du transport de température ;
  nouvelle stat et KPI rapport « Apports internes (W) » + « Bilan thermique net ».
  Vérifié headless : 800 W déclarés = 800 W exacts, T zone d'occupation 18,1 → 20,9 °C.
- **h de paroi réglable** (`hWall`, défaut 2 W/m²K) + option **rayonnement linéarisé**
  (`rad` : + 5,5 W/m²K). Vérifié : h=15,5 + rayonnement tire la zone d'occupation vers
  Tamb (18,7 → 19,6 °C).

### P3.4 — Infiltration par perméabilité des menuiseries (NF EN 12207)
- Par fenêtre : `Q4Pa` (m³/h·m² sous 4 Pa). Le débit saisi (`infil.`) reste prioritaire ;
  sinon Q = Q4Pa·S·(ΔP/4)^(2/3) avec **ΔP supposé réglable** (`dPInf`, défaut 20 Pa).
- Vérifié headless : Q4Pa=3, S=1,68 m², ΔP=20 Pa → Qinf = 14,74 m³/h exact,
  depInf = 74,1 W = Qinf·ρcp·ΔT exact, τN = V/(Q+Qinf) exact.

### P3.5 — Échelle de couleur adaptative (balayage / vitesse)
- Borne haute = max(référence usuelle — 150 % / 0,5 m/s ; P95 du champ résolu ×1,1),
  cachée par run comme l'échelle de température. Supprime la saturation « tout rouge »
  qui rendait les tranches intermédiaires de la heat map identiques.

### P3.6 — Correction physique : signe de la flottabilité (bug phase 1)
- `addBuoyancy` appliquait wb = −g·β·(T−Tamb) : l'air **chaud descendait** et l'air froid
  montait (l'inverse de la poussée d'Archimède). Signe corrigé (wb = +g·β·(T−Tamb)).
- Effet : l'air froid de soufflage plonge et balaie la zone d'occupation en piston →
  nouvelle référence du cas 1 (voir tableau). τN et la conservation de la masse sont
  inchangés ; la stratification est désormais correcte dans les deux sens
  (chauffage : chaud en haut ; refroidissement : froid en bas — vérifiés headless).

### Validation phase 3 (headless, jsdom + worker simulé, grille 0,25 m)
| Cas | Résultat | Verdict |
|---|---|---|
| Non-régression masse/τN (cas 1, défauts) | τN = 1248 s exact, résidu div 6,3e-8 | OK |
| Nouvelle référence thermique (signe corrigé + jets de paroi) | âge moyen 9,3 min, ERE 222 % (piston renforcé : l'air froid plonge, se répand au sol et balaie la pièce) | documenté |
| Apports internes 800 W | qInt = 800 W exact, T occ +2,8 K | OK |
| Perméabilité Q4Pa | Qinf/depInf/τN exacts au 0,1 près | OK |
| Couplage 5 passes | converge (7,6e-8), stratification amplifiée | OK |
| Sillage (unitaire + intégré) | déficit aval 1,00 → 0,44 ; amont inchangé ; masse conservée | OK |
| Parois h + rayonnement | T occ tirée vers Tamb comme attendu | OK |

### P3.7 — Mode présentation client (2026-11-26, même livraison)
- **Vue 3D « présentation »** (canvas 2D, toujours zéro dépendance) : faces remplies avec
  tri de profondeur et éclairage simple, **sol coloré tuile par tuile par le champ**
  (couche basse), parois intérieures visibles translucides, cônes de jets translucides
  calibrés sur la portée, lignes de courant + **particules animées** qui avancent à la
  vitesse locale (couleur = vitesse). S'applique aussi à la vue isométrique du rapport.
- **⚡ Aperçu instantané** (case à cocher, défaut actif) : pendant le déplacement d'une
  bouche/reprise/meuble à la souris, une prévision rapide (< 1 s : champ potentiel + jets +
  flottabilité + transport court, thread principal) met la heat map et la 3D à jour en
  direct ; bandeau « ⚡ Aperçu » dans les stats ; rapport et CSV refusés sur un aperçu ;
  au relâchement, la résolution complète (worker) se lance automatiquement. Désactivé
  automatiquement sur les grilles > 45 000 cellules (trop lentes).
- **▶ Mode démo** (onglets de vue) : rotation lente de la caméra + balayage automatique de
  la tranche z (allers-retours), pour laisser tourner sur un écran ; un clic dans la vue
  3D l'arrête.
- Tests headless (jsdom, 17 vérifications) : scène remplie (1 555 couleurs au sol),
  meubles en volume, particules qui avancent, démo rotation/tranche, aperçu pendant le
  drag + refus rapport + résolution complète au relâchement, iso du rapport remplie.

### P3.8 — Retouches présentation et physique des jets (2026-11-26, retour utilisateur)
- **Souris 3D en convention standard** (type OrbitControls) : glisser à droite = la caméra
  orbite à droite (avant : sens inversé) ; glisser vers le bas = vue de dessus accrue.
- **Murs du fond visibles** : le test de visibilité des parois était inversé (on dessinait
  les parois proches en fantôme et les parois du fond disparaissaient) ; corrigé — on
  regarde désormais DANS la pièce, parois du fond remplies, fenêtres ambrées sur les bords
  du fond.
- **Jets : rebond et dispersion sur les surfaces** (retour « l'air ne rebondit pas ») :
  la marche du jet est réécrite en segments — chaque impact (paroi du domaine ou obstacle)
  fait naître un **jet de paroi** : étalement dans le plan de la surface + légère composante
  de rebond (0,35 pour l'air chaud/flottant, **0,15 pour l'air froid** qui s'étale au sol au
  lieu de remonter), perte d'énergie (v×0,5 par choc), élargissement ×2,2, décroissance
  repartant de l'impact, **2 rayons à 90° sur impact quasi normal** (éventail radial du
  diffuseur plafond), jusqu'à 3 rebonds. Dépôt par quantité de mouvement (w·v) : le jet
  direct prime sur les passages réfléchis.
  Bug corrigé au passage : la normale d'impact pointait DANS la paroi (le rebond traversait
  le sol). Vérifié headless : étalement latéral au sol 0,89 m/s, rebond 0,35 m/s, flux de
  retour le long du mur opposé 0,06 m/s, masse conservée (5,8e-8), bilan aux reprises
  42 % de τN (cohérent avec la référence historique ~53 %, court-circuit plafond-plafond).
  Nouvelle référence du cas 1 : **ERE 222 %, âge moyen 9,3 min** (τN et masse inchangés).
- **⚡ Aperçu instantané sans freeze** : la prévision rapide est déplacée dans le
  **Web Worker** (commande `preview`, itérations réduites 1500/1800, tolérance 3e-4) —
  plus aucun travail lourd sur le thread principal ; demandes périmées ignorées (seq),
  worker d'aperçu tué à chaque nouvelle demande et avant toute résolution complète.
- **Rapport compact** : heat maps des tranches rendues en 720×525 et affichées
  **2 par rangée** (grille CSS) → moitié moins de pages.

### Phase 3 — restant reporté (décision du 2026-11-26)
- **NS complète (projection de Chorin + k-ε/LES) en WebGPU/WASM** : reporté. Raisons :
  le gain attendu porte sur des détails fins (sillages, recirculations) que le modèle
  analytique de sillage P3.2 couvre déjà approximativement ; WebGPU n'est pas disponible
  sur tous les navigateurs/PC pro visés ; un solveur NS complet inline est incompatible
  avec l'exigence de robustesse d'un fichier unique validé. À réévaluer si le besoin
  de CFD réglementaire devient réel.
- **Multi-pièces couplées par portes (ΔP)** : reporté (refonte du domaine — l'étude
  multi-pièces indépendante couvre l'usage courant).
- **CLI/solveur serveur** : hors contrainte « aucune installation sur le PC pro ».

## 7. Journal des décisions

| Date | Décision | Raison |
|---|---|---|
| 2026-12-02 | **Lignes de courant vers les reprises** : une cellule de reprise est désormais un point d'arrivée (la ligne s'y termine au lieu d'être contournée par le glissement de paroi) ; advection par interpolation trilinéaire (`velAtTri`, conforme à la doc) au lieu de la cellule la plus proche qui créait des boucles artificielles ; plafond de points par ligne 800 → 2400 (les lignes spiraient lentement vers le puits). Repro headless : 15 % → 99 % de lignes atteignant une reprise, 480/480 lignes tracées sur le cas 12 bouches, métriques inchangées (divRes ~1e-9, ERE identique). Note : surdimensionner une reprise ne change rien par construction — le débit extrait est rééquilibré sur soufflage + infiltration (conservation de la masse, ∇·v = S exactement) | retour utilisateur : « les lignes ne vont pas vers la reprise ; à 2000 m³/h de reprise pour 180 m³/h de soufflage, rien ne change » — le 2000 m³/h est volontairement ignoré (rééquilibrage), et 100 % de l'air repart bien par les reprises au sens masse/âge (résidu de divergence ~1e-9, bilan âge aux reprises) |
| 2026-12-02 | **Fiabilité + visibilité GPU et lignes de courant** : (1) badge d'état dans l'en-tête (« ■ GPU WebGL2 actif » / « ■ Calcul CPU (GPU indisponible) ») mis à jour à chaque résolution — l'utilisateur ne pouvait pas savoir si le GPU tournait ; (2) garde de lenteur GPU remplacée par un critère relatif (temps GPU projeté vs temps CPU estimé ~25 ns/cellule/it) au lieu d'un seuil absolu qui repliait sur CPU des machines où WebGL2 est simplement un peu lent, condamnant à des heures de calcul CPU ; (3) arrêt précoce des solveurs CPU sur stagnation du résidu (au lieu du plafond maxIt = calcul pur perdu) ; (4) lignes de courant : départ garanti en cellule fluide, déplacement par axes qui glisse le long des parois/toiture au lieu de mourir net, et conservation des lignes courtes (≥ 2 points) ; (5) bouche z+ bornée sous la toiture inclinée locale. Repro headless du cas utilisateur (12 bouches vers le haut, toiture monopente) : ancienne version 0 ligne tracée quand le dessus des meubles dépasse la pente, nouvelle 480/480 (12 × 40), ERE et âges identiques | retour utilisateur : « plusieurs heures de calcul, une seule ligne de soufflage sur 40, la moitié des bouches non prises en compte, le GPU n'a pas l'air actif » |
| 2026-12-02 | **Accélération GPU des solveurs itératifs** (WebGL2 via OffscreenCanvas dans le worker — demande explicite de l'utilisateur) : les DEUX noyaux itératifs — Poisson (rouge/noir SOR) et transport âge/T (rouge/noir SOR adaptatif) — tournent en shaders sur textures float32 ; tout le reste (grille, sources, jets, flottabilité, métriques, streamlines) reste CPU. **Sécurité par construction** : la convergence est validée côté CPU par relecture du champ (résidu recalculé avec le stencil exact + garde de décroissance + garde de lenteur pour les contextes logiciels type SwiftShader) — un contexte GPU défaillant ou silencieusement erroné est détecté et le calcul replie sur le CPU sans jamais corrompre le résultat. Mêmes formules/mêmes ω que le CPU (rouge-noir = parallélisme natif), tolérance Poisson élargie à 4e-7 (marge float32, effet physique nul) | demande utilisateur : « le calcul prend des dizaines de minutes en 0,125 » — visé ×10-50 sur les mailles fines ; le CPU SOR reste le repli garanti (et le chemin de référence pour les tests) |
| 2026-12-02 | **Accélération GPU des solveurs itératifs** (WebGL2 via OffscreenCanvas dans le worker, demandé par l'utilisateur) : les DEUX noyaux itératifs — Poisson (rouge/noir SOR) et transport âge/T (rouge/noir SOR adaptatif) — tournent en shaders sur textures float32 ; le reste (grille, sources, jets, flottabilité, métriques) reste CPU. Sécurité par construction : la convergence est validée côté CPU par relecture du champ (résidu recalculé avec le stencil exact + garde de décroissance + garde de lenteur) — tout contexte GPU défaillant (absent, compilation, lenteur type SwiftShader, résidu non décroissant) replie automatiquement sur le CPU sans jamais corrompre les résultats | demande utilisateur : « est-ce possible sur GPU et est-ce pertinent ? » puis « le calcul prend des dizaines de minutes en 0,125, changeons le code » — visé : ×10-50 sur les mailles fines ; le CPU SOR reste le repli garanti |
| 2026-12-02 | **Performances solveur (le calcul lui-même, pas l'ETA)** : sur-relaxation SOR (ω optimal ≈ 1,9) sur le Poisson, avec voisins et termes de bord pré-calculés (stencil plat par cellule) ; SOR adaptatif (ω 1,25→1,7 avec repli à 1 si le résidu remonte) sur le transport âge/T ; tolérance de convergence adaptée à la grandeur (1e-3 s sur l'âge, 1e-4 °C sur T — l'ancienne 1e-7 absolue rendait la convergence inatteignable en maille fine : plafond maxIt, calcul pur perdu) ; warm start de la projection entre passes de couplage et de l'âge/T entre passes ; ω borné par la plus grande dimension de grille. Résultats : maille 0,15 sur config combles 145 s → 4,0 s (×36) ; configs de référence ×6 à ×14 ; **métriques physiques strictement inchangées** (τN, bilan âge aux reprises, T zone occupée identiques au dixième près, résidu de divergence meilleur) | retour utilisateur : « le calcul est trop long en lui-même » — 30 min+ sur sa VM ; cause : convergence Gauss-Seidel sans sur-relaxation dont le nombre d'itérations croît en (h₀/h)², tolérance absolue 1e-7 inatteignable sur l'âge en maille fine (plafond maxIt = calcul perdu), et re-convergence depuis zéro à chaque passe de couplage |
| 2026-12-02 | **Heat map vitesse lisible** : compression gamma (t = (v/hi)^0,45) sur l'échelle de couleur vitesse — les vitesses d'ambiance (0,02-0,15 m/s) s'écrasaient dans le premier quart de la rampe linéaire 0→P95 (tout bleu) alors que les gradients sont réels ; la légende reste exacte (position non linéaire, couleur exacte par valeur) | retour utilisateur : « peu importe les tranches, c'est toujours bleu partout » |
| 2026-12-02 | **Rendu hors polygone** : les cellules hors pièce (G.wall) ne dessinent plus de tuile grise — fond uni en 2D CPU (tuile sautée) et en WebGL (marqueur alpha+rouge dans la texture) ; le sol 3D les sautait déjà. Validé headless : plan en L → 0 cellule fluide hors polygone, 0 tuile peinte hors polygone, grille et heat map suivent le polygone après re-résolution | retour utilisateur : « le sol et la heat map ne s'adaptent pas aux configurations non rectangulaires » — en fait le champ affiché était le champ périmé pendant la (longue) re-résolution automatique ; le gain de vitesse règle le fond du problème |
| 2026-12-02 | **Fix robustesse worker** : `post` défini hors du try (le catch pouvait lui-même lever ReferenceError et masquer l'erreur réelle) ; progression intra-étape scalée par kC = kN^(2/3) (les itérations croissent en (h₀/h)², le linéaire plafonnait la barre très tôt sur les grilles fines) | revue de code + repro headless |
| 2026-12-01 | **ETA basée sur la tendance du résidu** : le worker transmet it/résidu/tol à chaque palier de 100-200 it ; le thread principal estime le taux de convergence géométrique ρ et projette les itérations restantes — l'ETA ne grimpe plus artificiellement sur les grandes grilles et affiche le compteur d'itérations (le calcul paraissait bloqué : barre à plat alors que le worker tournait) | retour utilisateur : « 400 minutes, le PC n'a pas l'air de tourner » — reproduit : config toiture+soufflage haut converge en 6,8 s à maille 0,25 ; l'ETA linéaire explosait sur les grilles fines (la convergence RBGS dégrade plus vite que la calibration) |
| 2026-12-01 | **ETA corrigée** : poids des étapes calibrés sur les itérations réellement nécessaires (mesure : âge 34 %, température 10 %, couplage…) au lieu de parts arbitraires — la barre ne grimpe plus puis ne chute plus ; progression intra-étape interpolée sur le nombre d'itérations attendu (escalé à la taille de grille) | retour utilisateur : ETA qui augmentait continuellement avant de descendre brutalement |
| 2026-12-01 | **Reprises complètes** : sélecteurs meuble + face (dont face supérieure z+) dans l'interface des reprises, positions contextuelles — identique aux soufflages | retour utilisateur : reprises bloquées aux parois et à un seul meuble/une seule face |
| 2026-12-01 | **Direction réglable sur face de meuble** : soufflage depuis la face supérieure d'un meuble avec inclinaison (30/45/60°) + azimut ; libellés ▲/↗ ; marqueur circulaire sur le plan 2D pour le soufflage vertical pur | retour utilisateur : impossible de diriger le flux d'une bouche posée sur le dessus d'un meuble |
| 2026-12-01 | **Toitures non rectangulaires** : plafond variable (deux pans ou monopente, hauteur au faîtage Hr réglable), cellules de toiture exclues de la grille, volume sous pente recalculé (somme des cellules fluides) | demande utilisateur : modéliser les combles ; le rendu 3D montre les pentes translucides + pignons, la ligne de faîtage figure sur le plan 2D |
| 2026-12-01 | **Bouches sur meubles (face dessus)** : montage « cloison/meuble » avec face z+ (soufflage vertical ascendant) ; position X/Y réglable sur le dessus du meuble | demande utilisateur : placer des bouches sur toutes les surfaces des meubles, même portantes vers le haut |
| 2026-12-01 | **ETA de résolution** : progression intra-étape (postP toutes les 100-200 itérations depuis le worker) et temps restant estimé affiché dans la barre de progression | demande utilisateur : visibilité sur la durée du calcul |
| 2026-11-27 | **Bug fix affichage** : la heat map de vitesse était uniformément bleue — `fieldScale('vit')` calculait son P95 sur la grandeur affichée au moment de l'appel (les particules 3D l'appellent dès la fin de la résolution, alors que « balayage » est affiché) et mettait en cache une borne de ~322 « m/s » pour tout le run ; `grandeurVal(c, g)` prend désormais la grandeur demandée en paramètre et chaque grandeur a sa propre échelle | retour utilisateur : « peu importe la configuration, la vitesse est toujours bleue partout » ; headless : échelle vitesse 322,8 → 0,5 m/s, jets visibles (max 0,77 m/s en rouge), variation entre tranches confirmée (0,17 à z=2,3 contre 0,68 à z=1,1) |
| 2026-11-21 | Déploiement = GitHub Pages + fichier HTML autonome téléchargeable | contrainte « aucune installation sur le PC pro » ; partage par URL |
| 2026-11-21 | **Travail 100 % en local pour l'instant ; push GitHub uniquement à la fin, quand l'utilisateur est satisfait** | le repo local (`~/Documents/vibe/Simulation-balayage-ventilation-`) est la source de vérité pendant le développement ; GitHub Pages sera activé au moment du push final |
| 2026-11-21 | Métriques = modèle eulérien permanent sur grille, pas de lagrangien | le lagrangien ne garantit pas ∇·v = 0 et biaise l'âge (émission unique à t=0) |
| 2026-11-21 | Régime permanent résolu directement (équation de l'âge), pas de simulation longue tronquée | état permanent exact, plus rapide, zéro biais de durée |
| 2026-11-21 | Un seul fichier HTML autonome, zéro dépendance | compatibilité `file://` + Pages, zéro build, zéro install |
| 2026-11-21 | La CFD GPU (WebGPU/WASM) est repoussée en phase 3 | la phase 1 couvre le besoin pro (pièce seule, ventilation + thermique) |
| 2026-11-21 | La flottabilité est un couplage faible (2 itérations Boussinesq) | suffisant pour la stratification en pièce ; le couplage fort est phase 3 |
| 2026-11-21 | **Phase 1 livrée en local** : `index.html` autonome (61 Ko), moteur eulérien permanent validé (voir tableau ci-dessus) | le besoin pro (pièce seule, ventilation + thermique) est couvert ; push GitHub toujours différé à la satisfaction de l'utilisateur |
| 2026-11-21 | Bug fix : une ouverture (soufflage/reprise) placée dans un meuble posait sa source/puits dans une cellule solide → masse non conservée, heat map toute rouge. Corrigé (recherche BFS de la cellule libre la plus proche + avertissement affiché) | remontée utilisateur : heat map complètement rouge avec un meuble haut près de la reprise |
| 2026-11-21 | Ajout d’un avertissement « volume scindé » (BFS soufflage → reprise) et d’une **trace de convergence** par étape (itérations + résidu) affichée pendant/après le calcul et dans le rapport | l’utilisateur voulait voir que le calcul atteint bien l’état stable : le solveur itère jusqu’à résidu ~1e-8, le résultat affiché EST l’état permanent convergé (pas un instant figé) ; bilan aux reprises ≈ τN en est la signature |
| 2026-11-21 | **Phase 2 livrée en local** : Web Worker inline (calcul non bloquant), scénarios nommés, historique des runs, comparaison côte à côte de 2 runs, export CSV 3D, effet Coanda explicite | besoin pro : comparer des configurations rapidement, ne pas bloquer l’UI pendant le calcul, rejouer des runs passés ; push GitHub toujours différé à la satisfaction de l’utilisateur |
| 2026-11-22 | **P2.7 livrée en local** : fenêtres sur les parois + température extérieure (Robin U·Text, infiltration = air neuf à Text rééquilibrée sur les reprises, τN = V/(Q+Qinf), déperditions depWin/depInf) + v0/portée fabricant par bouche (calibrage du noyau du jet à vTerm) | demande utilisateur « avant la prochaine phase » : thermique réaliste avec l’extérieur et jets fidèles aux données fabricant ; non-régression res 0,25 validée (voir P2.7), écart ERE expliqué par la correction T=Tsouf aux soufflages |
| 2026-11-22 | **Bug fix** : le sélecteur « Grandeur affichée » (section 7) ne changeait jamais la heat map — `updSim` ne retenait que les valeurs numériques (`parseFloat('vit')` = NaN → affectation sautée, grandeur restait « balayage ») | remontée utilisateur : la heat map affichait toujours le balayage en vitesse/température ; corrigé (affectation directe pour `grandeur`), vérifié headless : grandeur = vit/temp/age OK et `grandeurVal` retourne bien la bonne grandeur |
| 2026-11-26 | **Phase 3 (partie applicable) livrée** : couplage flottabilité multi-passes réglable, sillage d'obstacles opt-in, apports internes du mobilier, h parois + rayonnement linéarisé, perméabilité Q4Pa (NF EN 12207) avec ΔP supposé, échelle de couleur adaptative (P95) — toutes les nouveautés neutres par défaut (non-régression validée) | demande utilisateur « implémente les futures phases » ; le solveur NS WebGPU complet est reporté avec justification (voir phase 3) |
| 2026-11-26 | **P3.8 retours utilisateur présentation** : souris 3D en convention OrbitControls, murs du fond visibles (test de visibilité inversé), jets avec rebond/étalement en jet de paroi (rebond modulé par la flottabilité, éventail à 90° sur impact normal), aperçu instantané déplacé dans le Web Worker (zéro freeze), rapport avec heat maps 720×525 en 2 colonnes | retours : déplacement non naturel, murs opposés absents, flux trop linéaire (pas de rebond/dispersion), rapport trop long, aperçu figeait la page |
| 2026-11-26 | **P3.7 mode présentation** : vue 3D en volume (faces remplies, sol heat map, cônes de jets), particules animées le long des lignes de courant, ⚡ aperçu instantané pendant le déplacement des bouches (résolution complète au relâchement), ▶ mode démo (rotation auto + balayage de tranche) | demande utilisateur : « visualisation attrayante en quasi temps réel pour montrer aux clients » — canvas 2D pur pour rester fichier unique universel (WebGL brut gardé en réserve) |
| 2026-11-26 | **Bug fix physique** : le signe de la flottabilité de Boussinesq était inversé (l'air chaud descendait, l'air froid montait) ; corrigé + nouvelle référence du cas 1 (ERE 181 → 216 %, âge moyen 11,6 → 9,6 min, τN inchangé) | trouvée en implémentant la phase 3 : la stratification chauffage/refroidissement était dans le mauvais sens ; headless : chaud en haut en chauffage, froid en bas en refroidissement |
| 2026-11-22 | **Bug fix affichage température** : l'échelle de couleurs « temp » allait de Text à max(Tsouf,Tamb)+1 → avec Text = 5 °C, toute la plage utile (17–22 °C) était écrasée en bleu uniforme. Corrigé : échelle = min/max réellement résolus du champ (`tempScale()`, cachée par run). Ajouts UX : **tooltip au survol** de la heat map (valeur exacte par cellule x,y,z) et **bandeau ⚠ « configuration modifiée depuis la dernière résolution »** quand on édite la config après un run (18 saisies + updSim marquées) | remontée utilisateur : heat map température « uniformément 17 °C » alors que soufflage à 22 °C ; cause = échelle élargie par Text + run non relancé après changement de Tsouf ; vérifié headless : échelle 18,8–22,2, 24 couleurs distinctes sur un dégradé 19→22 °C, ⚠ déclenché par updRoom mais pas par grandeur/tranche |

## 8. Questions ouvertes
- Rayonnement des parois et apports internes (occupants, bureautique) : phase 3 ?
- Couplage multi-pièces par portes : modèle de débit d'échange (ΔP) — phase 3.
- Normes cibles pour les métriques : NF EN 16798-1 (âge de l'air, ERE), ASHRAE 62.1, RE2020.
- Infiltration des fenêtres : actuellement débit imposé (m³/h) réparti uniformément ; piste = perméabilité
  (m³/h.m² sous 4 Pa, ex. NF EN 12207) convertie en débit selon un ΔP supposé, ou couplage pression (phase 3).

---

## 9. Revue complète et fiabilisation (2026-12-23)

### Corrections livrées

- **Sécurité et persistance** : échappement des guillemets dans les attributs HTML,
  validation structurelle des imports, contrôle des tableaux typés et des métriques,
  import atomique, limite de 50 Mo, identifiants uniques entre pièces, stockage corrompu
  traité comme vide et échec de sauvegarde désormais signalé.
- **Validation métier** : contrôles des dimensions, positions, débits et paramètres dans
  l'interface et le worker ; débit entrant = soufflage + infiltration ; ventilation par
  infiltration seule acceptée ; grille limitée à 5 millions de cellules ; plans en
  coordonnées négatives refusés au lieu de produire un domaine tronqué.
- **Numérique** : âge aux reprises pondéré par le débit propre de chaque reprise ;
  infiltrations incluses dans la connectivité ; distance aux parois externes et aux
  obstacles corrigée ; double calcul du volume sous toiture supprimé et mobilier traité
  comme en pièce plate ; température extérieure corrigée dans le transport GPU ; facteur
  de progression calculé après la grille ; champs non finis interceptés.
- **Toitures** : hauteur `roofMax()` commune à la grille, aux bouches, jets, tranches et
  rapports ; `Hr` ignoré en plafond plat ; maille verticale en `ceil` et cellules au-dessus
  du toit solides ; positionnement et collision des jets sur toute la hauteur sous pente.
- **Convergence** : maximum d'itérations, stagnation et résidu non fini marquent
  explicitement le run NON CONVERGÉ sur CPU et GPU. Les exports PNG/CSV de runs non
  convergés ou déconnectés sont bloqués ; le rapport de diagnostic reste possible avec
  avertissement visible.
- **Application** : ETA corrigée, badge de repli GPU fiable, annulation effective des
  workers, jetons contre les résultats tardifs, résultat rattaché à sa pièce d'origine,
  révisions contre les résultats périmés, aperçus non exportables, suppression de meuble
  avec détachment/réindexation des ouvertures, deltas de comparaison non trompeurs,
  CSV solide à 11 colonnes avec BOM UTF-8 et canvas 3D non réalloué à chaque frame.
- **Traçabilité** : badge d’en-tête initialisé avec la version `2026-12-23d` et sa date de
  publication, libellé repris dans chaque rapport exporté. La version `d` est également écrite
  dans le HTML statique afin de rester visible sans initialisation JavaScript.
- **Interface** : 14 sections repliables, aides masquables, fiches compactes pour les fenêtres,
  bouches, reprises et meubles, paramètres de calcul avancés regroupés et bouton **Calculer**
  dans l’en-tête. Les 69 champs, 17 listes et toutes les actions existantes sont conservés ;
  l’état d’ouverture des fiches est préservé lors de leur actualisation.

### Validation effectuée

- `node --test tests/*.test.mjs` : **38 tests réussis**, sans dépendance npm.
- Vérification DOM complète avec JSDOM : version `d` rendue, 14 sections au même niveau,
  69 champs, 17 listes, 41 boutons (nouveau raccourci compris), 3 paramètres simples et
  10 paramètres avancés, identifiants existants conservés et fiche ouverte préservée après
  actualisation. Seules les limites canvas propres à JSDOM sont signalées.
- Petit cas worker CPU de 64 cellules : convergence atteinte, τN = 480 s, ACH = 7,5 vol/h,
  résidu de divergence < 1e-10 et toutes les progressions finies.
- Cas worker en infiltration seule : τN = 960 s pour 8 m³ et 30 m³/h, connectivité valide.
- Cas monopente avec bouche à 3,9 m : 128 cellules, 8 niveaux, τN = 780 s, convergence et
  connectivité validées, aucune cellule fluide au-dessus du toit.
- Comparaison avant/après sur l'état normalisé produit par l'ancienne application, avec le
  même `Hr = 4,2 m` transmis aux deux versions pour isoler la correction du domaine :

| Mesure | Avant | Après | Commentaire |
|---|---:|---:|---|
| Cellules / niveaux | 6528 / 17 | 4224 / 11 | suppression des cellules au-dessus du plafond |
| τN | 1248 s | 1248 s | inchangé |
| ACH | 2,884615 vol/h | 2,884615 vol/h | inchangé |
| Âge moyen | 814,572 s | 551,132 s | −32,34 % |
| ERE | 153,21 % | 226,44 % | +47,79 % relatif |
| Âge aux reprises | 786,219 s | 515,769 s | −34,40 % |
| Résidu div max | 4,3760e-8 | 9,5627e-8 | dans les deux cas < 1e-7 |
| Température zone occupée | 18,3109 °C | 18,1357 °C | −0,175 K |
| Vitesse zone occupée | 0,087132 m/s | 0,086846 m/s | −0,33 % |
| Durée dans le bac à sable | 38,05 s | 19,03 s | indicatif, pas un benchmark |

La correction du domaine vertical change sensiblement les références historiques : les
cas métier de référence devront être rejoués avant usage contractuel. Les corrections de
distance de paroi et de pondération aux reprises sont également incluses dans ces mesures. Le chemin CPU est testé de bout en bout ; le WebGL2 matériel reste à valider
dans un vrai navigateur, le bac à sable ne fournissant ni navigateur ni contexte WebGL.

### Limites restantes connues

- Les boucles de solveur sont synchrones : pause/reprise est traitée entre les étapes,
  pas immédiatement au milieu d'une étape. La réinitialisation termine le worker.
- Les polygones à coordonnées négatives sont bloqués ; leur support natif nécessitera
  l'introduction d'une origine de grille dans tous les indexages et rendus.
- Le modèle reste un outil de comparaison simplifié, pas une CFD réglementaire. Les
  valeurs GPU/CPU devront être comparées sur plusieurs géométries et températures.

---

## 10. Interface simple et clarification CPU/GPU (2026-12-23 — version `2026-12-23e`)

### Corrections livrées

- **Suppression des tiroirs** introduits dans la version `d` : ils augmentaient le nombre de
  clics sans réduire réellement la complexité. Aucun élément `<details>` ne reste dans l’interface.
- **Mode simple par défaut** : blocs **Pièce**, **Ventilation**, **Calcul** et **Résultats**,
  six champs de pièce, débits et positions X/Y des bouches, choix de la maille, calcul, pause,
  réinitialisation et exports. Six indicateurs essentiels sont affichés au lieu des douze cartes
  détaillées.
- **Mode expert unique** : le bouton d’en-tête affiche l’ancien panneau complet sur un seul écran,
  sans tiroirs. Les deux modes appellent les mêmes fonctions de mise à jour et modifient la même
  étude ; le choix du mode est conservé localement.
- **CPU/GPU clarifié** : le repli sur le solveur CPU de référence n’est plus ajouté aux
  avertissements. Le badge neutre **CPU actif** conserve la raison technique en infobulle ; les
  anciens avertissements GPU sont filtrés, tandis que les alertes de convergence et de physique
  restent visibles. Le message final est condensé et le détail de convergence reste en infobulle.

### Validation effectuée

- `node --test tests/*.test.mjs` : **38 tests réussis**, sans dépendance npm.
- Vérification JSDOM : mode simple visible au démarrage, mode expert masqué, quatre blocs simples,
  six champs de pièce, deux soufflages et une reprise, six indicateurs simples contre onze en expert,
  aucun tiroir. Une dimension et un débit saisis en simple sont retrouvés dans les champs experts.
- Cas par défaut complet exécuté sur CPU : **4 224 cellules**, convergence et connectivité atteintes,
  τN = **1 248 s**, ACH = **2,884615 vol/h**, âge moyen = **551,132 s**, résidu de divergence =
  **9,56e-8**, durée sandbox = **19,34 s**, aucun avertissement. La raison CPU affichée est
  `OffscreenCanvas indisponible`, sans faire échouer le calcul.

---

## 11. Disposition des vues et compaction des alertes (2026-12-23 — version `2026-12-23f`)

### Corrections livrées

- **Grille bornée à la hauteur de l’écran** : colonne de réglages proportionnelle (`22 %`, avec
  minimum lisible) et zone de visualisation qui ne dépend plus de la hauteur du panneau de saisie.
- **Grande vue unique par défaut** : la carte 2D occupe toute la zone disponible ; la 3D et la vue
  combinée restent accessibles par onglets. Les indicateurs sont déplacés sous la vue.
- **Canvas adaptatif** : les dimensions du canvas 2D et de son calque suivent la zone disponible au
  lieu de rester fixées à 960 × 700. La 3D conserve son redimensionnement existant.
- **Alertes compactes** : les avertissements sont regroupés dans une ligne avec ellipse et détail
  complet en infobulle, au lieu de multiplier les grandes cartes au-dessus des graphiques.
- **Mode démo** : il bascule automatiquement vers la 3D lorsqu’il est lancé depuis la carte 2D.

### Validation effectuée

- `node --test tests/*.test.mjs` : **38 tests réussis**.
- DOM instrumenté sans erreur JavaScript : carte 2D redimensionnée à **1200 × 800**, vue 3D à
  **1000 × 600**, vue unique active par défaut et indicateurs placés après la zone graphique.
- Vérifications `file://` et HTTP simulé : modes simple/expert, synchronisation, pause et exports
  toujours fonctionnels.

---

## 12. Correction du chemin GPU WebGL2 (2026-12-23 — version `2026-12-23g`)

### Corrections livrées

- **Initialisation WebGL2** : VAO explicite avant les draws, suppression du forcing
  `high-performance` et conservation du message d’erreur du navigateur.
- **Transport aligné sur le CPU** : les cellules Dirichlet voisines utilisent `dirValT` ou zéro
  selon la grandeur, et les warm-starts réimposent ces valeurs avant le premier passage GPU.
- **Convergence** : le critère de stagnation Poisson GPU utilise les mêmes seuils que le CPU
  (`5` contrôles en augmentation après `500` itérations) au lieu de replier prématurément.
- **Lectures flottantes** : fonction `readFloat` commune qui vérifie le format/type de lecture et
  chaque erreur GL. Un auto-test `readPixels` est exécuté dès la création des framebuffers.
- **Diagnostic exploitable** : statut structuré `active / stage / message`, conservé dans les runs
  et affiché dans la zone de message par un clic sur le badge moteur.

### Validation effectuée

- `node --test tests/*.test.mjs` : **40 tests réussis**.
- Contexte WebGL2 instrumenté : `gpuSetup`, Poisson et transport exécutés avec VAO, **4 draws**,
  **3 lectures float validées** et **4 shaders** compilés dans le mock.
- Injection d’une erreur `readPixels` : repli CPU effectif avec étape `potentiel` et message
  `readPixels` conservé dans le diagnostic.
- Les tests CPU de référence et les vérifications DOM/`file://` restent verts. La validation sur
  le pilote GPU physique de l’utilisateur reste nécessaire : le sandbox ne fournit pas de WebGL
  matériel.

---

## 13. Finition CPU obligatoire après accélération GPU (2026-12-23 — version `2026-12-23h`)

### Problème reproduit

La configuration de base affichait « Non convergé » après 40 000 itérations avec des résidus de
potentiel et de projection. Une reproduction avec arrondis float32 à chaque mise à jour a confirmé
que la précision des textures GPU crée un plancher de résidu incompatible avec la tolérance double
précision du CPU. Le GPU ne doit donc plus retourner seul un résultat présenté comme final.

### Corrections livrées

- **Budget GPU limité** : 2 000 itérations pour Poisson et 4 000 pour le transport, au lieu de
  laisser le GPU tourner jusqu’à 40 000 itérations sans converger.
- **Finition CPU obligatoire** : le résultat GPU sert de warm-start au solveur CPU double précision,
  qui poursuit jusqu’à la tolérance de référence. Les deux solveurs Poisson et transport sont couverts.
- **Avertissements intermédiaires supprimés** : les états de convergence du GPU sont restaurés avant
  la finition, afin de ne pas conserver de faux messages lorsque le CPU converge ensuite.
- **Badge hybride honnête** : « GPU + CPU » avec diagnostic explicite ; en cas d’erreur GPU, le repli
  CPU conserve l’étape et le message exacts.

### Validation effectuée

- `node --test tests/*.test.mjs` : **42 tests réussis**, dont la finition Poisson et transport après
  un GPU simulé non convergé.
- Cas de base complet avec GPU simulé non convergé : **convergence et connectivité atteintes**,
  τN = **1 248 s**, ACH = **2,884615 vol/h**, âge moyen = **551,128 s**, ERE = **226,44 %**,
  résidu de divergence = **2,37e-9**, durée sandbox = **23,11 s**, aucun avertissement.
- La validation du gain de vitesse sur le pilote GPU physique reste à mesurer dans le navigateur de
  l’utilisateur ; la correction garantie est la convergence du résultat final, pas une promesse d’accélération
  sur tout matériel.

---

## 14. Évolutions proposées

### Priorité fonctionnelle

| Horizon | Évolution | Valeur professionnelle |
|---|---|---|
| Court terme | Occupants, horaires, scénarios été/hiver et présets de débits normatifs | Réduire la saisie et standardiser les études |
| Court terme | Analyse de sensibilité et intervalles d'incertitude sur Q, νt, U et positionnement des bouches | Distinguer un choix robuste d'un optimum artificiel |
| Moyen terme | CO₂, humidité et polluant passif avec sources et seuils | Étendre l'âge de l'air à des critères sanitaires explicites |
| Moyen terme | Pièces couplées par portes, grilles de transfert et débits dépendant de ΔP | Passer de pièces indépendantes à un bilan aéraulique du logement |
| Moyen terme | Accessibilité clavier, unités configurables, modèles de rapport et comparaison de variantes | Usage en réunion client et revue par un pair |

### Priorité technologie

1. **Solveurs coopératifs** : céder régulièrement la main dans les boucles CPU/GPU pour
   rendre pause et arrêt immédiats ; utiliser des `ArrayBuffer` transférables pour réduire
   les copies worker.
2. **Noyaux plus rapides** : évaluer multigrille ou gradient conjugué pour Poisson, puis
   WebGPU compute et WASM SIMD. Conserver WebGL2 puis CPU comme replis et exiger une
   validation numérique de chaque backend.
3. **Source maintenable, livrable inchangé** : modules TypeScript et tests unitaires en
   développement, bundle esbuild réinjecté dans un seul `index.html`. Ajouter Playwright
   pour tester CPU/GPU, `file://`, imports et exports dans de vrais navigateurs.
4. **Données** : schéma versionné avec migrations et IndexedDB pour les gros runs ;
   localStorage reste suffisant pour les petites configurations.
5. **NPU Intel / Intel AI Boost** :
   - cibler d'abord un **métamodèle ONNX** de pré-estimation ou de détection de
     configurations à risque, pas les solveurs à stencil eux-mêmes ;
   - privilégier **WebNN** si le navigateur, le pilote et le Core Ultra exposent le NPU,
     avec modèle quantifié embarqué et repli CPU/GPU ;
   - réserver **OpenVINO natif** à une version poste de travail optionnelle : son runtime
     local ne respecte pas la contrainte zéro installation du fichier unique ;
   - identifier le CPU exact, le système, le pilote et le navigateur, puis mesurer le
     temps de bout en bout transferts inclus contre CPU/GPU ;
   - entraîner et valider sur des pièces tenues à l'écart, publier l'erreur et n'accepter
     une estimation NPU que dans son domaine de validité, avec solveur de référence pour
     les cas incertains ou contractuels.
