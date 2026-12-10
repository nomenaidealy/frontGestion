// Mise en forme commune : dates, montants, libellés et couleurs des états.

const optsDate = { day: '2-digit', month: '2-digit', year: 'numeric' }

/** '2026-10-23' -> '23/10/2026' */
export function dateFr(v) {
  if (!v) return '—'
  const d = typeof v === 'string' && v.length === 10 ? new Date(v + 'T00:00:00') : new Date(v)
  return isNaN(d) ? String(v) : d.toLocaleDateString('fr-FR', optsDate)
}

/** '2026-10-23T09:12:00' -> '23/10/2026 09:12' */
export function dateHeure(v) {
  if (!v) return '—'
  const d = new Date(v)
  return isNaN(d) ? String(v) : `${d.toLocaleDateString('fr-FR', optsDate)} ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
}

/** Il y a 5 min, hier, le 12/10… */
export function depuis(v) {
  if (!v) return ''
  const d = new Date(v)
  const s = (Date.now() - d.getTime()) / 1000
  if (s < 60) return "à l'instant"
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`
  if (s < 172800) return 'hier'
  return `le ${dateFr(v)}`
}

/** 3200000 -> '3 200 000 Ar' */
export function ariary(v) {
  if (v === null || v === undefined || v === '') return '—'
  return Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 0 }).replace(/[  ]/g, ' ') + ' Ar'
}

/** 3200000 -> '3,2 M Ar' (indicateurs) */
export function ariaryCourt(v) {
  if (v === null || v === undefined) return '—'
  const n = Number(v)
  if (Math.abs(n) >= 1e9) return (n / 1e9).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' Md Ar'
  if (Math.abs(n) >= 1e6) return (n / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' M Ar'
  return ariary(n)
}

export const nombre = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('fr-FR'))

export function initiales(nom) {
  if (!nom) return '?'
  const p = String(nom).replace(/\(.*\)/, '').trim().split(/[\s._-]+/).filter(Boolean)
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || '?'
}

export const aujourdhui = () => new Date().toISOString().slice(0, 10)

/**
 * États de chaque objet métier : libellé lisible + ton de la pastille (ok, wait, ko, info, brand, '').
 * Utilisé par <Statut type="besoin" :valeur="b.etat" />.
 */
export const ETATS = {
  besoin: {
    EN_ATTENTE: ['En validation', 'wait'], OUVERT: ['Recrutement ouvert', 'info'], POURVU: ['Pourvu', 'ok'], ANNULE: ['Annulé', 'ko'],
  },
  siege: {
    EN_ATTENTE: ['En attente', 'wait'], OUVERT: ['À pourvoir', 'info'], POURVU: ['Pourvu', 'ok'], ANNULE: ['Annulé', 'ko'],
  },
  poste: { PROPOSE: ['Proposé', 'wait'], ACTIF: ['Actif', 'ok'], REFUSE: ['Refusé', 'ko'], SUPPRIME: ['Supprimé', ''] },
  occupation: { LIBRE: ['Vacant', 'info'], OCCUPE: ['Occupé', 'brand'] },
  offre: { BROUILLON: ['Brouillon', ''], PUBLIEE: ['Publiée', 'ok'], CLOTUREE: ['Clôturée', 'ko'] },
  candidature: {
    DEPOSEE: ['Nouvelle', 'info'], PRESELECTIONNER: ['En sélection', 'wait'], RETENUE: ['Retenue', 'ok'], REFUSE: ['Refusée', 'ko'], DESISTE: ['Désistée', ''],
  },
  contrat: { CREE: ['Créé', 'info'], VALIDE: ['Validé', 'wait'], SIGNE: ['Signé', 'ok'], TERMINE: ['Terminé', ''], ANNULE: ['Annulé', 'ko'] },
  demandeContrat: {
    A_INSTRUIRE: ['À instruire (RH)', 'wait'], A_VALIDER_FINANCE: ['Avis Finance', 'wait'], A_VALIDER_DG: ['À valider (DG)', 'wait'],
    VALIDEE: ['Validée', 'ok'], REFUSEE: ['Refusée', 'ko'], ANNULEE: ['Annulée', ''],
  },
  onboarding: { EN_COURS: ['En cours', 'wait'], TERMINE: ['Terminé', 'ok'] },
  tache: { A_FAIRE: ['À faire', 'wait'], FAIT: ['Fait', 'ok'], NON_APPLICABLE: ['Non applicable', ''] },
  compte: { ACTIF: ['Actif', 'ok'], EN_ATTENTE: ['À valider', 'wait'], DESACTIVE: ['Désactivé', 'ko'] },
  delegation: { A_VENIR: ['À venir', 'info'], EN_COURS: ['En cours', 'ok'], TERMINEE: ['Terminée', ''] },
  grille: { EN_VIGUEUR: ['En vigueur', 'ok'], A_VENIR: ['À venir', 'info'], ECHUE: ['Échue', ''], A_VALIDER: ['À valider (DG)', 'wait'], REFUSEE: ['Refusée', 'ko'] },
  budget: { A_VALIDER: ['À valider (DG)', 'wait'], VALIDE: ['Validé', 'ok'], REFUSE: ['Refusé', 'ko'] },
  employe: { ACTIF: ['En poste', 'ok'], PARTI: ['Parti', ''] },
  // === Approvisionnement & Stocks ===
  tiers: { ACTIF: ['Actif', 'ok'], INACTIF: ['Inactif', 'ko'] },
  da: {
    BROUILLON: ['Brouillon', ''], EN_VALIDATION_N1: ['Validation N+1', 'wait'], A_TRAITER_ACHAT: ['À traiter (Achat)', 'info'],
    EN_COURS_ACHAT: ['En cours d’achat', 'brand'], SERVIE_STOCK: ['Servie sur stock', 'ok'], COMMANDEE: ['Commandée', 'ok'],
    CLOTUREE: ['Clôturée', 'ok'], REFUSEE: ['Refusée', 'ko'], ANNULEE: ['Annulée', ''],
  },
  daLigne: {
    A_TRAITER: ['À traiter', 'info'], SERVIE_STOCK: ['Servie sur stock', 'ok'], A_ACHETER: ['À acheter', 'wait'],
    EN_CONSULTATION: ['En consultation', 'brand'], COMMANDEE: ['Commandée', 'ok'], ANNULEE: ['Annulée', ''],
  },
  consultation: {
    OUVERTE: ['Ouverte', 'info'], COMPAREE: ['Comparée', 'brand'], EN_ATTENTE_FINANCE: ['Avis Finance', 'wait'],
    EN_ATTENTE_DG: ['Arbitrage DG', 'wait'], ARBITREE: ['Arbitrée', 'ok'], CLOTUREE: ['Clôturée', 'ok'], REJETEE: ['Rejetée', 'ko'],
  },
  bc: {
    BROUILLON: ['Brouillon', ''], VALIDE: ['Validé', 'info'], ENVOYE: ['Envoyé', 'brand'],
    PARTIELLEMENT_RECU: ['Partiellement reçu', 'wait'], RECU: ['Reçu', 'ok'], CLOTURE: ['Clôturé', 'ok'], ANNULE: ['Annulé', 'ko'],
  },
  avenant: {
    BROUILLON: ['Brouillon', ''], EN_ATTENTE_FINANCE: ['Avis Finance', 'wait'], EN_ATTENTE_DG: ['Décision DG', 'wait'],
    APPLIQUE: ['Appliqué', 'ok'], REFUSE: ['Refusé', 'ko'],
  },
  reception: { BROUILLON: ['Brouillon', ''], CONTROLE_QUALITE: ['Contrôle qualité', 'wait'], VALIDEE: ['Validée', 'ok'], ANNULEE: ['Annulée', 'ko'] },
  reclamation: { OUVERTE: ['Ouverte', 'wait'], EN_COURS: ['En cours', 'info'], CLOTUREE: ['Clôturée', 'ok'] },
  signalement: { SIGNALE: ['Signalé', 'wait'], REINTEGRE: ['Repris', 'ok'], CLASSE: ['Classé sans suite', ''] },
  retour: { BROUILLON: ['Brouillon', ''], VALIDE: ['Validé', 'info'], AVOIR_RECU: ['Avoir reçu', 'ok'], REMPLACE: ['Remplacé', 'ok'] },
  avoir: { NON_IMPUTE: ['Non imputé', 'wait'], PARTIELLEMENT_IMPUTE: ['Partiellement imputé', 'info'], IMPUTE: ['Imputé', 'ok'], ANNULE: ['Annulé', 'ko'] },
  litige: { OUVERT: ['Ouvert', 'ko'], RESOLU_AVOIR: ['Résolu par avoir', 'ok'], DEBLOQUE_EXCEPTION: ['Exception', 'wait'], ANNULE: ['Annulé', ''] },
  facture: {
    SAISIE: ['Saisie', 'info'], BLOQUEE_LITIGE: ['Bloquée litige', 'ko'], VALIDEE_A_PAYER: ['Validée à payer', 'brand'],
    PARTIELLEMENT_PAYEE: ['Partiellement payée', 'wait'], SOLDEE: ['Soldée', 'ok'], ANNULEE: ['Annulée', ''],
  },
  inventaire: {
    OUVERT: ['Ouvert', 'info'], EN_COMPTAGE: ['En comptage', 'wait'], RAPPROCHE: ['Rapproché', 'brand'],
    EN_VALIDATION: ['En validation', 'wait'], CLOTURE: ['Clôturé', 'ok'], ANNULE: ['Annulé', 'ko'],
  },
  emplacement: { DISPONIBLE: ['Disponible', 'ok'], QUARANTAINE: ['Quarantaine', 'wait'], TRANSIT: ['Transit', 'info'], REBUT: ['Rebut', 'ko'] },
  mouvement: {
    ENTREE_INITIALE: ['Stock initial', 'info'], RECEPTION: ['Réception', 'ok'], SORTIE_INTERNE: ['Sortie interne', 'brand'],
    TRANSFERT: ['Transfert', 'info'], RETOUR_FOURNISSEUR: ['Retour fournisseur', 'wait'], REBUT: ['Rebut', 'ko'], AJUSTEMENT_INVENTAIRE: ['Ajustement inventaire', 'wait'],
    RETOUR_INTERNE: ['Retour du demandeur', 'wait'],
  },
  audit: { RH: ['RH', 'info'], APPROVISIONNEMENT: ['Approvisionnement', 'brand'] },
  immo: { EN_STOCK: ['En stock', 'info'], EN_SERVICE: ['En service', 'ok'], EN_MAINTENANCE: ['En maintenance', 'wait'], AMORTI: ['Amortie', 'brand'], REFORME: ['Réformée', 'ko'], CEDE: ['Cédée', ''] },
}

export function etat(type, valeur) {
  const e = ETATS[type]?.[valeur]
  return e ? { libelle: e[0], ton: e[1] } : { libelle: valeur ?? '—', ton: '' }
}

export const MOTIFS_CONTRAT = { AUGMENTATION: 'Augmentation de salaire', RENOUVELLEMENT: 'Renouvellement du contrat', TRANSFORMATION: 'Changement de type de contrat' }
export const ORIGINES_DEMANDE = { RH: 'Proposition de la RH', DG: 'Proposition du DG', MANAGER: 'Demande du manager', EMPLOYE: "Demande de l'employé" }
export const TYPES_BESOIN = { CREATION: 'Création de poste', REMPLACEMENT: 'Remplacement' }
export const TYPES_UNITE = { DIRECTION: 'Direction', DEPARTEMENT: 'Département', SERVICE: 'Service', SECTION: 'Section' }
export const MOTIFS_DEPART = {
  DEMISSION: 'Démission', LICENCIEMENT: 'Licenciement', FIN_CONTRAT: 'Fin de contrat', RETRAITE: 'Retraite', AUTRE: 'Autre',
}
export const NATURES_BUDGET = { RH: 'RH', APPROVISIONNEMENT: 'Approvisionnement', INVESTISSEMENT: 'Investissement' }
export const PERIMETRES_DELEGATION = { TOUT: 'Tout', RH: 'RH', APPROVISIONNEMENT: 'Approvisionnement', FINANCE: 'Finance' }
export const CATEGORIES_ARTICLE = {
  MATIERE_PREMIERE: 'Matière première',
  MARCHANDISE_REVENTE: 'Marchandise revente',
  FOURNITURE: 'Fourniture',
  EQUIPEMENT: 'Équipement',
  IMMOBILISATION: 'Immobilisation',
  SERVICE: 'Service',
}
/** Nature de l'article : chaque type a sa page dans « Référentiels achats ». */
export const TYPES_ARTICLE = { PRODUIT: 'Produit', SERVICE: 'Service', IMMOBILISATION: 'Immobilisation' }
/** Catégories d'usage d'un produit (un service ou une immobilisation a une catégorie égale à son type). */
export const CATEGORIES_PRODUIT = {
  MATIERE_PREMIERE: 'Matière première',
  MARCHANDISE_REVENTE: 'Marchandise revente',
  FOURNITURE: 'Fourniture',
  EQUIPEMENT: 'Équipement',
}
/** Paramètres de politique_appro (RG-REF-A08) : libellé, type de saisie et bornes contrôlées aussi côté serveur. */
export const PARAMETRES_POLITIQUE = {
  poste_daf: { libelle: 'Poste Finance (DAF)', type: 'poste' },
  poste_dg: { libelle: 'Poste Direction générale', type: 'poste' },
  min_proformas: { libelle: 'Pro-formas minimum', type: 'entier', min: 1, max: 20 },
  note_qualite_defaut: { libelle: 'Note qualité par défaut (/20)', type: 'decimal', min: 0, max: 20 },
  poids_equilibre: { libelle: 'Poids profil Équilibré (prix/délai/paiement/qualité)', type: 'poids' },
  seuil_arbitrage_dg_ar: { libelle: "Seuil d'arbitrage DG", type: 'montant', dgSeul: true },
  categories_arbitrage_dg: { libelle: 'Catégories toujours arbitrées par le DG', type: 'categories', dgSeul: true },
  seuil_avenant_delai_jours: { libelle: 'Seuil avenant délai (jours)', type: 'entier', min: 0, max: 3650 },
  plafond_surplus_reception_pct: { libelle: 'Surplus de réception toléré (%)', type: 'pct' },
  tolerance_prix_pct: { libelle: 'Tolérance prix facture (%)', type: 'pct' },
  tolerance_qte_facture_pct: { libelle: 'Tolérance quantité facture (%)', type: 'pct' },
  seuil_ecart_inventaire_dg_ar: { libelle: "Seuil d'écart d'inventaire DG", type: 'montant', dgSeul: true },
  preavis_echeance_facture_jours: { libelle: 'Préavis échéance facture (jours)', type: 'entier', min: 0, max: 3650 },
  delai_separation_rib_paiement_jours: { libelle: 'Délai RIB récent → paiement (jours)', type: 'entier', min: 0, max: 3650 },
  engagement_base: { libelle: "Base de l'engagement budgétaire", type: 'choix', choix: ['HT', 'TTC'] },
}
