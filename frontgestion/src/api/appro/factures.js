// Factures fournisseur (P5, bloc A4 — RG-FAC-01..08) : saisie, rapprochement 3 pièces, déblocage de litige.
import { http } from '../http'
import { qs } from './qs'

export const facturesApi = {
  lister: (f = {}) => http.get(`/api/appro/factures${qs(f)}`),
  lire: (id) => http.get(`/api/appro/factures/${id}`),
  /** PDF servi inline : à ouvrir dans un nouvel onglet. */
  pdfUrl: (id) => `/api/appro/factures/${id}/pdf`,
  bcFacturables: (q) => http.get(`/api/appro/factures/bc-facturables${qs({ q })}`),
  saisir: (body) => http.post('/api/appro/factures', body),
  rapprocher: (id) => http.post(`/api/appro/factures/${id}/rapprocher`),
  /** mode AVOIR ou EXCEPTION (motif + justificatif obligatoires) — multipart. */
  debloquer: (id, { mode, motif, justificatif }) => {
    const fd = new FormData()
    fd.append('mode', mode)
    if (motif) fd.append('motif', motif)
    if (justificatif) fd.append('justificatif', justificatif)
    return http.post(`/api/appro/factures/${id}/debloquer`, fd)
  },
  annuler: (id, motif) => http.post(`/api/appro/factures/${id}/annuler`, { motif }),
}
