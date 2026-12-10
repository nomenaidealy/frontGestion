// Moteur de stock (P5, bloc A5).
import { http } from '../http'
import { qs } from './qs'

export const stocksApi = {
  etat: (f = {}) => http.get(`/api/appro/stocks${qs(f)}`),
  options: () => http.get('/api/appro/stocks/options'),
  disponible: (idArticle, idDepot) => http.get(`/api/appro/stocks/disponible${qs({ idArticle, idDepot })}`),
  entreeInitiale: (e) => http.post('/api/appro/stocks/entree-initiale', e),
  transfert: (t) => http.post('/api/appro/stocks/transfert', t),
  rebut: (r) => http.post('/api/appro/stocks/rebut', r),
  mouvements: (f = {}) => http.get(`/api/appro/mouvements${qs(f)}`),
}

/** 1234.5 -> '1 234,5' (quantités, jusqu'à 4 décimales). */
export function qte(v) {
  if (v === null || v === undefined || v === '') return '—'
  return Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 4 }).replace(/[  ]/g, ' ')
}
