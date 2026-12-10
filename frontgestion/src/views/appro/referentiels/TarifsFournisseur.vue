<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { articlesApi, fournisseursApi } from '@/api/appro/referentiels'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { ariary, dateFr } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const { peut } = useAuth()
const toast = useToast()
const route = useRoute()
const peutEcrire = peut('appro.fournisseurs.gerer')

const fournisseurs = ref([])
const articles = ref([])
const unites = ref([])
const idTiers = ref(null)
const idArticleFiltre = ref('')
const tarifs = ref(null)
const erreur = ref('')
const edition = ref(null)
const erreurEdition = ref('')

const fournisseur = computed(() => fournisseurs.value.find((t) => t.id === idTiers.value))
const dansLaPeriode = (t) => {
  const j = new Date().toISOString().slice(0, 10)
  return t.dateDebut <= j && (!t.dateFin || t.dateFin >= j)
}

async function chargerTarifs() {
  if (!idTiers.value) { tarifs.value = []; return }
  tarifs.value = null
  try {
    tarifs.value = await fournisseursApi.tarifs(idTiers.value, idArticleFiltre.value || undefined)
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    tarifs.value = []
  }
}

onMounted(async () => {
  try {
    let pageArticles
    ;[fournisseurs.value, pageArticles, unites.value] = await Promise.all([
      fournisseursApi.lister({ statut: 'ACTIF' }), articlesApi.lister({ actif: true, taille: 100 }), articlesApi.unites(true),
    ])
    articles.value = pageArticles.items // l'API articles est paginée (100 au plus par page)
    fournisseurs.value = fournisseurs.value.filter((t) => t.type !== 'CLIENT')
    const demande = Number(route.query.fournisseur)
    idTiers.value = fournisseurs.value.find((t) => t.id === demande)?.id ?? fournisseurs.value[0]?.id ?? null
  } catch (e) {
    erreur.value = e.message
  }
  if (!idTiers.value) tarifs.value = []
})
watch([idTiers, idArticleFiltre], chargerTarifs)

function ouvrir(t = null) {
  erreurEdition.value = ''
  edition.value = t
    ? { id: t.id, idArticle: t.idArticle, idUnite: t.idUnite, prixHt: t.prixHt, delaiLivraisonJours: t.delaiLivraisonJours, dateDebut: t.dateDebut, dateFin: t.dateFin || '' }
    : { idArticle: null, idUnite: null, prixHt: null, delaiLivraisonJours: 7, dateDebut: new Date().toISOString().slice(0, 10), dateFin: '' }
}

// L'unité proposée suit l'unité de base de l'article choisi.
watch(() => edition.value?.idArticle, (id) => {
  if (!edition.value || edition.value.id || !id) return
  const a = articles.value.find((x) => x.id === id)
  if (a?.idUniteBase) edition.value.idUnite = a.idUniteBase
})

async function enregistrer() {
  const { id, ...corps } = edition.value
  corps.dateFin = corps.dateFin || null
  try {
    if (id) await fournisseursApi.modifierTarif(idTiers.value, id, corps)
    else await fournisseursApi.creerTarif(idTiers.value, corps)
    toast.ok(id ? 'Tarif modifié' : 'Tarif ajouté')
    edition.value = null
    chargerTarifs()
  } catch (e) { erreurEdition.value = e.message }
}

async function supprimer(t) {
  if (!window.confirm(`Supprimer le tarif de ${t.articleLibelle} ?`)) return
  try {
    await fournisseursApi.supprimerTarif(idTiers.value, t.id)
    toast.ok('Tarif supprimé')
    chargerTarifs()
  } catch (e) { toast.erreur(e) }
}
</script>

<template>
  <PageHeader titre="Tarifs fournisseur" sous-titre="Prix d'achat HT et délai de livraison convenus par article, avec leur période de validité. Ils préremplissent les offres des consultations.">
    <button v-if="peutEcrire" type="button" class="btn btn-primary" :disabled="!idTiers" @click="ouvrir()"><Icon name="plus" /> Tarif</button>
  </PageHeader>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <div class="filters">
    <label class="small muted" for="tf-frs">Fournisseur</label>
    <select id="tf-frs" v-model="idTiers" class="form-select form-select-sm w-auto">
      <option v-for="t in fournisseurs" :key="t.id" :value="t.id">{{ t.code }} — {{ t.raisonSociale }}</option>
    </select>
    <label class="small muted" for="tf-art">Article</label>
    <select id="tf-art" v-model="idArticleFiltre" class="form-select form-select-sm w-auto">
      <option value="">Tous les articles</option>
      <option v-for="a in articles" :key="a.id" :value="a.id">{{ a.sku }} — {{ a.libelle }}</option>
    </select>
  </div>

  <section class="panel">
    <Chargement v-if="tarifs === null" />
    <Vide v-else-if="!tarifs.length" titre="Aucun tarif" :texte="fournisseur ? `Aucun tarif enregistré pour ${fournisseur.raisonSociale}.` : 'Aucun fournisseur actif.'" />
    <div v-else class="table-responsive">
      <table class="table table-sm">
        <thead><tr><th>Article</th><th>Unité</th><th class="num">Prix HT</th><th class="num">Délai</th><th>Validité</th><th>Statut</th><th v-if="peutEcrire"></th></tr></thead>
        <tbody>
          <tr v-for="t in tarifs" :key="t.id">
            <td><span class="cell-main">{{ t.articleLibelle }}</span><span class="cell-sub">{{ t.articleSku }}</span></td>
            <td>{{ t.uniteLibelle || t.uniteCode }}</td>
            <td class="num">{{ ariary(t.prixHt) }}</td>
            <td class="num">{{ t.delaiLivraisonJours ?? '—' }} j</td>
            <td class="nowrap small">{{ dateFr(t.dateDebut) }} → {{ t.dateFin ? dateFr(t.dateFin) : 'En cours' }}</td>
            <td><span class="status" :class="dansLaPeriode(t) ? 'ok' : ''">{{ dansLaPeriode(t) ? 'Applicable' : 'Hors période' }}</span></td>
            <td v-if="peutEcrire" class="right nowrap">
              <button type="button" class="btn btn-sm btn-light me-1" @click="ouvrir(t)">Modifier</button>
              <button type="button" class="btn btn-sm btn-light" @click="supprimer(t)">Supprimer</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <Modal v-if="edition" :titre="edition.id ? 'Modifier le tarif' : 'Nouveau tarif'" @fermer="edition = null">
    <div v-if="erreurEdition" class="alert alert-danger">{{ erreurEdition }}</div>
    <div class="form-grid">
      <div class="full">
        <label class="form-label" for="tf-a">Article</label>
        <select id="tf-a" v-model="edition.idArticle" class="form-select" :disabled="!!edition.id">
          <option :value="null" disabled>Choisir…</option>
          <option v-for="a in articles" :key="a.id" :value="a.id">{{ a.sku }} — {{ a.libelle }}</option>
        </select>
      </div>
      <div>
        <label class="form-label" for="tf-u">Unité</label>
        <select id="tf-u" v-model="edition.idUnite" class="form-select">
          <option :value="null" disabled>Choisir…</option>
          <option v-for="u in unites" :key="u.id" :value="u.id">{{ u.libelle }}</option>
        </select>
      </div>
      <div><label class="form-label" for="tf-p">Prix unitaire HT (Ar)</label><input id="tf-p" v-model.number="edition.prixHt" type="number" min="0" step="0.01" class="form-control"></div>
      <div><label class="form-label" for="tf-d">Délai de livraison (jours)</label><input id="tf-d" v-model.number="edition.delaiLivraisonJours" type="number" min="0" class="form-control"></div>
      <div><label class="form-label" for="tf-dd">Valable du</label><input id="tf-dd" v-model="edition.dateDebut" type="date" class="form-control"></div>
      <div><label class="form-label" for="tf-df">Jusqu'au (facultatif)</label><input id="tf-df" v-model="edition.dateFin" type="date" class="form-control"></div>
    </div>
    <template #pied>
      <button type="button" class="btn btn-light" @click="edition = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="!edition.idArticle || !edition.idUnite || !(edition.prixHt >= 0)" @click="enregistrer">Enregistrer</button>
    </template>
  </Modal>
</template>
