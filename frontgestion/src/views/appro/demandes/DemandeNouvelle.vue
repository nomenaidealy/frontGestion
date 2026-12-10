<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { demandesApi } from '@/api/appro/demandes'
import { qte } from '@/api/appro/stocks'
import { useToast } from '@/composables/useToast'
import { aujourdhui, ariary, CATEGORIES_ARTICLE, TYPES_ARTICLE } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Icon from '@/components/ui/Icon.vue'

// Création d'un brouillon de DA, ou modification si ?id=… (brouillon uniquement).
const route = useRoute()
const router = useRouter()
const toast = useToast()

const idEdition = route.query.id ? Number(route.query.id) : null
const options = ref(null)
// Articles regroupés par type ; une demande Matière première n'achète pas de service
const groupesArticles = computed(() => ['PRODUIT', 'SERVICE', 'IMMOBILISATION']
  .filter((t) => !(t === 'SERVICE' && form.nature === 'MATIERE_PREMIERE'))
  .map((t) => ({ type: t, libelle: TYPES_ARTICLE[t] + 's', articles: (options.value?.articles || []).filter((a) => (a.typeArticle || 'PRODUIT') === t) }))
  .filter((g) => g.articles.length))
const circuit = ref(null)
const erreurs = ref([])
const envoi = ref(false)
const stock = reactive({}) // clé idArticle -> StockDisponibleDto du dépôt cible

const form = reactive({
  nature: 'HORS_MATIERE_PREMIERE',
  idUniteImputation: null,
  idDepotCible: null,
  dateSouhaitee: '',
  justification: '',
  lignes: [nouvelleLigne()],
})

function nouvelleLigne() {
  return { idArticle: null, idUnite: null, qteDemandee: null, prixIndicatif: null, commentaire: '' }
}

const article = (id) => options.value?.articles.find((x) => x.id === id)
const facteur = (l) => article(l.idArticle)?.unites.find((u) => u.idUnite === l.idUnite)?.facteur ?? 1
const total = computed(() => form.lignes.reduce((s, l) => s + (Number(l.qteDemandee) || 0) * (Number(l.prixIndicatif) || 0), 0))
const peutChoisirImputation = computed(() => options.value?.peutChoisirImputation === true)

function choisirArticle(l) {
  const art = article(l.idArticle)
  l.idUnite = art ? art.idUniteBase : null
  chargerStock(l.idArticle)
}

async function chargerStock(idArticle) {
  if (!idArticle || !form.idDepotCible) return
  try {
    stock[idArticle] = await demandesApi.stockDisponible(idArticle, form.idDepotCible)
  } catch { stock[idArticle] = null }
}

async function chargerCircuit() {
  try { circuit.value = await demandesApi.apercuCircuit(form.nature) } catch (e) { circuit.value = { message: e.message } }
}

watch(() => form.nature, chargerCircuit)
watch(() => form.idDepotCible, () => {
  Object.keys(stock).forEach((k) => delete stock[k])
  form.lignes.forEach((l) => chargerStock(l.idArticle))
})

onMounted(async () => {
  try {
    options.value = await demandesApi.options()
    form.idUniteImputation = options.value.idUniteDefaut
    if (idEdition) {
      const da = await demandesApi.lire(idEdition)
      Object.assign(form, {
        nature: da.nature, idUniteImputation: da.idUniteImputation, idDepotCible: da.idDepotCible,
        dateSouhaitee: da.dateSouhaitee, justification: da.justification,
        lignes: da.lignes.filter((l) => l.etat !== 'ANNULEE').map((l) => ({
          idArticle: l.idArticle, idUnite: l.idUnite, qteDemandee: l.qteDemandee, prixIndicatif: l.prixIndicatif, commentaire: l.commentaire || '',
        })),
      })
    }
    if (!options.value.peutChoisirImputation) form.idUniteImputation = null
    chargerCircuit()
  } catch (e) {
    erreurs.value = [e.message]
    options.value = { articles: [], unitesOrga: [], depots: [] }
  }
})

function verifier() {
  const e = []
  if (!form.dateSouhaitee) e.push('Indiquez la date souhaitée.')
  if (!form.justification.trim()) e.push('La justification est obligatoire.')
  if (form.nature === 'MATIERE_PREMIERE' && !form.idUniteImputation) e.push("L'unité consommatrice est obligatoire pour une demande matière première.")
  if (!form.lignes.length) e.push('Ajoutez au moins une ligne.')
  form.lignes.forEach((l, i) => {
    if (!l.idArticle) e.push(`Ligne ${i + 1} : choisissez un article.`)
    if (!(Number(l.qteDemandee) > 0)) e.push(`Ligne ${i + 1} : la quantité doit être strictement positive.`)
    if (l.prixIndicatif !== null && l.prixIndicatif !== '' && Number(l.prixIndicatif) < 0) e.push(`Ligne ${i + 1} : le prix indicatif ne peut pas être négatif.`)
  })
  erreurs.value = e
  return !e.length
}

async function enregistrer(soumettre) {
  if (!verifier()) return
  envoi.value = true
  const corps = {
    ...form,
    idUniteImputation: peutChoisirImputation.value ? form.idUniteImputation : null,
    lignes: form.lignes.map((l) => ({ ...l, prixIndicatif: l.prixIndicatif === '' ? null : l.prixIndicatif, commentaire: l.commentaire || null })),
  }
  try {
    let da = idEdition ? await demandesApi.modifier(idEdition, corps) : await demandesApi.creer(corps)
    if (soumettre) {
      da = await demandesApi.soumettre(da.id)
      toast.ok(`Demande ${da.reference} soumise`)
    } else {
      toast.ok(`Brouillon ${da.reference} enregistré`)
    }
    router.push(`/appro/demandes/${da.id}`)
  } catch (e) {
    erreurs.value = [e.message]
  } finally {
    envoi.value = false
  }
}
</script>

<template>
  <PageHeader :titre="idEdition ? 'Modifier la demande d\'achat' : 'Nouvelle demande d\'achat'" retour="/appro/demandes" retour-libelle="Demandes d'achat"
              sous-titre="Les quantités sont converties dans l'unité de base de l'article. Le Service Achat sert d'abord sur stock, puis achète le reste." />

  <Chargement v-if="!options" />
  <template v-else>
    <div v-if="erreurs.length" class="alert alert-danger" role="alert">
      <b>La demande ne peut pas être enregistrée :</b>
      <ul class="mb-0 mt-1" style="padding-left:18px"><li v-for="e in erreurs" :key="e">{{ e }}</li></ul>
    </div>

    <form class="stack" novalidate @submit.prevent="enregistrer(true)">
      <section class="panel">
        <div class="panel-body">
          <div class="form-section">
            <h3>Nature</h3>
            <div class="choice">
              <label><input v-model="form.nature" type="radio" value="HORS_MATIERE_PREMIERE"><span><b>Hors matière première</b><span>Fournitures, équipements, services… Validation par votre N+1.</span></span></label>
              <label v-if="options.peutCreerMatierePremiere"><input v-model="form.nature" type="radio" value="MATIERE_PREMIERE"><span><b>Matière première</b><span>Transmise directement au Service Achat.</span></span></label>
            </div>
            <div v-if="circuit" class="alert alert-info mt-2 mb-0"><Icon name="route" style="width:16px;height:16px;vertical-align:-3px" /> {{ circuit.message }}</div>
          </div>

          <div class="form-section">
            <h3>Demande</h3>
            <div class="form-grid">
              

              <div>
                <label class="form-label" for="imp">Unité d'imputation {{ form.nature === 'MATIERE_PREMIERE' ? '(consommatrice)' : '' }}</label>
                <select id="imp" v-model="form.idUniteImputation" class="form-select" :disabled="!peutChoisirImputation">
                  <option :value="null">Mon unité</option>
                  <option v-for="u in options.unitesOrga" :key="u.id" :value="u.id">{{ u.libelle }}<template v-if="u.uniteMere"> — {{ u.uniteMere }}</template></option>
                </select>
                <div v-if="!peutChoisirImputation" class="form-text">Votre demande est imputée sur le budget de votre unité.</div>
              </div>
              <div>
                <label class="form-label" for="dep">Dépôt de livraison</label>
                <select id="dep" v-model="form.idDepotCible" class="form-select">
                  <option :value="null">Non précisé</option>
                  <option v-for="d in options.depots" :key="d.id" :value="d.id">{{ d.libelle }} ({{ d.code }})</option>
                </select>
                <div class="form-text">Permet d'afficher le stock disponible de chaque article.</div>
              </div>
              <div>
                <label class="form-label" for="date">Date souhaitée</label>
                <input id="date" v-model="form.dateSouhaitee" type="date" :min="aujourdhui()" class="form-control">
              </div>
              <div class="full">
                <label class="form-label" for="just">Justification</label>
                <textarea id="just" v-model="form.justification" rows="2" class="form-control" placeholder="Pourquoi ce besoin ?"></textarea>
              </div>
            </div>
          </div>

          <div class="form-section">
            <h3>Articles demandés</h3>
            <div v-for="(l, i) in form.lignes" :key="i" class="repeat">
              <div class="repeat-head">
                <b>Ligne {{ i + 1 }}</b>
                <button v-if="form.lignes.length > 1" type="button" class="btn btn-sm btn-light" @click="form.lignes.splice(i, 1)"><Icon name="trash" /> Retirer</button>
              </div>
              <div class="form-grid">
                <div class="full">
                  <label class="form-label" :for="`art${i}`">Article</label>
                  <select :id="`art${i}`" v-model="l.idArticle" class="form-select" @change="choisirArticle(l)">
                    <option :value="null" disabled>Choisir…</option>
                    <optgroup v-for="g in groupesArticles" :key="g.type" :label="g.libelle">
                      <option v-for="a in g.articles" :key="a.id" :value="a.id">{{ a.sku }} — {{ a.libelle }}<template v-if="g.type === 'PRODUIT'"> ({{ CATEGORIES_ARTICLE[a.categorie] || a.categorie }})</template></option>
                    </optgroup>
                  </select>
                  <div v-if="l.idArticle && stock[l.idArticle]" class="form-text">
                    Stock net disponible au dépôt : <b>{{ qte(stock[l.idArticle].netDisponible) }} {{ article(l.idArticle)?.uniteBaseCode }}</b>
                    (physique {{ qte(stock[l.idArticle].physiqueDisponible) }}, réservé {{ qte(stock[l.idArticle].reserve) }})
                  </div>
                </div>
                <div>
                  <label class="form-label" :for="`q${i}`">Quantité</label>
                  <div class="input-group">
                    <input :id="`q${i}`" v-model.number="l.qteDemandee" type="number" min="0" step="any" class="form-control">
                    <select v-model="l.idUnite" class="form-select" style="max-width:45%" :disabled="!l.idArticle" aria-label="Unité">
                      <option v-for="u in article(l.idArticle)?.unites || []" :key="u.idUnite" :value="u.idUnite">{{ u.libelle }}</option>
                    </select>
                  </div>
                  <div v-if="l.idArticle && Number(facteur(l)) !== 1 && l.qteDemandee" class="form-text">
                    = {{ qte(l.qteDemandee * facteur(l)) }} {{ article(l.idArticle)?.uniteBaseCode }}
                  </div>
                </div>
                <div>
                  <label class="form-label" :for="`p${i}`">Prix unitaire indicatif (Ar, facultatif)</label>
                  <input :id="`p${i}`" v-model.number="l.prixIndicatif" type="number" min="0" step="any" class="form-control">
                </div>
                <div class="full">
                  <label class="form-label" :for="`c${i}`">Commentaire</label>
                  <input :id="`c${i}`" v-model="l.commentaire" type="text" class="form-control" maxlength="500">
                </div>
              </div>
            </div>
            <button type="button" class="btn btn-light mt-2" @click="form.lignes.push(nouvelleLigne())"><Icon name="plus" /> Ajouter une ligne</button>
            <p class="small muted mt-2 mb-0">Montant indicatif total : <b>{{ ariary(total) }}</b></p>
          </div>
        </div>
        <div class="panel-foot">
          <button type="button" class="btn btn-light" :disabled="envoi" @click="enregistrer(false)">Enregistrer le brouillon</button>
          <button type="submit" class="btn btn-primary" :disabled="envoi"><Icon name="send" /> Soumettre</button>
        </div>
      </section>
    </form>
  </template>
</template>
