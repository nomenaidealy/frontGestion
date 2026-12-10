<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { demandesApi } from '@/api/appro/demandes'
import { signalementsApi } from '@/api/appro/signalements'
import { receptionsApi } from '@/api/appro/receptions'
import { qte } from '@/api/appro/stocks'
import { useToast } from '@/composables/useToast'
import { dateFr, dateHeure, ariary, etat } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'
import { useAuth } from '@/composables/useAuth'

const props = defineProps({ id: { type: [String, Number], required: true } })
const toast = useToast()

const da = ref(null)
const erreur = ref('')
const dialogue = ref(null) // { action: 'valider'|'refuser'|'annuler'|'annulerLigne', ligne? }
const texte = ref('')
const erreurDialogue = ref('')
const envoi = ref(false)

const { peut, currentUser } = useAuth()

// ---------------------------------------------------------------- Défaut découvert après remise (demandeur)
const signalements = ref([])
const estDemandeur = computed(() => !!da.value && currentUser.value?.id === da.value.idDemandeur)
const peutTraiterDefauts = peut('appro.reclamations.gerer')
const defaut = ref(null) // { ligne, max, quantite, description, photo, erreur, envoi }
/** Quantité encore signalable : remise au demandeur − signalements en attente de traitement. */
function signalable(l) {
  const enAttente = signalements.value.filter((x) => x.idDaLigne === l.id && x.statut === 'SIGNALE')
    .reduce((t, x) => t + Number(x.quantite), 0)
  return Math.max(0, Number(l.qteServieStock || 0) - enAttente)
}
async function chargerSignalements() {
  try { signalements.value = await signalementsApi.parDemande(props.id) } catch { signalements.value = [] }
}
function ouvrirDefaut(l) {
  const max = signalable(l)
  defaut.value = { ligne: l, max, quantite: max === 1 ? 1 : null, description: '', photo: null, erreur: '', envoi: false }
}
async function envoyerDefaut() {
  const d = defaut.value
  const q = Number(d.quantite)
  if (!q || q <= 0 || q > d.max) { d.erreur = `Quantité entre 1 et ${qte(d.max)}.`; return }
  if (!d.description.trim()) { d.erreur = 'Décrivez le défaut constaté.'; return }
  d.envoi = true
  try {
    const r = await signalementsApi.signaler(da.value.id, d.ligne.id, { quantite: q, description: d.description.trim() }, d.photo)
    toast.ok(`Défaut ${r.reference} signalé au service Appro`)
    defaut.value = null
    await chargerSignalements()
  } catch (e) { d.erreur = e.message } finally { if (defaut.value) defaut.value.envoi = false }
}

// Modale Servir sur stock / Arbitrage (RG-DA-05..06)
const serviceStock = ref(null) // { ligne, emplacements: null | [], idEmplacementSource, qteAServir, passerReliquatAAcheter, commentaire, besoinRestant }
const erreurService = ref('')

const NATURES = { MATIERE_PREMIERE: 'Matière première', HORS_MATIERE_PREMIERE: 'Hors matière première' }
const TITRES = {
  valider: 'Valider la demande', refuser: 'Refuser la demande', annuler: 'Annuler la demande', annulerLigne: 'Annuler la ligne',
}
// Ligne déjà servie en partie : l'annulation n'abandonne que le reliquat (la sortie de stock reste tracée)
const abandonReliquat = (l) => Number(l?.qteServieStock || 0) > 0
const titreDialogue = computed(() => dialogue.value?.action === 'annulerLigne' && abandonReliquat(dialogue.value.ligne)
  ? 'Abandonner le reliquat' : TITRES[dialogue.value?.action])
const texteObligatoire = computed(() => dialogue.value && dialogue.value.action !== 'valider')

// Services de cette demande à constater par le demandeur (« service fait »)
const servicesAAttester = ref([])
async function chargerServicesAAttester() {
  try { servicesAAttester.value = await receptionsApi.servicesAAttester(props.id) } catch { servicesAAttester.value = [] }
}

async function charger() {
  try {
    da.value = await demandesApi.lire(props.id)
    erreur.value = ''
    chargerSignalements()
    chargerServicesAAttester()
  } catch (e) {
    erreur.value = e.message
  }
}

// ---------------------------------------------------------------- Stock temps réel (C2, RG-DA-05)
// Physique disponible, réservé et net tous dépôts actifs + net du dépôt cible, rafraîchis toutes les 15 s
// tant que la DA est entre les mains du Service Achat.
const stock = ref({}) // idLigne -> StockLigneDto
const majStock = ref(null)
const ETATS_STOCK_VIVANT = ['A_TRAITER_ACHAT', 'EN_COURS_ACHAT', 'COMMANDEE']
const stockVivant = computed(() => !!da.value && ETATS_STOCK_VIVANT.includes(da.value.etat))
let minuteurStock = null

async function chargerStock() {
  if (!da.value) return
  try {
    const lignes = await demandesApi.stock(da.value.id)
    stock.value = Object.fromEntries(lignes.map((x) => [x.idLigne, x]))
    majStock.value = new Date()
  } catch { /* on garde les valeurs de la fiche */ }
}
function planifierStock() {
  clearInterval(minuteurStock)
  minuteurStock = null
  if (stockVivant.value) minuteurStock = setInterval(() => { if (!document.hidden) chargerStock() }, 15000)
}
// Toute nouvelle version de la fiche (action, rechargement) relance une lecture du stock
watch(da, (v, ancien) => {
  if (!v) return
  if (!ancien || ancien.id !== v.id || ancien.version !== v.version || ancien.etat !== v.etat) chargerStock()
  planifierStock()
})
onBeforeUnmount(() => clearInterval(minuteurStock))

/** Stock d'une ligne : temps réel si disponible, sinon valeurs de la fiche. */
function stockLigne(l) {
  const t = stock.value[l.id]
  if (t) return t
  return {
    stockable: l.stockNetDisponible !== null && l.stockNetDisponible !== undefined,
    physiqueDisponible: l.stockPhysiqueDisponible, reserve: l.stockReserve,
    netDisponible: l.stockNetDisponible, netDepotCible: l.stockNetDepotCible,
  }
}

// ---------------------------------------------------------------- État déduit des lignes (RG-DA-09)
const ORDRE_LIGNES = ['A_TRAITER', 'A_ACHETER', 'EN_CONSULTATION', 'COMMANDEE', 'SERVIE_STOCK', 'ANNULEE']
const repartition = computed(() => {
  const n = {}
  for (const l of da.value?.lignes || []) n[l.etat] = (n[l.etat] || 0) + 1
  return ORDRE_LIGNES.filter((e) => n[e]).map((e) => ({ etat: e, nb: n[e] }))
})
const regleEtat = computed(() => {
  const d = da.value
  if (!d || ['BROUILLON', 'EN_VALIDATION_N1', 'REFUSEE'].includes(d.etat)) return null
  const actives = d.lignes.filter((l) => l.etat !== 'ANNULEE')
  if (!actives.length) return 'Toutes les lignes sont annulées.'
  if (actives.some((l) => l.etat === 'EN_CONSULTATION')) return 'Au moins une ligne est en consultation.'
  if (actives.some((l) => ['A_TRAITER', 'A_ACHETER'].includes(l.etat))) return 'Au moins une ligne reste à traiter ou à acheter.'
  if (actives.some((l) => l.etat === 'COMMANDEE')) return 'Au moins une ligne est commandée (les autres sont servies).'
  return d.dateReceptionInterne ? 'Toutes les lignes sont servies et la réception est confirmée.' : 'Toutes les lignes sont servies ; la réception interne reste à confirmer.'
})

// ---------------------------------------------------------------- Historique lisible + par ligne (RG-DA-11)
const ACTIONS_HISTO = {
  CREATION: 'Création', MODIFICATION: 'Modification du brouillon', SOUMISSION: 'Soumission',
  VALIDATION_N1: 'Validation N+1', REFUS_N1: 'Refus N+1', ANNULATION: 'Annulation de la demande',
  ANNULATION_LIGNE: 'Annulation de ligne', ABANDON_RELIQUAT: 'Abandon du reliquat',
  RECALCUL_ETAT: 'Changement d’état', CHANGEMENT_ETAT_LIGNE: 'Changement d’état de ligne',
  SERVICE_STOCK: 'Service sur stock', CONFIRMATION_RECEPTION: 'Réception confirmée',
  DEFAUT_REINTEGRE: 'Article défectueux repris',
}
const libelleAction = (a) => ACTIONS_HISTO[a] || (a || '').replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())
const articleDeLigne = (idLigne) => da.value?.lignes.find((l) => l.id === idLigne)?.articleLibelle || `ligne #${idLigne}`
const histoLigne = (idLigne) => (da.value?.historique || []).filter((h) => h.idLigne === idLigne)
const lignesOuvertes = ref(new Set())
function basculerHisto(id) {
  const s = new Set(lignesOuvertes.value)
  s.has(id) ? s.delete(id) : s.add(id)
  lignesOuvertes.value = s
}
// Dernière ligne active : l'annuler annule toute la demande
const derniereLigneActive = computed(() => (da.value?.lignes || []).filter((x) => x.etat !== 'ANNULEE').length === 1)

// Bouton « Consulter » : lignes prêtes pour une consultation fournisseurs
const peutConsulter = computed(() =>
  peut('appro.consultations.gerer') && da.value?.lignes?.some((l) => l.etat === 'A_ACHETER'))

// ---------------------------------------------------------------- Confirmation réception interne (RG-DA-07)
const DELAI_AUTO_CONFIRMATION_JOURS = 3
const confirmationReception = ref(false)
const dateAutoConfirmation = computed(() => {
  if (!da.value?.dateServieStock) return null
  const d = new Date(da.value.dateServieStock)
  d.setDate(d.getDate() + DELAI_AUTO_CONFIRMATION_JOURS)
  return d
})

watch(() => props.id, charger)
onMounted(charger)

function ouvrir(action, ligne = null) {
  dialogue.value = { action, ligne }
  texte.value = ''
  erreurDialogue.value = ''
}

async function soumettre() {
  envoi.value = true
  try {
    da.value = await demandesApi.soumettre(da.value.id)
    toast.ok(`Demande soumise : ${da.value.reference}`)
  } catch (e) { toast.erreur(e) } finally { envoi.value = false }
}

async function confirmer() {
  const { action, ligne } = dialogue.value
  if (texteObligatoire.value && !texte.value.trim()) {
    erreurDialogue.value = 'Le motif est obligatoire.'
    return
  }
  envoi.value = true
  const etatAvant = da.value.etat
  try {
    const id = da.value.id
    da.value = await ({
      valider: () => demandesApi.valider(id, texte.value || null),
      refuser: () => demandesApi.refuser(id, texte.value),
      annuler: () => demandesApi.annuler(id, texte.value),
      annulerLigne: () => demandesApi.annulerLigne(id, ligne.id, texte.value),
    }[action])()
    let msg = { valider: 'Demande validée', refuser: 'Demande refusée', annuler: 'Demande annulée',
      annulerLigne: abandonReliquat(ligne) ? `Reliquat de « ${ligne.articleLibelle} » abandonné` : `Ligne « ${ligne.articleLibelle} » annulée` }[action]
    if (action === 'annulerLigne' && da.value.etat !== etatAvant) msg += ` — la demande passe « ${etat('da', da.value.etat).libelle} »`
    toast.ok(msg)
    dialogue.value = null
  } catch (e) {
    erreurDialogue.value = e.message
    // 409 : la DA a changé entre-temps (consultation lancée, ligne servie…) → on rafraîchit les boutons
    if (e.status === 409) charger()
  } finally {
    envoi.value = false
  }
}

const emplacementSelectionne = computed(() =>
  serviceStock.value?.emplacements?.find((e) => e.idEmplacement === serviceStock.value.idEmplacementSource) || null
)
const reliquatApercu = computed(() => {
  if (!serviceStock.value) return 0
  return Math.max(0, Number(serviceStock.value.besoinRestant) - (Number(serviceStock.value.qteAServir) || 0))
})

async function ouvrirServiceStock(ligne) {
  erreurService.value = ''
  chargerStock()
  const besoinRestant = Math.max(0, Number(ligne.qteBaseDemandee) - Number(ligne.qteServieStock || 0))
  serviceStock.value = {
    ligne,
    besoinRestant,
    emplacements: null,
    idEmplacementSource: null,
    qteAServir: 0,
    passerReliquatAAcheter: true,
    commentaire: '',
  }
  try {
    const empls = await demandesApi.emplacementsStock(da.value.id, ligne.id)
    serviceStock.value.emplacements = empls
    const premierDispo = empls.find((e) => Number(e.netDisponible) > 0) || empls[0] || null
    if (premierDispo) {
      serviceStock.value.idEmplacementSource = premierDispo.idEmplacement
      serviceStock.value.qteAServir = Math.min(besoinRestant, Number(premierDispo.netDisponible))
    }
  } catch (e) {
    erreurService.value = e.message
    serviceStock.value.emplacements = []
  }
}

// Stock pris hors du dépôt cible : le serveur enchaîne un TRANSFERT vers le dépôt cible puis la SORTIE_INTERNE
const avecTransfert = computed(() => !!da.value?.idDepotCible && !!emplacementSelectionne.value && !emplacementSelectionne.value.estDepotCible
  && Number(serviceStock.value?.qteAServir) > 0)
const stockDispoTotal = computed(() => (serviceStock.value?.emplacements || []).reduce((s, e) => s + Number(e.netDisponible || 0), 0))
// RG-DA-06 : envoyer 100 % à l'achat malgré un stock disponible exige un motif écrit
const motifRequis = computed(() => !!serviceStock.value && Number(serviceStock.value.qteAServir) === 0 && stockDispoTotal.value > 0)

function choisirEmplacementStock() {
  if (!serviceStock.value || !emplacementSelectionne.value) return
  serviceStock.value.qteAServir = Math.min(serviceStock.value.besoinRestant, Number(emplacementSelectionne.value.netDisponible))
}

async function confirmerServiceStock() {
  if (!serviceStock.value) return
  erreurService.value = ''
  const q = Number(serviceStock.value.qteAServir) || 0
  if (q < 0 || q > serviceStock.value.besoinRestant) {
    erreurService.value = `La quantité à servir doit être comprise entre 0 et ${qte(serviceStock.value.besoinRestant)}.`
    return
  }
  if (emplacementSelectionne.value && q > Number(emplacementSelectionne.value.netDisponible)) {
    erreurService.value = `Stock insuffisant sur cet emplacement (disponible : ${qte(emplacementSelectionne.value.netDisponible)}).`
    return
  }
  if (q > 0 && !serviceStock.value.idEmplacementSource) {
    erreurService.value = 'Choisissez l’emplacement source.'
    return
  }
  if (motifRequis.value && !serviceStock.value.commentaire?.trim()) {
    erreurService.value = 'Du stock est disponible : un motif écrit est obligatoire pour tout envoyer à l’achat.'
    return
  }
  envoi.value = true
  try {
    const s = serviceStock.value
    da.value = await demandesApi.servirStock(da.value.id, s.ligne.id, {
      idEmplacementSource: Number(s.qteAServir) > 0 ? s.idEmplacementSource : null,
      qteAServir: Number(s.qteAServir) || 0,
      passerReliquatAAcheter: s.passerReliquatAAcheter,
      commentaire: s.commentaire?.trim() || null,
    })
    toast.ok(Number(s.qteAServir) > 0 ? (avecTransfert.value ? 'Transfert et sortie de stock enregistrés' : 'Sortie de stock enregistrée') : 'Ligne transmise à l’achat')
    serviceStock.value = null
  } catch (e) {
    erreurService.value = e.message
  } finally {
    envoi.value = false
  }
}

async function confirmerReception() {
  envoi.value = true
  try {
    da.value = await demandesApi.confirmerReception(da.value.id)
    confirmationReception.value = false
    toast.ok(`Réception confirmée — ${da.value.reference} clôturée`)
  } catch (e) { toast.erreur(e) } finally { envoi.value = false }
}
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!da" />
  <template v-else>
    <PageHeader :titre="`Demande ${da.reference}`" retour="/appro/demandes" retour-libelle="Demandes d'achat">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <Statut type="da" :valeur="da.etat" />
          {{ NATURES[da.nature] || da.nature }} — demandée par {{ da.demandeur }} ({{ da.uniteEmettrice }}) le {{ dateFr(da.dateCreation) }}
        </p>
      </template>
      <RouterLink v-if="da.actions.peutModifier" :to="{ path: '/appro/demandes/nouvelle', query: { id: da.id } }" class="btn btn-light"><Icon name="edit" /> Modifier</RouterLink>
      <button v-if="da.actions.peutSoumettre" type="button" class="btn btn-primary" :disabled="envoi" @click="soumettre"><Icon name="send" /> Soumettre</button>
      <button v-if="da.actions.peutRefuserN1" type="button" class="btn btn-outline-danger" @click="ouvrir('refuser')">Refuser</button>
      <button v-if="da.actions.peutValiderN1" type="button" class="btn btn-primary" @click="ouvrir('valider')"><Icon name="check" /> Valider</button>
      <button v-if="da.actions.peutConfirmerReception" type="button" class="btn btn-primary" :disabled="envoi" @click="confirmationReception = true"><Icon name="check" /> Confirmer la réception</button>
      <RouterLink v-if="peutConsulter"
            :to="{ path: '/appro/consultations', query: { nouvelle: 1, da: da.reference } }"
            class="btn btn-primary"><Icon name="scale" /> Consulter</RouterLink>
      <button v-if="da.actions.peutAnnuler" type="button" class="btn btn-light" @click="ouvrir('annuler')">Annuler la demande</button>
    </PageHeader>

    <div v-if="da.actions.peutValiderN1" class="alert alert-warning">Cette demande attend votre validation N+1.</div>
    <div v-for="s in servicesAAttester" :key="s.idBc" class="alert alert-light d-flex flex-wrap align-items-center gap-2">
      <Icon name="check" />
      <span class="flex-grow-1">
        {{ s.nbServices > 1 ? `${s.nbServices} prestations commandées` : 'Une prestation commandée' }} à {{ s.fournisseur }} ({{ s.referenceBc }}).
        Une fois réalisée, attestez le service fait.
      </span>
      <RouterLink v-if="s.idReceptionOuverte" :to="`/appro/receptions/${s.idReceptionOuverte}`" class="btn btn-light btn-sm">Reprendre {{ s.referenceReceptionOuverte }}</RouterLink>
      <RouterLink v-else :to="{ path: '/appro/receptions/nouvelle', query: { idBc: s.idBc, idDa: s.idDa } }" class="btn btn-primary btn-sm">Constater le service fait</RouterLink>
    </div>
    <div v-if="da.etat === 'SERVIE_STOCK' && !da.dateReceptionInterne" class="alert d-flex flex-wrap align-items-center gap-2" :class="da.actions.peutConfirmerReception ? 'alert-success' : 'alert-light'">
      <Icon name="box" />
      <span v-if="da.actions.peutConfirmerReception" class="flex-grow-1">
        Vos articles vous ont été remis. Confirmez leur réception pour clôturer la demande<template v-if="dateAutoConfirmation"> ; sans action de votre part, elle sera confirmée automatiquement le <b>{{ dateFr(dateAutoConfirmation) }}</b></template>.
      </span>
      <span v-else class="flex-grow-1">
        Articles remis au demandeur : en attente de sa confirmation de réception<template v-if="dateAutoConfirmation"> (confirmation automatique le {{ dateFr(dateAutoConfirmation) }})</template>.
      </span>
      <button v-if="da.actions.peutConfirmerReception" type="button" class="btn btn-sm btn-success" :disabled="envoi" @click="confirmationReception = true">Confirmer la réception</button>
    </div>
    <div v-if="da.motifRefusAnnulation" class="alert alert-light"><b>Motif :</b> {{ da.motifRefusAnnulation }}</div>

    <div class="split">
      <div class="stack">
        <section class="panel">
          <div class="panel-head">
            <div>
              <h2>Articles</h2>
              <p>Quantités en unité de base. Stock net = disponible − réservé, tous dépôts actifs confondus<template v-if="da.depotCible"> (dont dépôt cible {{ da.depotCible }})</template>.</p>
            </div>
            <span v-if="stockVivant" class="small muted nowrap d-flex align-items-center gap-1">
              <span class="status ok">Temps réel</span>
              <template v-if="majStock">{{ majStock.toLocaleTimeString('fr-FR') }}</template>
              <button type="button" class="btn btn-sm btn-light" title="Actualiser le stock" aria-label="Actualiser le stock" @click="chargerStock"><Icon name="refresh" /></button>
            </span>
          </div>
          <div class="table-responsive">
            <table class="table">
              <thead><tr><th>Article</th><th class="num">Demandé</th><th class="num">Servi sur stock</th><th class="num">À acheter</th><th class="num" title="Disponible / réservé / net">Stock net</th><th class="num">Prix indicatif</th><th>État</th><th></th></tr></thead>
              <tbody>
                <template v-for="l in da.lignes" :key="l.id">
                  <tr :class="{ muted: l.etat === 'ANNULEE' }">
                    <td>
                      <span class="cell-main">{{ l.articleLibelle }}</span>
                      <span class="cell-sub">{{ l.articleSku }}<template v-if="l.commentaire"> · {{ l.commentaire }}</template></span>
                    </td>
                    <td class="num">
                      {{ qte(l.qteBaseDemandee) }} {{ l.uniteBaseLibelle }}
                      <span v-if="l.idUnite !== l.idUniteBase" class="cell-sub">{{ qte(l.qteDemandee) }} {{ l.uniteLibelle }}</span>
                    </td>
                    <td class="num">{{ qte(l.qteServieStock) }}</td>
                    <td class="num">{{ qte(l.qteAAcheter) }}</td>
                    <td class="num nowrap">
                      <template v-if="stockLigne(l).stockable && stockLigne(l).netDisponible !== null && stockLigne(l).netDisponible !== undefined">
                        <b :class="Number(stockLigne(l).netDisponible) > 0 ? 'text-success' : 'muted'">{{ qte(stockLigne(l).netDisponible) }}</b>
                        <span class="cell-sub">dispo {{ qte(stockLigne(l).physiqueDisponible) }} · rés. {{ qte(stockLigne(l).reserve) }}</span>
                        <span v-if="da.idDepotCible && stockLigne(l).netDepotCible !== null && stockLigne(l).netDepotCible !== undefined" class="cell-sub">dépôt cible {{ qte(stockLigne(l).netDepotCible) }}</span>
                      </template>
                      <span v-else class="muted" title="Article non stockable">—</span>
                    </td>
                    <td class="num">{{ ariary(l.prixIndicatif) }}</td>
                    <td><Statut type="daLigne" :valeur="l.etat" /></td>
                    <td class="right nowrap">
                      <button v-if="l.peutServirStock" type="button" class="btn btn-sm me-1" :class="l.etat === 'A_TRAITER' ? 'btn-primary' : 'btn-light'" @click="ouvrirServiceStock(l)">
                        {{ l.etat === 'A_TRAITER' ? 'Servir / Arbitrer' : 'Servir sur stock' }}
                      </button>
                      <button v-if="estDemandeur && signalable(l) > 0" type="button" class="btn btn-sm btn-light me-1" title="Signaler un défaut sur un article reçu" @click="ouvrirDefaut(l)">
                        <Icon name="alert" /> Défaut
                      </button>
                      <button v-if="histoLigne(l.id).length" type="button" class="btn btn-sm btn-light me-1"
                              :title="lignesOuvertes.has(l.id) ? 'Masquer l’historique de la ligne' : 'Historique de la ligne'"
                              :aria-expanded="lignesOuvertes.has(l.id)" @click="basculerHisto(l.id)">
                        <Icon name="history" /> {{ histoLigne(l.id).length }}
                      </button>
                      <button v-if="l.peutAnnuler" type="button" class="btn btn-sm btn-light" :title="abandonReliquat(l) ? 'Abandonner le reliquat (le déjà-servi reste acquis)' : 'Annuler cette ligne'" @click="ouvrir('annulerLigne', l)"><Icon name="x" /></button>
                    </td>
                  </tr>
                  <tr v-if="lignesOuvertes.has(l.id)" class="histo-ligne">
                    <td colspan="8">
                      <ul class="timeline mb-0">
                        <li v-for="h in histoLigne(l.id)" :key="h.id" :class="{ danger: h.etatApres === 'ANNULEE' }">
                          <div class="tl-head">
                            {{ libelleAction(h.action) }}
                            <span v-if="h.etatAvant && h.etatAvant !== h.etatApres" class="muted small">
                              · {{ etat('daLigne', h.etatAvant).libelle }} → {{ etat('daLigne', h.etatApres).libelle }}
                            </span>
                          </div>
                          <div class="tl-meta">{{ dateHeure(h.dateAction) }} · {{ h.auteur }}<template v-if="h.mentionDelegation"> · {{ h.mentionDelegation }}</template></div>
                          <div v-if="h.commentaire" class="tl-body">{{ h.commentaire }}</div>
                        </li>
                      </ul>
                    </td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>
          <div class="panel-foot" style="justify-content:space-between;flex-wrap:wrap;gap:.5rem">
            <span class="small d-flex flex-wrap align-items-center gap-1">
              <template v-for="r in repartition" :key="r.etat"><span class="status" :class="etat('daLigne', r.etat).ton">{{ r.nb }} × {{ etat('daLigne', r.etat).libelle }}</span></template>
              <span v-if="regleEtat" class="muted ms-1" title="État de la demande déduit de ses lignes (RG-DA-09)">→ {{ regleEtat }}</span>
            </span>
            <span class="small">Montant indicatif total : <b>{{ ariary(da.montantIndicatifTotal) }}</b></span>
          </div>
        </section>

        <section v-if="signalements.length" class="panel">
          <div class="panel-head">
            <h2>Défauts signalés</h2>
            <RouterLink v-if="peutTraiterDefauts" to="/appro/reclamations?vue=defauts" class="btn btn-sm btn-light">Traiter</RouterLink>
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Signalement</th><th>Article</th><th class="num">Quantité</th><th>Défaut</th><th>Suite</th></tr></thead>
              <tbody>
                <tr v-for="x in signalements" :key="x.id">
                  <td><span class="cell-main">{{ x.reference }}</span><span class="cell-sub">{{ dateFr(x.dateSignalement) }}</span></td>
                  <td>{{ x.article }}</td>
                  <td class="num">{{ qte(x.quantite) }} {{ x.uniteBase }}</td>
                  <td class="small">{{ x.description }}</td>
                  <td>
                    <Statut type="signalement" :valeur="x.statut" />
                    <div v-if="x.commentaireTraitement" class="small muted mt-1">{{ x.commentaireTraitement }}</div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div class="stack">
        <section class="panel">
          <div class="panel-head"><h2>Demande</h2></div>
          <div class="panel-body">
            <dl class="facts" style="grid-template-columns:1fr">
              <div><dt>Unité d'imputation</dt><dd>{{ da.uniteImputation }}</dd></div>
              <div><dt>Valideur N+1</dt><dd>{{ da.posteValideurN1 || 'Transmission directe au Service Achat' }}</dd></div>
              <div><dt>Dépôt de livraison</dt><dd>{{ da.depotCible || '—' }}</dd></div>
              <div><dt>Date souhaitée</dt><dd>{{ dateFr(da.dateSouhaitee) }}</dd></div>
              <div><dt>Justification</dt><dd>{{ da.justification }}</dd></div>
              <div v-if="da.dateServieStock"><dt>Servie sur stock le</dt><dd>{{ dateHeure(da.dateServieStock) }}</dd></div>
              <div v-if="da.dateReceptionInterne"><dt>Réception confirmée le</dt><dd>{{ dateHeure(da.dateReceptionInterne) }}</dd></div>
            </dl>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Historique</h2></div>
          <div class="panel-body">
            <p v-if="!da.historique.length" class="small muted mb-0">Aucun événement.</p>
            <ul v-else class="timeline">
              <li v-for="h in da.historique" :key="h.id" :class="{ danger: ['REFUSEE', 'ANNULEE'].includes(h.etatApres) }">
                <div class="tl-head">{{ libelleAction(h.action) }}<template v-if="h.idLigne"> — {{ articleDeLigne(h.idLigne) }}</template></div>
                <div class="tl-meta">{{ dateHeure(h.dateAction) }} · {{ h.auteur }}<template v-if="h.mentionDelegation"> · {{ h.mentionDelegation }}</template></div>
                <div v-if="h.commentaire" class="tl-body">{{ h.commentaire }}</div>
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>

    <Modal v-if="dialogue" :titre="titreDialogue" @fermer="dialogue = null">
      <p v-if="dialogue.ligne" class="small">{{ dialogue.ligne.articleLibelle }} — {{ qte(dialogue.ligne.qteBaseDemandee) }} {{ dialogue.ligne.uniteBaseLibelle }}</p>
      <div v-if="dialogue.action === 'annulerLigne' && abandonReliquat(dialogue.ligne)" class="alert alert-light small py-2">
        Seul le reliquat non servi (<b>{{ qte(Number(dialogue.ligne.qteBaseDemandee) - Number(dialogue.ligne.qteServieStock)) }} {{ dialogue.ligne.uniteBaseLibelle }}</b>) sera abandonné ;
        les <b>{{ qte(dialogue.ligne.qteServieStock) }} {{ dialogue.ligne.uniteBaseLibelle }}</b> déjà remis sur stock restent acquis.
      </div>
      <div v-if="dialogue.action === 'annulerLigne' && !abandonReliquat(dialogue.ligne) && derniereLigneActive" class="alert alert-warning small py-2">
        C'est la dernière ligne active : la demande entière passera à l'état <b>Annulée</b>.
      </div>
      <div v-if="dialogue.action === 'annuler'" class="alert alert-warning small py-2">
        Toutes les lignes seront annulées. Action définitive et tracée à votre nom.
      </div>
      <label class="form-label" for="txt">{{ texteObligatoire ? 'Motif (obligatoire)' : 'Commentaire (facultatif)' }}</label>
      <textarea id="txt" v-model="texte" rows="3" class="form-control" :class="{ 'is-invalid': erreurDialogue }"></textarea>
      <div class="invalid-feedback">{{ erreurDialogue }}</div>
      <template #pied>
        <button type="button" class="btn btn-light" @click="dialogue = null">Fermer</button>
        <button type="button" class="btn" :class="dialogue.action === 'valider' ? 'btn-primary' : 'btn-danger'" :disabled="envoi" @click="confirmer">Confirmer</button>
      </template>
    </Modal>

    <Modal v-if="serviceStock" :titre="`Servir sur stock — ${serviceStock.ligne.articleLibelle}`" @fermer="serviceStock = null">
      <div v-if="erreurService" class="alert alert-danger">{{ erreurService }}</div>
      <Chargement v-if="serviceStock.emplacements === null" />
      <template v-else>
        <p v-if="!serviceStock.emplacements.length" class="alert alert-light small">Aucun stock disponible pour cet article : la ligne ne peut être que transmise à l'achat.</p>
        <p class="small mb-2">
          Besoin restant à satisfaire : <b>{{ qte(serviceStock.besoinRestant) }} {{ serviceStock.ligne.uniteBaseLibelle }}</b>
          (demandé {{ qte(serviceStock.ligne.qteBaseDemandee) }}, déjà servi {{ qte(serviceStock.ligne.qteServieStock) }}).
        </p>
        <div class="form-grid">
          <div class="full">
            <label class="form-label" for="ss-empl">Emplacement disponible</label>
            <select id="ss-empl" v-model="serviceStock.idEmplacementSource" class="form-select" @change="choisirEmplacementStock">
              <option :value="null" disabled>Choisir un emplacement…</option>
              <option v-for="e in serviceStock.emplacements" :key="e.idEmplacement" :value="e.idEmplacement">
                {{ e.codeDepot }} / {{ e.libelleEmplacement }} — dispo {{ qte(e.netDisponible) }} {{ serviceStock.ligne.uniteBaseLibelle }}<template v-if="e.estDepotCible"> (dépôt cible)</template>
              </option>
            </select>
          </div>
          <div>
            <label class="form-label" for="ss-qte">Quantité à servir sur stock</label>
            <input id="ss-qte" v-model.number="serviceStock.qteAServir" type="number" min="0" :max="serviceStock.besoinRestant" step="any" class="form-control">
            <div v-if="emplacementSelectionne" class="form-text">Disponible sur cet emplacement : {{ qte(emplacementSelectionne.netDisponible) }}</div>
          </div>
          <div v-if="serviceStock.ligne.etat !== 'COMMANDEE'" class="form-check align-self-center mt-3">
            <input id="ss-achat" v-model="serviceStock.passerReliquatAAcheter" type="checkbox" class="form-check-input">
            <label class="form-check-label" for="ss-achat">Envoyer le reliquat à l'achat ({{ qte(reliquatApercu) }})</label>
          </div>
          <div class="full">
            <label class="form-label" for="ss-com">{{ motifRequis ? 'Motif (obligatoire : du stock est disponible)' : 'Commentaire (facultatif)' }}</label>
            <input id="ss-com" v-model="serviceStock.commentaire" type="text" class="form-control" :class="{ 'is-invalid': motifRequis && !serviceStock.commentaire?.trim() && erreurService }" maxlength="255">
          </div>
        </div>
        <div v-if="avecTransfert" class="alert alert-info small mt-2 mb-0">
          <Icon name="swap" /> Stock pris hors du dépôt cible : un <code>TRANSFERT</code> vers <b>{{ da.depotCible }}</b> sera enregistré avant la remise au demandeur.
        </div>
        <div class="alert alert-light small mt-2 mb-0">
          Aperçu : <b>{{ qte(serviceStock.qteAServir) }}</b> servi(s) en <code>SORTIE_INTERNE</code> ·
          <b>{{ qte(reliquatApercu) }}</b> {{ reliquatApercu > 0 ? (serviceStock.ligne.etat === 'COMMANDEE' ? 'restant(s) commandé(s)' : (serviceStock.passerReliquatAAcheter ? 'passé(s) À acheter' : 'restant(s) À traiter')) : '→ ligne Servie sur stock' }}.
        </div>
      </template>
      <template #pied>
        <button type="button" class="btn btn-light" @click="serviceStock = null">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="envoi || serviceStock.emplacements === null" @click="confirmerServiceStock">Confirmer</button>
      </template>
    </Modal>

    <Modal v-if="defaut" :titre="`Signaler un défaut — ${defaut.ligne.articleLibelle}`" @fermer="defaut = null">
      <p class="small muted">Le service Appro reprendra l'article pour le remplacer ou le retourner au fournisseur.</p>
      <div class="form-grid">
        <div>
          <label class="form-label" for="dq">Quantité défectueuse ({{ defaut.ligne.uniteBaseLibelle }})</label>
          <input id="dq" v-model="defaut.quantite" type="number" min="0" :max="defaut.max" step="any" class="form-control">
          <div class="form-text">{{ qte(defaut.max) }} au plus</div>
        </div>
        <div>
          <label class="form-label" for="dp">Photo (facultative)</label>
          <input id="dp" type="file" accept="image/*,application/pdf" class="form-control" @change="defaut.photo = $event.target.files[0] || null">
        </div>
        <div class="full">
          <label class="form-label" for="dd">Défaut constaté</label>
          <textarea id="dd" v-model="defaut.description" rows="3" class="form-control"></textarea>
        </div>
      </div>
      <div v-if="defaut.erreur" class="alert alert-danger small py-2 mt-2 mb-0">{{ defaut.erreur }}</div>
      <template #pied>
        <button type="button" class="btn btn-light" @click="defaut = null">Fermer</button>
        <button type="button" class="btn btn-primary" :disabled="defaut.envoi" @click="envoyerDefaut">Signaler</button>
      </template>
    </Modal>

    <Modal v-if="confirmationReception" titre="Confirmer la réception interne" @fermer="confirmationReception = false">
      <p>Vous confirmez avoir reçu les articles de la demande <b>{{ da.reference }}</b> :</p>
      <ul class="small">
        <li v-for="l in da.lignes.filter((x) => x.etat === 'SERVIE_STOCK')" :key="l.id">{{ l.articleLibelle }} — {{ qte(l.qteServieStock) }} {{ l.uniteBaseLibelle }}</li>
      </ul>
      <p class="small muted mb-0">La emande passera à l'état Clôturée. Cette action est définitive et tracée à votre nom.</p>
      <template #pied>
        <button type="button" class="btn btn-light" @click="confirmationReception = false">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="envoi" @click="confirmerReception"><Icon name="check" /> Je confirme la réception</button>
      </template>
    </Modal>
  </template>
</template>

<style scoped>
.histo-ligne td { background: var(--bs-tertiary-bg, #f7f7f7); padding-top: .25rem; padding-bottom: .5rem; }
tr.muted td { opacity: .6; }
</style>