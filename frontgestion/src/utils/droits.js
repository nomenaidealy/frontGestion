// Droits d'accès aux pages, menus et actions — source unique côté front.
// Reflète la matrice « Qui fait quoi » du cahier (§2.2) et les contrôles serveur (Acces.exiger) :
// le back reste l'autorité (RG-DRT-A01), ce fichier évite seulement d'afficher ce qui serait refusé.
//
// Valeur d'un droit :
//   TOUS        → tout utilisateur connecté
//   HORS_APPRO  → tout utilisateur sauf les comptes purement Approvisionnement (cloisonnement RH, RG-DRT-A05)
//   [rôles…]    → au moins un de ces rôles, ou une capacité tenue du poste (user.capacites, ex. AVIS_FINANCE_APPRO)

export const ROLES_APPRO = ['Acheteur', 'ResponsableAppro', 'Magasinier', 'ControleurQualite']
export const TOUS = 'TOUS'
export const HORS_APPRO = 'HORS_APPRO'

// Capacité calculée par le back d'après le poste occupé : DAF titulaire ou délégué (RG-DRT-A03).
export const AVIS_FINANCE_APPRO = 'AVIS_FINANCE_APPRO'

const ACTEURS_APPRO_ET_PILOTAGE = ['Acheteur', 'ResponsableAppro', 'Magasinier', 'ControleurQualite', 'Finance', 'DG', 'ADMIN']

export const DROITS = {
  // ---------------------------------------------------------------- SIRH soumis au cloisonnement RH
  'besoins.consulter': HORS_APPRO,     // fiches avec fourchettes salariales et coût annuel
  'postes.consulter': HORS_APPRO,      // fiches de poste avec grille salariale

  // ---------------------------------------------------------------- A1 — Demandes d'achat
  'appro.demandes.consulter': TOUS,    // tout salarié est demandeur ; le service filtre ce que chacun voit
  'appro.demandes.creer': TOUS,
  'appro.demandes.matierePremiere': ['Acheteur', 'ResponsableAppro'],
  'appro.demandes.aTraiter': ['Acheteur', 'ResponsableAppro', 'Magasinier', 'Finance', 'DG', 'ADMIN'],
  'appro.demandes.servirStock': ['Acheteur', 'ResponsableAppro', 'Magasinier'],

  // ---------------------------------------------------------------- A2 — Consultations
  'appro.consultations.consulter': ['Acheteur', 'ResponsableAppro', 'Finance', 'DG', 'ADMIN', AVIS_FINANCE_APPRO],
  'appro.consultations.gerer': ['Acheteur', 'ResponsableAppro'],
  // Indicatifs : les boutons suivent workflow.actions renvoyé par le back (titulaire/délégué poste_daf, poste_dg)
  'appro.consultations.avisFinance': [AVIS_FINANCE_APPRO], // DAF (ou délégué) uniquement, pas le simple rôle Finance
  'appro.consultations.arbitrer': ['ResponsableAppro', 'DG'],

  // ---------------------------------------------------------------- A4 — Paiements fournisseurs
  'appro.paiements.consulter': ['Finance', 'DG'],
  'appro.paiements.enregistrer': ['Finance'],
  'appro.factures.consulter': ['Finance', 'DG', 'ResponsableAppro'],
  'appro.factures.gerer': ['Finance'],
  'appro.avoirs.consulter': ['Finance', 'DG', 'ResponsableAppro'],
  'appro.avoirs.gerer': ['Finance'],

  // ---------------------------------------------------------------- A3 — Bons de commande
  'appro.commandes.consulter': ACTEURS_APPRO_ET_PILOTAGE,
  // Indicatifs : les boutons suivent les « actions » renvoyées par le back
  'appro.commandes.valider': ['ResponsableAppro', 'DG'],
  'appro.commandes.gerer': ['Acheteur', 'ResponsableAppro'],

  // ---------------------------------------------------------------- A3 — Réceptions & retours
  'appro.receptions.consulter': ACTEURS_APPRO_ET_PILOTAGE,
  'appro.receptions.saisir': ['Magasinier', 'ResponsableAppro'],
  'appro.receptions.controler': ['ControleurQualite', 'ResponsableAppro'],
  'appro.retours.consulter': ACTEURS_APPRO_ET_PILOTAGE,

  // ---------------------------------------------------------------- A3 — Avenants, réclamations (Sprint 3)
  'appro.avenants.creer': ['Acheteur', 'ResponsableAppro'],
  'appro.avenants.validerMineur': ['ResponsableAppro', 'DG'],
  'appro.avenants.avisFinance': ['Finance'],
  'appro.avenants.decisionDg': ['DG'],

  'appro.reclamations.consulter': ACTEURS_APPRO_ET_PILOTAGE,
  'appro.reclamations.gerer': ['Magasinier', 'ControleurQualite', 'Acheteur', 'ResponsableAppro'],
  'appro.retours.gerer': ['Magasinier', 'ControleurQualite', 'ResponsableAppro'],

  // ---------------------------------------------------------------- A5 — Stocks
  'appro.stocks.consulter': ACTEURS_APPRO_ET_PILOTAGE,
  'appro.stocks.repriseInitiale': ['ADMIN', 'ResponsableAppro'],
  'appro.inventaires.consulter': ACTEURS_APPRO_ET_PILOTAGE,
  'appro.inventaires.gerer': ['ResponsableAppro', 'Magasinier'], // ouvrir, compter, rapprocher (validation : service)
  'appro.stocks.mouvementManuel': ['Magasinier', 'ResponsableAppro'],   // transfert et mise au rebut motivés

  // ---------------------------------------------------------------- A0 — Référentiels
  'appro.articles.consulter': ACTEURS_APPRO_ET_PILOTAGE,
  'appro.articles.gerer': ['ADMIN', 'DG', 'ResponsableAppro', 'Acheteur'],
  'appro.fournisseurs.consulter': ACTEURS_APPRO_ET_PILOTAGE,
  'appro.fournisseurs.gerer': ['ADMIN', 'DG', 'Finance', 'ResponsableAppro', 'Acheteur'],
  'appro.fournisseurs.ribs.consulter': ['ADMIN', 'DG', 'Finance', 'ResponsableAppro', 'Acheteur'],
  'appro.fournisseurs.ribs.gerer': ['Finance'],
  'appro.entrepots.consulter': ACTEURS_APPRO_ET_PILOTAGE,
  'appro.entrepots.gerer': ['ADMIN', 'DG', 'ResponsableAppro', 'Magasinier'],
  'appro.entites.gerer': ['ADMIN', 'DG', 'ResponsableAppro'],
  'appro.politique.consulter': ['ADMIN', 'DG', 'Finance', 'ResponsableAppro', 'Acheteur'],
  'appro.politique.gerer': ['ADMIN', 'DG', 'Finance'],
}

/** Vrai si tous les rôles de l'utilisateur sont des rôles Approvisionnement (RG-DRT-A05). */
export function estApproSeulement(roles = []) {
  return roles.length > 0 && roles.every((r) => ROLES_APPRO.includes(r))
}

/** L'utilisateur ayant ces rôles a-t-il le droit demandé ? Un droit inconnu est refusé. */
export function autorise(droit, roles = []) {
  const regle = DROITS[droit]
  if (regle === undefined) {
    if (import.meta.env?.DEV) console.warn(`Droit inconnu : ${droit}`)
    return false
  }
  if (regle === TOUS) return true
  if (regle === HORS_APPRO) return !estApproSeulement(roles)
  return regle.some((r) => roles.includes(r))
}
