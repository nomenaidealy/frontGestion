<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { paiementsApi } from '@/api/appro/paiements'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { dateFr, dateHeure, ariary, aujourdhui } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Pagination from '@/components/ui/Pagination.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const { peut } = useAuth()
const toast = useToast()
const peutPayer = peut('appro.paiements.enregistrer')

const MODES = { VIREMENT: 'Virement', CHEQUE: 'Chèque', ESPECES: 'Espèces', MOBILE_MONEY: 'Mobile money' }

// ------------------------------------------------------------------ Liste
const mode = ref('')
const du = ref('')
const au = ref('')
const q = ref('')
const page = ref(0)
const res = ref(null)
const erreur = ref('')

async function charger() {
  res.value = null
  try {
    res.value = await paiementsApi.lister({ mode: mode.value, du: du.value, au: au.value, q: q.value, page: page.value, size: 20 })
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    res.value = { content: [], page: 0, totalPages: 0, totalElements: 0 }
  }
}
let minuteur
watch([mode, du, au], () => { page.value = 0; charger() })
watch(q, () => { clearTimeout(minuteur); minuteur = setTimeout(() => { page.value = 0; charger() }, 300) })
onMounted(charger)

// ------------------------------------------------------------------ Fiche
const fiche = ref(null)
async function ouvrirFiche(id) {
  fiche.value = { chargement: true }
  try { fiche.value = await paiementsApi.lire(id) } catch (e) { fiche.value = null; toast.erreur(e) }
}

// ------------------------------------------------------------------ Saisie (Finance)
const saisie = ref(null) // { fournisseurs, idTiers, factures, mode, refBancaire, date, commentaire, envoi }
const erreurSaisie = ref('')

async function ouvrirSaisie() {
  erreurSaisie.value = ''
  saisie.value = { fournisseurs: null, idTiers: '', factures: [], mode: 'VIREMENT', refBancaire: '', date: aujourdhui(), commentaire: '', envoi: false }
  try { saisie.value.fournisseurs = await paiementsApi.fournisseurs() } catch (e) { saisie.value.fournisseurs = []; erreurSaisie.value = e.message }
}

const fournisseurChoisi = computed(() => saisie.value?.fournisseurs?.find((f) => f.idTiers === Number(saisie.value.idTiers)) || null)

watch(() => saisie.value?.idTiers, async (id) => {
  if (!saisie.value) return
  saisie.value.factures = []
  erreurSaisie.value = ''
  if (!id) return
  saisie.value.factures = null
  try {
    const liste = await paiementsApi.facturesPayables(id)
    saisie.value.factures = liste.map((f) => ({ ...f, coche: false, montant: '' }))
  } catch (e) { saisie.value.factures = []; erreurSaisie.value = e.message }
})

function cocher(f) {
  if (f.coche && (f.montant === '' || f.montant === null)) f.montant = Number(f.resteAPayer)
  if (!f.coche) f.montant = ''
}

/** Répartit un montant global sur les factures payables, échéance la plus ancienne d'abord. */
const montantGlobal = ref('')
function repartir() {
  let reste = Math.round(Number(montantGlobal.value || 0) * 100)
  for (const f of saisie.value.factures) {
    if (!f.payableParMoi) continue
    const restantDu = Math.round(Number(f.resteAPayer) * 100)
    const part = Math.min(restantDu, Math.max(reste, 0))
    f.coche = part > 0
    f.montant = part > 0 ? part / 100 : ''
    reste -= part
  }
  if (reste > 0) toast.erreur(`Le montant dépasse le total dû de ${ariary(reste / 100)}.`)
}

const affectations = computed(() => (saisie.value?.factures || [])
  .filter((f) => f.coche && Number(f.montant) > 0)
  .map((f) => ({ idFacture: f.idFacture, montant: Math.round(Number(f.montant) * 100) / 100 })))
const total = computed(() => affectations.value.reduce((s, a) => s + Math.round(a.montant * 100), 0) / 100)
const depassements = computed(() => (saisie.value?.factures || []).filter((f) => f.coche && Number(f.montant) > Number(f.resteAPayer)))

const peutEnvoyer = computed(() => saisie.value && !saisie.value.envoi && affectations.value.length > 0
  && !depassements.value.length && saisie.value.date && saisie.value.mode
  && !(saisie.value.mode === 'VIREMENT' && fournisseurChoisi.value && !fournisseurChoisi.value.ribActif)
  && !fournisseurChoisi.value?.motifBlocageRib)

async function enregistrer() {
  if (!peutEnvoyer.value) return
  saisie.value.envoi = true
  erreurSaisie.value = ''
  try {
    const p = await paiementsApi.enregistrer({
      idTiers: Number(saisie.value.idTiers), mode: saisie.value.mode, refBancaire: saisie.value.refBancaire,
      date: saisie.value.date, montant: total.value, commentaire: saisie.value.commentaire, affectations: affectations.value,
    })
    toast.ok(`Paiement ${p.entete.reference} enregistré (${ariary(p.entete.montant)})`)
    saisie.value = null
    montantGlobal.value = ''
    page.value = 0
    charger()
  } catch (e) {
    erreurSaisie.value = e.message
    saisie.value.envoi = false
  }
}
</script>

<template>
  <PageHeader titre="Paiements fournisseurs" sous-titre="Règlement des factures validées à payer : un paiement peut solder plusieurs factures d'un même fournisseur, en tout ou partie.">
    <button v-if="peutPayer" type="button" class="btn btn-primary" @click="ouvrirSaisie"><Icon name="plus" /> Nouveau paiement</button>
  </PageHeader>

  <div class="filters">
    <select v-model="mode" class="form-select form-select-sm w-auto" aria-label="Mode">
      <option value="">Tous les modes</option>
      <option v-for="(l, k) in MODES" :key="k" :value="k">{{ l }}</option>
    </select>
    <input v-model="du" type="date" class="form-control form-control-sm w-auto" aria-label="Du">
    <input v-model="au" type="date" class="form-control form-control-sm w-auto" aria-label="Au">
    <input v-model="q" type="search" class="form-control form-control-sm search" placeholder="Référence, réf. bancaire, fournisseur…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="res === null" />
    <Vide v-else-if="!res.content.length" titre="Aucun paiement" texte="Les paiements enregistrés par la Finance apparaîtront ici." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Référence</th><th>Fournisseur</th><th>Date</th><th>Mode</th><th class="num">Factures</th><th class="num">Montant</th></tr></thead>
        <tbody>
          <tr v-for="p in res.content" :key="p.id" class="cliquable" @click="ouvrirFiche(p.id)">
            <td><span class="cell-main nowrap">{{ p.reference }}</span><span class="cell-sub">par {{ p.saisiPar }}</span></td>
            <td>{{ p.fournisseur }}</td>
            <td class="nowrap">{{ dateFr(p.date) }}</td>
            <td>{{ MODES[p.mode] || p.mode }}<span v-if="p.refBancaire" class="cell-sub">{{ p.refBancaire }}</span></td>
            <td class="num">{{ p.nbFactures }}</td>
            <td class="num">{{ ariary(p.montant) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="panel-body" style="padding-top:0">
      <Pagination v-if="res" :page="res.page" :total-pages="res.totalPages" :total-elements="res.totalElements" @changer="(p) => { page = p; charger() }" />
    </div>
  </section>

  <!-- Fiche d'un paiement -->
  <Modal v-if="fiche" :titre="fiche.entete ? `Paiement ${fiche.entete.reference}` : 'Paiement'" large @fermer="fiche = null">
    <Chargement v-if="fiche.chargement" />
    <template v-else>
      <dl class="form-grid">
        <div><dt>Fournisseur</dt><dd>{{ fiche.entete.fournisseur }}</dd></div>
        <div><dt>Date</dt><dd>{{ dateFr(fiche.entete.date) }}</dd></div>
        <div><dt>Mode</dt><dd>{{ MODES[fiche.entete.mode] }}<template v-if="fiche.entete.refBancaire"> · {{ fiche.entete.refBancaire }}</template></dd></div>
        <div><dt>Montant</dt><dd>{{ ariary(fiche.entete.montant) }}</dd></div>
        <div><dt>Saisi par</dt><dd>{{ fiche.entete.saisiPar }} · {{ dateHeure(fiche.entete.dateCreation) }}</dd></div>
        <div v-if="fiche.commentaire"><dt>Commentaire</dt><dd>{{ fiche.commentaire }}</dd></div>
      </dl>
      <div class="table-responsive">
        <table class="table table-sm">
          <thead><tr><th>Facture</th><th class="num">Total TTC</th><th class="num">Affecté</th><th class="num">Reste à payer</th><th>État</th></tr></thead>
          <tbody>
            <tr v-for="a in fiche.affectations" :key="a.idFacture">
              <td><span class="cell-main">{{ a.referenceFacture }}</span><span class="cell-sub">n° {{ a.numeroFournisseur }}</span></td>
              <td class="num">{{ ariary(a.totalTtc) }}</td>
              <td class="num">{{ ariary(a.montant) }}</td>
              <td class="num">{{ ariary(a.resteAPayer) }}</td>
              <td><Statut type="facture" :valeur="a.etatFacture" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </Modal>

  <!-- Saisie d'un paiement (Finance) -->
  <Modal v-if="saisie" titre="Nouveau paiement fournisseur" large @fermer="saisie = null">
    <div v-if="erreurSaisie" class="alert alert-danger">{{ erreurSaisie }}</div>
    <Chargement v-if="saisie.fournisseurs === null" />
    <Vide v-else-if="!saisie.fournisseurs.length" titre="Aucune facture à payer" texte="Aucune facture n'est validée à payer pour le moment." />
    <template v-else>
      <div class="form-grid">
        <div>
          <label class="form-label" for="pay-tiers">Fournisseur</label>
          <select id="pay-tiers" v-model="saisie.idTiers" class="form-select">
            <option value="">Choisir…</option>
            <option v-for="f in saisie.fournisseurs" :key="f.idTiers" :value="f.idTiers">
              {{ f.raisonSociale }} — {{ f.nbFactures }} facture(s), {{ ariary(f.totalReste) }}
            </option>
          </select>
        </div>
        <div>
          <label class="form-label" for="pay-mode">Mode</label>
          <select id="pay-mode" v-model="saisie.mode" class="form-select"><option v-for="(l, k) in MODES" :key="k" :value="k">{{ l }}</option></select>
        </div>
        <div><label class="form-label" for="pay-date">Date</label><input id="pay-date" v-model="saisie.date" type="date" class="form-control" :max="aujourdhui()"></div>
        <div><label class="form-label" for="pay-ref">Référence bancaire</label><input id="pay-ref" v-model="saisie.refBancaire" class="form-control" maxlength="100" placeholder="N° de chèque, d'ordre de virement…"></div>
      </div>

      <template v-if="fournisseurChoisi">
        <div v-if="fournisseurChoisi.motifBlocageRib" class="alert alert-warning mt-3"><Icon name="shield" /> {{ fournisseurChoisi.motifBlocageRib }}</div>
        <div v-else-if="saisie.mode === 'VIREMENT' && !fournisseurChoisi.ribActif" class="alert alert-warning mt-3">
          Ce fournisseur n'a aucun RIB actif : virement impossible, choisissez un autre mode.
        </div>
      </template>

      <Chargement v-if="saisie.factures === null" />
      <template v-else-if="saisie.factures.length">
        <div class="filters mt-3">
          <input v-model="montantGlobal" type="number" min="0" step="0.01" class="form-control form-control-sm w-auto" placeholder="Montant à répartir" aria-label="Montant à répartir">
          <button type="button" class="btn btn-sm btn-outline-secondary" :disabled="!montantGlobal" @click="repartir">Répartir par échéance</button>
        </div>
        <div class="table-responsive">
          <table class="table table-sm">
            <thead><tr><th></th><th>Facture</th><th>Échéance</th><th class="num">Total TTC</th><th class="num">Reste à payer</th><th class="num">À payer</th></tr></thead>
            <tbody>
              <tr v-for="f in saisie.factures" :key="f.idFacture" :class="{ 'text-muted': !f.payableParMoi }">
                <td><input v-model="f.coche" type="checkbox" class="form-check-input" :disabled="!f.payableParMoi" :aria-label="`Payer ${f.reference}`" @change="cocher(f)"></td>
                <td>
                  <span class="cell-main">{{ f.reference }}</span>
                  <span class="cell-sub">n° {{ f.numeroFournisseur }} · <Statut type="facture" :valeur="f.etat" /></span>
                  <span v-if="f.motifBlocage" class="cell-sub text-danger">{{ f.motifBlocage }}</span>
                </td>
                <td class="nowrap" :class="{ 'text-danger': f.echue }">{{ dateFr(f.dateEcheance) }}<span v-if="f.echue" class="cell-sub">échue</span></td>
                <td class="num">{{ ariary(f.totalTtc) }}</td>
                <td class="num">{{ ariary(f.resteAPayer) }}</td>
                <td class="num" style="width:10rem">
                  <input v-model="f.montant" type="number" min="0.01" step="0.01" :max="f.resteAPayer" class="form-control form-control-sm text-end"
                         :class="{ 'is-invalid': f.coche && Number(f.montant) > Number(f.resteAPayer) }"
                         :disabled="!f.coche" :aria-label="`Montant ${f.reference}`">
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="form-grid">
          <div><label class="form-label" for="pay-com">Commentaire</label><input id="pay-com" v-model="saisie.commentaire" class="form-control"></div>
        </div>
      </template>
    </template>

    <template #pied>
      <span class="me-auto">Total du paiement : <strong>{{ ariary(total) }}</strong> sur {{ affectations.length }} facture(s)</span>
      <button type="button" class="btn btn-outline-secondary" @click="saisie = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="!peutEnvoyer" @click="enregistrer">
        {{ saisie.envoi ? 'Enregistrement…' : 'Enregistrer le paiement' }}
      </button>
    </template>
  </Modal>
</template>
