<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { facturesApi } from '@/api/appro/factures'
import { avoirsApi } from '@/api/appro/avoirs'
import { qte } from '@/api/appro/stocks'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { dateFr, dateHeure, ariary, aujourdhui } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const props = defineProps({ id: { type: [String, Number], required: true } })
const { peut } = useAuth()
const toast = useToast()
const gerer = peut('appro.factures.gerer')

const f = ref(null)
const erreur = ref('')
const occupe = ref(false)

async function charger() {
  try { f.value = await facturesApi.lire(props.id); erreur.value = '' } catch (e) { erreur.value = e.message }
}
watch(() => props.id, charger)
onMounted(charger)

const etat = computed(() => f.value?.entete.etat)
const imputable = computed(() => ['SAISIE', 'BLOQUEE_LITIGE', 'VALIDEE_A_PAYER', 'PARTIELLEMENT_PAYEE'].includes(etat.value))
const annulable = computed(() => ['SAISIE', 'BLOQUEE_LITIGE', 'VALIDEE_A_PAYER'].includes(etat.value)
  && !f.value.avoirs.length && !f.value.paiements.length)

const TYPES_ECART = { ECART_PRIX: 'Prix', ECART_QUANTITE: 'Quantité', ECART_PRIX_ET_QTE: 'Prix et quantité', AUTRE: 'Frais annexes' }
const ecartPct = (l) => l.prixBc && Number(l.prixBc) > 0 ? (Math.abs(Number(l.prixUnitaireHt) - Number(l.prixBc)) / Number(l.prixBc)) * 100 : 0
const litigeDe = (idLigne) => f.value.litiges.find((x) => x.idLigne === idLigne && x.resolution === 'OUVERT')

async function action(fn, succes) {
  occupe.value = true
  try { f.value = await fn(); if (succes) toast.ok(succes(f.value)) } catch (e) { toast.erreur(e) } finally { occupe.value = false }
}

const rapprocher = () => action(() => facturesApi.rapprocher(props.id),
  (r) => r.entete.etat === 'BLOQUEE_LITIGE' ? `Facture bloquée : ${r.litiges.filter((l) => l.resolution === 'OUVERT').length} écart(s) hors tolérance` : 'Rapprochement conforme : facture validée à payer')

// ------------------------------------------------------------------ Déblocage
const deblocage = ref(null)
function ouvrirDeblocage() { deblocage.value = { mode: f.value.avoirs.length ? 'AVOIR' : 'EXCEPTION', motif: '', justificatif: null, erreur: '', envoi: false } }
async function debloquer() {
  const d = deblocage.value
  d.envoi = true
  d.erreur = ''
  try {
    f.value = await facturesApi.debloquer(props.id, d)
    deblocage.value = null
    toast.ok('Litige levé : facture validée à payer')
  } catch (e) { d.erreur = e.message; d.envoi = false }
}

// ------------------------------------------------------------------ Imputation d'avoir
const imputation = ref(null)
async function ouvrirImputation() {
  imputation.value = { avoirs: null, idAvoir: '', montant: '', erreur: '', envoi: false }
  try {
    const r = await avoirsApi.lister({ idTiers: f.value.entete.idTiers, imputables: true, size: 100 })
    imputation.value.avoirs = r.content
  } catch (e) { imputation.value.avoirs = []; imputation.value.erreur = e.message }
}
const avoirChoisi = computed(() => imputation.value?.avoirs?.find((a) => a.id === Number(imputation.value.idAvoir)) || null)
watch(avoirChoisi, (a) => {
  if (!a) return
  imputation.value.montant = a.typeAvoir === 'QUANTITE' ? Number(a.montantTtc) : Math.min(Number(a.resteAImputer), Number(f.value.entete.resteAPayer))
})
async function imputer() {
  const i = imputation.value
  i.envoi = true
  i.erreur = ''
  try {
    await avoirsApi.imputer(i.idAvoir, f.value.entete.id, avoirChoisi.value.typeAvoir === 'FINANCIER' ? Number(i.montant) : null)
    imputation.value = null
    toast.ok('Avoir imputé')
    charger()
  } catch (e) { i.erreur = e.message; i.envoi = false }
}

// ------------------------------------------------------------------ Annulation
const annulation = ref(null)
async function annuler() {
  annulation.value.envoi = true
  try {
    f.value = await facturesApi.annuler(props.id, annulation.value.motif)
    annulation.value = null
    toast.ok('Facture annulée')
  } catch (e) { annulation.value.erreur = e.message; annulation.value.envoi = false }
}
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!f" />
  <template v-else>
    <PageHeader :titre="`Facture ${f.entete.reference}`" retour="/appro/factures" retour-libelle="Factures fournisseurs">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <Statut type="facture" :valeur="f.entete.etat" />
          {{ f.entete.fournisseur }} — n° {{ f.entete.numeroFournisseur }} du {{ dateFr(f.entete.dateFacture) }}
          · <RouterLink :to="`/appro/commandes/${f.entete.idBc}`">{{ f.entete.referenceBc }}</RouterLink>
        </p>
      </template>
      <a :href="facturesApi.pdfUrl(f.entete.id)" target="_blank" rel="noopener" class="btn btn-light"><Icon name="download" /> PDF</a>
      <template v-if="gerer">
        <button v-if="etat === 'SAISIE'" type="button" class="btn btn-primary" :disabled="occupe" @click="rapprocher"><Icon name="scale" /> Rapprocher (3 pièces)</button>
        <button v-if="etat === 'BLOQUEE_LITIGE'" type="button" class="btn btn-primary" :disabled="occupe || !f.peutDebloquer"
                :title="f.motifInterdictionDeblocage || ''" @click="ouvrirDeblocage"><Icon name="key" /> Lever le litige</button>
        <button v-if="imputable && Number(f.entete.resteAPayer) > 0" type="button" class="btn btn-outline-secondary" :disabled="occupe" @click="ouvrirImputation"><Icon name="swap" /> Imputer un avoir</button>
        <button v-if="annulable" type="button" class="btn btn-outline-danger" :disabled="occupe" @click="annulation = { motif: '', erreur: '', envoi: false }">Annuler</button>
      </template>
    </PageHeader>

    <div v-if="etat === 'BLOQUEE_LITIGE' && f.motifInterdictionDeblocage" class="alert alert-warning"><Icon name="shield" /> {{ f.motifInterdictionDeblocage }}</div>

    <div class="split">
      <section class="panel">
        <div class="panel-head"><h2>Lignes</h2></div>
        <div class="table-responsive">
          <table class="table">
            <thead><tr><th>Désignation</th><th class="num">Qté</th><th class="num">PU HT</th><th class="num">PU BC</th><th class="num">Accepté / facturé (BC)</th><th class="num">Montant HT</th><th class="num">TTC</th></tr></thead>
            <tbody>
              <tr v-for="l in f.lignes" :key="l.id" :class="{ 'table-danger': litigeDe(l.id) }">
                <td>
                  <span class="cell-main">{{ l.libelle }}</span>
                  <span class="cell-sub">{{ l.typeLigne === 'FRAIS' ? 'Frais annexes' : l.sku }} · TVA {{ l.tauxTva }} %</span>
                  <span v-if="litigeDe(l.id)" class="cell-sub text-danger">{{ litigeDe(l.id).motif }}</span>
                </td>
                <td class="num">{{ qte(l.qte) }}</td>
                <td class="num">{{ ariary(l.prixUnitaireHt) }}</td>
                <td class="num">
                  <template v-if="l.prixBc !== null">{{ ariary(l.prixBc) }}<span v-if="ecartPct(l) > 0" class="cell-sub" :class="{ 'text-danger': ecartPct(l) > 2 }">écart {{ ecartPct(l).toFixed(2) }} %</span></template>
                  <template v-else>—</template>
                </td>
                <td class="num">{{ l.qteAccepteeCumulee !== null ? `${qte(l.qteAccepteeCumulee)} / ${qte(l.qteFactureeCumulee)}` : '—' }}</td>
                <td class="num">{{ ariary(l.montantHt) }}</td>
                <td class="num">{{ ariary(l.montantTtc) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head"><h2>Facture</h2></div>
        <div class="panel-body">
          <dl class="facts" style="grid-template-columns:1fr">
            <div><dt>Échéance</dt><dd :class="{ 'text-danger': ['VALIDEE_A_PAYER', 'PARTIELLEMENT_PAYEE'].includes(etat) && f.entete.dateEcheance < aujourdhui() }">{{ dateFr(f.entete.dateEcheance) }}</dd></div>
            <div><dt>Total HT</dt><dd>{{ ariary(f.entete.totalHt) }}</dd></div>
            <div><dt>TVA</dt><dd>{{ ariary(f.entete.totalTva) }}</dd></div>
            <div><dt>Total TTC</dt><dd>{{ ariary(f.entete.totalTtc) }}</dd></div>
            <div><dt>Reste à payer</dt><dd style="font-size:1.25rem">{{ ariary(f.entete.resteAPayer) }}</dd></div>
            <div><dt>Saisie</dt><dd>{{ f.entete.saisiePar }} · {{ dateHeure(f.entete.dateCreation) }}</dd></div>
          </dl>
        </div>
      </section>
    </div>

    <section v-if="f.litiges.length" class="panel">
      <div class="panel-head"><h2>Litiges</h2></div>
      <div class="table-responsive">
        <table class="table table-sm">
          <thead><tr><th>Écart</th><th>Détail / motif</th><th>Résolution</th><th>Par</th><th>Ouvert le</th></tr></thead>
          <tbody>
            <tr v-for="l in f.litiges" :key="l.id">
              <td>{{ TYPES_ECART[l.typeEcart] || l.typeEcart }}</td>
              <td>
                {{ l.motif }}
                <span v-if="l.motifResolution" class="cell-sub">Levée : {{ l.motifResolution }}</span>
                <span v-if="l.idDocumentJustificatif" class="cell-sub">Justificatif #{{ l.idDocumentJustificatif }}</span>
              </td>
              <td><Statut type="litige" :valeur="l.resolution" /></td>
              <td>{{ l.debloquePar || '—' }}<span v-if="l.dateResolution" class="cell-sub">{{ dateHeure(l.dateResolution) }}</span></td>
              <td class="nowrap">{{ dateHeure(l.dateOuverture) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <div class="split">
      <section class="panel">
        <div class="panel-head"><h2>Avoirs imputés</h2></div>
        <p v-if="!f.avoirs.length" class="panel-body text-muted">Aucun avoir imputé.</p>
        <table v-else class="table table-sm">
          <tbody>
            <tr v-for="a in f.avoirs" :key="a.idAvoir">
              <td><span class="cell-main">{{ a.referenceAvoir }}</span><span class="cell-sub">{{ a.typeAvoir === 'QUANTITE' ? 'Quantité' : 'Financier' }} · {{ dateHeure(a.dateImputation) }}</span></td>
              <td class="num">{{ ariary(a.montant) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>Paiements</h2></div>
        <p v-if="!f.paiements.length" class="panel-body text-muted">Aucun paiement.</p>
        <table v-else class="table table-sm">
          <tbody>
            <tr v-for="p in f.paiements" :key="p.idPaiement">
              <td><span class="cell-main">{{ p.referencePaiement }}</span><span class="cell-sub">{{ dateFr(p.date) }} · {{ p.mode }}</span></td>
              <td class="num">{{ ariary(p.montant) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  </template>

  <!-- Lever le litige -->
  <Modal v-if="deblocage" titre="Lever le litige" @fermer="deblocage = null">
    <div v-if="deblocage.erreur" class="alert alert-danger">{{ deblocage.erreur }}</div>
    <div class="form-check">
      <input id="deb-avoir" v-model="deblocage.mode" class="form-check-input" type="radio" value="AVOIR">
      <label class="form-check-label" for="deb-avoir">Par avoir — les avoirs imputés couvrent les écarts (quantités re-rapprochées, surfacturation couverte par avoir financier)</label>
    </div>
    <div class="form-check mb-3">
      <input id="deb-exc" v-model="deblocage.mode" class="form-check-input" type="radio" value="EXCEPTION">
      <label class="form-check-label" for="deb-exc">Par exception motivée, avec justificatif</label>
    </div>
    <label class="form-label" for="deb-motif">Motif{{ deblocage.mode === 'EXCEPTION' ? '' : ' (facultatif)' }}</label>
    <textarea id="deb-motif" v-model="deblocage.motif" class="form-control" rows="3" />
    <template v-if="deblocage.mode === 'EXCEPTION'">
      <label class="form-label mt-2" for="deb-pj">Justificatif</label>
      <input id="deb-pj" type="file" class="form-control" @change="(e) => (deblocage.justificatif = e.target.files[0] || null)">
    </template>
    <template #pied>
      <button type="button" class="btn btn-outline-secondary" @click="deblocage = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="deblocage.envoi || (deblocage.mode === 'EXCEPTION' && (!deblocage.motif.trim() || !deblocage.justificatif))" @click="debloquer">
        {{ deblocage.envoi ? 'Envoi…' : 'Lever le litige' }}
      </button>
    </template>
  </Modal>

  <!-- Imputer un avoir -->
  <Modal v-if="imputation" titre="Imputer un avoir" @fermer="imputation = null">
    <div v-if="imputation.erreur" class="alert alert-danger">{{ imputation.erreur }}</div>
    <Chargement v-if="imputation.avoirs === null" />
    <p v-else-if="!imputation.avoirs.length" class="text-muted">Aucun avoir imputable pour ce fournisseur.</p>
    <template v-else>
      <label class="form-label" for="imp-av">Avoir</label>
      <select id="imp-av" v-model="imputation.idAvoir" class="form-select">
        <option value="">Choisir…</option>
        <option v-for="a in imputation.avoirs" :key="a.id" :value="a.id">
          {{ a.reference }} — {{ a.typeAvoir === 'QUANTITE' ? 'Quantité' : 'Financier' }}, reste {{ ariary(a.resteAImputer) }}
        </option>
      </select>
      <template v-if="avoirChoisi">
        <p v-if="avoirChoisi.typeAvoir === 'QUANTITE'" class="text-muted small mt-2">
          Un avoir quantité s'impute en totalité ({{ ariary(avoirChoisi.montantTtc) }}) sur une facture contenant les mêmes articles.
        </p>
        <template v-else>
          <label class="form-label mt-2" for="imp-mt">Montant à imputer (reste à payer : {{ ariary(f.entete.resteAPayer) }})</label>
          <input id="imp-mt" v-model="imputation.montant" type="number" min="0.01" step="0.01" class="form-control">
        </template>
      </template>
    </template>
    <template #pied>
      <button type="button" class="btn btn-outline-secondary" @click="imputation = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="imputation.envoi || !avoirChoisi || (avoirChoisi.typeAvoir === 'FINANCIER' && !(Number(imputation.montant) > 0))" @click="imputer">Imputer</button>
    </template>
  </Modal>

  <!-- Annulation -->
  <Modal v-if="annulation" titre="Annuler la facture" @fermer="annulation = null">
    <div v-if="annulation.erreur" class="alert alert-danger">{{ annulation.erreur }}</div>
    <label class="form-label" for="ann-motif">Motif</label>
    <textarea id="ann-motif" v-model="annulation.motif" class="form-control" rows="3" />
    <template #pied>
      <button type="button" class="btn btn-outline-secondary" @click="annulation = null">Retour</button>
      <button type="button" class="btn btn-danger" :disabled="annulation.envoi || !annulation.motif.trim()" @click="annuler">Annuler la facture</button>
    </template>
  </Modal>
</template>
