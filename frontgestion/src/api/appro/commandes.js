// Bons de commande (P4, bloc A3) — lecture seule au sprint 1.
import { http } from '../http'
import { qs } from './qs'

export const commandesApi = {
  lister: (f = {}) => http.get(`/api/appro/commandes${qs(f)}`),
  lire: (id) => http.get(`/api/appro/commandes/${id}`),
}
