<script setup>
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { commandesApi } from '@/api/appro/commandes'
import { dateFr, ariary } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Pagination from '@/components/ui/Pagination.vue'

const router = useRouter()
const ETATS = [['', 'Tous les états'], ['BROUILLON', 'Brouillons'], ['VALIDE', 'Validés'], ['ENVOYE', 'Envoyés'], ['PARTIELLEMENT_RECU', 'Partiellement reçus'],
  ['RECU', 'Reçus'], ['CLOTURE', 'Clôturés'], ['ANNULE', 'Annulés']]

const etat = ref('')
const q = ref('')
const page = ref(0)
const res = ref(null)
const erreur = ref('')

async function charger() {
  res.value = null
  try {
    res.value = await commandesApi.lister({ etat: etat.value, q: q.value, page: page.value, size: 20 })
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    res.value = { content: [], page: 0, totalPages: 0, totalElements: 0 }
  }
}
let minuteur
watch(etat, () => { page.value = 0; charger() })
watch(q, () => { clearTimeout(minuteur); minuteur = setTimeout(() => { page.value = 0; charger() }, 300) })
onMounted(charger)
</script>

<template>
  <PageHeader titre="Bons de commande" sous-titre="Les bons de commande sont générés à partir des consultations arbitrées, puis suivis jusqu'à la réception complète." />

  <div class="filters">
    <select v-model="etat" class="form-select form-select-sm w-auto" aria-label="État"><option v-for="[k, l] in ETATS" :key="k" :value="k">{{ l }}</option></select>
    <input v-model="q" type="search" class="form-control form-control-sm search" placeholder="Référence, fournisseur…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="res === null" />
    <Vide v-else-if="!res.content.length" titre="Aucun bon de commande" texte="Les bons de commande apparaîtront ici après l'arbitrage des consultations." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Référence</th><th>Fournisseur</th><th>Livraison</th><th>Commandé le</th><th class="num">Total TTC</th><th>État</th></tr></thead>
        <tbody>
          <tr v-for="bc in res.content" :key="bc.id" class="cliquable" @click="router.push(`/appro/commandes/${bc.id}`)">
            <td>
              <RouterLink :to="`/appro/commandes/${bc.id}`" class="cell-main text-decoration-none nowrap" @click.stop>{{ bc.reference }}</RouterLink>
              <span class="cell-sub">{{ bc.uniteImputation }} · {{ bc.exercice }}<template v-if="bc.versionContrat > 1"> · v{{ bc.versionContrat }}</template></span>
            </td>
            <td>{{ bc.fournisseur }}</td>
            <td>{{ bc.depot }}<span class="cell-sub">prévue le {{ dateFr(bc.dateLivraisonPrevue) }}</span></td>
            <td class="nowrap">{{ dateFr(bc.dateCommande) }}</td>
            <td class="num">{{ ariary(bc.montantTtc) }}</td>
            <td><Statut type="bc" :valeur="bc.etat" /></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="panel-body" style="padding-top:0">
      <Pagination v-if="res" :page="res.page" :total-pages="res.totalPages" :total-elements="res.totalElements" @changer="(p) => { page = p; charger() }" />
    </div>
  </section>
</template>
