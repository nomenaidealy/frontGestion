<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { consultationsApi, PROFILS } from '@/api/appro/consultations'
import { qte } from '@/api/appro/stocks'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { dateFr } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Pagination from '@/components/ui/Pagination.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const router = useRouter()
const route = useRoute()
const { peut } = useAuth()
const toast = useToast()
const peutCreer = peut('appro.consultations.gerer')
const ETATS = [['', 'Tous les états'], ['OUVERTE', 'Ouvertes'], ['COMPAREE', 'Comparées'], ['EN_ATTENTE_FINANCE', 'Avis Finance'],
  ['EN_ATTENTE_DG', 'Arbitrage DG'], ['ARBITREE', 'Arbitrées'], ['CLOTUREE', 'Clôturées'], ['REJETEE', 'Rejetées']]

const etat = ref('')
const q = ref('')
const page = ref(0)
const res = ref(null)
const erreur = ref('')

// Création : sélection de lignes DA « À acheter » homogènes (RG-ENG-02)
const creation = ref(null)
const eligibles = ref(null)
const erreurCreation = ref('')
const choisies = computed(() => (eligibles.value || []).filter((l) => creation.value?.ids.includes(l.idDaLigne)))
const heterogene = computed(() => {
  const cles = new Set(choisies.value.map((l) => `${l.idUniteImputation}|${l.exercice}|${l.natureBudget}`))
  return cles.size > 1
})

async function charger() {
  res.value = null
  try {
    res.value = await consultationsApi.lister({ etat: etat.value, q: q.value, page: page.value, size: 20 })
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    res.value = { content: [], page: 0, totalPages: 0, totalElements: 0 }
  }
}
let minuteur
watch(etat, () => { page.value = 0; charger() })
watch(q, () => { clearTimeout(minuteur); minuteur = setTimeout(() => { page.value = 0; charger() }, 300) })
onMounted(async () => {
  charger()
  // Arrivée depuis la fiche d'une demande : ouvre le popup avec ses lignes déjà cochées
  if (route.query.nouvelle && peutCreer) {
    const ref_da = route.query.da
    await ouvrirCreation()
    if (ref_da) {
      creation.value.ids = (eligibles.value || [])
        .filter((l) => l.refDa === ref_da)
        .map((l) => l.idDaLigne)
    }
    router.replace({ query: {} })   // évite de rouvrir le popup au rechargement
  }
})

async function ouvrirCreation() {
  creation.value = reactive({ objet: '', mode: 'GLOBAL', profil: 'EQUILIBRE', ids: [], exigerArbitrageDg: false })
  erreurCreation.value = ''
  eligibles.value = null
  try { eligibles.value = await consultationsApi.lignesEligibles() } catch (e) { erreurCreation.value = e.message; eligibles.value = [] }
}

async function creer() {
  erreurCreation.value = ''
  try {
    const c = await consultationsApi.creer({
      objet: creation.value.objet,
      mode: creation.value.mode,
      profil: creation.value.profil,
      idDaLignes: creation.value.ids,
      exigerArbitrageDg: creation.value.exigerArbitrageDg,
    })
    toast.ok(`Consultation ${c.reference} ouverte`)
    router.push(`/appro/consultations/${c.id}`)
  } catch (e) { erreurCreation.value = e.message }
}
</script>

<template>
  <PageHeader titre="Consultations fournisseurs" sous-titre="Regroupez des lignes de demandes à acheter, saisissez les pro-formas reçues puis comparez-les selon un profil de pondération.">
    <button v-if="peutCreer" type="button" class="btn btn-primary" @click="ouvrirCreation"><Icon name="plus" /> Nouvelle consultation</button>
  </PageHeader>

  <div class="filters">
    <select v-model="etat" class="form-select form-select-sm w-auto" aria-label="État"><option v-for="[k, l] in ETATS" :key="k" :value="k">{{ l }}</option></select>
    <input v-model="q" type="search" class="form-control form-control-sm search" placeholder="Référence, objet…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="res === null" />
    <Vide v-else-if="!res.content.length" titre="Aucune consultation" texte="Les lignes de demande validées et non servies sur stock peuvent être mises en consultation." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Référence</th><th>Imputation</th><th>Mode</th><th class="num">Lignes</th><th class="num">Pro-formas</th><th>Acheteur</th><th>Ouverte le</th><th>État</th></tr></thead>
        <tbody>
          <tr v-for="c in res.content" :key="c.id" class="cliquable" @click="router.push(`/appro/consultations/${c.id}`)">
            <td>
              <RouterLink :to="`/appro/consultations/${c.id}`" class="cell-main text-decoration-none nowrap" @click.stop>{{ c.reference }}</RouterLink>
              <span v-if="c.exigerArbitrageDg" class="status wait ms-1" title="Objet sensible : arbitrage DG obligatoire">DG</span>
              <span class="cell-sub">{{ c.objet }}</span>
            </td>
            <td>{{ c.uniteImputation }}<span class="cell-sub">exercice {{ c.exercice }}</span></td>
            <td>{{ c.mode === 'GLOBAL' ? 'Global' : 'Allotissement' }}</td>
            <td class="num">{{ c.nbLignes }}</td>
            <td class="num">{{ c.nbProformas }}</td>
            <td>{{ c.acheteur }}</td>
            <td class="nowrap">{{ dateFr(c.dateCreation) }}</td>
            <td><Statut type="consultation" :valeur="c.etat" /></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="panel-body" style="padding-top:0">
      <Pagination v-if="res" :page="res.page" :total-pages="res.totalPages" :total-elements="res.totalElements" @changer="(p) => { page = p; charger() }" />
    </div>
  </section>

  <Modal v-if="creation" titre="Nouvelle consultation" large @fermer="creation = null">
    <div v-if="erreurCreation" class="alert alert-danger">{{ erreurCreation }}</div>
    <div class="form-grid">
      <div class="full"><label class="form-label" for="obj">Objet</label><input id="obj" v-model="creation.objet" class="form-control" placeholder="Ex. Farine T55 — besoin production décembre"></div>
      <div>
        <label class="form-label" for="mode">Mode</label>
        <select id="mode" v-model="creation.mode" class="form-select"><option value="GLOBAL">Global (un seul fournisseur)</option><option value="ALLOTISSEMENT">Allotissement (par ligne)</option></select>
      </div>
      <div>
        <label class="form-label" for="prof">Profil de pondération (Prix / Délai / Paiement / Qualité)</label>
        <select id="prof" v-model="creation.profil" class="form-select">
          <option v-for="(p, k) in PROFILS" :key="k" :value="k">{{ p.libelle }} ({{ p.poids.join(' / ') }})</option>
        </select>
      </div>
      <div class="full form-check mt-1">
        <input id="cdg" v-model="creation.exigerArbitrageDg" type="checkbox" class="form-check-input">
        <label class="form-check-label" for="cdg">Objet sensible ou stratégique : exiger l'arbitrage du DG même sous le seuil financier (RG-CON-10)</label>
      </div>
    </div>
    <div class="form-section">
      <h3>Lignes à acheter</h3>
      <p class="small muted">Une consultation ne regroupe que des lignes de la même unité d'imputation, du même exercice et de la même nature budgétaire.</p>
      <Chargement v-if="eligibles === null" />
      <p v-else-if="!eligibles.length" class="small muted">Aucune ligne de demande n'est à acheter pour le moment.</p>
      <table v-else class="table table-sm">
        <thead><tr><th></th><th>Demande</th><th>Article</th><th class="num">À acheter</th><th>Imputation</th></tr></thead>
        <tbody>
          <tr v-for="l in eligibles" :key="l.idDaLigne">
            <td><input v-model="creation.ids" type="checkbox" class="form-check-input" :value="l.idDaLigne" :aria-label="`Choisir ${l.articleLibelle}`"></td>
            <td>{{ l.refDa }}</td>
            <td>{{ l.articleLibelle }}<span class="cell-sub">{{ l.articleSku }}</span></td>
            <td class="num">{{ qte(l.qteAAcheter) }} {{ l.uniteLibelle }}</td>
            <td>{{ l.uniteImputation }}<span class="cell-sub">{{ l.exercice }} · {{ l.natureBudget }}</span></td>
          </tr>
        </tbody>
      </table>
      <div v-if="heterogene" class="alert alert-warning mb-0">Les lignes choisies relèvent d'imputations, d'exercices ou de natures différents : elles ne peuvent pas être regroupées.</div>
    </div>
    <template #pied>
      <button type="button" class="btn btn-light" @click="creation = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="!creation.objet || !creation.ids.length || heterogene" @click="creer">Ouvrir la consultation</button>
    </template>
  </Modal>
</template>
