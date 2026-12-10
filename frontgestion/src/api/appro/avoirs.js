// Avoirs fournisseur (P5, bloc A4 — RG-RET-04, RG-PAY-06) : QUANTITE (100 %, une facture) ou FINANCIER (fractionnable).
import { http } from '../http'
import { qs } from './qs'

export const avoirsApi = {
  lister: (f = {}) => http.get(`/api/appro/avoirs${qs(f)}`),
  lire: (id) => http.get(`/api/appro/avoirs/${id}`),
  creer: (body) => http.post('/api/appro/avoirs', body),
  imputer: (id, idFacture, montant) => http.post(`/api/appro/avoirs/${id}/imputer`, { idFacture, montant }),
  annuler: (id, motif) => http.post(`/api/appro/avoirs/${id}/annuler`, { motif }),
}
