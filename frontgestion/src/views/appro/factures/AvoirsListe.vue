<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { avoirsApi } from '@/api/appro/avoirs'
import { facturesApi } from '@/api/appro/factures'
import { fournisseursApi } from '@/api/appro/referentiels'
import { qte } from '@/api/appro/stocks'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { dateFr, dateHeure, ariary, aujourdhui, ETATS } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Pagination from '@/components/ui/Pagination.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const { peut } = useAuth()
const toast = useToast()
const route = useRoute()
const gerer = peut('appro.avoirs.gerer')
const TYPES = { QUANTITE: 'Quantité', FINANCIER: 'Financier' }

// ------------------------------------------------------------------ Liste
const type = ref('')
const etat = ref('')
const imputables = ref(false)
const q = ref('')
const page = ref(0)
const res = ref(null)
const erreur = ref('')

async function charger() {
  res.value = null
  try {
    res.value = await avoirsApi.lister({ type: type.value, etat: etat.value, imputables: imputables.value || '', q: q.value, page: page.value, size: 20 })
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    res.value = { content: [], page: 0, totalPages: 0, totalElements: 0 }
  }
}
let minuteur
watch([type, etat, imputables], () => { page.value = 0; charger() })
watch(q, () => { clearTimeout(minuteur); minuteur = setTimeout(() => { page.value = 0; charger() }, 300) })
onMounted(() => {
  charger()
  // Lien direct (ex. depuis un bon de retour : avoir créé par C7)
  if (Number(route.query.id)) ouvrirFiche(Number(route.query.id))
})

// ------------------------------------------------------------------ Fiche
const fiche = ref(null)
async function ouvrirFiche(id) {
  fiche.value = { chargement: true }
  try { fiche.value = await avoirsApi.lire(id) } catch (e) { fiche.value = null; toast.erreur(e) }
}
const annulation = ref(null)
async function annuler() {
  annulation.value.envoi = true
  try {
    fiche.value = await avoirsApi.annuler(fiche.value.entete.id, annulation.value.motif)
    annulation.value = null
    toast.ok('Avoir annulé')
    charger()
  } catch (e) { annulation.value.erreur = e.message; annulation.value.envoi = false }
}

// ------------------------------------------------------------------ Création (Finance)
const saisie = ref(null)
const erreurSaisie = ref('')
const fournisseurs = ref([])

async function ouvrirSaisie() {
  erreurSaisie.value = ''
  saisie.value = { idTiers: '', type: 'FINANCIER', numero: '', date: aujourdhui(), bcs: [], idBc: '', lignesBc: [], montants: [{ montant: '', tva: 20 }], envoi: false }
  if (!fournisseurs.value.length) {
    try { fournisseurs.value = await fournisseursApi.lister({ statut: 'ACTIF' }) } catch (e) { erreurSaisie.value = e.message }
  }
}

watch(() => saisie.value?.idTiers, async (id) => {
  if (!saisie.value) return
  saisie.value.bcs = []
  saisie.value.idBc = ''
  if (!id) return
  const t = fournisseurs.value.find((x) => x.id === Number(id))
  try { saisie.value.bcs = (await facturesApi.bcFacturables(t?.raisonSociale || '')).filter((b) => b.idTiers === Number(id)) } catch (e) { erreurSaisie.value = e.message }
})
watch(() => saisie.value?.idBc, (id) => {
  if (!saisie.value) return
  const bc = saisie.value.bcs.find((b) => b.id === Number(id))
  saisie.value.lignesBc = (bc?.lignes || []).map((l) => ({ ...l, qte: '' }))
})

const lignes = computed(() => {
  if (!saisie.value) return []
  if (saisie.value.type === 'QUANTITE') {
    return saisie.value.lignesBc.filter((l) => Number(l.qte) > 0).map((l) => ({ idBcLigne: l.idBcLigne, qte: Number(l.qte) }))
  }
  return saisie.value.montants.filter((m) => Number(m.montant) > 0).map((m) => ({ montantHt: Number(m.montant), tauxTva: Number(m.tva) }))
})
const totalTtc = computed(() => {
  if (!saisie.value) return 0
  if (saisie.value.type === 'QUANTITE') {
    return saisie.value.lignesBc.filter((l) => Number(l.qte) > 0)
      .reduce((s, l) => { const ht = Math.round(Number(l.qte) * Number(l.prixUnitaireHt) * 100) / 100; return s + ht + Math.round(ht * Number(l.tauxTva)) / 100 }, 0)
  }
  return lignes.value.reduce((s, l) => s + l.montantHt + Math.round(l.montantHt * l.tauxTva) / 100, 0)
})

async function enregistrer() {
  saisie.value.envoi = true
  erreurSaisie.value = ''
  try {
    const a = await avoirsApi.creer({
      idTiers: Number(saisie.value.idTiers), typeAvoir: saisie.value.type, numeroAvoirFournisseur: saisie.value.numero,
      dateAvoir: saisie.value.date, lignes: lignes.value,
    })
    toast.ok(`Avoir ${a.entete.reference} créé (${ariary(a.entete.montantTtc)})`)
    saisie.value = null
    charger()
    ouvrirFiche(a.entete.id)
  } catch (e) { erreurSaisie.value = e.message; saisie.value.envoi = false }
}
</script>

<template>
  <PageHeader titre="Avoirs fournisseurs" sous-titre="Avoirs quantité (retours, trop facturé : imputés en totalité sur une facture) et financiers (remises, écarts de prix : fractionnables).">
    <button v-if="gerer" type="button" class="btn btn-primary" @click="ouvrirSaisie"><Icon name="plus" /> Nouvel avoir</button>
  </PageHeader>

  <div class="filters">
    <select v-model="type" class="form-select form-select-sm w-auto" aria-label="Type">
      <option value="">Tous les types</option>
      <option v-for="(l, k) in TYPES" :key="k" :value="k">{{ l }}</option>
    </select>
    <select v-model="etat" class="form-select form-select-sm w-auto" aria-label="État">
      <option value="">Tous les états</option>
      <option v-for="(v, k) in ETATS.avoir" :key="k" :value="k">{{ v[0] }}</option>
    </select>
    <label class="form-check form-check-inline mb-0">
      <input v-model="imputables" type="checkbox" class="form-check-input"> <span class="form-check-label">Encore imputables</span>
    </label>
    <input v-model="q" type="search" class="form-control form-control-sm search" placeholder="Référence, n° fournisseur, bon de retour…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="res === null" />
    <Vide v-else-if="!res.content.length" titre="Aucun avoir" texte="Les avoirs créés depuis un bon de retour ou saisis par la Finance apparaîtront ici." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Référence</th><th>Fournisseur</th><th>Type</th><th>Date</th><th class="num">Montant TTC</th><th class="num">Reste à imputer</th><th>État</th></tr></thead>
        <tbody>
          <tr v-for="a in res.content" :key="a.id" class="cliquable" @click="ouvrirFiche(a.id)">
            <td><span class="cell-main nowrap">{{ a.reference }}</span><span v-if="a.numeroAvoirFournisseur" class="cell-sub">n° {{ a.numeroAvoirFournisseur }}</span></td>
            <td>{{ a.fournisseur }}</td>
            <td>{{ TYPES[a.typeAvoir] }}<span v-if="a.referenceBonRetour" class="cell-sub">retour {{ a.referenceBonRetour }}</span></td>
            <td class="nowrap">{{ dateFr(a.dateAvoir) }}</td>
            <td class="num">{{ ariary(a.montantTtc) }}</td>
            <td class="num">{{ ariary(a.resteAImputer) }}</td>
            <td><Statut type="avoir" :valeur="a.etat" /></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="panel-body" style="padding-top:0">
      <Pagination v-if="res" :page="res.page" :total-pages="res.totalPages" :total-elements="res.totalElements" @changer="(p) => { page = p; charger() }" />
    </div>
  </section>

  <!-- Fiche -->
  <Modal v-if="fiche" :titre="fiche.entete ? `Avoir ${fiche.entete.reference}` : 'Avoir'" large @fermer="fiche = null">
    <Chargement v-if="fiche.chargement" />
    <template v-else>
      <dl class="form-grid">
        <div><dt>Fournisseur</dt><dd>{{ fiche.entete.fournisseur }}</dd></div>
        <div><dt>Type</dt><dd>{{ TYPES[fiche.entete.typeAvoir] }}<template v-if="fiche.entete.referenceBonRetour"> · retour {{ fiche.entete.referenceBonRetour }}</template></dd></div>
        <div><dt>État</dt><dd><Statut type="avoir" :valeur="fiche.entete.etat" /></dd></div>
        <div><dt>Montant</dt><dd>{{ ariary(fiche.entete.montantHt) }} HT · {{ ariary(fiche.entete.montantTtc) }} TTC</dd></div>
        <div><dt>Imputé / reste</dt><dd>{{ ariary(fiche.entete.montantImpute) }} / {{ ariary(fiche.entete.resteAImputer) }}</dd></div>
        <div><dt>Créé par</dt><dd>{{ fiche.entete.auteur }} · {{ dateFr(fiche.entete.dateAvoir) }}</dd></div>
      </dl>
      <div class="table-responsive">
        <table class="table table-sm">
          <thead><tr><th>Ligne</th><th class="num">Qté</th><th class="num">PU HT</th><th class="num">TVA</th><th class="num">Montant HT</th></tr></thead>
          <tbody>
            <tr v-for="l in fiche.lignes" :key="l.id">
              <td><span class="cell-main">{{ l.article || 'Montant financier' }}</span><span v-if="l.referenceBc" class="cell-sub">{{ l.sku }} · {{ l.referenceBc }}</span></td>
              <td class="num">{{ l.qte !== null ? qte(l.qte) : '—' }}</td>
              <td class="num">{{ l.qte !== null ? ariary(l.prixUnitaireHt) : '—' }}</td>
              <td class="num">{{ l.tauxTva }} %</td>
              <td class="num">{{ ariary(l.montantHt) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <h3 class="h6">Imputations</h3>
      <p v-if="!fiche.imputations.length" class="text-muted">Pas encore imputé — l'imputation se fait depuis la fiche de la facture.</p>
      <table v-else class="table table-sm">
        <tbody>
          <tr v-for="i in fiche.imputations" :key="i.idFacture">
            <td><RouterLink :to="`/appro/factures/${i.idFacture}`">{{ i.referenceFacture }}</RouterLink><span class="cell-sub">n° {{ i.numeroFournisseur }} · {{ i.par }} · {{ dateHeure(i.dateImputation) }}</span></td>
            <td class="num">{{ ariary(i.montant) }}</td>
          </tr>
        </tbody>
      </table>
    </template>
    <template v-if="fiche.entete" #pied>
      <a :href="avoirsApi.pdfUrl(fiche.entete.id)" target="_blank" rel="noopener" class="btn btn-light"><Icon name="download" /> Facture d'avoir (PDF)</a>
      <button v-if="gerer && fiche.entete.etat === 'NON_IMPUTE'" type="button" class="btn btn-outline-danger" @click="annulation = { motif: '', erreur: '', envoi: false }">Annuler l'avoir</button>
    </template>
  </Modal>

  <Modal v-if="annulation" titre="Annuler l'avoir" @fermer="annulation = null">
    <div v-if="annulation.erreur" class="alert alert-danger">{{ annulation.erreur }}</div>
    <label class="form-label" for="av-ann">Motif</label>
    <textarea id="av-ann" v-model="annulation.motif" class="form-control" rows="3" />
    <template #pied>
      <button type="button" class="btn btn-outline-secondary" @click="annulation = null">Retour</button>
      <button type="button" class="btn btn-danger" :disabled="annulation.envoi || !annulation.motif.trim()" @click="annuler">Annuler l'avoir</button>
    </template>
  </Modal>

  <!-- Création -->
  <Modal v-if="saisie" titre="Nouvel avoir fournisseur" large @fermer="saisie = null">
    <div v-if="erreurSaisie" class="alert alert-danger">{{ erreurSaisie }}</div>
    <div class="form-grid">
      <div>
        <label class="form-label" for="av-tiers">Fournisseur</label>
        <select id="av-tiers" v-model="saisie.idTiers" class="form-select">
          <option value="">Choisir…</option>
          <option v-for="t in fournisseurs" :key="t.id" :value="t.id">{{ t.raisonSociale }} ({{ t.code }})</option>
        </select>
      </div>
      <div>
        <label class="form-label" for="av-type">Type</label>
        <select id="av-type" v-model="saisie.type" class="form-select">
          <option value="FINANCIER">Financier (remise, écart de prix)</option>
          <option value="QUANTITE">Quantité (trop facturé, retour)</option>
        </select>
      </div>
      <div><label class="form-label" for="av-num">N° d'avoir du fournisseur</label><input id="av-num" v-model="saisie.numero" class="form-control" maxlength="80"></div>
      <div><label class="form-label" for="av-date">Date</label><input id="av-date" v-model="saisie.date" type="date" class="form-control" :max="aujourdhui()"></div>
    </div>

    <template v-if="saisie.type === 'QUANTITE' && saisie.idTiers">
      <label class="form-label mt-3" for="av-bc">Bon de commande</label>
      <select id="av-bc" v-model="saisie.idBc" class="form-select">
        <option value="">Choisir…</option>
        <option v-for="b in saisie.bcs" :key="b.id" :value="b.id">{{ b.reference }}</option>
      </select>
      <table v-if="saisie.lignesBc.length" class="table table-sm mt-2">
        <thead><tr><th>Article</th><th class="num">Facturé</th><th class="num">PU HT</th><th class="num">Qté avoir</th></tr></thead>
        <tbody>
          <tr v-for="l in saisie.lignesBc" :key="l.idBcLigne">
            <td><span class="cell-main">{{ l.libelle }}</span><span class="cell-sub">{{ l.sku }}</span></td>
            <td class="num">{{ qte(l.qteFactureeCumulee) }}</td>
            <td class="num">{{ ariary(l.prixUnitaireHt) }}</td>
            <td class="num" style="width:8rem"><input v-model="l.qte" type="number" min="0" step="0.0001" class="form-control form-control-sm text-end" :aria-label="`Quantité ${l.sku}`"></td>
          </tr>
        </tbody>
      </table>
    </template>

    <template v-if="saisie.type === 'FINANCIER'">
      <h3 class="h6 mt-3">Montants</h3>
      <div v-for="(m, i) in saisie.montants" :key="i" class="filters">
        <input v-model="m.montant" type="number" min="0" step="0.01" class="form-control form-control-sm w-auto" placeholder="Montant HT" aria-label="Montant HT">
        <input v-model="m.tva" type="number" min="0" max="100" step="0.01" class="form-control form-control-sm w-auto" aria-label="TVA %">
        <button v-if="saisie.montants.length > 1" type="button" class="btn btn-sm btn-outline-secondary" aria-label="Retirer" @click="saisie.montants.splice(i, 1)"><Icon name="trash" /></button>
      </div>
      <button type="button" class="btn btn-sm btn-outline-secondary" @click="saisie.montants.push({ montant: '', tva: 20 })"><Icon name="plus" /> Autre taux de TVA</button>
    </template>

    <template #pied>
      <span class="me-auto">Total : <strong>{{ ariary(totalTtc) }}</strong> TTC</span>
      <button type="button" class="btn btn-outline-secondary" @click="saisie = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="saisie.envoi || !saisie.idTiers || !lignes.length" @click="enregistrer">{{ saisie.envoi ? 'Enregistrement…' : "Créer l'avoir" }}</button>
    </template>
  </Modal>
</template>
