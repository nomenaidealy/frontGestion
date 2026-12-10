// Bons de retour fournisseur (P4, RG-RET-01..04). La validation d'un retour à suite AVOIR crée l'avoir via C7
// (le bon passe AVOIR_RECU) ; la suite REMPLACEMENT se solde en rattachant la réception de remplacement.
// Le back renvoie { entete, lignes } ; la version (@Version) passe en paramètre d'URL.
import { http } from '../http'
import { qs } from './qs'
export { reclamationsApi } from './reclamations'

const R = '/api/appro/retours'

export const retoursApi = {
  /** f = { etat, suite, idReception, idReclamation, q, page, size } */
  lister: (f = {}) => http.get(`${R}${qs(f)}`),
  lire: (id) => http.get(`${R}/${id}`),
  /** Bon de retour en PDF, servi inline : à ouvrir dans un nouvel onglet. */
  pdfUrl: (id) => `${R}/${id}/pdf`,
  /** r = { idReception, idReclamation, suite: 'AVOIR'|'REMPLACEMENT', motif, dateRetour, lignes: [{ idReceptionLigne, quantite }] } */
  creer: (r) => http.post(R, r),
  valider: (id, version) => http.post(`${R}/${id}/valider${qs({ version })}`),
  supprimer: (id) => http.del(`${R}/${id}`),
  remplacement: (id, idReception) => http.post(`${R}/${id}/remplacement`, { idReception }),
}

export const SUITES_RETOUR = { AVOIR: 'Avoir', REMPLACEMENT: 'Remplacement' }
