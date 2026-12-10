<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { servicesAchetesApi } from '@/api/appro/servicesAchetes'
import { articlesApi } from '@/api/appro/referentiels'
import { qte } from '@/api/appro/stocks'
import { useAuth } from '@/composables/useAuth'
import { dateFr, ariary, etat } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Pagination from '@/components/ui/Pagination.vue'

const { peut } = useAuth()
const peutVoirBc = peut('appro.commandes.consulter')
const peutVoirDa = peut('appro.demandes.consulter')

const annee = new Date().getFullYear()
const EXERCICES = [annee + 1, annee, annee - 1, annee - 2]

const filtres = reactive({ exercice: '', idArticle: '', q: '' })
const historique = ref(null)
const page = ref(0)
const erreur = ref('')
const services = ref([])

async function charger() {
  historique.value = null
  try {
    historique.value = await servicesAchetesApi.historique({ ...filtres, page: page.value, size: 20 })
    erreur.value = ''
  } catch (e) { erreur.value = e.message; historique.value = { content: [], page: 0, totalPages: 0, totalElements: 0 } }
}
function allerPage(p) { page.value = p; charger() }

let minuteur
watch(() => [filtres.exercice, filtres.idArticle], () => { page.value = 0; charger() })
watch(() => filtres.q, () => { clearTimeout(minuteur); minuteur = setTimeout(() => { page.value = 0; charger() }, 300) })
onMounted(async () => {
  try { services.value = (await articlesApi.lister({ typeArticle: 'SERVICE', taille: 200 })).items } catch { services.value = [] }
  charger()
})
</script>

<template>
  <PageHeader titre="Services achetés" sous-titre="Les services ne se stockent pas : voici l'historique de leurs achats." />

  <div class="filters">
    <select v-model="filtres.exercice" class="form-select form-select-sm w-auto" aria-label="Exercice">
      <option value="">Tous les exercices</option>
      <option v-for="e in EXERCICES" :key="e" :value="e">{{ e }}</option>
    </select>
    <select v-model="filtres.idArticle" class="form-select form-select-sm w-auto" aria-label="Service">
      <option value="">Tous les services</option>
      <option v-for="s in services" :key="s.id" :value="s.id">{{ s.sku }} — {{ s.libelle }}</option>
    </select>
    <input v-model="filtres.q" type="search" class="form-control form-control-sm search" placeholder="Service, BC ou fournisseur…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>

  <section class="panel">
    <Chargement v-if="historique === null" />
    <Vide v-else-if="!historique.content.length" titre="Aucun achat" texte="Chaque ligne de bon de commande portant sur un service apparaît ici." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Bon de commande</th><th>Service</th><th>Fournisseur</th><th class="num">Commandé</th><th class="num">Réalisé</th><th class="num">Facturé</th><th class="num">Prix unitaire HT</th><th class="num">Montant HT</th><th>Imputation</th></tr></thead>
        <tbody>
          <tr v-for="h in historique.content" :key="`${h.idBc}-${h.idArticle}-${h.qteCommandee}-${h.prixUnitaireHt}`">
            <td>
              <RouterLink v-if="peutVoirBc" :to="{ name: 'appro-commande-fiche', params: { id: h.idBc } }" class="cell-main">{{ h.referenceBc }}</RouterLink>
              <span v-else class="cell-main">{{ h.referenceBc }}</span>
              <span class="cell-sub">{{ dateFr(h.dateCommande) }} · <span class="status" :class="etat('bc', h.etatBc).ton">{{ etat('bc', h.etatBc).libelle }}</span></span>
            </td>
            <td>{{ h.service }}<span class="cell-sub">{{ h.sku }}</span></td>
            <td>{{ h.fournisseur }}</td>
            <td class="num">{{ qte(h.qteCommandee) }} <span class="muted small">{{ h.unite }}</span></td>
            <td class="num">{{ qte(h.qteRealisee) }}</td>
            <td class="num">{{ qte(h.qteFacturee) }}</td>
            <td class="num">{{ ariary(h.prixUnitaireHt) }}</td>
            <td class="num">{{ ariary(h.montantHt) }}</td>
            <td class="small">{{ h.uniteImputation }}
              <span v-if="h.referenceDa" class="cell-sub">
                <RouterLink v-if="peutVoirDa" :to="{ name: 'appro-demande-fiche', params: { id: h.idDa } }">{{ h.referenceDa }}</RouterLink>
                <template v-else>{{ h.referenceDa }}</template>
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination v-if="historique" :page="historique.page" :total-pages="historique.totalPages" :total-elements="historique.totalElements" @changer="allerPage" />
  </section>
</template>
