// Bons de commande (P4, bloc A3) : lecture, validation, envoi, annulation, clôture, PDF.
import { http } from '../http'
import { qs } from './qs'

const B = '/api/appro/commandes'

export const commandesApi = {
  lister: (f = {}) => http.get(`${B}${qs(f)}`),
  lire: (id) => http.get(`${B}/${id}`),
  valider: (id) => http.post(`${B}/${id}/valider`),
  envoyer: (id) => http.post(`${B}/${id}/envoyer`),
  annuler: (id, motif) => http.post(`${B}/${id}/annuler`, { motif }),
  cloturer: (id, motif) => http.post(`${B}/${id}/cloturer`, { motif }),
  /** PDF servi inline : à ouvrir dans un nouvel onglet. */
  pdfUrl: (id) => `${B}/${id}/pdf`,
  /** État des reliquats (reste à livrer) du BC en PDF. */
  reliquatsPdfUrl: (id) => `${B}/${id}/reliquats/pdf`,
}
