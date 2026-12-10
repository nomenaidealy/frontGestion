<script setup>
// Comparateur global d'une consultation (P3, RG-CON-01..12) : classement pondéré, matrice par ligne,
// dérogation, transmission Finance, avis budgétaire, niveau et décision d'arbitrage.
// Les boutons suivent strictement workflow.actions : le back reste seul juge des droits (RG-DRT-A01/A02).
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuth } from '@/composables/useAuth'
import {
  consultationsApi, PROFILS, MOTIFS_DEROGATION, AVIS_FINANCE, CHOIX_ARBITRAGE, NIVEAUX_ARBITRAGE,
} from '@/api/appro/consultations'
import { entrepotsApi } from '@/api/appro/referentiels'
import { qte } from '@/api/appro/stocks'
import { useToast } from '@/composables/useToast'
import { ariary, dateFr, dateHeure } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Vide from '@/components/ui/Vide.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const props = defineProps({ id: { type: [String, Number], required: true } })
const toast = useToast()
const route = useRoute()
const { a, currentUser } = useAuth()
const estRespAppro = a('ResponsableAppro')

const comp = ref(null)   // ComparateurGlobalDto
const c = ref(null)      // ConsultationDetailDto (dérogation, justification…)
const erreur = ref('')
const bcGeneres = ref([]) // résultat du dernier arbitrage
const choixLots = reactive({}) // ALLOTISSEMENT : idConsultationLigne -> idProformaLigne

async function charger() {
  try {
    const [cmp, det] = await Promise.all([consultationsApi.comparateur(props.id), consultationsApi.lire(props.id)])
    comp.value = cmp
    c.value = det
    Object.keys(choixLots).forEach((k) => delete choixLots[k])
    for (const l of cmp.matrice || []) {
      const retenue = l.offres.find((o) => o.retenue)
      choixLots[l.idConsultationLigne] = retenue ? retenue.idProformaLigne : l.idProformaLigneMeilleure
    }
    erreur.value = ''
  } catch (e) { erreur.value = e.message }
}
watch(() => props.id, () => { bcGeneres.value = []; charger() })
// « Arbitrer » depuis la fiche consultation : ouvre directement la modale d'arbitrage si elle est permise
onMounted(async () => {
  await charger()
  if (route.query.arbitrer && comp.value?.workflow?.actions?.peutArbitrer) ouvrirArbitrage()
})

const wf = computed(() => comp.value?.workflow || {})
const actions = computed(() => wf.value.actions || {})
const avis = computed(() => wf.value.avisCourant || null)
// Aperçu en direct de l'enveloppe touchée (unité d'imputation × exercice × nature), visible avant l'avis
const bud = computed(() => wf.value.budget || null)
const NATURES_BUDGET = { APPROVISIONNEMENT: 'Approvisionnement', INVESTISSEMENT: 'Investissement' }
const budgetInsuffisant = computed(() => !!bud.value && (!bud.value.budgetExistant || Number(bud.value.disponibleApres) < 0))
const fournisseurs = computed(() => [...(comp.value?.classement || [])].sort((a, b) => (a.rang ?? 99) - (b.rang ?? 99)))
const recommandee = computed(() => fournisseurs.value.find((o) => o.idProforma === wf.value.idProformaRecommandee) || null)
const allotissement = computed(() => comp.value?.mode === 'ALLOTISSEMENT')
const attenteRespAppro = computed(() => comp.value?.etat === 'EN_ATTENTE_FINANCE' && !!avis.value)
// Séparation des tâches (RG-DRT-A02 n°4-5) : le Resp. Appro acheteur ou demandeur ne peut pas arbitrer.
// Affiché dès l'ouverture, pour qu'il sache d'avance que l'arbitrage reviendra à un autre Resp. Appro ou au DG.
const conflitArbitrage = computed(() => {
  const w = wf.value
  if (!w?.autoActe || !estRespAppro || !['OUVERTE', 'COMPAREE', 'EN_ATTENTE_FINANCE'].includes(comp.value?.etat)) return null
  const estAcheteur = c.value?.idAcheteur != null && c.value?.idAcheteur === currentUser.value?.id
  if (estAcheteur && w.autoDemande) return "l'acheteur et le demandeur"
  return estAcheteur ? "l'acheteur" : 'le demandeur'
})
const derogationManquante = computed(() => wf.value.derogationRequise && !c.value?.derogation)

const deux = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const avisLib = (a) => AVIS_FINANCE[a]?.[0] || a
const avisTon = (a) => AVIS_FINANCE[a]?.[1] || ''
const cellule = (ligne, idProforma) => ligne.offres.find((o) => o.idProforma === idProforma)

// ------------------------------------------------------------------ Dérogation
const derog = ref(null)
function ouvrirDerogation() {
  derog.value = { motif: c.value.motifDerogation || '', justification: c.value.justificationDerogation || '', fichier: null, erreur: '', envoi: false }
}
async function enregistrerDerogation(active) {
  const d = derog.value
  if (active && (!d.motif || !d.justification.trim())) { d.erreur = 'Le motif et la justification écrite sont obligatoires.'; return }
  d.envoi = true
  try {
    const corps = active ? { derogation: true, motif: d.motif, justification: d.justification.trim() } : { derogation: false, motif: null, justification: null }
    await consultationsApi.definirDerogation(comp.value.idConsultation, corps, active ? d.fichier : null)
    toast.ok(active ? 'Dérogation enregistrée' : 'Dérogation retirée')
    derog.value = null
    charger()
  } catch (e) { d.erreur = e.message; d.envoi = false }
}

// ------------------------------------------------------------------ Comparer (pondérations)
const cmp = ref(null)
const sommeCmp = computed(() => cmp.value ? [cmp.value.wPrix, cmp.value.wDelai, cmp.value.wPaiement, cmp.value.wQualite].reduce((s, x) => s + (Number(x) || 0), 0) : 0)
function ouvrirComparer() {
  const p = comp.value.poids || {}
  const w = [p.prix, p.delai, p.paiement, p.qualite].map((x) => Number(x ?? 0))
  const profil = Object.entries(PROFILS).find(([, x]) => x.poids.join() === w.join())
  cmp.value = { profil: profil ? profil[0] : (w.some(Boolean) ? 'PERSONNALISE' : 'EQUILIBRE'), wPrix: w[0], wDelai: w[1], wPaiement: w[2], wQualite: w[3], erreur: '', envoi: false }
  if (!w.some(Boolean)) choisirProfil()
}
function choisirProfil() {
  const p = PROFILS[cmp.value.profil]
  if (p) [cmp.value.wPrix, cmp.value.wDelai, cmp.value.wPaiement, cmp.value.wQualite] = p.poids
}
async function lancerComparaison() {
  const m = cmp.value
  m.envoi = true
  try {
    const corps = m.profil === 'PERSONNALISE'
      ? { wPrix: m.wPrix, wDelai: m.wDelai, wPaiement: m.wPaiement, wQualite: m.wQualite }
      : { profil: m.profil }
    await consultationsApi.comparer(comp.value.idConsultation, corps)
    toast.ok('Comparaison calculée')
    cmp.value = null
    charger()
  } catch (e) { m.erreur = e.message; m.envoi = false }
}

// ------------------------------------------------------------------ Transmission Finance
const trans = ref(null)
async function transmettre() {
  const t = trans.value
  t.envoi = true
  try {
    await consultationsApi.transmettreFinance(comp.value.idConsultation, t.motif.trim() || null)
    toast.ok('Consultation transmise à la Finance')
    trans.value = null
    charger()
  } catch (e) { t.erreur = e.message; t.envoi = false }
}

// ------------------------------------------------------------------ Avis Finance
const avisForm = ref(null)
async function emettreAvis() {
  const a = avisForm.value
  if (!a.avis || !a.motif.trim()) { a.erreur = 'L’avis et son motif sont obligatoires.'; return }
  a.envoi = true
  try {
    await consultationsApi.emettreAvisFinance(comp.value.idConsultation, a.avis, a.motif.trim())
    toast.ok('Avis Finance enregistré')
    avisForm.value = null
    charger()
  } catch (e) { a.erreur = e.message; a.envoi = false }
}

// ------------------------------------------------------------------ Arbitrage
const arb = ref(null)
const depots = ref([])
async function ouvrirArbitrage() {
  arb.value = { choix: 'RECOMMANDE', idProforma: null, motif: '', derogationApprouvee: false, idDepot: null, erreur: '', envoi: false }
  if (!depots.value.length) {
    try { depots.value = (await entrepotsApi.depots()).filter((d) => d.actif !== false) } catch (e) { arb.value.erreur = e.message }
  }
}
const autresOffres = computed(() => fournisseurs.value.filter((o) => o.idProforma !== wf.value.idProformaRecommandee))
const lotsChoisis = computed(() => (comp.value?.matrice || []).map((l) => {
  const o = l.offres.find((x) => x.idProformaLigne === choixLots[l.idConsultationLigne])
  return { ligne: l, offre: o }
}))
const montantLots = computed(() => lotsChoisis.value.reduce((s, x) => s + Number(x.offre?.montantHt || 0), 0))

async function arbitrer() {
  const a = arb.value
  a.erreur = ''
  if (!a.motif.trim()) { a.erreur = 'Le motif de la décision est obligatoire.'; return }
  const req = { choix: a.choix, idProforma: null, lignesRetenues: null, motif: a.motif.trim(), derogationApprouvee: c.value.derogation ? a.derogationApprouvee : null, idDepot: a.idDepot }
  if (a.choix === 'RECOMMANDE') req.idProforma = wf.value.idProformaRecommandee
  if (a.choix === 'AUTRE' && !allotissement.value) {
    if (!a.idProforma) { a.erreur = 'Choisissez la pro-forma retenue.'; return }
    req.idProforma = a.idProforma
  }
  if (a.choix === 'AUTRE' && allotissement.value) {
    if (lotsChoisis.value.some((x) => !x.offre)) { a.erreur = 'Choisissez une offre pour chaque ligne dans la matrice.'; return }
    req.lignesRetenues = lotsChoisis.value.map((x) => x.offre.idProformaLigne)
  }
  a.envoi = true
  try {
    const res = await consultationsApi.arbitrer(comp.value.idConsultation, req)
    bcGeneres.value = res.bonsCommande || []
    toast.ok(bcGeneres.value.length
      ? `Arbitrage enregistré : ${bcGeneres.value.map((b) => b.reference).join(', ')} généré(s)`
      : 'Décision d’arbitrage enregistrée')
    arb.value = null
    charger()
  } catch (e) { a.erreur = e.message; a.envoi = false }
}

// ------------------------------------------------------------------ Escalade DG
const esc = ref(null)
async function escalader() {
  const e = esc.value
  if (!e.motif.trim()) { e.erreur = 'Le motif est obligatoire.'; return }
  e.envoi = true
  try {
    await consultationsApi.definirArbitrageDg(comp.value.idConsultation, true, e.motif.trim())
    toast.ok('Arbitrage DG exigé pour cette consultation')
    esc.value = null
    charger()
  } catch (err) { e.erreur = err.message; e.envoi = false }
}
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!comp || !c" />
  <template v-else>
    <PageHeader :titre="`Comparateur ${comp.reference}`" :retour="`/appro/consultations/${comp.idConsultation}`" retour-libelle="Fiche consultation">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <span v-if="attenteRespAppro" class="status wait">En attente d'arbitrage Resp. Appro</span>
          <Statut v-else type="consultation" :valeur="comp.etat" />
          {{ comp.objet }} · {{ allotissement ? 'Allotissement' : 'Global' }}
        </p>
      </template>
      <button v-if="actions.peutDeroger" type="button" class="btn btn-light" @click="ouvrirDerogation">Dérogation</button>
      <button v-if="actions.peutEscaladerDg" type="button" class="btn btn-light" @click="esc = { motif: '', erreur: '', envoi: false }">Exiger arbitrage DG</button>
      <button v-if="actions.peutComparer" type="button" class="btn btn-light" @click="ouvrirComparer"><Icon name="scale" /> Comparer</button>
      <button v-if="actions.peutTransmettreFinance" type="button" class="btn btn-primary" @click="trans = { motif: '', erreur: '', envoi: false }"><Icon name="send" /> Transmettre à la Finance</button>
      <button v-if="actions.peutEmettreAvis" type="button" class="btn btn-primary" @click="avisForm = { avis: '', motif: '', erreur: '', envoi: false }"><Icon name="wallet" /> Émettre l'avis Finance</button>
      <button v-if="actions.peutArbitrer" type="button" class="btn btn-primary" @click="ouvrirArbitrage"><Icon name="check" /> Arbitrer</button>
    </PageHeader>

    <!-- Résultat du dernier arbitrage : BC générés (C3) -->
    <div v-if="bcGeneres.length" class="alert alert-success">
      <b>Bon(s) de commande généré(s) :</b>
      <ul class="mb-0 mt-2">
        <li v-for="b in bcGeneres" :key="b.id">
          <RouterLink :to="`/appro/commandes/${b.id}`">{{ b.reference }}</RouterLink>
          — {{ ariary(b.montantHt) }} HT ({{ ariary(b.montantTtc) }} TTC)
        </li>
      </ul>
    </div>

    <!-- Nombre d'offres & dérogation (RG-CON-01..02) -->
    <div class="alert" :class="wf.conditionOffresRemplie ? 'alert-light' : 'alert-warning'">
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
        <span>
          <b>{{ wf.nbProformas }} / {{ wf.minProformasRequis }}</b> pro-formas requises.
          <template v-if="derogationManquante"> Nombre insuffisant : une dérogation motivée est obligatoire avant de poursuivre.</template>
          <template v-else-if="c.derogation"> Dérogation <b>{{ MOTIFS_DEROGATION[c.motifDerogation] || c.motifDerogation }}</b> : {{ c.justificationDerogation }}</template>
        </span>
        <button v-if="derogationManquante && actions.peutDeroger" type="button" class="btn btn-sm btn-warning" @click="ouvrirDerogation">Dérogation</button>
      </div>
    </div>

    <div v-if="conflitArbitrage && !actions.peutArbitrer" class="alert alert-light small py-2">
      Vous êtes {{ conflitArbitrage }} : l'arbitrage revient à un autre Responsable Appro ou au DG.
    </div>

    <div class="grid-2" style="margin-bottom:18px">
      <!-- Niveau d'arbitrage (RG-CON-10) -->
      <section class="panel">
        <div class="panel-head"><h2>Niveau d'arbitrage</h2></div>
        <div class="panel-body">
          <dl class="facts">
            <div><dt>Décideur requis</dt><dd>{{ NIVEAUX_ARBITRAGE[wf.niveauArbitrageRequis] || wf.niveauArbitrageRequis || '—' }}</dd></div>
            <div><dt>Seuil d'arbitrage DG</dt><dd>{{ ariary(wf.seuilArbitrageDgAr) }} HT</dd></div>
            <div><dt>Offre recommandée</dt><dd>{{ recommandee?.fournisseur || '—' }}<template v-if="wf.montantRecommandeHt"> — {{ ariary(wf.montantRecommandeHt) }} HT</template></dd></div>
          </dl>
          <ul v-if="wf.motifsNiveau?.length" class="small mt-2 mb-0">
            <li v-for="(m, i) in wf.motifsNiveau" :key="i">{{ m }}</li>
          </ul>
          <p v-else-if="wf.niveauArbitrageRequis === 'RESP_APPRO'" class="small muted mt-2 mb-0">Achat courant sous le seuil, sans avis défavorable ni conflit : arbitrage par le Responsable Appro.</p>
        </div>
      </section>

      <!-- Avis Finance (RG-CON-07..09) -->
      <section class="panel">
        <div class="panel-head"><h2>Avis Finance</h2></div>
        <div v-if="!avis" class="panel-body">
          <p class="muted small">Aucun avis émis pour le moment. Situation actuelle du budget concerné :</p>
          <template v-if="bud">
            <p class="small mb-2">
              Budget <b>{{ NATURES_BUDGET[bud.natureRetenue] || bud.natureRetenue }}</b> · {{ bud.uniteLibelle || bud.uniteCode }} ({{ bud.uniteCode }}) · exercice {{ bud.exercice }}
            </p>
            <dl class="facts">
              <div><dt>Budget validé</dt><dd>{{ bud.budgetExistant ? ariary(bud.budgetValide) : 'Aucun' }}</dd></div>
              <div><dt>Engagé (BC)</dt><dd>{{ ariary(bud.engage) }}</dd></div>
              <div><dt>Disponible</dt><dd>{{ ariary(bud.disponible) }}</dd></div>
              <div><dt>Offre recommandée HT</dt><dd>{{ ariary(bud.montantAchatHt) }}</dd></div>
              <div><dt>Disponible après</dt><dd :style="Number(bud.disponibleApres) < 0 ? 'color:var(--sirh-danger)' : ''">{{ ariary(bud.disponibleApres) }}</dd></div>
            </dl>
            <div v-for="(a, i) in bud.alertes" :key="i" class="alert alert-warning small mt-2 mb-0">{{ a }}</div>
          </template>
        </div>
        <div v-else class="panel-body">
          <p class="d-flex flex-wrap align-items-center gap-2">
            <span class="status" :class="avisTon(avis.avis)">{{ avisLib(avis.avis) }}</span>
            <span class="small muted">le {{ dateHeure(avis.dateAvis) }}<template v-if="avis.mentionDelegation"> · {{ avis.mentionDelegation }}</template></span>
          </p>
          <p class="small">{{ avis.motif }}</p>
          <p v-if="bud" class="small muted mb-2">Situation au moment de l'avis · budget {{ NATURES_BUDGET[bud.natureRetenue] || bud.natureRetenue }} · {{ bud.uniteCode }} · {{ bud.exercice }}</p>
          <dl class="facts">
            <div><dt>Budget validé</dt><dd>{{ ariary(avis.budget) }}</dd></div>
            <div><dt>Engagé</dt><dd>{{ ariary(avis.engage) }}</dd></div>
            <div><dt>Disponible avant</dt><dd>{{ ariary(avis.disponibleAvant) }}</dd></div>
            <div><dt>Montant de l'achat HT</dt><dd>{{ ariary(avis.montantAchatHt) }}</dd></div>
            <div><dt>Disponible après</dt><dd :style="Number(avis.disponibleApres) < 0 ? 'color:var(--sirh-danger)' : ''">{{ ariary(avis.disponibleApres) }}</dd></div>
          </dl>
        </div>
      </section>
    </div>

    <!-- Classement global (RG-CON-04..06) -->
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>Classement des offres</h2>
          <p v-if="comp.poids?.prix != null">Pondérations : prix {{ deux(comp.poids.prix) }} · délai {{ deux(comp.poids.delai) }} · paiement {{ deux(comp.poids.paiement) }} · qualité {{ deux(comp.poids.qualite) }}</p>
          <p v-else>Pas encore comparée : lancez une comparaison pour obtenir les scores.</p>
        </div>
      </div>
      <Vide v-if="!fournisseurs.length" titre="Aucune offre" texte="Saisissez les pro-formas depuis la fiche consultation." />
      <div v-else class="table-responsive">
        <table class="table">
          <thead>
            <tr>
              <th>Rang</th><th>Fournisseur</th><th class="num">Montant HT</th><th class="num">TTC</th><th class="num">Livraison</th><th class="num">Paiement</th><th class="num">Qualité</th>
              <th class="num" title="Sous-score prix (0–1)">S prix</th><th class="num" title="Sous-score délai (0–1)">S délai</th>
              <th class="num" title="Sous-score paiement (0–1)">S paiement</th><th class="num" title="Sous-score qualité (0–1)">S qualité</th><th class="num">Score</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="o in fournisseurs" :key="o.idProforma">
              <tr :class="{ 'table-primary': o.recommandee }">
                <td>{{ o.rang ?? '—' }}</td>
                <td>
                  <span class="cell-main">{{ o.fournisseur }}</span>
                  <span class="cell-sub">{{ o.refDevis || o.fournisseurCode }}<template v-if="o.dateValidite"> · valable jusqu'au {{ dateFr(o.dateValidite) }}</template></span>
                  <span class="d-flex flex-wrap gap-1 mt-2">
                    <span v-if="o.recommandee" class="status ok">Recommandée</span>
                    <span v-if="o.retenue" class="status brand">Retenue</span>
                    <span v-if="o.expiree" class="status ko">Expirée</span>
                    <a v-if="o.documentUrl" :href="o.documentUrl" target="_blank" rel="noopener" class="small">Devis</a>
                  </span>
                </td>
                <td class="num">{{ ariary(o.montantTotalHt) }}<span v-if="Number(o.fraisAnnexes)" class="cell-sub">dont frais {{ ariary(o.fraisAnnexes) }}</span></td>
                <td class="num">{{ ariary(o.montantTotalTtc) }}</td>
                <td class="num">{{ o.delaiLivraison }} j</td>
                <td class="num">{{ o.delaiPaiement }} j</td>
                <td class="num">{{ deux(o.noteQualite) }} / 20</td>
                <td class="num">{{ deux(o.sPrix) }}</td>
                <td class="num">{{ deux(o.sDelai) }}</td>
                <td class="num">{{ deux(o.sPaiement) }}</td>
                <td class="num">{{ deux(o.sQualite) }}</td>
                <td class="num"><b>{{ deux(o.scoreGlobal) }}</b></td>
              </tr>
              <tr v-if="o.avantages?.length || o.inconvenients?.length || o.bilan" :class="{ 'table-primary': o.recommandee }">
                <td></td>
                <td colspan="11" class="small">
                  <div class="grid-2" style="gap:8px">
                    <ul class="list-unstyled m-0">
                      <li v-for="(a, i) in o.avantages" :key="`a${i}`" style="color:var(--sirh-success)">✓ {{ a }}</li>
                    </ul>
                    <ul class="list-unstyled m-0">
                      <li v-for="(x, i) in o.inconvenients" :key="`i${i}`" style="color:var(--sirh-danger)">✗ {{ x }}</li>
                    </ul>
                  </div>
                  <p v-if="!o.avantages?.length && !o.inconvenients?.length && o.bilan" class="m-0">{{ o.bilan }}</p>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Matrice par ligne -->
    <section v-if="comp.matrice?.length && fournisseurs.length" class="panel" style="margin-top:18px">
      <div class="panel-head">
        <div>
          <h2>Matrice par ligne</h2>
          <p>Prix unitaire, montant et score de chaque offre par article. <template v-if="allotissement && actions.peutArbitrer">Cochez l'offre retenue par ligne pour un arbitrage « Autre offre ».</template></p>
        </div>
      </div>
      <div class="table-responsive">
        <table class="table">
          <thead>
            <tr>
              <th>Article</th><th class="num">Quantité</th>
              <th v-for="o in fournisseurs" :key="o.idProforma" class="num">{{ o.fournisseur }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="l in comp.matrice" :key="l.idConsultationLigne">
              <td><span class="cell-main">{{ l.article }}</span><span class="cell-sub">{{ l.articleSku }}</span></td>
              <td class="num">{{ qte(l.quantite) }} {{ l.unite }}</td>
              <td v-for="o in fournisseurs" :key="o.idProforma" class="num"
                  :style="cellule(l, o.idProforma)?.meilleure ? 'background:var(--sirh-success-soft)' : ''">
                <template v-if="cellule(l, o.idProforma)">
                  <label v-if="allotissement && actions.peutArbitrer" class="d-flex align-items-center justify-content-end gap-1" style="cursor:pointer">
                    <input v-model="choixLots[l.idConsultationLigne]" type="radio" class="form-check-input m-0"
                           :name="`lot-${l.idConsultationLigne}`" :value="cellule(l, o.idProforma).idProformaLigne"
                           :aria-label="`Retenir ${o.fournisseur} pour ${l.article}`">
                    <b>{{ ariary(cellule(l, o.idProforma).prixUnitaireHt) }}</b>
                  </label>
                  <b v-else>{{ ariary(cellule(l, o.idProforma).prixUnitaireHt) }}</b>
                  <span class="cell-sub">{{ ariary(cellule(l, o.idProforma).montantHt) }} HT · score {{ deux(cellule(l, o.idProforma).scoreLigne) }}</span>
                  <span class="d-flex justify-content-end gap-1">
                    <span v-if="cellule(l, o.idProforma).meilleure" class="status ok">Meilleure</span>
                    <span v-if="cellule(l, o.idProforma).retenue" class="status brand">Retenue</span>
                  </span>
                </template>
                <span v-else class="muted">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- ============================== Modales ============================== -->

    <Modal v-if="derog" titre="Dérogation au nombre de pro-formas" @fermer="derog = null">
      <div v-if="derog.erreur" class="alert alert-danger">{{ derog.erreur }}</div>
      <p class="small">{{ wf.nbProformas }} offre(s) reçue(s) pour {{ wf.minProformasRequis }} requises (RG-CON-02). Une dérogation autre que « Petit montant » impose l'arbitrage du DG.</p>
      <div class="form-grid">
        <div class="full">
          <label class="form-label" for="dg-motif">Motif</label>
          <select id="dg-motif" v-model="derog.motif" class="form-select">
            <option value="" disabled>Choisir…</option>
            <option v-for="(lib, k) in MOTIFS_DEROGATION" :key="k" :value="k">{{ lib }}</option>
          </select>
        </div>
        <div class="full">
          <label class="form-label" for="dg-just">Justification écrite (obligatoire)</label>
          <textarea id="dg-just" v-model="derog.justification" rows="3" class="form-control"></textarea>
        </div>
        <div class="full">
          <label class="form-label" for="dg-pj">Justificatif (facultatif)</label>
          <input id="dg-pj" type="file" accept="application/pdf,image/*" class="form-control" @change="(e) => (derog.fichier = e.target.files[0] || null)">
        </div>
      </div>
      <template #pied>
        <button v-if="c.derogation" type="button" class="btn btn-outline-danger" style="margin-right:auto" :disabled="derog.envoi" @click="enregistrerDerogation(false)">Retirer la dérogation</button>
        <button type="button" class="btn btn-light" @click="derog = null">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="derog.envoi" @click="enregistrerDerogation(true)">Enregistrer</button>
      </template>
    </Modal>

    <Modal v-if="cmp" titre="Comparer les offres" @fermer="cmp = null">
      <div v-if="cmp.erreur" class="alert alert-danger">{{ cmp.erreur }}</div>
      <p class="small">Score sur 100 : prix et délai de livraison (plus bas = mieux), délai de paiement (plus long = mieux), note qualité.</p>
      <div class="form-grid">
        <div class="full">
          <label class="form-label" for="cmp-prof">Profil</label>
          <select id="cmp-prof" v-model="cmp.profil" class="form-select" @change="choisirProfil">
            <option v-for="(p, k) in PROFILS" :key="k" :value="k">{{ p.libelle }} ({{ p.poids.join(' / ') }})</option>
            <option value="PERSONNALISE">Personnalisé</option>
          </select>
        </div>
        <div v-for="[k, l] in [['wPrix', 'Prix'], ['wDelai', 'Délai'], ['wPaiement', 'Paiement'], ['wQualite', 'Qualité']]" :key="k">
          <label class="form-label" :for="`cmp-${k}`">{{ l }}</label>
          <input :id="`cmp-${k}`" v-model.number="cmp[k]" type="number" min="0" max="100" step="1" class="form-control" :disabled="cmp.profil !== 'PERSONNALISE'">
        </div>
      </div>
      <p v-if="sommeCmp !== 100" class="small text-warning mt-2 mb-0">La somme des poids doit faire 100 (actuellement {{ sommeCmp }}).</p>
      <template #pied>
        <button type="button" class="btn btn-light" @click="cmp = null">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="cmp.envoi || sommeCmp !== 100" @click="lancerComparaison">Comparer</button>
      </template>
    </Modal>

    <Modal v-if="trans" titre="Transmettre à la Finance" @fermer="trans = null">
      <div v-if="trans.erreur" class="alert alert-danger">{{ trans.erreur }}</div>
      <p class="small">La Finance verra le budget, l'engagé et le disponible de l'unité avant d'émettre son avis.</p>
      <label class="form-label" for="tr-motif">Motif / commentaire (facultatif)</label>
      <textarea id="tr-motif" v-model="trans.motif" rows="3" class="form-control"></textarea>
      <template #pied>
        <button type="button" class="btn btn-light" @click="trans = null">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="trans.envoi" @click="transmettre">Transmettre</button>
      </template>
    </Modal>

    <Modal v-if="avisForm" titre="Avis budgétaire Finance" @fermer="avisForm = null">
      <div v-if="avisForm.erreur" class="alert alert-danger">{{ avisForm.erreur }}</div>
      <p v-if="recommandee" class="small">Offre recommandée : <b>{{ recommandee.fournisseur }}</b> — {{ ariary(wf.montantRecommandeHt ?? recommandee.montantTotalHt) }} HT.</p>
      <div v-if="bud" class="budget-apercu">
        <p class="small mb-2">
          Imputation : budget <b>{{ NATURES_BUDGET[bud.natureRetenue] || bud.natureRetenue }}</b> de <b>{{ bud.uniteLibelle || bud.uniteCode }}</b> ({{ bud.uniteCode }}), exercice <b>{{ bud.exercice }}</b>
          <span class="muted"> · {{ bud.nbLignes }} ligne(s)<template v-if="bud.nbLignesImmobilisation">, dont {{ bud.nbLignesImmobilisation }} immobilisation(s)</template></span>
        </p>
        <table class="table table-sm mb-2">
          <tbody>
            <tr><td>Budget validé</td><td class="num">{{ bud.budgetExistant ? ariary(bud.budgetValide) : 'Aucun' }}</td></tr>
            <tr><td>− Engagé (bons de commande)</td><td class="num">{{ ariary(bud.engage) }}</td></tr>
            <tr><td>= Disponible</td><td class="num"><b>{{ ariary(bud.disponible) }}</b></td></tr>
            <tr><td>− Offre recommandée HT</td><td class="num">{{ ariary(bud.montantAchatHt) }}</td></tr>
            <tr><td>= Disponible après achat</td><td class="num"><b :style="Number(bud.disponibleApres) < 0 ? 'color:var(--sirh-danger)' : ''">{{ ariary(bud.disponibleApres) }}</b></td></tr>
          </tbody>
        </table>
        <div v-for="(a, i) in bud.alertes" :key="i" class="alert alert-warning small mb-2">{{ a }}</div>
      </div>
      <div class="choice">
        <label v-for="(v, k) in AVIS_FINANCE" :key="k" :class="{ 'opacity-50': k === 'FAVORABLE' && budgetInsuffisant }">
          <input v-model="avisForm.avis" type="radio" name="avis" :value="k" :disabled="k === 'FAVORABLE' && budgetInsuffisant">
          <span><b>{{ v[0] }}</b></span>
        </label>
      </div>
      <label class="form-label mt-2" for="av-motif">Motif (obligatoire)</label>
      <textarea id="av-motif" v-model="avisForm.motif" rows="3" class="form-control"></textarea>
      <template #pied>
        <button type="button" class="btn btn-light" @click="avisForm = null">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="avisForm.envoi" @click="emettreAvis">Émettre l'avis</button>
      </template>
    </Modal>

    <Modal v-if="arb" titre="Arbitrage de la consultation" large @fermer="arb = null">
      <div v-if="arb.erreur" class="alert alert-danger">{{ arb.erreur }}</div>
      <div v-if="avis?.avis === 'DEFAVORABLE'" class="alert alert-warning">
        Avis Finance <b>défavorable</b> : passer outre exige un motif écrit circonstancié (tracé dans la décision et le journal d'audit).
        Impossible si vous êtes vous-même demandeur d'une DA de cette consultation.
      </div>
      <div class="choice" style="flex-direction:column">
        <label v-for="(lib, k) in CHOIX_ARBITRAGE" :key="k">
          <input v-model="arb.choix" type="radio" name="choix" :value="k">
          <span>
            <b>{{ lib }}</b>
            <template v-if="k === 'RECOMMANDE' && recommandee">{{ recommandee.fournisseur }} — {{ ariary(wf.montantRecommandeHt ?? recommandee.montantTotalHt) }} HT</template>
          </span>
        </label>
      </div>

      <div v-if="arb.choix === 'AUTRE' && !allotissement" class="mt-2">
        <label class="form-label" for="arb-pf">Pro-forma retenue</label>
        <select id="arb-pf" v-model="arb.idProforma" class="form-select">
          <option :value="null" disabled>Choisir…</option>
          <option v-for="o in autresOffres" :key="o.idProforma" :value="o.idProforma">
            {{ o.fournisseur }} — {{ ariary(o.montantTotalHt) }} HT · score {{ deux(o.scoreGlobal) }}{{ o.expiree ? ' (expirée)' : '' }}
          </option>
        </select>
      </div>

      <div v-if="arb.choix === 'AUTRE' && allotissement" class="form-section">
        <h3>Offres retenues par ligne</h3>
        <p class="small muted">Modifiez la sélection avec les boutons radio de la matrice.</p>
        <table class="table table-sm">
          <tbody>
            <tr v-for="x in lotsChoisis" :key="x.ligne.idConsultationLigne">
              <td>{{ x.ligne.article }}</td>
              <td>{{ x.offre?.fournisseur || '—' }}</td>
              <td class="num">{{ x.offre ? ariary(x.offre.montantHt) : '—' }}</td>
            </tr>
          </tbody>
        </table>
        <p class="small mb-0">Total HT des lignes : <b>{{ ariary(montantLots) }}</b></p>
      </div>

      <label class="form-label mt-2" for="arb-motif">Motif de la décision (obligatoire)</label>
      <textarea id="arb-motif" v-model="arb.motif" rows="3" class="form-control"></textarea>

      <div v-if="c.derogation" class="form-check mt-2">
        <input id="arb-derog" v-model="arb.derogationApprouvee" type="checkbox" class="form-check-input">
        <label for="arb-derog" class="form-check-label">Dérogation approuvée ({{ MOTIFS_DEROGATION[c.motifDerogation] || c.motifDerogation }})</label>
      </div>

      <div v-if="['RECOMMANDE', 'AUTRE'].includes(arb.choix)" class="mt-2">
        <label class="form-label" for="arb-depot">Dépôt de livraison</label>
        <select id="arb-depot" v-model="arb.idDepot" class="form-select">
          <option :value="null">Dépôt cible des demandes d'achat</option>
          <option v-for="d in depots" :key="d.id" :value="d.id">{{ d.libelle }} ({{ d.code }})</option>
        </select>
        <div class="form-text">Obligatoire si les demandes d'achat n'ont pas de dépôt cible.</div>
      </div>
      <template #pied>
        <button type="button" class="btn btn-light" @click="arb = null">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="arb.envoi" @click="arbitrer">Valider la décision</button>
      </template>
    </Modal>

    <Modal v-if="esc" titre="Exiger l'arbitrage du DG" @fermer="esc = null">
      <div v-if="esc.erreur" class="alert alert-danger">{{ esc.erreur }}</div>
      <p class="small">La consultation devra être arbitrée par la Direction générale quel que soit son montant (RG-CON-10).</p>
      <label class="form-label" for="esc-motif">Motif (obligatoire)</label>
      <textarea id="esc-motif" v-model="esc.motif" rows="3" class="form-control"></textarea>
      <template #pied>
        <button type="button" class="btn btn-light" @click="esc = null">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="esc.envoi" @click="escalader">Exiger l'arbitrage DG</button>
      </template>
    </Modal>
  </template>
</template>

<style scoped>
.budget-apercu { border: 1px solid var(--sirh-line); border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; }
.budget-apercu .table td { padding: 3px 0; }
</style>
