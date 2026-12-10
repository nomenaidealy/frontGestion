// Réclamations fournisseur (P4, RG-RET-01) : OUVERTE → EN_COURS (bon de retour validé) → CLOTUREE.
// Chaque réclamation recalcule la note qualité du fournisseur (RG-RET-05).
import { http } from '../http'
import { qs } from './qs'

const R = '/api/appro/reclamations'

export const reclamationsApi = {
  /** f = { statut, type, idTiers, idReception, q, page, size } */
  lister: (f = {}) => http.get(`${R}${qs(f)}`),
  lire: (id) => http.get(`${R}/${id}`),
  /** r = { idReception, idReceptionLigne, type, description } ; preuve facultative (multipart data + fichier). */
  creer: (r, preuve) => {
    if (!preuve) return http.post(R, r)
    const fd = new FormData()
    fd.append('data', JSON.stringify(r))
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
export const STATUTS_RECLAMATION = { OUVERTE: 'Ouverte', EN_COURS: 'En cours', CLOTUREE: 'Clôturée' }
