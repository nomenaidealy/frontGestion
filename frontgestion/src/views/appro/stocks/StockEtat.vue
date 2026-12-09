<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { stocksApi, qte } from '@/api/appro/stocks'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { dateHeure, ariary } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Pagination from '@/components/ui/Pagination.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const { peut } = useAuth()
const toast = useToast()
const peutReprendre = peut('appro.stocks.repriseInitiale')
const TYPES_MVT = {
  ENTREE_INITIALE: 'Stock initial', RECEPTION: 'Réception', SORTIE_INTERNE: 'Sortie interne', TRANSFERT: 'Transfert',
  AJUSTEMENT_INVENTAIRE: 'Ajustement inventaire', RETOUR_FOURNISSEUR: 'Retour fournisseur', REBUT: 'Mise au rebut',
}

const onglet = ref('etat')
const options = ref({ articles: [], depots: [], emplacements: [] })
const filtres = reactive({ idDepot: '', idArticle: '', q: '' })
const lignes = ref(null)
const mvts = ref(null)
const pageMvt = ref(0)
const erreur = ref('')

const valeurTotale = computed(() => (lignes.value || []).reduce((s, l) => s + Number(l.valeurTotale || 0), 0))
const enAlerte = (l) => l.seuilAlerte !== null && Number(l.netDisponible) <= Number(l.seuilAlerte)

// Reprise de stock initial
const reprise = ref(null)
const erreurReprise = ref('')
const emplacementsDisponibles = computed(() => options.value.emplacements.filter((e) => e.type === 'DISPONIBLE'))

async function chargerEtat() {
  lignes.value = null
  try { lignes.value = await stocksApi.etat(filtres); erreur.value = '' } catch (e) { erreur.value = e.message; lignes.value = [] }
}
async function chargerMouvements() {
  mvts.value = null
  try {
    mvts.value = await stocksApi.mouvements({ idArticle: filtres.idArticle, page: pageMvt.value, size: 20 })
    erreur.value = ''
  } catch (e) { erreur.value = e.message; mvts.value = { content: [], page: 0, totalPages: 0, totalElements: 0 } }
}
const charger = () => (onglet.value === 'etat' ? chargerEtat() : chargerMouvements())

let minuteur
watch(() => [filtres.idDepot, filtres.idArticle, onglet.value], () => { pageMvt.value = 0; charger() })
watch(() => filtres.q, () => { clearTimeout(minuteur); minuteur = setTimeout(charger, 300) })
onMounted(async () => {
  try { options.value = await stocksApi.options() } catch (e) { erreur.value = e.message }
  charger()
})

function ouvrirReprise() {
  erreurReprise.value = ''
  reprise.value = { idArticle: null, idEmplacement: null, quantite: null, coutUnitaire: null, motif: 'Reprise du stock existant' }
}
async function enregistrerReprise() {
  try {
    await stocksApi.entreeInitiale(reprise.value)
    toast.ok('Stock initial enregistré')
    reprise.value = null
    charger()
  } catch (e) { erreurReprise.value = e.message }
}
</script>

<template>
  <PageHeader titre="État des stocks" sous-titre="Stock physique disponible, réservé et en quarantaine par dépôt, valorisé au coût unitaire moyen pondéré (CUMP).">
    <button v-if="peutReprendre" type="button" class="btn btn-light" @click="ouvrirReprise"><Icon name="plus" /> Reprise de stock initial</button>
  </PageHeader>

  <div class="filters">
    <div class="segment" role="tablist">
      <button type="button" :class="{ on: onglet === 'etat' }" @click="onglet = 'etat'">État par dépôt</button>
      <button type="button" :class="{ on: onglet === 'mouvements' }" @click="onglet = 'mouvements'">Journal des mouvements</button>
    </div>
    <select v-if="onglet === 'etat'" v-model="filtres.idDepot" class="form-select form-select-sm w-auto" aria-label="Dépôt">
      <option value="">Tous les dépôts</option>
      <option v-for="d in options.depots" :key="d.id" :value="d.id">{{ d.libelle }}</option>
    </select>
    <select v-model="filtres.idArticle" class="form-select form-select-sm w-auto" aria-label="Article">
      <option value="">Tous les articles</option>
      <option v-for="art in options.articles" :key="art.id" :value="art.id">{{ art.sku }} — {{ art.libelle }}</option>
    </select>
    <input v-if="onglet === 'etat'" v-model="filtres.q" type="search" class="form-control form-control-sm search" placeholder="SKU ou libellé…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>

  <section v-if="onglet === 'etat'" class="panel">
    <Chargement v-if="lignes === null" />
    <Vide v-else-if="!lignes.length" titre="Aucun stock" texte="Les articles apparaissent ici dès leur première entrée en stock." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Article</th><th>Dépôt</th><th class="num">Physique</th><th class="num">Réservé</th><th class="num">Net disponible</th><th class="num">Quarantaine</th><th class="num">CUMP</th><th class="num">Valeur</th></tr></thead>
        <tbody>
          <tr v-for="l in lignes" :key="`${l.idArticle}-${l.idDepot}`">
            <td><span class="cell-main">{{ l.libelleArticle }}</span><span class="cell-sub">{{ l.sku }} · {{ l.valorisation }}</span></td>
            <td>{{ l.libelleDepot }}</td>
            <td class="num">{{ qte(l.physiqueDisponible) }} <span class="muted small">{{ l.uniteBase }}</span></td>
            <td class="num">{{ qte(l.reserve) }}</td>
            <td class="num"><b>{{ qte(l.netDisponible) }}</b><span v-if="enAlerte(l)" class="status ko ms-1" :title="`Seuil d'alerte : ${qte(l.seuilAlerte)}`">Alerte</span></td>
            <td class="num">{{ Number(l.quarantaine) ? qte(l.quarantaine) : '—' }}</td>
            <td class="num">{{ Number(l.cump).toLocaleString('fr-FR', { maximumFractionDigits: 4 }) }}</td>
            <td class="num">{{ ariary(l.valeurTotale) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="lignes?.length" class="panel-foot" style="justify-content:flex-end"><span class="small">Valeur totale du stock affiché : <b>{{ ariary(valeurTotale) }}</b></span></div>
  </section>

  <section v-else class="panel">
    <Chargement v-if="mvts === null" />
    <Vide v-else-if="!mvts.content.length" titre="Aucun mouvement" texte="Chaque entrée, sortie, transfert ou ajustement est tracé ici." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Mouvement</th><th>Article</th><th>De → vers</th><th class="num">Quantité</th><th class="num">Coût unitaire</th><th class="num">Valeur</th><th>Origine</th></tr></thead>
        <tbody>
          <tr v-for="m in mvts.content" :key="m.id">
            <td><span class="cell-main">{{ TYPES_MVT[m.type] || m.type }}</span><span class="cell-sub">{{ m.reference }} · {{ dateHeure(m.dateMouvement) }}</span></td>
            <td>{{ m.libelleArticle }}<span class="cell-sub">{{ m.sku }}</span></td>
            <td class="small">{{ m.sourceLibelle || '—' }} → {{ m.destinationLibelle || '—' }}</td>
            <td class="num">{{ qte(m.quantite) }}</td>
            <td class="num">{{ ariary(m.coutUnitaire) }}</td>
            <td class="num">{{ ariary(m.valeur) }}</td>
            <td class="small">{{ m.typeOrigine }}<span v-if="m.motif" class="cell-sub">{{ m.motif }}</span></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="panel-body" style="padding-top:0">
      <Pagination v-if="mvts" :page="mvts.page" :total-pages="mvts.totalPages" :total-elements="mvts.totalElements" @changer="(p) => { pageMvt = p; chargerMouvements() }" />
    </div>
  </section>

  <Modal v-if="reprise" titre="Reprise de stock initial" @fermer="reprise = null">
    <div v-if="erreurReprise" class="alert alert-danger">{{ erreurReprise }}</div>
    <p class="small muted">À utiliser une seule fois au démarrage, pour charger le stock existant avant tout mouvement.</p>
    <div class="form-grid">
      <div class="full">
        <label class="form-label" for="ra">Article</label>
        <select id="ra" v-model="reprise.idArticle" class="form-select">
          <option :value="null" disabled>Choisir…</option>
          <option v-for="art in options.articles" :key="art.id" :value="art.id">{{ art.sku }} — {{ art.libelle }} ({{ art.uniteBase }})</option>
        </select>
      </div>
      <div class="full">
        <label class="form-label" for="re">Emplacement (disponible)</label>
        <select id="re" v-model="reprise.idEmplacement" class="form-select">
          <option :value="null" disabled>Choisir…</option>
          <option v-for="e in emplacementsDisponibles" :key="e.id" :value="e.id">{{ e.codeDepot }} / {{ e.libelle }}</option>
        </select>
      </div>
      <div><label class="form-label" for="rq">Quantité (unité de base)</label><input id="rq" v-model.number="reprise.quantite" type="number" min="0" step="any" class="form-control"></div>
      <div><label class="form-label" for="rc">Coût unitaire (Ar)</label><input id="rc" v-model.number="reprise.coutUnitaire" type="number" min="0" step="any" class="form-control"></div>
      <div class="full"><label class="form-label" for="rm">Motif</label><input id="rm" v-model="reprise.motif" class="form-control"></div>
    </div>
    <template #pied>
      <button type="button" class="btn btn-light" @click="reprise = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="!reprise.idArticle || !reprise.idEmplacement || !(reprise.quantite > 0)" @click="enregistrerReprise">Enregistrer</button>
    </template>
  </Modal>
</template>
