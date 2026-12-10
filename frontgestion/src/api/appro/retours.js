// Bons de retour fournisseur (P4, RG-RET-01..05).
import { http } from '../http'
import { qs } from './qs'

const R = '/api/appro/retours'

export const retoursApi = {
  /** f = { etat, idReception, q, page, size } */
  lister: (f = {}) => http.get(`${R}${qs(f)}`),
  lire: (id) => http.get(`${R}/${id}`),
  /** r = { idReception, idReclamation, suite: 'AVOIR'|'REMPLACEMENT', motif, dateRetour, lignes: [{ idReceptionLigne, quantite }] } */
  creer: (r) => http.post(R, r),
  valider: (id, version) => http.post(`${R}/${id}/valider`, { version }),
  remplacement: (id, idReceptionRemplacement) => http.post(`${R}/${id}/remplacement`, { idReceptionRemplacement }),
  avoirRecu: (id) => http.post(`${R}/${id}/avoir-recu`),
}

export const SUITES_RETOUR = { AVOIR: 'Avoir', REMPLACEMENT: 'Remplacement' }
