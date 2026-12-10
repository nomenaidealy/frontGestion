// Paiements fournisseurs (P3, bloc A4 — RG-PAY-01..05) : saisie réservée au rôle Finance.
import { http } from '../http'
import { qs } from './qs'

export const paiementsApi = {
  lister: (f = {}) => http.get(`/api/appro/paiements${qs(f)}`),
  lire: (id) => http.get(`/api/appro/paiements/${id}`),
  fournisseurs: () => http.get('/api/appro/paiements/fournisseurs'),
  facturesPayables: (idTiers) => http.get(`/api/appro/paiements/factures-payables${qs({ idTiers })}`),
  enregistrer: (body) => http.post('/api/appro/paiements', body),
}
