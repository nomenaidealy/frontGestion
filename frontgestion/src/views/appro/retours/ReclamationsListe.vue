<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { reclamationsApi, retoursApi } from '@/api/appro/retours'
import { receptionsApi } from '@/api/appro/receptions'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { dateFr, dateHeure } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Pagination from '@/components/ui/Pagination.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'
import DefautsSignales from './DefautsSignales.vue'
import { signalementsApi } from '@/api/appro/signalements'

const { peut } = useAuth()
const toast = useToast()
const route = useRoute()
const peutGerer = peut('appro.reclamations.gerer')
const peutRetourner = peut('appro.retours.gerer')

// Onglet « Défauts signalés » : défauts découverts par les demandeurs après avoir été servis
const vue = ref(route.query.vue === 'defauts' ? 'defauts' : 'reclamations')
const nbDefauts = ref(0)
watch(() => route.query.vue, (v) => { vue.value = v === 'defauts' ? 'defauts' : 'reclamations' })
signalementsApi.lister({ statut: 'SIGNALE', size: 1 }).then((p) => { nbDefauts.value = p.totalElements }).catch(() => {})

const TYPES = { DEFAUT: 'Défaut', MAUVAISE_QUALITE: 'Mauvaise qualité', MANQUANT: 'Manquant', AUTRE: 'Autre' }
const STATUTS = [['', 'Tous les statuts'], ['OUVERTE', 'Ouvertes'], ['EN_COURS', 'En cours'], ['CLOTUREE', 'Clôturées']]
const SUITES = { AVOIR: 'Avoir (remboursement)', REMPLACEMENT: 'Remplacement' }
const qte = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 4 }))

// ------------------------------------------------------------------ Liste
const statut = ref('')
const type = ref('')
const q = ref('')
const page = ref(0)
const res = ref(null)
const erreur = ref('')

async function charger() {
  res.value = null
  try {
    res.value = await reclamationsApi.lister({ statut: statut.value, type: type.value, q: q.value, page: page.value, size: 20 })
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    res.value = { content: [], page: 0, totalPages: 0, totalElements: 0 }
  }
}
let minuteur
watch([statut, type], () => { page.value = 0; charger() })
watch(q, () => { clearTimeout(minuteur); minuteur = setTimeout(() => { page.value = 0; charger() }, 300) })
onMounted(async () => {
  charger()
  // Lien direct (ex. depuis un bon de retour)
  const id = Number(route.query.id)
  if (id) {
    try { await ouvrirFiche(await reclamationsApi.lire(id)) } catch (e) { toast.erreur(e) }
  }
})

// ------------------------------------------------------------------ Nouvelle réclamation
const saisie = ref(null) // { recherche, receptions, idReception, lignes, idReceptionLigne, type, description, envoi }
const erreurSaisie = ref('')

async function ouvrirSaisie() {
  erreurSaisie.value = ''
  saisie.value = { recherche: '', receptions: null, idReception: '', lignes: [], idReceptionLigne: '', type: 'DEFAUT', description: '', preuve: null, envoi: false }
  chercherReceptions()
}
async function chercherReceptions() {
  if (!saisie.value) return
  saisie.value.receptions = null
  try {
    const p = await receptionsApi.lister({ etat: 'VALIDEE', q: saisie.value.recherche, size: 50 })
    saisie.value.receptions = p.content
  } catch (e) { saisie.value.receptions = []; erreurSaisie.value = e.message }
}
let minuteurRec
watch(() => saisie.value?.recherche, () => { clearTimeout(minuteurRec); minuteurRec = setTimeout(chercherReceptions, 300) })
watch(() => saisie.value?.idReception, async (id) => {
  if (!saisie.value) return
  saisie.value.lignes = []
  saisie.value.idReceptionLigne = ''
  if (!id) return
  try { saisie.value.lignes = (await receptionsApi.lire(id)).lignes } catch (e) { erreurSaisie.value = e.message }
})

async function creer() {
  const s = saisie.value
  if (!s.idReception || !s.description.trim()) return
  s.envoi = true
  erreurSaisie.value = ''
  try {
    const r = await reclamationsApi.creer({
      idReception: Number(s.idReception), idReceptionLigne: s.idReceptionLigne ? Number(s.idReceptionLigne) : null,
      type: s.type, description: s.description,
    }, s.preuve)
    toast.ok(r.noteQualiteFournisseur !== null && r.noteQualiteFournisseur !== undefined
      ? `Réclamation ${r.reference} enregistrée — note qualité ${r.fournisseur} : ${r.noteQualiteFournisseur} / 20`
      : `Réclamation ${r.reference} enregistrée`)
    saisie.value = null
    charger()
    ouvrirFiche(r)
  } catch (e) { erreurSaisie.value = e.message; s.envoi = false }
}

// ------------------------------------------------------------------ Fiche : statut et bons de retour
const fiche = ref(null) // { rcl, reception, retours, retour: formulaire | null }
const erreurFiche = ref('')

async function ouvrirFiche(rcl) {
  erreurFiche.value = ''
  fiche.value = { rcl, reception: null, retours: null, retour: null, envoi: false }
  try {
    const [reception, retours] = await Promise.all([
      receptionsApi.lire(rcl.idReception),
      retoursApi.lister({ idReclamation: rcl.id, size: 50 }),
    ])
    fiche.value.reception = reception
    fiche.value.retours = retours.content
  } catch (e) { erreurFiche.value = e.message; fiche.value.retours = [] }
}

const PROCHAIN = { OUVERTE: ['EN_COURS', 'Prendre en charge'], EN_COURS: ['CLOTUREE', 'Clôturer'] }
async function avancer() {
  const [cible] = PROCHAIN[fiche.value.rcl.statut] || []
  if (!cible) return
  let commentaire = null
  if (cible === 'CLOTUREE') {
    commentaire = window.prompt('Commentaire de clôture (facultatif) :', '')
    if (commentaire === null) return // annulé
  }
  fiche.value.envoi = true
  try {
    fiche.value.rcl = await reclamationsApi.changerStatut(fiche.value.rcl.id, cible, commentaire)
    toast.ok(`Réclamation ${fiche.value.rcl.reference} : ${fiche.value.rcl.statut === 'CLOTUREE' ? 'clôturée' : 'prise en charge'}`)
    charger()
  } catch (e) { erreurFiche.value = e.message } finally { fiche.value.envoi = false }
}

/** Quantité encore en quarantaine pour une ligne de réception (refusée − requalifiée − déjà retournée). */
const retournable = (l) => Math.max(0, Number(l.qteRefusee) - Number(l.qteRequalifiee) - Number(l.qteRetournee))

const lignesRetournables = computed(() => (fiche.value?.reception?.lignes || [])
  .filter((l) => retournable(l) > 0)
  .filter((l) => !fiche.value.rcl.idReceptionLigne || l.id === fiche.value.rcl.idReceptionLigne))

function ouvrirRetour() {
  fiche.value.retour = {
    suite: 'AVOIR', motif: fiche.value.rcl.description, validerTout: true,
    lignes: lignesRetournables.value.map((l) => ({ ...l, quantite: retournable(l) })),
  }
}

const peutEnvoyerRetour = computed(() => {
  const r = fiche.value?.retour
  return r && r.motif.trim() && r.lignes.some((l) => Number(l.quantite) > 0)
    && r.lignes.every((l) => Number(l.quantite || 0) <= retournable(l))
})

async function creerRetour() {
  const r = fiche.value.retour
  fiche.value.envoi = true
  erreurFiche.value = ''
  try {
    let br = await retoursApi.creer({
      idReception: fiche.value.rcl.idReception, idReclamation: fiche.value.rcl.id, suite: r.suite, motif: r.motif,
      lignes: r.lignes.filter((l) => Number(l.quantite) > 0).map((l) => ({ idReceptionLigne: l.id, quantite: Number(l.quantite) })),
    })
    if (r.validerTout) br = await retoursApi.valider(br.entete.id, br.entete.version)
    toast.ok(br.entete.referenceAvoir
      ? `Retour ${br.entete.reference} validé — avoir ${br.entete.referenceAvoir} créé`
      : `Bon de retour ${br.entete.reference} ${r.validerTout ? 'validé' : 'enregistré en brouillon'}`)
    await ouvrirFiche(await reclamationsApi.lire(fiche.value.rcl.id))
    charger()
  } catch (e) { erreurFiche.value = e.message; fiche.value.envoi = false }
}

async function validerRetour(br) {
  if (!window.confirm(`Valider ${br.reference} ? La quantité sortira de la quarantaine${br.suite === 'AVOIR' ? ' et un avoir sera créé' : ''}.`)) return
  try {
    const v = await retoursApi.valider(br.id, br.version)
    toast.ok(v.entete.referenceAvoir ? `Avoir ${v.entete.referenceAvoir} créé` : `${v.entete.reference} validé`)
    await ouvrirFiche(await reclamationsApi.lire(fiche.value.rcl.id))
    charger()
  } catch (e) { erreurFiche.value = e.message }
}

async function supprimerRetour(br) {
  if (!window.confirm(`Supprimer le brouillon ${br.reference} ?`)) return
  try {
    await retoursApi.supprimer(br.id)
    toast.ok(`${br.reference} supprimé`)
    await ouvrirFiche(fiche.value.rcl)
  } catch (e) { erreurFiche.value = e.message }
}
</script>

<template>
  <PageHeader titre="Réclamations fournisseur" sous-titre="Défauts, mauvaise qualité ou manquants constatés à la réception. Les pièces refusées en quarantaine repartent au fournisseur par bon de retour, contre un avoir ou un remplacement.">
    <button v-if="peutGerer && vue === 'reclamations'" type="button" class="btn btn-primary" @click="ouvrirSaisie"><Icon name="plus" /> Nouvelle réclamation</button>
  </PageHeader>

  <div class="segment mb-3" role="tablist">
    <button type="button" role="tab" :class="{ on: vue === 'reclamations' }" @click="vue = 'reclamations'">Réclamations</button>
    <button type="button" role="tab" :class="{ on: vue === 'defauts' }" @click="vue = 'defauts'">
      Défauts signalés<template v-if="nbDefauts"> ({{ nbDefauts }})</template>
    </button>
  </div>

  <template v-if="vue === 'reclamations'">
  <div class="filters">
    <select v-model="statut" class="form-select form-select-sm w-auto" aria-label="Statut"><option v-for="[k, l] in STATUTS" :key="k" :value="k">{{ l }}</option></select>
    <select v-model="type" class="form-select form-select-sm w-auto" aria-label="Type">
      <option value="">Tous les types</option>
      <option v-for="(l, k) in TYPES" :key="k" :value="k">{{ l }}</option>
    </select>
    <input v-model="q" type="search" class="form-control form-control-sm search" placeholder="Référence, réception, BC, fournisseur…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="res === null" />
    <Vide v-else-if="!res.content.length" titre="Aucune réclamation" texte="Les réclamations ouvertes sur les réceptions validées apparaîtront ici." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Référence</th><th>Fournisseur</th><th>Réception</th><th>Type</th><th>Description</th><th class="num">Retours</th><th>Statut</th></tr></thead>
        <tbody>
          <tr v-for="r in res.content" :key="r.id" class="cliquable" @click="ouvrirFiche(r)">
            <td><span class="cell-main nowrap">{{ r.reference }}</span><span class="cell-sub">{{ dateFr(r.dateCreation) }} · {{ r.auteur }}</span></td>
            <td>{{ r.fournisseur }}</td>
            <td class="nowrap">{{ r.referenceReception }}<span class="cell-sub">{{ r.referenceBc }}</span></td>
            <td>{{ TYPES[r.type] || r.type }}<span v-if="r.article" class="cell-sub">{{ r.article }}</span></td>
            <td class="text-truncate" style="max-width:22rem" :title="r.description">{{ r.description }}</td>
            <td class="num">{{ r.nbRetours }}</td>
            <td><Statut type="reclamation" :valeur="r.statut" /></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="panel-body" style="padding-top:0">
      <Pagination v-if="res" :page="res.page" :total-pages="res.totalPages" :total-elements="res.totalElements" @changer="(p) => { page = p; charger() }" />
    </div>
  </section>
  </template>
  <DefautsSignales v-else @compteur="nbDefauts = $event" />

  <!-- Nouvelle réclamation -->
  <Modal v-if="saisie" titre="Nouvelle réclamation fournisseur" large @fermer="saisie = null">
    <div v-if="erreurSaisie" class="alert alert-danger">{{ erreurSaisie }}</div>
    <div class="form-grid">
      <div>
        <label class="form-label" for="rcl-recherche">Rechercher une réception validée</label>
        <input id="rcl-recherche" v-model="saisie.recherche" type="search" class="form-control" placeholder="BR-…, BL, BC, fournisseur">
      </div>
      <div>
        <label class="form-label" for="rcl-reception">Réception</label>
        <Chargement v-if="saisie.receptions === null" />
        <select v-else id="rcl-reception" v-model="saisie.idReception" class="form-select">
          <option value="">Choisir…</option>
          <option v-for="r in saisie.receptions" :key="r.id" :value="r.id">{{ r.reference }} — {{ r.fournisseur }} · {{ r.referenceBc }} · BL {{ r.numBl }} ({{ dateFr(r.dateReception) }})</option>
        </select>
      </div>
      <div>
        <label class="form-label" for="rcl-ligne">Article concerné</label>
        <select id="rcl-ligne" v-model="saisie.idReceptionLigne" class="form-select" :disabled="!saisie.lignes.length">
          <option value="">Toute la réception</option>
          <option v-for="l in saisie.lignes" :key="l.id" :value="l.id">{{ l.sku }} — {{ l.article }} (refusé {{ qte(l.qteRefusee) }} {{ l.unite }})</option>
        </select>
      </div>
      <div>
        <label class="form-label" for="rcl-type">Type</label>
        <select id="rcl-type" v-model="saisie.type" class="form-select"><option v-for="(l, k) in TYPES" :key="k" :value="k">{{ l }}</option></select>
      </div>
    </div>
    <label class="form-label mt-3" for="rcl-desc">Description</label>
    <textarea id="rcl-desc" v-model="saisie.description" class="form-control" rows="3" placeholder="Constat précis : quantité, nature du défaut…"></textarea>
    <label class="form-label mt-2" for="rcl-preuve">Preuve (photo, PV — facultatif)</label>
    <input id="rcl-preuve" type="file" accept="application/pdf,image/*" class="form-control" @change="(e) => (saisie.preuve = e.target.files[0] || null)">
    <div class="form-text">Chaque réclamation recalcule la note qualité du fournisseur (RG-RET-05).</div>
    <template #pied>
      <button type="button" class="btn btn-outline-secondary" @click="saisie = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="saisie.envoi || !saisie.idReception || !saisie.description.trim()" @click="creer">
        {{ saisie.envoi ? 'Enregistrement…' : 'Enregistrer la réclamation' }}
      </button>
    </template>
  </Modal>

  <!-- Fiche réclamation -->
  <Modal v-if="fiche" :titre="`Réclamation ${fiche.rcl.reference}`" large @fermer="fiche = null">
    <div v-if="erreurFiche" class="alert alert-danger">{{ erreurFiche }}</div>
    <dl class="form-grid">
      <div><dt>Fournisseur</dt><dd>{{ fiche.rcl.fournisseur }}</dd></div>
      <div><dt>Réception</dt><dd>{{ fiche.rcl.referenceReception }} · {{ fiche.rcl.referenceBc }}</dd></div>
      <div><dt>Type</dt><dd>{{ TYPES[fiche.rcl.type] }}<template v-if="fiche.rcl.article"> · {{ fiche.rcl.article }}</template></dd></div>
      <div><dt>Statut</dt><dd><Statut type="reclamation" :valeur="fiche.rcl.statut" /></dd></div>
      <div><dt>Ouverte par</dt><dd>{{ fiche.rcl.auteur }} · {{ dateHeure(fiche.rcl.dateCreation) }}</dd></div>
      <div v-if="fiche.rcl.noteQualiteFournisseur !== null && fiche.rcl.noteQualiteFournisseur !== undefined">
        <dt>Note qualité fournisseur</dt>
        <dd><b :class="Number(fiche.rcl.noteQualiteFournisseur) < 10 ? 'text-danger' : ''">{{ fiche.rcl.noteQualiteFournisseur }} / 20</b> <span class="small muted">(recalculée, RG-RET-05)</span></dd>
      </div>
    </dl>
    <p class="mb-3">{{ fiche.rcl.description }}</p>

    <h3 class="h6">Bons de retour</h3>
    <Chargement v-if="fiche.retours === null" />
    <Vide v-else-if="!fiche.retours.length" titre="Aucun bon de retour" texte="Les pièces refusées restent en quarantaine tant qu'aucun retour n'est validé." />
    <div v-else class="table-responsive">
      <table class="table table-sm">
        <thead><tr><th>Référence</th><th>Date</th><th>Suite</th><th>Avoir / remplacement</th><th>État</th><th></th></tr></thead>
        <tbody>
          <tr v-for="b in fiche.retours" :key="b.id">
            <td>{{ b.reference }}</td>
            <td class="nowrap">{{ dateFr(b.dateRetour) }}</td>
            <td>{{ SUITES[b.suite] }}</td>
            <td>{{ b.referenceAvoir || b.referenceReceptionRemplacement || '—' }}</td>
            <td><Statut type="retour" :valeur="b.etat" /></td>
            <td class="text-end nowrap">
              <template v-if="peutRetourner && b.etat === 'BROUILLON'">
                <button type="button" class="btn btn-sm btn-outline-primary" @click="validerRetour(b)">Valider</button>
                <button type="button" class="btn btn-sm btn-link text-danger" @click="supprimerRetour(b)">Supprimer</button>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Formulaire de bon de retour -->
    <div v-if="fiche.retour" class="panel mt-3"><div class="panel-body">
      <div class="form-grid">
        <div>
          <label class="form-label" for="ret-suite">Suite attendue</label>
          <select id="ret-suite" v-model="fiche.retour.suite" class="form-select"><option v-for="(l, k) in SUITES" :key="k" :value="k">{{ l }}</option></select>
        </div>
        <div><label class="form-label" for="ret-motif">Motif</label><input id="ret-motif" v-model="fiche.retour.motif" class="form-control"></div>
      </div>
      <table class="table table-sm mt-2">
        <thead><tr><th>Article</th><th class="num">En quarantaine</th><th class="num">À retourner</th></tr></thead>
        <tbody>
          <tr v-for="l in fiche.retour.lignes" :key="l.id">
            <td>{{ l.sku }} — {{ l.article }}<span v-if="l.numeroLot" class="cell-sub">lot {{ l.numeroLot }}</span></td>
            <td class="num">{{ qte(retournable(l)) }} {{ l.unite }}</td>
            <td class="num" style="width:9rem">
              <input v-model="l.quantite" type="number" min="0" step="0.0001" :max="retournable(l)" class="form-control form-control-sm text-end"
                     :class="{ 'is-invalid': Number(l.quantite) > retournable(l) }" :aria-label="`Quantité ${l.sku}`">
            </td>
          </tr>
        </tbody>
      </table>
      <div class="form-check">
        <input id="ret-valider" v-model="fiche.retour.validerTout" type="checkbox" class="form-check-input">
        <label class="form-check-label" for="ret-valider">
          Valider tout de suite (sortie de quarantaine<template v-if="fiche.retour.suite === 'AVOIR'"> et création de l'avoir</template>)
        </label>
      </div>
    </div></div>

    <template #pied>
      <template v-if="fiche.retour">
        <button type="button" class="btn btn-outline-secondary" @click="fiche.retour = null">Annuler le retour</button>
        <button type="button" class="btn btn-primary" :disabled="fiche.envoi || !peutEnvoyerRetour" @click="creerRetour">
          {{ fiche.envoi ? 'Enregistrement…' : 'Enregistrer le bon de retour' }}
        </button>
      </template>
      <template v-else>
        <button v-if="peutRetourner && fiche.rcl.statut !== 'CLOTUREE' && lignesRetournables.length" type="button" class="btn btn-outline-primary me-auto" @click="ouvrirRetour">
          <Icon name="truck" /> Retourner au fournisseur
        </button>
        <button v-if="peutGerer && PROCHAIN[fiche.rcl.statut]" type="button" class="btn btn-primary" :disabled="fiche.envoi" @click="avancer">
          {{ PROCHAIN[fiche.rcl.statut][1] }}
        </button>
      </template>
    </template>
  </Modal>
</template>
