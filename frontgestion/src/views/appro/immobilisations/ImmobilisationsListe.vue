<script setup>
// Parc d'immobilisations (P2, bonus). Liste non paginée filtrée côté serveur ; bandeau de synthèse brut / VNC.
import { onMounted, reactive, ref, watch } from 'vue'
import { immobilisationsApi, STATUTS_IMMO } from '@/api/appro/immobilisations'
import { articlesApi } from '@/api/appro/referentiels'
import { demandesApi } from '@/api/appro/demandes'
import { ariary, dateFr } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'

const filtres = reactive({ statut: '', idUniteOrga: '', idArticle: '', q: '' })
const liste = ref(null)
const synthese = ref(null)
const unites = ref([])
const articles = ref([])
const erreur = ref('')

async function charger() {
  liste.value = null
  try {
    liste.value = await immobilisationsApi.lister(filtres)
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    liste.value = []
  }
}
let minuteur
watch(() => [filtres.statut, filtres.idUniteOrga, filtres.idArticle], charger)
watch(() => filtres.q, () => { clearTimeout(minuteur); minuteur = setTimeout(charger, 300) })
onMounted(() => {
  charger()
  immobilisationsApi.synthese().then((s) => { synthese.value = s }).catch((e) => { erreur.value = e.message })
  demandesApi.options().then((o) => { unites.value = o.unitesOrga || [] }).catch(() => {})
  articlesApi.lister({ typeArticle: 'IMMOBILISATION', taille: 200 }).then((r) => { articles.value = r.items || [] }).catch(() => {})
})
</script>

<template>
  <PageHeader titre="Parc immobilisé" sous-titre="Une fiche par unité réceptionnée. La durée de vie vient de l'article ; la valeur nette comptable (VNC) diminue chaque mois." />

  <div v-if="synthese" class="kpis">
    <div class="kpi"><div class="kpi-label">Valeur brute totale</div><div class="kpi-value">{{ ariary(synthese.valeurBruteTotale) }}</div></div>
    <div class="kpi"><div class="kpi-label">VNC totale</div><div class="kpi-value">{{ ariary(synthese.vncTotale) }}</div></div>
    <div v-for="l in synthese.parStatut" :key="l.cle" class="kpi">
      <div class="kpi-label">{{ STATUTS_IMMO[l.cle] || l.cle }}</div><div class="kpi-value">{{ l.nombre }}</div>
      <div class="kpi-note">VNC {{ ariary(l.valeurNetteComptable) }}</div>
    </div>
  </div>

  <div class="filters">
    <select v-model="filtres.statut" class="form-select form-select-sm w-auto" aria-label="Statut">
      <option value="">Tous les statuts</option>
      <option v-for="(l, k) in STATUTS_IMMO" :key="k" :value="k">{{ l }}</option>
    </select>
    <select v-model="filtres.idUniteOrga" class="form-select form-select-sm w-auto" aria-label="Unité">
      <option value="">Toutes les unités</option>
      <option v-for="u in unites" :key="u.id" :value="u.id">{{ u.libelle }}</option>
    </select>
    <select v-model="filtres.idArticle" class="form-select form-select-sm w-auto" aria-label="Article">
      <option value="">Tous les articles</option>
      <option v-for="a in articles" :key="a.id" :value="a.id">{{ a.libelle }}</option>
    </select>
    <input v-model="filtres.q" type="search" class="form-control form-control-sm search" placeholder="Référence, libellé, n° de série…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="liste === null" />
    <Vide v-else-if="!liste.length" titre="Aucune immobilisation" texte="Les fiches sont créées à la validation d'une réception d'article IMMOBILISATION." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Immobilisation</th><th>Statut</th><th>Mise en service</th><th class="num">Valeur brute</th><th class="num">Amort. cumulé</th><th class="num">VNC</th></tr></thead>
        <tbody>
          <tr v-for="i in liste" :key="i.id">
            <td>
              <RouterLink :to="`/appro/immobilisations/${i.id}`" class="cell-main">{{ i.reference }}</RouterLink>
              <span class="cell-sub">{{ i.libelle }}<template v-if="i.numeroSerie"> · S/N {{ i.numeroSerie }}</template></span>
            </td>
            <td><Statut type="immo" :valeur="i.statut" /></td>
            <td>{{ dateFr(i.dateMiseService) }}<span v-if="i.dureeMois" class="cell-sub">{{ i.dureeMois }} mois</span></td>
            <td class="num">{{ ariary(i.valeur) }}</td>
            <td class="num">{{ ariary(i.amortissementCumule) }}</td>
            <td class="num">{{ ariary(i.valeurNetteComptable) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
