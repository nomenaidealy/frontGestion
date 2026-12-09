// Consultations fournisseurs, pro-formas et comparateur (P3, bloc A2).
import { http } from '../http'
import { qs } from './qs'

const C = '/api/appro/consultations'

export const consultationsApi = {
  lignesEligibles: (f = {}) => http.get(`${C}/lignes-eligibles${qs(f)}`),
  lister: (f = {}) => http.get(`${C}${qs(f)}`),
  lire: (id) => http.get(`${C}/${id}`),
  creer: (c) => http.post(C, c),
  /** Pro-forma avec pièce jointe facultative (multipart : data JSON + fichier). */
  ajouterProforma: (id, data, fichier) => {
    if (!fichier) return http.post(`${C}/${id}/proformas`, data)
    const fd = new FormData()
    fd.append('data', JSON.stringify(data))
    fd.append('fichier', fichier)
    return http.post(`${C}/${id}/proformas`, fd)
  },
  supprimerProforma: (id, idProforma) => http.del(`${C}/${id}/proformas/${idProforma}`),
  comparer: (id, poids) => http.post(`${C}/${id}/comparer`, poids),
  definirArbitrageDg: (id, exiger, motif = null) => http.put(`${C}/${id}/arbitrage-dg`, { exiger, motif }),
}

/** Profils de pondération (RG-CON-04) : prix, délai, paiement, qualité. */
export const PROFILS = {
  PRIX: { libelle: 'Prix', poids: [60, 20, 10, 10] },
  URGENCE: { libelle: 'Urgence', poids: [30, 50, 10, 10] },
  TRESORERIE: { libelle: 'Trésorerie', poids: [30, 20, 40, 10] },
  EQUILIBRE: { libelle: 'Équilibré', poids: [40, 30, 15, 15] },
}
