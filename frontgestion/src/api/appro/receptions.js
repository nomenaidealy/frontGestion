// Réceptions, contrôle qualité et requalification de quarantaine (P4, RG-REC-01..09).
import { http } from '../http'
import { qs } from './qs'

const R = '/api/appro/receptions'

/** JSON, ou multipart { data: JSON, fichier } quand un BL scanné est joint. */
function corps(data, fichier) {
  if (!fichier) return data
  const fd = new FormData()
  fd.append('data', JSON.stringify(data))
  fd.append('fichier', fichier)
  return fd
}

export const receptionsApi = {
  /** f = { etat, idBc, q, page, size } */
  lister: (f = {}) => http.get(`${R}${qs(f)}`),
  lire: (id) => http.get(`${R}/${id}`),
  /** Lignes du BC avec reliquat, traçabilité et plafond de surplus. */
  preparation: (idBc) => http.get(`${R}/bc/${idBc}/preparation`),
  /**
   * data = { idBc, numBl, dateReception, autoriserSurplus, motifSurplus,
   *          lignes: [{ idBcLigne, qteBl, qteRecue, qteAcceptee, qteRefusee, numeroLot, dateExpiration, numerosSerie, motifRefus }] }
   */
  creer: (data, fichierBl) => http.post(R, corps(data, fichierBl)),
  modifier: (id, data, fichierBl) => http.put(`${R}/${id}`, corps(data, fichierBl)),
  soumettreControle: (id) => http.post(`${R}/${id}/soumettre-controle`),
  valider: (id, version) => http.post(`${R}/${id}/valider`, { version }),
  annuler: (id, motif) => http.post(`${R}/${id}/annuler`, { motif }),
  requalifier: (idLigne, quantite, motif) => http.post(`${R}/lignes/${idLigne}/requalifier`, { quantite, motif }),
}
