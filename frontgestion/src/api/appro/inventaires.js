// Inventaires (P1, bloc A5 — RG-INV-01..06).
import { http } from '../http'
import { qs } from './qs'

export const inventairesApi = {
  lister: (f = {}) => http.get(`/api/appro/inventaires${qs(f)}`),
  lire: (id) => http.get(`/api/appro/inventaires/${id}`),
  creer: (inv) => http.post('/api/appro/inventaires', inv),
  demarrer: (id) => http.post(`/api/appro/inventaires/${id}/demarrer`),
  compter: (id, comptages) => http.put(`/api/appro/inventaires/${id}/comptages`, comptages),
  ajouterLigne: (id, ligne) => http.post(`/api/appro/inventaires/${id}/lignes`, ligne),
  rapprocher: (id) => http.post(`/api/appro/inventaires/${id}/rapprocher`),
  valider: (id, commentaire) => http.post(`/api/appro/inventaires/${id}/valider`, { commentaire }),
  annuler: (id, motif) => http.post(`/api/appro/inventaires/${id}/annuler`, { motif }),
}
