// Demandes d'achat (P2, bloc A1).
import { http } from '../http'
import { qs } from './qs'

const D = '/api/appro/demandes'

export const demandesApi = {
  lister: (f = {}) => http.get(`${D}${qs(f)}`),
  options: () => http.get(`${D}/options`),
  apercuCircuit: (nature) => http.get(`${D}/apercu-circuit${qs({ nature })}`),
  lire: (id) => http.get(`${D}/${id}`),
  creer: (da) => http.post(D, da),
  modifier: (id, da) => http.put(`${D}/${id}`, da),
  soumettre: (id) => http.post(`${D}/${id}/soumettre`),
  valider: (id, commentaire) => http.post(`${D}/${id}/valider`, { commentaire }),
  refuser: (id, motif) => http.post(`${D}/${id}/refuser`, { motif }),
  annuler: (id, motif) => http.post(`${D}/${id}/annuler`, { motif }),
  annulerLigne: (id, idLigne, motif) => http.post(`${D}/${id}/lignes/${idLigne}/annuler`, { motif }),
  stockDisponible: (idArticle, idDepot) => http.get(`/api/appro/stocks/disponible${qs({ idArticle, idDepot })}`),
}
