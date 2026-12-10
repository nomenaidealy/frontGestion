// Consultations fournisseurs, pro-formas et comparateur (P3, bloc A2).
import { http } from '../http'
import { qs } from './qs'

const C = '/api/appro/consultations'

export const consultationsApi = {
  lignesEligibles: (f = {}) => http.get(`${C}/lignes-eligibles${qs(f)}`),
  lister: (f = {}) => http.get(`${C}${qs(f)}`),
  lire: (id) => http.get(`${C}/${id}`),
  creer: (c) => http.post(C, c),
  /** Pro-forma avec pièce jointe facultative (multipart : data JSON + fichier). */
  ajouterProforma: (id, data, fichier) => {
    if (!fichier) return http.post(`${C}/${id}/proformas`, data)
    const fd = new FormData()
    fd.append('data', JSON.stringify(data))
    fd.append('fichier', fichier)
    return http.post(`${C}/${id}/proformas`, fd)
  },
  supprimerProforma: (id, idProforma) => http.del(`${C}/${id}/proformas/${idProforma}`),
  comparer: (id, poids) => http.post(`${C}/${id}/comparer`, poids),
  definirArbitrageDg: (id, exiger, motif = null) => http.put(`${C}/${id}/arbitrage-dg`, { exiger, motif }),

  // --- Comparateur global, dérogation, avis Finance, arbitrage (RG-CON-01..12) ---
  comparateur: (id) => http.get(`${C}/${id}/comparateur`),
  workflow: (id) => http.get(`${C}/${id}/workflow`),
  /** data = { derogation, motif, justification } ; pièce justificative facultative (multipart). */
  definirDerogation: (id, data, fichier) => {
    if (!fichier) return http.put(`${C}/${id}/derogation`, data)
    const fd = new FormData()
    fd.append('data', JSON.stringify(data))
    fd.append('fichier', fichier)
    return http.put(`${C}/${id}/derogation`, fd)
  },
  transmettreFinance: (id, motif = null) => http.post(`${C}/${id}/transmettre-finance`, { motif }),
  emettreAvisFinance: (id, avis, motif) => http.post(`${C}/${id}/avis-finance`, { avis, motif }),
  /** req = { choix, idProforma, lignesRetenues: [idProformaLigne], motif, derogationApprouvee, idDepot } */
  arbitrer: (id, req) => http.post(`${C}/${id}/arbitrer`, req),
}

/** Motifs de dérogation au minimum de pro-formas (RG-CON-02). */
export const MOTIFS_DEROGATION = {
  FOURNISSEUR_UNIQUE: 'Fournisseur unique',
  URGENCE: 'Urgence',
  PETIT_MONTANT: 'Petit montant',
}

/** Avis budgétaire Finance : libellé + ton de pastille. */
export const AVIS_FINANCE = {
  FAVORABLE: ['Favorable', 'ok'],
  FAVORABLE_SOUS_RESERVE: ['Favorable sous réserve', 'wait'],
  DEFAVORABLE: ['Défavorable', 'ko'],
}

/** Choix du décideur d'arbitrage (RG-CON-12). */
export const CHOIX_ARBITRAGE = {
  RECOMMANDE: 'Retenir l’offre recommandée',
  AUTRE: 'Retenir une autre offre',
  RENVOI: 'Renvoyer à l’acheteur (retour « Comparée »)',
  REJET: 'Rejeter la consultation (lignes DA « À acheter »)',
}

export const NIVEAUX_ARBITRAGE = { RESP_APPRO: 'Responsable Appro', DG: 'Direction générale' }

/** Profils de pondération (RG-CON-04) : prix, délai, paiement, qualité. */
export const PROFILS = {
  PRIX: { libelle: 'Prix', poids: [60, 20, 10, 10] },
  URGENCE: { libelle: 'Urgence', poids: [30, 50, 10, 10] },
  TRESORERIE: { libelle: 'Trésorerie', poids: [30, 20, 40, 10] },
  EQUILIBRE: { libelle: 'Équilibré', poids: [40, 30, 15, 15] },
}
