// Réceptions fournisseur, contrôle qualité et requalification de quarantaine (P4, bloc A3 — RG-REC-01..09).
// Le back renvoie { entete, motifSurplus, lignes, actions } ; la version (@Version) passe en paramètre d'URL.
import { http } from '../http'
import { qs } from './qs'
import { reclamationsApi } from './reclamations'

const R = '/api/appro/receptions'

export const receptionsApi = {
  /** f = { etat, idBc, q, page, size } */
  lister: async (f = {}) => {
    const page = await http.get(`${R}${qs(f)}`)
    return { ...page, content: (page.content || []).map((x) => ({ ...x, refBc: x.referenceBc })) }
  },
  lire: (id) => http.get(`${R}/${id}`),
  /** Lignes du BC avec reliquat, traçabilité et plafond de surplus. */
  preparation: (idBc) => http.get(`${R}/bc/${idBc}/preparation`),
  /**
   * data = { idBc, idDepot, numBl, dateReception, autoriserSurplus, motifSurplus,
   *          lignes: [{ idBcLigne, qteBl, qteRecue, qteAcceptee, qteRefusee, numeroLot, dateExpiration, numerosSerie, motifRefus }] }
   */
  creer: (data) => http.post(R, data),
  modifier: (id, data, version) => http.put(`${R}/${id}${qs({ version })}`, data),
  envoyerAuControle: (id, version) => http.post(`${R}/${id}/controle-qualite${qs({ version })}`),
  valider: (id, version) => http.post(`${R}/${id}/valider${qs({ version })}`),
  annuler: (id, version, motif) => http.post(`${R}/${id}/annuler${qs({ version })}`, { motif }),
  requalifier: (idLigne, quantite, motif) => http.post(`${R}/lignes/${idLigne}/requalifier`, { quantite, motif }),
}
/** Ancien nom conservé pour les écrans existants. */
receptionsApi.soumettreControle = receptionsApi.envoyerAuControle
/** Services de mes demandes à constater (« service fait » attesté par le demandeur). */
receptionsApi.servicesAAttester = (idDa) => http.get(`/api/appro/receptions/services-a-attester${qs({ idDa })}`)

/**
 * Fiche « à plat » pour les écrans réception / retour : { ...entete, refBc, motifSurplus, actions, lignes }.
 * Ajoute par ligne la quarantaine restante et le reliquat du BC.
 */
export function aplatir(fiche) {
  if (!fiche?.entete) return fiche
  const a = fiche.actions || {}
  return {
    ...fiche.entete,
    refBc: fiche.entete.referenceBc,
    motifSurplus: fiche.motifSurplus,
    stockImpacte: fiche.entete.etat === 'VALIDEE',
    actions: { ...a, peutSoumettre: a.peutEnvoyerAuControle },
    lignes: (fiche.lignes || []).map((l) => ({
      ...l,
      qteEnQuarantaine: qteEnQuarantaine(l),
      qteRequalifiable: qteRequalifiable(l),
      reliquatBc: Math.max(0, Number(l.qteCommandee || 0) - Number(l.qteAccepteeCumulee || 0)),
    })),
  }
}

/** Fiche à plat + réclamations et bons de retour de la réception. */
receptionsApi.lireFiche = async (id) => {
  const [fiche, recl, ret] = await Promise.all([
    receptionsApi.lire(id),
    reclamationsApi.lister({ idReception: id, size: 100 }).catch(() => ({ content: [] })),
    http.get(`/api/appro/retours${qs({ idReception: id, size: 100 })}`).catch(() => ({ content: [] })),
  ])
  return {
    ...aplatir(fiche),
    reclamations: (recl.content || []).map((d) => ({ ...d, date: d.dateCreation, etat: d.statut })),
    retours: (ret.content || []).map((d) => ({ ...d, type: d.suite, date: d.dateRetour })),
  }
}

/** Quantité encore en quarantaine sur une ligne : refusée + reprise au demandeur − requalifiée − déjà retournée. */
export function qteEnQuarantaine(l) {
  if (l.typeArticle === 'SERVICE') return 0   // un service non conforme n'entre pas en stock
  const n = (v) => Number(v || 0)
  return Math.max(0, n(l.qteRefusee) + n(l.qteReintegree) - n(l.qteRequalifiee) - n(l.qteRetournee))
}

/** Seules les pièces refusées à la réception se requalifient ; un article repris au demandeur n'est pas remis en stock. */
export function qteRequalifiable(l) {
  if (l.typeArticle === 'SERVICE') return 0
  const n = (v) => Number(v || 0)
  return Math.max(0, n(l.qteRefusee) - n(l.qteRequalifiee) - Math.max(0, n(l.qteRetournee) - n(l.qteReintegree)))
}
