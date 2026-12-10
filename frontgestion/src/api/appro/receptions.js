// Réceptions fournisseur (P4, bloc A3 — RG-REC-01..09).
import { http } from '../http'
import { qs } from './qs'

export const receptionsApi = {
  lister: (f = {}) => http.get(`/api/appro/receptions${qs(f)}`),
  lire: (id) => http.get(`/api/appro/receptions/${id}`),
  creer: (body) => http.post('/api/appro/receptions', body),
  envoyerAuControle: (id, version) => http.post(`/api/appro/receptions/${id}/controle-qualite${qs({ version })}`),
  valider: (id, version) => http.post(`/api/appro/receptions/${id}/valider${qs({ version })}`),
  annuler: (id, version, motif) => http.post(`/api/appro/receptions/${id}/annuler${qs({ version })}`, { motif }),
}
