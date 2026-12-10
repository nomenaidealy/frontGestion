<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { articlesApi } from '@/api/appro/referentiels'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { CATEGORIES_PRODUIT } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Pagination from '@/components/ui/Pagination.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

// Une page par type d'article : PRODUIT (avec les unités et familles), SERVICE, IMMOBILISATION
const props = defineProps({ type: { type: String, default: 'PRODUIT' } })
const PAGES = {
  PRODUIT: {
    titre: 'Produits & unités', nouveau: 'Nouveau produit', element: 'Produit', vide: 'Aucun produit',
    sousTitre: "Biens achetés (matières premières, fournitures, équipements, marchandises), avec leur unité de base et les conversions d'unités d'achat.",
  },
  SERVICE: {
    titre: 'Services', nouveau: 'Nouveau service', element: 'Service', vide: 'Aucun service',
    sousTitre: 'Prestations achetées (maintenance, transport, conseil…). Un service ne se stocke pas.',
  },
  IMMOBILISATION: {
    titre: 'Immobilisations', nouveau: 'Nouvelle immobilisation', element: 'Immobilisation', vide: 'Aucune immobilisation',
    sousTitre: 'Biens immobilisés achetés : chaque unité reçue crée une fiche d\'immobilisation.',
  },
}
const page_ = computed(() => PAGES[props.type] || PAGES.PRODUIT)
const estProduit = computed(() => props.type === 'PRODUIT')
const estService = computed(() => props.type === 'SERVICE')
const estImmo = computed(() => props.type === 'IMMOBILISATION')
// FIFO / CUMP ne concernent que les produits : un service ne se stocke pas, une immobilisation s'évalue à son coût d'acquisition
const avecValorisation = computed(() => props.type === 'PRODUIT')

const { peut } = useAuth()
const toast = useToast()
const peutEcrire = peut('appro.articles.gerer')

const filtres = reactive({ q: '', categorie: '', idFamille: '', actif: '' })
const page = ref(0)
const res = ref(null)
const familles = ref([])
const unites = ref([])
const erreur = ref('')

// Édition d'un article
const edition = ref(null) // null | { id?, ...ArticleRequest }
const conversions = ref([])
const nouvelleConv = reactive({ idUnite: null, facteur: null })
const erreurEdition = ref('')
// Ajout rapide de famille / unité
const ajout = ref(null) // { type: 'famille'|'unite', code, libelle }

async function charger() {
  res.value = null
  try {
    res.value = await articlesApi.lister({ ...filtres, typeArticle: props.type, page: page.value, taille: 20 })
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    res.value = { items: [], page: 0, totalPages: 0, totalElements: 0 }
  }
}
async function chargerReferentiels() {
  ;[familles.value, unites.value] = await Promise.all([articlesApi.familles(), articlesApi.unites()])
}
let minuteur
watch(() => [filtres.categorie, filtres.idFamille, filtres.actif], () => { page.value = 0; charger() })
watch(() => filtres.q, () => { clearTimeout(minuteur); minuteur = setTimeout(() => { page.value = 0; charger() }, 300) })
onMounted(() => { charger(); chargerReferentiels().catch((e) => { erreur.value = e.message }) })
// Même composant pour les trois routes : on repart de zéro en changeant de type
watch(() => props.type, () => { filtres.categorie = ''; edition.value = null; page.value = 0; charger() })

function ouvrir(art = null) {
  erreurEdition.value = ''
  conversions.value = []
  Object.assign(nouvelleConv, { idUnite: null, facteur: null })
  edition.value = art
    ? { id: art.id, sku: art.sku, libelle: art.libelle, description: art.description, idFamille: art.idFamille, categorie: art.categorie,
        idUniteBase: art.idUniteBase, tauxTva: art.tauxTva, valorisation: art.valorisation, tracabilite: art.tracabilite,
        estStockable: art.estStockable, actif: art.actif, utilise: art.utilise, dureeVieMois: art.dureeVieMois ?? null }
    : { sku: '', libelle: '', description: '', idFamille: null, categorie: estProduit.value ? 'FOURNITURE' : props.type,
        idUniteBase: null, tauxTva: 20, valorisation: 'CUMP', tracabilite: 'AUCUN', estStockable: !estService.value, actif: true, dureeVieMois: null }
  if (art) articlesApi.conversions(art.id).then((c) => { conversions.value = c }).catch(() => {})
}


async function enregistrer() {
  erreurEdition.value = ''
  const { id, utilise, ...corps } = edition.value
  corps.typeArticle = props.type
  if (!estProduit.value) corps.categorie = props.type
  corps.dureeVieMois = estImmo.value && corps.dureeVieMois ? Number(corps.dureeVieMois) : null
  try {
    const dto = id ? await articlesApi.modifier(id, corps) : await articlesApi.creer(corps)
    toast.ok(`${page_.value.element} ${dto.sku} ${id ? 'modifié' : 'créé'}`)
    if (!id) { ouvrir(dto); } else { edition.value = null }
    charger()
  } catch (e) {
    erreurEdition.value = e.message
  }
}

async function ajouterConversion() {
  try {
    await articlesApi.enregistrerConversion(edition.value.id, { ...nouvelleConv })
    conversions.value = await articlesApi.conversions(edition.value.id)
    Object.assign(nouvelleConv, { idUnite: null, facteur: null })
  } catch (e) { erreurEdition.value = e.message }
}
async function supprimerConversion(c) {
  try {
    await articlesApi.supprimerConversion(edition.value.id, c.id)
    conversions.value = conversions.value.filter((x) => x.id !== c.id)
  } catch (e) { erreurEdition.value = e.message }
}

async function creerReferentiel() {
  try {
    const corps = {
      code: ajout.value.code,
      libelle: ajout.value.libelle,
      actif: true,
      ...(ajout.value.type === 'famille' ? { arbitrageDgObligatoire: Boolean(ajout.value.arbitrageDgObligatoire) } : {}),
    }
    if (ajout.value.type === 'famille') await articlesApi.creerFamille(corps)
    else await articlesApi.creerUnite(corps)
    toast.ok(ajout.value.type === 'famille' ? 'Famille créée' : 'Unité créée')
    ajout.value = null
    await chargerReferentiels()
  } catch (e) { toast.erreur(e) }
}
</script>

<template>
  <PageHeader :titre="page_.titre" :sous-titre="page_.sousTitre">
    <template v-if="peutEcrire">
      <button type="button" class="btn btn-light" @click="ajout = { type: 'famille', code: '', libelle: '', arbitrageDgObligatoire: false }">Nouvelle famille</button>
      <button type="button" class="btn btn-light" @click="ajout = { type: 'unite', code: '', libelle: '' }">Nouvelle unité</button>
      <button type="button" class="btn btn-primary" @click="ouvrir()"><Icon name="plus" /> {{ page_.nouveau }}</button>
    </template>
  </PageHeader>

  <div class="filters">
    <input v-model="filtres.q" type="search" class="form-control form-control-sm search" placeholder="SKU ou libellé…" aria-label="Rechercher">
    <select v-if="estProduit" v-model="filtres.categorie" class="form-select form-select-sm w-auto" aria-label="Catégorie">
      <option value="">Toutes catégories</option>
      <option v-for="(l, k) in CATEGORIES_PRODUIT" :key="k" :value="k">{{ l }}</option>
    </select>
    <select v-model="filtres.idFamille" class="form-select form-select-sm w-auto" aria-label="Famille">
      <option value="">Toutes familles</option>
      <option v-for="f in familles" :key="f.id" :value="f.id">{{ f.libelle }}</option>
    </select>
    <select v-model="filtres.actif" class="form-select form-select-sm w-auto" aria-label="Statut">
      <option value="">Actifs et inactifs</option><option value="true">Actifs</option><option value="false">Inactifs</option>
    </select>
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="res === null" />
    <Vide v-else-if="!res.items.length" :titre="page_.vide" texte="Modifiez les filtres ou créez-en un." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>{{ page_.element }}</th><th>Famille</th><th v-if="estProduit">Catégorie</th><th>Unité de base</th><th class="num">TVA</th><th v-if="avecValorisation">Valorisation</th><th>Statut</th></tr></thead>
        <tbody>
          <tr v-for="art in res.items" :key="art.id" :class="{ cliquable: peutEcrire }" @click="peutEcrire && ouvrir(art)">
            <td><span class="cell-main">{{ art.libelle }}</span><span class="cell-sub">{{ art.sku }}</span></td>
            <td>{{ art.familleLibelle }}</td>
            <td v-if="estProduit">{{ CATEGORIES_PRODUIT[art.categorie] || art.categorie }}<span v-if="!art.estStockable" class="cell-sub">non stocké</span></td>
            <td>{{ art.uniteBaseLibelle }}</td>
            <td class="num">{{ art.tauxTva }} %</td>
            <td v-if="avecValorisation">{{ art.valorisation }}<span v-if="art.tracabilite !== 'AUCUN'" class="cell-sub">suivi {{ art.tracabilite.toLowerCase() }}</span></td>
            <td><span class="status" :class="art.actif ? 'ok' : 'ko'">{{ art.actif ? 'Actif' : 'Inactif' }}</span></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="panel-body" style="padding-top:0">
      <Pagination v-if="res" :page="res.page" :total-pages="res.totalPages" :total-elements="res.totalElements" @changer="(p) => { page = p; charger() }" />
    </div>
  </section>

  <Modal v-if="edition" :titre="edition.id ? `${page_.element} ${edition.sku}` : page_.nouveau" large @fermer="edition = null">
    <div v-if="erreurEdition" class="alert alert-danger">{{ erreurEdition }}</div>
    <div class="form-grid">
      <div><label class="form-label" for="sku">SKU</label><input id="sku" v-model="edition.sku" class="form-control" maxlength="50"></div>
      <div><label class="form-label" for="lib">Libellé</label><input id="lib" v-model="edition.libelle" class="form-control"></div>
      <div>
        <label class="form-label" for="fam">Famille</label>
        <select id="fam" v-model="edition.idFamille" class="form-select">
          <option :value="null" disabled>Choisir…</option>
          <option v-for="f in familles.filter((x) => x.actif || x.id === edition.idFamille)" :key="f.id" :value="f.id">{{ f.libelle }}</option>
        </select>
      </div>
      <div v-if="estProduit">
        <label class="form-label" for="cat">Catégorie</label>
        <select id="cat" v-model="edition.categorie" class="form-select" :disabled="edition.utilise">
          <option v-for="(l, k) in CATEGORIES_PRODUIT" :key="k" :value="k">{{ l }}</option>
        </select>
      </div>
      <div>
        <label class="form-label" for="ub">Unité de base</label>
        <select id="ub" v-model="edition.idUniteBase" class="form-select" :disabled="edition.utilise">
          <option :value="null" disabled>Choisir…</option>
          <option v-for="u in unites.filter((x) => x.actif || x.id === edition.idUniteBase)" :key="u.id" :value="u.id">{{ u.libelle }} ({{ u.code }})</option>
        </select>
        <div v-if="edition.utilise" class="form-text">Déjà utilisé : <template v-if="estProduit">la catégorie, </template>l'unité de base<template v-if="avecValorisation">, la valorisation</template><template v-if="!estService"> et la traçabilité</template> ne peuvent plus changer.</div>
      </div>
      <div v-if="estImmo">
        <label class="form-label" for="duree">Durée de vie (mois)</label>
        <input id="duree" v-model.number="edition.dureeVieMois" type="number" min="1" step="1" class="form-control" placeholder="ex. 60">
        <div class="form-text">Base de l'amortissement linéaire ; préremplit la durée à la mise en service.</div>
      </div>
      <div><label class="form-label" for="tva">Taux de TVA (%)</label><input id="tva" v-model.number="edition.tauxTva" type="number" min="0" max="100" step="0.01" class="form-control"></div>
      <div v-if="avecValorisation">
        <label class="form-label" for="valo">Valorisation</label>
        <select id="valo" v-model="edition.valorisation" class="form-select" :disabled="edition.utilise"><option value="CUMP">CUMP</option><option value="FIFO">FIFO</option></select>
      </div>
      <div v-if="!estService">
        <label class="form-label" for="tra">Traçabilité</label>
        <select id="tra" v-model="edition.tracabilite" class="form-select" :disabled="edition.utilise"><option value="AUCUN">Aucune</option><option value="LOT">Par lot</option><option value="SERIE">Par numéro de série</option></select>
      </div>
      <div class="full"><label class="form-label" for="desc">Description</label><textarea id="desc" v-model="edition.description" rows="2" class="form-control"></textarea></div>
      <div v-if="!estService" class="form-check"><input id="stk" v-model="edition.estStockable" type="checkbox" class="form-check-input"><label class="form-check-label" for="stk">Stocké</label></div>
      <div class="form-check"><input id="act" v-model="edition.actif" type="checkbox" class="form-check-input"><label class="form-check-label" for="act">Actif</label></div>
    </div>

    <div v-if="edition.id" class="form-section">
      <h3>Conversions d'unités</h3>
      <p class="small muted">1 unité d'achat = facteur × unité de base.</p>
      <table v-if="conversions.length" class="table table-sm">
        <tbody>
          <tr v-for="c in conversions" :key="c.id">
            <td>1 {{ c.uniteLibelle }}</td><td class="num">= {{ Number(c.facteur).toLocaleString('fr-FR') }} unité(s) de base</td>
            <td class="right"><button type="button" class="btn btn-sm btn-light" title="Supprimer" @click="supprimerConversion(c)"><Icon name="trash" /></button></td>
          </tr>
        </tbody>
      </table>
      <div class="d-flex gap-1 align-items-end">
        <select v-model="nouvelleConv.idUnite" class="form-select form-select-sm" aria-label="Unité d'achat">
          <option :value="null" disabled>Unité d'achat…</option>
          <option v-for="u in unites.filter((x) => x.actif && x.id !== edition.idUniteBase)" :key="u.id" :value="u.id">{{ u.libelle }}</option>
        </select>
        <input v-model.number="nouvelleConv.facteur" type="number" min="0" step="any" class="form-control form-control-sm" placeholder="Facteur" aria-label="Facteur">
        <button type="button" class="btn btn-sm btn-light" :disabled="!nouvelleConv.idUnite || !nouvelleConv.facteur" @click="ajouterConversion">Ajouter</button>
      </div>
    </div>
    <template #pied>
      <button type="button" class="btn btn-light" @click="edition = null">Fermer</button>
      <button type="button" class="btn btn-primary" @click="enregistrer">Enregistrer</button>
    </template>
  </Modal>

  <Modal v-if="ajout" :titre="ajout.type === 'famille' ? 'Nouvelle famille d\'articles' : 'Nouvelle unité de mesure'" @fermer="ajout = null">
    <div class="form-grid">
      <div><label class="form-label" for="ac">Code</label><input id="ac" v-model="ajout.code" class="form-control" maxlength="20"></div>
      <div><label class="form-label" for="al">Libellé</label><input id="al" v-model="ajout.libelle" class="form-control"></div>
      <div v-if="ajout.type === 'famille'" class="full form-check mt-1">
        <input id="adg" v-model="ajout.arbitrageDgObligatoire" type="checkbox" class="form-check-input">
        <label class="form-check-label" for="adg">Famille sensible : arbitrage du DG obligatoire quel que soit le montant (RG-CON-10)</label>
      </div>
    </div>
    <template #pied>
      <button type="button" class="btn btn-light" @click="ajout = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="!ajout.code || !ajout.libelle" @click="creerReferentiel">Créer</button>
    </template>
  </Modal>
</template>
