// Réclamations fournisseur (P4, RG-RET-01) — chaque réclamation pèse sur la note qualité (RG-RET-05).
import { http } from '../http'
import { qs } from './qs'

const R = '/api/appro/reclamations'

export const reclamationsApi = {
  /** f = { statut, type, idTiers, idReception, q, page, size } — réponse paginée { content, … } */
  lister: (f = {}) => http.get(`${R}${qs(f)}`),
  lire: (id) => http.get(`${R}/${id}`),
  /** body = { idReception, idReceptionLigne, type, description } ; preuve facultative (multipart data + fichier). */
  creer: (body, preuve) => {
    if (!preuve) return http.post(R, body)
    const fd = new FormData()
    fd.append('data', JSON.stringify(body))
    fd.append('fichier', preuve)
    return http.post(R, fd)
  },
  changerStatut: (id, statut, commentaire) => http.post(`${R}/${id}/statut`, { statut, commentaire }),
}

export const TYPES_RECLAMATION = {
  DEFAUT: 'Défaut',
  MAUVAISE_QUALITE: 'Mauvaise qualité',
  MANQUANT: 'Manquant',
  AUTRE: 'Autre',
}
