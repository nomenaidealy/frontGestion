// Réceptions fournisseur, contrôle qualité et requalification de quarantaine (P4, bloc A3 — RG-REC-01..09).
// La version (@Version) part en paramètre d'URL : un 409 signale une fiche modifiée entre-temps.
import { http } from '../http'
import { qs } from './qs'

const R = '/api/appro/receptions'

export const receptionsApi = {
  /** f = { etat, idBc, q, page, size } */
  lister: (f = {}) => http.get(`${R}${qs(f)}`),
  /** { entete, motifSurplus, lignes, actions } */
  lire: (id) => http.get(`${R}/${id}`),
  /** Lignes du BC avec reliquat, traçabilité et plafond de surplus. */
  preparation: (idBc) => http.get(`${R}/bc/${idBc}/preparation`),
  /**
   * body = { idBc, idDepot, numBl, dateReception, autoriserSurplus, motifSurplus,
   *          lignes: [{ idBcLigne, qteBl, qteRecue, qteAcceptee, qteRefusee, numeroLot, dateExpiration, numerosSerie, motifRefus }] }
   */
  creer: (body) => http.post(R, body),
  modifier: (id, version, body) => http.put(`${R}/${id}${qs({ version })}`, body),
  envoyerAuControle: (id, version) => http.post(`${R}/${id}/controle-qualite${qs({ version })}`),
  valider: (id, version) => http.post(`${R}/${id}/valider${qs({ version })}`),
  annuler: (id, version, motif) => http.post(`${R}/${id}/annuler${qs({ version })}`, { motif }),
  requalifier: (idLigne, quantite, motif) => http.post(`${R}/lignes/${idLigne}/requalifier`, { quantite, motif }),
}
