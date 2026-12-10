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
const peutMouvementer = peut('appro.stocks.mouvementManuel')
const TYPES_MVT = {
  ENTREE_INITIALE: 'Stock initial', RECEPTION: 'Réception', SORTIE_INTERNE: 'Sortie interne', TRANSFERT: 'Transfert',
  AJUSTEMENT_INVENTAIRE: 'Ajustement inventaire', RETOUR_FOURNISSEUR: 'Retour fournisseur', REBUT: 'Mise au rebut',
  RETOUR_INTERNE: 'Retour du demandeur',
}
const ORIGINES = {
  STOCK_INITIAL: 'Reprise initiale', DEMANDE_ACHAT: "Demande d'achat", RECEPTION: 'Réception', BON_RETOUR: 'Bon de retour',
  TRANSFERT: 'Transfert manuel', REQUALIFICATION: 'Requalification', REBUT: 'Mise au rebut', INVENTAIRE: 'Inventaire',
  SIGNALEMENT_DEFAUT: 'Défaut signalé',
}
// Fiche à ouvrir selon le document d'origine résolu par le back, si l'utilisateur a le droit de la consulter
// (sinon la référence s'affiche sans lien : la Finance voit le stock mais pas les réceptions, par exemple).
const ROUTES_ORIGINE = {
  DEMANDE_ACHAT: ['appro-demande-fiche', 'appro.demandes.consulter'],
  RECEPTION: ['appro-reception-fiche', 'appro.receptions.consulter'],
  BON_RETOUR: ['appro-retour-fiche', 'appro.retours.consulter'],
  INVENTAIRE: ['appro-inventaire-fiche', 'appro.inventaires.consulter'],
}
const lienOrigine = (m) => {
  const r = m.origineDocId && ROUTES_ORIGINE[m.origineDocType]
  return r && peut(r[1]) ? { name: r[0], params: { id: m.origineDocId } } : null
}
const MOTIF_MIN = 5

const onglet = ref('etat')
const options = ref({ articles: [], depots: [], emplacements: [] })
const filtres = reactive({ idDepot: '', idArticle: '', q: '', type: '' })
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
    mvts.value = await stocksApi.mouvements({ idArticle: filtres.idArticle, type: filtres.type, page: pageMvt.value, size: 20 })
    erreur.value = ''
  } catch (e) { erreur.value = e.message; mvts.value = { content: [], page: 0, totalPages: 0, totalElements: 0 } }
}
const charger = () => (onglet.value === 'etat' ? chargerEtat() : chargerMouvements())

let minuteur
watch(() => [filtres.idDepot, filtres.idArticle, filtres.type, onglet.value], () => { pageMvt.value = 0; charger() })
watch(() => filtres.q, () => { clearTimeout(minuteur); minuteur = setTimeout(charger, 300) })
onMounted(async () => {
  try { options.value = await stocksApi.options() } catch (e) { erreur.value = e.message }
  charger()
})

function ouvrirReprise() {
  erreurReprise.value = ''
  reprise.value = { idArticle: null, idEmplacement: null, quantite: null, coutUnitaire: null, motif: 'Reprise du stock existant' }
}
// Transfert et mise au rebut (motif obligatoire) depuis une ligne article × dépôt
const manuel = ref(null)
const erreurManuel = ref('')
const envoiManuel = ref(false)
const emplacementsDuDepot = (idDepot, types) => options.value.emplacements.filter((e) => e.idDepot === idDepot && types.includes(e.type))
const sourcesManuel = computed(() => (manuel.value
  ? emplacementsDuDepot(manuel.value.ligne.idDepot, manuel.value.mode === 'transfert' ? ['DISPONIBLE'] : ['DISPONIBLE', 'QUARANTAINE'])
  : []))
const destinationsManuel = computed(() => (manuel.value
  ? options.value.emplacements.filter((e) => ['DISPONIBLE', 'QUARANTAINE'].includes(e.type) && e.id !== manuel.value.idEmplacementSource)
  : []))
const sourceManuel = computed(() => options.value.emplacements.find((e) => e.id === manuel.value?.idEmplacementSource))
// Quantité indicative du dépôt pour le type d'emplacement choisi (le serveur refuse tout dépassement : 409).
const maxManuel = computed(() => {
  if (!manuel.value || !sourceManuel.value) return null
  return sourceManuel.value.type === 'QUARANTAINE' ? Number(manuel.value.ligne.quarantaine) : Number(manuel.value.ligne.netDisponible)
})
const manuelValide = computed(() => manuel.value && manuel.value.idEmplacementSource && manuel.value.quantite > 0
  && (manuel.value.mode === 'rebut' || manuel.value.idEmplacementDestination)
  && (manuel.value.motif || '').trim().length >= MOTIF_MIN)

function ouvrirManuel(mode, ligne) {
  erreurManuel.value = ''
  manuel.value = { mode, ligne, idEmplacementSource: null, idEmplacementDestination: null, quantite: null, motif: '' }
  manuel.value.idEmplacementSource = sourcesManuel.value[0]?.id ?? null
}
async function enregistrerManuel() {
  const m = manuel.value
  envoiManuel.value = true
  try {
    const base = { idArticle: m.ligne.idArticle, idEmplacementSource: m.idEmplacementSource, quantite: m.quantite, motif: m.motif.trim() }
    if (m.mode === 'transfert') {
      await stocksApi.transfert({ ...base, idEmplacementDestination: m.idEmplacementDestination })
      toast.ok('Transfert enregistré')
    } else {
      await stocksApi.rebut(base)
      toast.ok('Mise au rebut enregistrée')
    }
    manuel.value = null
    charger()
  } catch (e) { erreurManuel.value = e.message } finally { envoiManuel.value = false }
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
    <select v-if="onglet === 'mouvements'" v-model="filtres.type" class="form-select form-select-sm w-auto" aria-label="Type de mouvement">
      <option value="">Tous les types</option>
      <option v-for="(lib, code) in TYPES_MVT" :key="code" :value="code">{{ lib }}</option>
    </select>
    <input v-if="onglet === 'etat'" v-model="filtres.q" type="search" class="form-control form-control-sm search" placeholder="SKU ou libellé…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>

  <section v-if="onglet === 'etat'" class="panel">
    <Chargement v-if="lignes === null" />
    <Vide v-else-if="!lignes.length" titre="Aucun stock" texte="Les articles apparaissent ici dès leur première entrée en stock." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Article</th><th>Dépôt</th><th class="num">Physique</th><th class="num">Réservé</th><th class="num">Net disponible</th><th class="num">Quarantaine</th><th class="num">CUMP</th><th class="num">Valeur</th><th v-if="peutMouvementer"><span class="visually-hidden">Actions</span></th></tr></thead>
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
            <td v-if="peutMouvementer" class="actions-cell">
              <button type="button" class="btn btn-light btn-sm" :disabled="!(Number(l.netDisponible) > 0)" @click="ouvrirManuel('transfert', l)">Transférer</button>
              <button type="button" class="btn btn-light btn-sm" :disabled="!(Number(l.physiqueDisponible) > 0 || Number(l.quarantaine) > 0)" @click="ouvrirManuel('rebut', l)">Rebut</button>
            </td>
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
            <td class="small">
              <router-link v-if="lienOrigine(m)" :to="lienOrigine(m)">{{ m.origineDocReference }}</router-link>
              <span v-else-if="m.origineDocReference">{{ m.origineDocReference }}</span>
              <span v-else>{{ ORIGINES[m.typeOrigine] || m.typeOrigine }}</span>
              <span v-if="m.origineDocReference" class="muted"> · {{ ORIGINES[m.typeOrigine] || m.typeOrigine }}</span>
              <span v-if="m.motif" class="cell-sub">{{ m.motif }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="panel-body" style="padding-top:0">
      <Pagination v-if="mvts" :page="mvts.page" :total-pages="mvts.totalPages" :total-elements="mvts.totalElements" @changer="(p) => { pageMvt = p; chargerMouvements() }" />
    </div>
  </section>

  <Modal v-if="manuel" :titre="manuel.mode === 'transfert' ? 'Transférer du stock' : 'Mettre au rebut'" @fermer="manuel = null">
    <div v-if="erreurManuel" class="alert alert-danger">{{ erreurManuel }}</div>
    <p class="small muted">
      <b>{{ manuel.ligne.sku }} — {{ manuel.ligne.libelleArticle }}</b> · {{ manuel.ligne.libelleDepot }}<br>
      <template v-if="manuel.mode === 'transfert'">Déplace le stock vers un autre emplacement ou un autre dépôt : la quantité totale ne change pas, la valeur suit au CUMP du dépôt de départ.</template>
      <template v-else>Sort définitivement du stock un article inutilisable (casse, péremption…) : la perte est valorisée au CUMP, nulle depuis la quarantaine.</template>
    </p>
    <div class="form-grid">
      <div :class="manuel.mode === 'rebut' ? 'full' : ''">
        <label class="form-label" for="ms">Emplacement de départ</label>
        <select id="ms" v-model="manuel.idEmplacementSource" class="form-select">
          <option v-for="e in sourcesManuel" :key="e.id" :value="e.id">{{ e.codeDepot }} / {{ e.libelle }} ({{ e.type === 'QUARANTAINE' ? 'quarantaine' : 'disponible' }})</option>
        </select>
      </div>
      <div v-if="manuel.mode === 'transfert'">
        <label class="form-label" for="md">Emplacement d'arrivée</label>
        <select id="md" v-model="manuel.idEmplacementDestination" class="form-select">
          <option :value="null" disabled>Choisir…</option>
          <option v-for="e in destinationsManuel" :key="e.id" :value="e.id">{{ e.codeDepot }} / {{ e.libelle }} ({{ e.type === 'QUARANTAINE' ? 'quarantaine' : 'disponible' }})</option>
        </select>
      </div>
      <div class="full">
        <label class="form-label" for="mq">Quantité ({{ manuel.ligne.uniteBase }})</label>
        <input id="mq" v-model.number="manuel.quantite" type="number" min="0" step="any" class="form-control">
        <span v-if="maxManuel !== null" class="form-text">Au plus {{ qte(maxManuel) }} {{ manuel.ligne.uniteBase }} {{ sourceManuel?.type === 'QUARANTAINE' ? 'en quarantaine' : 'disponibles' }} dans ce dépôt.</span>
      </div>
      <div class="full">
        <label class="form-label" for="mm">Motif <span class="muted">(obligatoire)</span></label>
        <textarea id="mm" v-model="manuel.motif" rows="2" class="form-control" :placeholder="manuel.mode === 'transfert' ? 'Ex. : réapprovisionnement du site de Tamatave' : 'Ex. : écrans cassés pendant la manutention'"></textarea>
        <span class="form-text">Seule justification de ce mouvement : il est tracé avec votre nom et la date.</span>
      </div>
    </div>
    <template #pied>
      <button type="button" class="btn btn-light" @click="manuel = null">Annuler</button>
      <button type="button" :class="['btn', manuel.mode === 'rebut' ? 'btn-danger' : 'btn-primary']" :disabled="!manuelValide || envoiManuel" @click="enregistrerManuel">
        {{ manuel.mode === 'transfert' ? 'Transférer' : 'Mettre au rebut' }}
      </button>
    </template>
  </Modal>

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

<style scoped>
.actions-cell { white-space: nowrap; text-align: right; }
.actions-cell .btn + .btn { margin-left: 4px; }
</style>
