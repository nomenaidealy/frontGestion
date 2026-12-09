// Référentiels Approvisionnement (P1) : articles, unités, familles, fournisseurs, dépôts et emplacements.
import { http } from '../http'
import { qs } from './qs'

const R = '/api/appro/referentiels'

export const articlesApi = {
  lister: (f = {}) => http.get(`${R}/articles${qs(f)}`),
  lire: (id) => http.get(`${R}/articles/${id}`),
  creer: (a) => http.post(`${R}/articles`, a),
  modifier: (id, a) => http.put(`${R}/articles/${id}`, a),
  conversions: (id) => http.get(`${R}/articles/${id}/conversions`),
  enregistrerConversion: (id, c) => http.post(`${R}/articles/${id}/conversions`, c),
  supprimerConversion: (id, idConversion) => http.del(`${R}/articles/${id}/conversions/${idConversion}`),
  familles: (actif) => http.get(`${R}/familles${qs({ actif })}`),
  creerFamille: (f) => http.post(`${R}/familles`, f),
  unites: (actif) => http.get(`${R}/unites${qs({ actif })}`),
  creerUnite: (u) => http.post(`${R}/unites`, u),
}

export const fournisseursApi = {
  lister: (f = {}) => http.get(`${R}/fournisseurs${qs(f)}`),
  lire: (id) => http.get(`${R}/fournisseurs/${id}`),
  creer: (t) => http.post(`${R}/fournisseurs`, t),
  modifier: (id, t) => http.put(`${R}/fournisseurs/${id}`, t),
  changerStatut: (id, statut) => http.put(`${R}/fournisseurs/${id}/statut`, { statut }),
  ribs: (id) => http.get(`${R}/fournisseurs/${id}/ribs`),
  tarifs: (id) => http.get(`${R}/fournisseurs/${id}/tarifs`),
}

export const entrepotsApi = {
  entites: (actif) => http.get(`${R}/entites-legales${qs({ actif })}`),
  creerEntite: (e) => http.post(`${R}/entites-legales`, e),
  sites: (f = {}) => http.get(`${R}/sites${qs(f)}`),
  creerSite: (s) => http.post(`${R}/sites`, s),
  depots: (f = {}) => http.get(`${R}/depots${qs(f)}`),
  creerDepot: (d) => http.post(`${R}/depots`, d),
  modifierDepot: (id, d) => http.put(`${R}/depots/${id}`, d),
  emplacements: (f = {}) => http.get(`${R}/emplacements${qs(f)}`),
  creerEmplacement: (e) => http.post(`${R}/emplacements`, e),
  modifierEmplacement: (id, e) => http.put(`${R}/emplacements/${id}`, e),
}
