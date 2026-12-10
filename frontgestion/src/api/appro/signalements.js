// Défauts découverts par le demandeur après avoir été servi : SIGNALE → REINTEGRE (repris en quarantaine) | CLASSE.
import { http } from '../http'
import { qs } from './qs'

const S = '/api/appro/signalements'

export const signalementsApi = {
  /** Signalements d'une DA (demandeur et service Appro). */
  parDemande: (idDa) => http.get(`/api/appro/demandes/${idDa}/signalements`),
  /** s = { quantite, description } ; photo facultative (multipart data + fichier). */
  signaler: (idDa, idLigne, s, photo) => {
    const url = `/api/appro/demandes/${idDa}/lignes/${idLigne}/signalements`
    if (!photo) return http.post(url, s)
    const fd = new FormData()
    fd.append('data', JSON.stringify(s))
    fd.append('fichier', photo)
    return http.post(url, fd)
  },
  /** f = { statut, q, page, size } */
  lister: (f = {}) => http.get(`${S}${qs(f)}`),
  origines: (id) => http.get(`${S}/${id}/origines`),
  /** r = { idReceptionLigne, reclamer, commentaire } */
  reintegrer: (id, r) => http.post(`${S}/${id}/reintegrer`, r),
  classer: (id, motif) => http.post(`${S}/${id}/classer`, { motif }),
}
