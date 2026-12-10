<script setup>
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { receptionsApi } from '@/api/appro/receptions'
import { dateFr } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Pagination from '@/components/ui/Pagination.vue'

const router = useRouter()
const ETATS = [['', 'Tous les états'], ['BROUILLON', 'Brouillons'], ['CONTROLE_QUALITE', 'En contrôle qualité'], ['VALIDEE', 'Validées'], ['ANNULEE', 'Annulées']]

const etat = ref('')
const q = ref('')
const page = ref(0)
const res = ref(null)
const erreur = ref('')

async function charger() {
  res.value = null
  try {
    res.value = await receptionsApi.lister({ etat: etat.value, q: q.value, page: page.value, size: 20 })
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
  <PageHeader titre="Réceptions" sous-titre="Une réception se crée depuis un bon de commande envoyé (bouton « Réceptionner » de la fiche BC)." />

  <div class="filters">
    <select v-model="etat" class="form-select form-select-sm w-auto" aria-label="État"><option v-for="[k, l] in ETATS" :key="k" :value="k">{{ l }}</option></select>
    <input v-model="q" type="search" class="form-control form-control-sm search" placeholder="Référence, BL, BC, fournisseur…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="res === null" />
    <Vide v-else-if="!res.content.length" titre="Aucune réception" texte="Les réceptions saisies par le magasin apparaîtront ici." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Référence</th><th>Bon de commande</th><th>Fournisseur</th><th>BL</th><th>Reçu le</th><th>Magasinier</th><th>État</th></tr></thead>
        <tbody>
          <tr v-for="r in res.content" :key="r.id" class="cliquable" @click="router.push(`/appro/receptions/${r.id}`)">
            <td><RouterLink :to="`/appro/receptions/${r.id}`" class="cell-main text-decoration-none nowrap" @click.stop>{{ r.reference }}</RouterLink><span class="cell-sub">{{ r.depot }}</span></td>
            <td><RouterLink :to="`/appro/commandes/${r.idBc}`" class="nowrap" @click.stop>{{ r.referenceBc }}</RouterLink></td>
            <td>{{ r.fournisseur }}</td>
            <td>{{ r.numBl }}</td>
            <td class="nowrap">{{ dateFr(r.dateReception) }}</td>
            <td>{{ r.magasinier }}</td>
            <td><Statut type="reception" :valeur="r.etat" /></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="panel-body" style="padding-top:0">
      <Pagination v-if="res" :page="res.page" :total-pages="res.totalPages" :total-elements="res.totalElements" @changer="(p) => { page = p; charger() }" />
    </div>
  </section>
</template>
