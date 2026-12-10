// Immobilisations (P2, bonus) : parc, plan d'amortissement, VNC, mise en service, affectation, sortie.
import { http } from '../http'
import { qs } from './qs'

const I = '/api/appro/immobilisations'

export const immobilisationsApi = {
  lister: (f = {}) => http.get(`${I}${qs(f)}`), // liste non paginée : statut, idUniteOrga, idArticle, q
  synthese: () => http.get(`${I}/synthese`),
  lire: (id) => http.get(`${I}/${id}`), // { immobilisation, plan[], affectations[], actions }
  plan: (id) => http.get(`${I}/${id}/plan`),
  vnc: (id, date) => http.get(`${I}/${id}/vnc${qs({ date })}`),
  miseEnService: (id, corps) => http.post(`${I}/${id}/mise-en-service`, corps),
  affecter: (id, corps) => http.post(`${I}/${id}/affecter`, corps),
  changerStatut: (id, statut, commentaire) => http.post(`${I}/${id}/statut`, { statut, commentaire }),
  reformer: (id, motif, dateSortie) => http.post(`${I}/${id}/reformer`, { motif, dateSortie }),
  ceder: (id, motif, dateSortie) => http.post(`${I}/${id}/ceder`, { motif, dateSortie }),
  employes: (q) => http.get(`/api/appro/referentiels/employes-options${qs({ q })}`),
}

export const STATUTS_IMMO = {
  EN_STOCK: 'En stock', EN_SERVICE: 'En service', EN_MAINTENANCE: 'En maintenance',
  AMORTI: 'Amortie', REFORME: 'Réformée', CEDE: 'Cédée',
}
