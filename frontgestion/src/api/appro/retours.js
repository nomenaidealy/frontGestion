// Bons de retour fournisseur (P4, bloc A3 — RG-RET-01..04) ; la suite AVOIR crée l'avoir via C7.
import { http } from '../http'
import { qs } from './qs'

// Réexporté ici pour les écrans qui traitent réclamations et retours ensemble (ReclamationsListe.vue)
export { reclamationsApi } from './reclamations'

const R = '/api/appro/retours'

export const retoursApi = {
  /** f = { etat, suite, idReception, idReclamation, q, page, size } */
  lister: (f = {}) => http.get(`${R}${qs(f)}`),
  /** { entete, lignes } */
  lire: (id) => http.get(`${R}/${id}`),
  /** body = { idReception, idReclamation, suite: 'AVOIR'|'REMPLACEMENT', motif, dateRetour, lignes: [{ idReceptionLigne, quantite }] } */
  creer: (body) => http.post(R, body),
  valider: (id, version) => http.post(`${R}/${id}/valider${qs({ version })}`),
  supprimer: (id) => http.del(`${R}/${id}`),
  /** idReception = réception qui a apporté la marchandise de remplacement. */
  remplacement: (id, idReception) => http.post(`${R}/${id}/remplacement`, { idReception }),
}

export const SUITES_RETOUR = { AVOIR: 'Avoir', REMPLACEMENT: 'Remplacement' }
