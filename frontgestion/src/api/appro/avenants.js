// Avenants de BC (P4, bloc A3 — RG-BC-05..07) : mineur (Responsable Appro / DG) ou critique (Finance puis DG).
import { http } from '../http'

export const avenantsApi = {
  lister: (idBc) => http.get(`/api/appro/commandes/${idBc}/avenants`),
  creer: (idBc, body) => http.post(`/api/appro/commandes/${idBc}/avenants`, body),
  valider: (id, approuve, commentaire) => http.post(`/api/appro/avenants/${id}/valider`, { approuve, commentaire }),
  avisFinance: (id, approuve, commentaire) => http.post(`/api/appro/avenants/${id}/avis-finance`, { approuve, commentaire }),
  decisionDg: (id, approuve, commentaire) => http.post(`/api/appro/avenants/${id}/decision-dg`, { approuve, commentaire }),
}
