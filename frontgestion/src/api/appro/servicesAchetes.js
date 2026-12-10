// Historique des services achetés : pendant de l'état des stocks pour les services (non stockés).
import { http } from '../http'
import { qs } from './qs'

export const servicesAchetesApi = {
  historique: (f = {}) => http.get(`/api/appro/services-achetes${qs(f)}`),
}
