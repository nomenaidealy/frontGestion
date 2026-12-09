<script setup>
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { demandesApi } from '@/api/appro/demandes'
import { useAuth } from '@/composables/useAuth'
import { dateFr, ariary } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Pagination from '@/components/ui/Pagination.vue'
import Icon from '@/components/ui/Icon.vue'

const route = useRoute()
const router = useRouter()
const { peut } = useAuth()

// « Toutes » : le service ne renvoie à chacun que les demandes qu'il a le droit de voir
const ONGLETS = [['mes-demandes', 'Mes demandes'], ['a-valider', 'À valider (N+1)']]
if (peut('appro.demandes.aTraiter')) ONGLETS.push(['a-traiter', 'À traiter (Achat)'])
ONGLETS.push(['toutes', 'Toutes'])
const ETATS = [['', 'Tous les états'], ['BROUILLON', 'Brouillons'], ['EN_VALIDATION_N1', 'Validation N+1'], ['A_TRAITER_ACHAT', 'À traiter (Achat)'],
  ['EN_COURS_ACHAT', "En cours d'achat"], ['SERVIE_STOCK', 'Servies sur stock'], ['COMMANDEE', 'Commandées'], ['CLOTUREE', 'Clôturées'],
  ['REFUSEE', 'Refusées'], ['ANNULEE', 'Annulées']]
const NATURES = { MATIERE_PREMIERE: 'Matière première', HORS_MATIERE_PREMIERE: 'Hors matière première' }

const onglet = ref(route.query.onglet || 'mes-demandes')
const etat = ref(route.query.etat || '')
const q = ref(route.query.q || '')
const page = ref(0)
const res = ref(null)
const erreur = ref('')

async function charger() {
  res.value = null
  router.replace({ query: { ...(onglet.value !== 'mes-demandes' && { onglet: onglet.value }), ...(etat.value && { etat: etat.value }), ...(q.value && { q: q.value }) } })
  try {
    res.value = await demandesApi.lister({ onglet: onglet.value, etat: etat.value, q: q.value, page: page.value, size: 20 })
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    res.value = { content: [], page: 0, totalPages: 0, totalElements: 0 }
  }
}
let minuteur
watch([onglet, etat], () => { page.value = 0; charger() })
watch(q, () => { clearTimeout(minuteur); minuteur = setTimeout(() => { page.value = 0; charger() }, 300) })
onMounted(charger)
</script>

<template>
  <PageHeader titre="Demandes d'achat" sous-titre="Une demande hors matière première passe par la validation de votre N+1 avant d'arriver au Service Achat, qui la sert sur stock ou l'achète.">
    <RouterLink to="/appro/demandes/nouvelle" class="btn btn-primary"><Icon name="plus" /> Nouvelle demande</RouterLink>
  </PageHeader>

  <div class="filters">
    <div class="segment" role="tablist">
      <button v-for="[k, l] in ONGLETS" :key="k" type="button" :class="{ on: onglet === k }" @click="onglet = k">{{ l }}</button>
    </div>
    <select v-model="etat" class="form-select form-select-sm w-auto" aria-label="État">
      <option v-for="[k, l] in ETATS" :key="k" :value="k">{{ l }}</option>
    </select>
    <input v-model="q" type="search" class="form-control form-control-sm search" placeholder="Référence, justification…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="res === null" />
    <Vide v-else-if="!res.content.length" :titre="onglet === 'a-valider' ? 'Aucune demande n\'attend votre validation' : 'Aucune demande d\'achat'"
          texte="Modifiez les filtres ou créez une nouvelle demande." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead>
          <tr><th>Référence</th><th>Unité imputée</th><th>Lignes</th><th>Souhaitée le</th><th class="num">Montant indicatif</th><th>État</th><th>Valideur N+1</th></tr>
        </thead>
        <tbody>
          <tr v-for="d in res.content" :key="d.id" class="cliquable" @click="router.push(`/appro/demandes/${d.id}`)">
            <td>
              <RouterLink :to="`/appro/demandes/${d.id}`" class="cell-main text-decoration-none nowrap" @click.stop>{{ d.reference }}</RouterLink>
              <span class="cell-sub">{{ NATURES[d.nature] || d.nature }} · par {{ d.demandeur }}</span>
            </td>
            <td>{{ d.uniteImputation }}<span v-if="d.uniteEmettrice !== d.uniteImputation" class="cell-sub">émise par {{ d.uniteEmettrice }}</span></td>
            <td>{{ d.nbLignes }}</td>
            <td class="nowrap">{{ dateFr(d.dateSouhaitee) }}</td>
            <td class="num">{{ ariary(d.montantIndicatifTotal) }}</td>
            <td><Statut type="da" :valeur="d.etat" /></td>
            <td>
              <span v-if="d.peutValiderN1" class="status wait">À vous de valider</span>
              <span v-else class="small muted">{{ d.posteValideurN1 || '—' }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="panel-body" style="padding-top:0">
      <Pagination v-if="res" :page="res.page" :total-pages="res.totalPages" :total-elements="res.totalElements" @changer="(p) => { page = p; charger() }" />
    </div>
  </section>
</template>
