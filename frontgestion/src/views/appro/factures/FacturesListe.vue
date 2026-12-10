<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { facturesApi } from '@/api/appro/factures'
import { qte } from '@/api/appro/stocks'
import { useAuth } from '@/composables/useAuth'
import { dateFr, ariary, aujourdhui, ETATS } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Pagination from '@/components/ui/Pagination.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const router = useRouter()
const { peut } = useAuth()
const peutSaisir = peut('appro.factures.gerer')

// ------------------------------------------------------------------ Liste
const etat = ref('')
const echeanceProche = ref(false)
const q = ref('')
const page = ref(0)
const res = ref(null)
const erreur = ref('')

async function charger() {
  res.value = null
  try {
    res.value = await facturesApi.lister({ etat: etat.value, echeanceProche: echeanceProche.value || '', q: q.value, page: page.value, size: 20 })
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    res.value = { content: [], page: 0, totalPages: 0, totalElements: 0 }
  }
}
let minuteur
watch([etat, echeanceProche], () => { page.value = 0; charger() })
watch(q, () => { clearTimeout(minuteur); minuteur = setTimeout(() => { page.value = 0; charger() }, 300) })
onMounted(charger)

const echue = (f) => ['VALIDEE_A_PAYER', 'PARTIELLEMENT_PAYEE'].includes(f.etat) && f.dateEcheance < aujourdhui()

// ------------------------------------------------------------------ Saisie (Finance)
const saisie = ref(null)
const erreurSaisie = ref('')

async function ouvrirSaisie() {
  erreurSaisie.value = ''
  saisie.value = { recherche: '', bcs: null, idBc: '', numero: '', dateFacture: aujourdhui(), dateEcheance: '', lignes: [], frais: [], envoi: false }
  chercherBc()
}
let minuteurBc
async function chercherBc() {
  try { saisie.value.bcs = await facturesApi.bcFacturables(saisie.value.recherche) } catch (e) { saisie.value.bcs = []; erreurSaisie.value = e.message }
}
watch(() => saisie.value?.recherche, () => { clearTimeout(minuteurBc); minuteurBc = setTimeout(chercherBc, 300) })

const bcChoisi = computed(() => saisie.value?.bcs?.find((b) => b.id === Number(saisie.value.idBc)) || null)

watch(bcChoisi, (bc) => {
  if (!saisie.value) return
  saisie.value.frais = []
  saisie.value.lignes = (bc?.lignes || []).map((l) => {
    const restant = Math.max(0, Number(l.qteAccepteeCumulee) - Number(l.qteFactureeCumulee))
    return { ...l, coche: restant > 0, qte: restant > 0 ? restant : '', prix: Number(l.prixUnitaireHt), tva: Number(l.tauxTva) }
  })
})

const echeanceParDefaut = computed(() => {
  if (!bcChoisi.value || !saisie.value?.dateFacture) return ''
  const d = new Date(saisie.value.dateFacture)
  d.setDate(d.getDate() + Number(bcChoisi.value.conditionsPaiement))
  return d.toISOString().slice(0, 10)
})

function ajouterFrais() { saisie.value.frais.push({ libelle: '', montant: '', tva: 20 }) }

const lignesEnvoyees = computed(() => {
  if (!saisie.value) return []
  const art = saisie.value.lignes.filter((l) => l.coche && Number(l.qte) > 0)
    .map((l) => ({ typeLigne: 'ARTICLE', idBcLigne: l.idBcLigne, qte: Number(l.qte), prixUnitaireHt: Number(l.prix), tauxTva: Number(l.tva) }))
  const frais = saisie.value.frais.filter((f) => f.libelle && Number(f.montant) > 0)
    .map((f) => ({ typeLigne: 'FRAIS', libelle: f.libelle, qte: 1, prixUnitaireHt: Number(f.montant), tauxTva: Number(f.tva) }))
  return [...art, ...frais]
})
const totaux = computed(() => lignesEnvoyees.value.reduce((t, l) => {
  const ht = Math.round(l.qte * l.prixUnitaireHt * 100) / 100
  const tva = Math.round(ht * l.tauxTva) / 100
  return { ht: t.ht + ht, ttc: t.ttc + ht + tva }
}, { ht: 0, ttc: 0 }))

/** Écart de prix visible à la saisie (le contrôle fait foi au rapprochement). */
const ecartPrix = (l) => Number(l.prixUnitaireHt) > 0 ? Math.abs(Number(l.prix) - Number(l.prixUnitaireHt)) / Number(l.prixUnitaireHt) : 0
const depasseQte = (l) => Number(l.qte) > Number(l.qteAccepteeCumulee) - Number(l.qteFactureeCumulee)

const peutEnvoyer = computed(() => saisie.value && !saisie.value.envoi && bcChoisi.value && saisie.value.numero.trim()
  && saisie.value.dateFacture && lignesEnvoyees.value.length > 0)

async function enregistrer() {
  if (!peutEnvoyer.value) return
  saisie.value.envoi = true
  erreurSaisie.value = ''
  try {
    const f = await facturesApi.saisir({
      idBc: bcChoisi.value.id, numeroFournisseur: saisie.value.numero.trim(), dateFacture: saisie.value.dateFacture,
      dateEcheance: saisie.value.dateEcheance || null, lignes: lignesEnvoyees.value,
    })
    saisie.value = null
    router.push(`/appro/factures/${f.entete.id}`)
  } catch (e) {
    erreurSaisie.value = e.message
    saisie.value.envoi = false
  }
}
</script>

<template>
  <PageHeader titre="Factures fournisseurs" sous-titre="Saisie, rapprochement 3 pièces (BC / réception / facture) et levée des litiges.">
    <button v-if="peutSaisir" type="button" class="btn btn-primary" @click="ouvrirSaisie"><Icon name="plus" /> Saisir une facture</button>
  </PageHeader>

  <div class="filters">
    <select v-model="etat" class="form-select form-select-sm w-auto" aria-label="État">
      <option value="">Tous les états</option>
      <option v-for="(v, k) in ETATS.facture" :key="k" :value="k">{{ v[0] }}</option>
    </select>
    <label class="form-check form-check-inline mb-0">
      <input v-model="echeanceProche" type="checkbox" class="form-check-input"> <span class="form-check-label">Échues ou à échéance proche</span>
    </label>
    <input v-model="q" type="search" class="form-control form-control-sm search" placeholder="Référence, n° fournisseur, BC, fournisseur…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="res === null" />
    <Vide v-else-if="!res.content.length" titre="Aucune facture" texte="Les factures saisies par la Finance apparaîtront ici." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Référence</th><th>Fournisseur</th><th>BC</th><th>Facture du</th><th>Échéance</th><th class="num">Total TTC</th><th class="num">Reste à payer</th><th>État</th></tr></thead>
        <tbody>
          <tr v-for="f in res.content" :key="f.id" class="cliquable" @click="router.push(`/appro/factures/${f.id}`)">
            <td><span class="cell-main nowrap">{{ f.reference }}</span><span class="cell-sub">n° {{ f.numeroFournisseur }}</span></td>
            <td>{{ f.fournisseur }}</td>
            <td class="nowrap">{{ f.referenceBc }}</td>
            <td class="nowrap">{{ dateFr(f.dateFacture) }}</td>
            <td class="nowrap" :class="{ 'text-danger': echue(f) }">{{ dateFr(f.dateEcheance) }}<span v-if="echue(f)" class="cell-sub">échue</span></td>
            <td class="num">{{ ariary(f.totalTtc) }}</td>
            <td class="num">{{ ariary(f.resteAPayer) }}</td>
            <td><Statut type="facture" :valeur="f.etat" /><span v-if="f.nbLitigesOuverts" class="cell-sub text-danger">{{ f.nbLitigesOuverts }} litige(s)</span></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="panel-body" style="padding-top:0">
      <Pagination v-if="res" :page="res.page" :total-pages="res.totalPages" :total-elements="res.totalElements" @changer="(p) => { page = p; charger() }" />
    </div>
  </section>

  <!-- Saisie d'une facture -->
  <Modal v-if="saisie" titre="Saisir une facture fournisseur" large @fermer="saisie = null">
    <div v-if="erreurSaisie" class="alert alert-danger">{{ erreurSaisie }}</div>
    <div class="form-grid">
      <div>
        <label class="form-label" for="fac-rech">Bon de commande</label>
        <input id="fac-rech" v-model="saisie.recherche" type="search" class="form-control mb-1" placeholder="Filtrer par référence ou fournisseur…">
        <Chargement v-if="saisie.bcs === null" />
        <select v-else v-model="saisie.idBc" class="form-select" aria-label="Bon de commande">
          <option value="">Choisir…</option>
          <option v-for="b in saisie.bcs" :key="b.id" :value="b.id">{{ b.reference }} — {{ b.fournisseur }} ({{ ariary(b.montantTtc) }})</option>
        </select>
      </div>
      <div><label class="form-label" for="fac-num">N° de facture du fournisseur</label><input id="fac-num" v-model="saisie.numero" class="form-control" maxlength="80"></div>
      <div><label class="form-label" for="fac-date">Date de facture</label><input id="fac-date" v-model="saisie.dateFacture" type="date" class="form-control" :max="aujourdhui()"></div>
      <div>
        <label class="form-label" for="fac-ech">Échéance</label>
        <input id="fac-ech" v-model="saisie.dateEcheance" type="date" class="form-control" :min="saisie.dateFacture">
        <small v-if="echeanceParDefaut && !saisie.dateEcheance" class="text-muted">Par défaut : {{ dateFr(echeanceParDefaut) }} ({{ bcChoisi.conditionsPaiement }} j)</small>
      </div>
    </div>

    <template v-if="bcChoisi">
      <h3 class="h6 mt-3">Lignes articles</h3>
      <div class="table-responsive">
        <table class="table table-sm">
          <thead><tr><th></th><th>Article</th><th class="num">Accepté / facturé</th><th class="num">Qté facturée</th><th class="num">PU HT (BC)</th><th class="num">PU HT facturé</th><th class="num">TVA %</th></tr></thead>
          <tbody>
            <tr v-for="l in saisie.lignes" :key="l.idBcLigne">
              <td><input v-model="l.coche" type="checkbox" class="form-check-input" :aria-label="`Facturer ${l.sku}`"></td>
              <td><span class="cell-main">{{ l.libelle }}</span><span class="cell-sub">{{ l.sku }}</span></td>
              <td class="num">{{ qte(l.qteAccepteeCumulee) }} / {{ qte(l.qteFactureeCumulee) }}</td>
              <td class="num" style="width:8rem">
                <input v-model="l.qte" type="number" min="0" step="0.0001" class="form-control form-control-sm text-end" :disabled="!l.coche"
                       :class="{ 'is-invalid': l.coche && depasseQte(l) }" :aria-label="`Quantité ${l.sku}`">
              </td>
              <td class="num">{{ ariary(l.prixUnitaireHt) }}</td>
              <td class="num" style="width:9rem">
                <input v-model="l.prix" type="number" min="0" step="0.01" class="form-control form-control-sm text-end" :disabled="!l.coche"
                       :class="{ 'is-invalid': l.coche && ecartPrix(l) > 0.02 }" :aria-label="`Prix ${l.sku}`">
              </td>
              <td class="num" style="width:6rem"><input v-model="l.tva" type="number" min="0" max="100" step="0.01" class="form-control form-control-sm text-end" :disabled="!l.coche" :aria-label="`TVA ${l.sku}`"></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="text-muted small">Champ en rouge : hors tolérance (quantité au-delà de l'accepté, prix à plus de 2 %). La facture sera bloquée en litige au rapprochement.</p>

      <h3 class="h6 mt-3">Frais annexes <small class="text-muted">(prévus au BC : {{ ariary(bcChoisi.fraisAnnexesHt) }} HT)</small></h3>
      <div v-for="(f, i) in saisie.frais" :key="i" class="filters">
        <input v-model="f.libelle" class="form-control form-control-sm" placeholder="Libellé (transport, emballage…)" aria-label="Libellé des frais">
        <input v-model="f.montant" type="number" min="0" step="0.01" class="form-control form-control-sm w-auto" placeholder="Montant HT" aria-label="Montant HT">
        <input v-model="f.tva" type="number" min="0" max="100" step="0.01" class="form-control form-control-sm w-auto" aria-label="TVA %">
        <button type="button" class="btn btn-sm btn-outline-secondary" aria-label="Retirer" @click="saisie.frais.splice(i, 1)"><Icon name="trash" /></button>
      </div>
      <button type="button" class="btn btn-sm btn-outline-secondary" @click="ajouterFrais"><Icon name="plus" /> Ligne de frais</button>
    </template>

    <template #pied>
      <span class="me-auto">Total : <strong>{{ ariary(totaux.ht) }}</strong> HT · <strong>{{ ariary(totaux.ttc) }}</strong> TTC</span>
      <button type="button" class="btn btn-outline-secondary" @click="saisie = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="!peutEnvoyer" @click="enregistrer">{{ saisie.envoi ? 'Enregistrement…' : 'Enregistrer la facture' }}</button>
    </template>
  </Modal>
</template>
