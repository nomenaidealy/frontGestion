// Réclamations fournisseur (P4, RG-RET-01).
import { http } from '../http'
import { qs } from './qs'

const R = '/api/appro/reclamations'

export const reclamationsApi = {
  /** f = { statut, idTiers, idReception } */
  lister: (f = {}) => http.get(`${R}${qs(f)}`),
  lire: (id) => http.get(`${R}/${id}`),
  /** r = { idReception, idReceptionLigne, type, description } ; preuve facultative (multipart). */
  creer: (r, preuve) => {
    if (!preuve) return http.post(R, r)
    const fd = new FormData()
    fd.append('data', JSON.stringify(r))
    fd.append('fichier', preuve)
    return http.post(R, fd)
  },
  changerStatut: (id, statut, commentaire) => http.put(`${R}/${id}/statut`, { statut, commentaire }),
}

export const TYPES_RECLAMATION = {
  DEFAUT: 'Défaut',
  MAUVAISE_QUALITE: 'Mauvaise qualité',
  MANQUANT: 'Manquant',
  AUTRE: 'Autre',
}
