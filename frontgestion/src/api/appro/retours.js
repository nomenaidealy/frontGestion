// Réclamations et bons de retour fournisseur (P4, bloc A3 — RG-RET-01..04) ; la suite AVOIR crée l'avoir via C7.
import { http } from '../http'
import { qs } from './qs'

export const reclamationsApi = {
  lister: (f = {}) => http.get(`/api/appro/reclamations${qs(f)}`),
  lire: (id) => http.get(`/api/appro/reclamations/${id}`),
  creer: (body) => http.post('/api/appro/reclamations', body),
  changerStatut: (id, statut, commentaire) => http.post(`/api/appro/reclamations/${id}/statut`, { statut, commentaire }),
}

export const retoursApi = {
  lister: (f = {}) => http.get(`/api/appro/retours${qs(f)}`),
  lire: (id) => http.get(`/api/appro/retours/${id}`),
  creer: (body) => http.post('/api/appro/retours', body),
  valider: (id, version) => http.post(`/api/appro/retours/${id}/valider${qs({ version })}`),
  supprimer: (id) => http.del(`/api/appro/retours/${id}`),
  remplacement: (id, idReception) => http.post(`/api/appro/retours/${id}/remplacement`, { idReception }),
}
