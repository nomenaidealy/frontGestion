<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { commandesApi } from '@/api/appro/commandes'
import { avenantsApi } from '@/api/appro/avenants'
import { qte } from '@/api/appro/stocks'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { dateFr, dateHeure, ariary } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

// Lecture du BC + avenants (RG-BC-05..07). Validation / envoi du BC : à venir.
const props = defineProps({ id: { type: [String, Number], required: true } })
const { peut, currentUser } = useAuth()
const toast = useToast()
const bc = ref(null)
const erreur = ref('')
const avenants = ref([])

async function charger() {
  try {
    const [b, a] = await Promise.all([commandesApi.lire(props.id), avenantsApi.lister(props.id)])
    bc.value = b
    avenants.value = a
    erreur.value = ''
  } catch (e) { erreur.value = e.message }
}

// ------------------------------------------------------------------ Avenants
const modifiable = computed(() => ['VALIDE', 'ENVOYE', 'PARTIELLEMENT_RECU'].includes(bc.value?.entete.etat))
const enCours = computed(() => avenants.value.some((a) => ['BROUILLON', 'EN_ATTENTE_FINANCE', 'EN_ATTENTE_DG'].includes(a.etat)))
const peutProposer = computed(() => modifiable.value && !enCours.value && peut('appro.avenants.creer'))

const proposition = ref(null)
function ouvrirProposition() {
  proposition.value = {
    motif: '', dateLivraisonPrevue: bc.value.entete.dateLivraisonPrevue || '', conditionsPaiement: bc.value.conditionsPaiement,
    fraisAnnexesHt: Number(bc.value.fraisAnnexesHt),
    lignes: bc.value.lignes.map((l) => ({ id: l.id, article: l.article, sku: l.sku, qteInit: Number(l.qteCommandee), puInit: Number(l.prixUnitaireHt), qte: Number(l.qteCommandee), pu: Number(l.prixUnitaireHt), mini: Math.max(Number(l.qteAccepteeCumulee), Number(l.qteFactureeCumulee)) })),
    erreur: '', envoi: false,
  }
}
async function proposer() {
  const p = proposition.value
  p.envoi = true
  p.erreur = ''
  try {
    const a = await avenantsApi.creer(props.id, {
      motif: p.motif,
      dateLivraisonPrevue: p.dateLivraisonPrevue !== (bc.value.entete.dateLivraisonPrevue || '') ? p.dateLivraisonPrevue || null : null,
      conditionsPaiement: Number(p.conditionsPaiement) !== Number(bc.value.conditionsPaiement) ? Number(p.conditionsPaiement) : null,
      fraisAnnexesHt: Number(p.fraisAnnexesHt) !== Number(bc.value.fraisAnnexesHt) ? Number(p.fraisAnnexesHt) : null,
      lignes: p.lignes.filter((l) => Number(l.qte) !== l.qteInit || Number(l.pu) !== l.puInit)
        .map((l) => ({ idBcLigne: l.id, qteCommandee: Number(l.qte), prixUnitaireHt: Number(l.pu) })),
    })
    proposition.value = null
    toast.ok(`Avenant v${a.numeroVersion} ${a.critique ? 'critique : avis Finance attendu' : 'mineur : validation attendue'}`)
    charger()
  } catch (e) { p.erreur = e.message; p.envoi = false }
}

/** Action attendue de l'utilisateur courant sur un avenant (null si aucune). */
function actionPossible(a) {
  if (a.idUserCreateur === currentUser.value?.id) return null
  if (a.etat === 'EN_ATTENTE_FINANCE' && peut('appro.avenants.avisFinance')) return { libelle: 'Avis Finance', api: avenantsApi.avisFinance, oui: 'Favorable', non: 'Défavorable' }
  if (a.etat === 'EN_ATTENTE_DG' && peut('appro.avenants.decisionDg')) return { libelle: 'Décision DG', api: avenantsApi.decisionDg, oui: 'Appliquer', non: 'Refuser' }
  if (a.etat === 'BROUILLON' && ((a.prochainValideur === 'DG' && peut('appro.avenants.decisionDg'))
      || (a.prochainValideur === 'ResponsableAppro' && peut('appro.avenants.validerMineur')))) {
    return { libelle: 'Validation', api: avenantsApi.valider, oui: 'Appliquer', non: 'Refuser' }
  }
  return null
}
const decision = ref(null)
async function decider(approuve) {
  const d = decision.value
  d.envoi = true
  d.erreur = ''
  try {
    const a = await d.action.api(d.avenant.id, approuve, d.commentaire)
    decision.value = null
    toast.ok(`Avenant v${a.numeroVersion} : ${a.etat === 'APPLIQUE' ? 'appliqué' : a.etat === 'REFUSE' ? 'refusé' : 'transmis au DG'}`)
    charger()
  } catch (e) { d.erreur = e.message; d.envoi = false }
}
const detail = ref(null)
watch(() => props.id, charger)
onMounted(charger)
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!bc" />
  <template v-else>
    <PageHeader :titre="`Bon de commande ${bc.entete.reference}`" retour="/appro/commandes" retour-libelle="Bons de commande">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <Statut type="bc" :valeur="bc.entete.etat" />
          {{ bc.entete.fournisseur }} — commandé le {{ dateFr(bc.entete.dateCommande) }} par {{ bc.acheteur }}
          <template v-if="bc.entete.versionContrat > 1"> · version {{ bc.entete.versionContrat }}</template>
        </p>
      </template>
    </PageHeader>

    <div v-if="bc.motifClotureAnnulation" class="alert alert-light"><b>Motif :</b> {{ bc.motifClotureAnnulation }}</div>

    <div class="split">
      <section class="panel">
        <div class="panel-head"><h2>Lignes</h2></div>
        <div class="table-responsive">
          <table class="table">
            <thead><tr><th>Article</th><th class="num">Commandé</th><th class="num">PU HT</th><th class="num">TVA</th><th class="num">Montant HT</th><th class="num">Reçu</th><th class="num">Facturé</th></tr></thead>
            <tbody>
              <tr v-for="l in bc.lignes" :key="l.id">
                <td><span class="cell-main">{{ l.article }}</span><span class="cell-sub">{{ l.sku }}<template v-if="l.refDa"> · {{ l.refDa }}</template></span></td>
                <td class="num">{{ qte(l.qteCommandee) }} {{ l.unite }}</td>
                <td class="num">{{ ariary(l.prixUnitaireHt) }}</td>
                <td class="num">{{ l.tauxTva }} %</td>
                <td class="num">{{ ariary(l.montantHt) }}</td>
                <td class="num">{{ qte(l.qteAccepteeCumulee) }}</td>
                <td class="num">{{ qte(l.qteFactureeCumulee) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head"><h2>Commande</h2></div>
        <div class="panel-body">
          <dl class="facts" style="grid-template-columns:1fr">
            <div><dt>Imputation</dt><dd>{{ bc.entete.uniteImputation }} — exercice {{ bc.entete.exercice }}</dd></div>
            <div><dt>Livraison</dt><dd>{{ bc.entete.depot }}, prévue le {{ dateFr(bc.entete.dateLivraisonPrevue) }}</dd></div>
            <div><dt>Paiement</dt><dd>{{ bc.conditionsPaiement }} jours</dd></div>
            <div><dt>Consultation</dt><dd>{{ bc.consultation || '—' }}</dd></div>
            <div><dt>Valideur</dt><dd>{{ bc.valideur || '—' }}</dd></div>
            <div><dt>Frais annexes HT</dt><dd>{{ ariary(bc.fraisAnnexesHt) }}</dd></div>
            <div><dt>Total HT</dt><dd>{{ ariary(bc.entete.montantHt) }}</dd></div>
            <div><dt>TVA</dt><dd>{{ ariary(bc.montantTva) }}</dd></div>
            <div><dt>Total TTC</dt><dd style="font-size:1.25rem">{{ ariary(bc.entete.montantTtc) }}</dd></div>
            <div><dt>Montant engagé HT</dt><dd>{{ ariary(bc.montantEngageHt) }}</dd></div>
          </dl>
        </div>
      </section>
    </div>

    <section class="panel">
      <div class="panel-head">
        <h2>Avenants</h2>
        <button v-if="peutProposer" type="button" class="btn btn-sm btn-outline-secondary" @click="ouvrirProposition"><Icon name="edit" /> Proposer un avenant</button>
      </div>
      <p v-if="!avenants.length" class="panel-body text-muted">
        Aucun avenant. {{ modifiable ? 'Les champs contractuels (quantités, prix, délai, conditions de paiement, frais) ne se modifient que par avenant.' : '' }}
      </p>
      <div v-else class="table-responsive">
        <table class="table table-sm">
          <thead><tr><th>Version</th><th>Motif</th><th>Nature</th><th>État</th><th>Créé par</th><th></th></tr></thead>
          <tbody>
            <tr v-for="a in avenants" :key="a.id">
              <td class="nowrap">v{{ a.numeroVersion }}</td>
              <td>{{ a.motif }}</td>
              <td>
                <span :class="a.critique ? 'text-danger' : ''">{{ a.critique ? 'Critique' : 'Mineur' }}</span>
                <span v-for="r in a.raisonsCritique" :key="r" class="cell-sub">{{ r }}</span>
              </td>
              <td><Statut type="avenant" :valeur="a.etat" /><span v-if="a.prochainValideur" class="cell-sub">attend : {{ a.prochainValideur }}</span></td>
              <td>{{ a.createur }}<span class="cell-sub">{{ dateHeure(a.dateCreation) }}</span></td>
              <td class="nowrap text-end">
                <button type="button" class="btn btn-sm btn-link" @click="detail = a">Détail</button>
                <button v-if="actionPossible(a)" type="button" class="btn btn-sm btn-primary"
                        @click="decision = { avenant: a, action: actionPossible(a), commentaire: '', erreur: '', envoi: false }">{{ actionPossible(a).libelle }}</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </template>

  <!-- Proposer un avenant -->
  <Modal v-if="proposition" titre="Proposer un avenant" large @fermer="proposition = null">
    <div v-if="proposition.erreur" class="alert alert-danger">{{ proposition.erreur }}</div>
    <p class="text-muted small">Critique (avis Finance puis DG) si le total augmente, si un prix ou une quantité augmente, si les conditions de paiement changent ou si la livraison recule de plus de 15 jours. Sinon mineur.</p>
    <div class="form-grid">
      <div><label class="form-label" for="av-liv">Livraison prévue</label><input id="av-liv" v-model="proposition.dateLivraisonPrevue" type="date" class="form-control"></div>
      <div><label class="form-label" for="av-cond">Conditions de paiement (jours)</label><input id="av-cond" v-model="proposition.conditionsPaiement" type="number" min="0" class="form-control"></div>
      <div><label class="form-label" for="av-frais">Frais annexes HT</label><input id="av-frais" v-model="proposition.fraisAnnexesHt" type="number" min="0" step="0.01" class="form-control"></div>
    </div>
    <table class="table table-sm mt-3">
      <thead><tr><th>Article</th><th class="num">Qté commandée</th><th class="num">PU HT</th></tr></thead>
      <tbody>
        <tr v-for="l in proposition.lignes" :key="l.id">
          <td><span class="cell-main">{{ l.article }}</span><span class="cell-sub">{{ l.sku }}<template v-if="l.mini > 0"> · minimum {{ qte(l.mini) }} (reçu / facturé)</template></span></td>
          <td class="num" style="width:9rem"><input v-model="l.qte" type="number" :min="l.mini" step="0.0001" class="form-control form-control-sm text-end" :class="{ 'is-invalid': Number(l.qte) < l.mini }" :aria-label="`Quantité ${l.sku}`"></td>
          <td class="num" style="width:9rem"><input v-model="l.pu" type="number" min="0" step="0.01" class="form-control form-control-sm text-end" :aria-label="`Prix ${l.sku}`"></td>
        </tr>
      </tbody>
    </table>
    <label class="form-label" for="av-motif">Motif</label>
    <textarea id="av-motif" v-model="proposition.motif" class="form-control" rows="2" />
    <template #pied>
      <button type="button" class="btn btn-outline-secondary" @click="proposition = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="proposition.envoi || !proposition.motif.trim()" @click="proposer">Proposer</button>
    </template>
  </Modal>

  <!-- Décision -->
  <Modal v-if="decision" :titre="`${decision.action.libelle} — avenant v${decision.avenant.numeroVersion}`" @fermer="decision = null">
    <div v-if="decision.erreur" class="alert alert-danger">{{ decision.erreur }}</div>
    <p>{{ decision.avenant.motif }}</p>
    <label class="form-label" for="dec-com">Commentaire (obligatoire en cas de refus)</label>
    <textarea id="dec-com" v-model="decision.commentaire" class="form-control" rows="3" />
    <template #pied>
      <button type="button" class="btn btn-outline-danger" :disabled="decision.envoi || !decision.commentaire.trim()" @click="decider(false)">{{ decision.action.non }}</button>
      <button type="button" class="btn btn-primary" :disabled="decision.envoi" @click="decider(true)">{{ decision.action.oui }}</button>
    </template>
  </Modal>

  <!-- Détail avant / après -->
  <Modal v-if="detail" :titre="`Avenant v${detail.numeroVersion} — avant / après`" large @fermer="detail = null">
    <dl class="form-grid">
      <div><dt>Livraison</dt><dd>{{ dateFr(detail.avant.dateLivraisonPrevue) }} → {{ dateFr(detail.apres.dateLivraisonPrevue) }}</dd></div>
      <div><dt>Paiement</dt><dd>{{ detail.avant.conditionsPaiement }} j → {{ detail.apres.conditionsPaiement }} j</dd></div>
      <div><dt>Frais annexes HT</dt><dd>{{ ariary(detail.avant.fraisAnnexesHt) }} → {{ ariary(detail.apres.fraisAnnexesHt) }}</dd></div>
      <div><dt>Total TTC</dt><dd>{{ ariary(detail.avant.montantTtc) }} → {{ ariary(detail.apres.montantTtc) }}</dd></div>
      <div v-if="detail.finance"><dt>Finance</dt><dd>{{ detail.finance }}</dd></div>
      <div v-if="detail.dg"><dt>Décision</dt><dd>{{ detail.dg }}<template v-if="detail.dateValidation"> · {{ dateHeure(detail.dateValidation) }}</template></dd></div>
    </dl>
    <table class="table table-sm">
      <thead><tr><th>Article</th><th class="num">Qté</th><th class="num">PU HT</th></tr></thead>
      <tbody>
        <tr v-for="(l, i) in detail.apres.lignes" :key="l.id">
          <td>{{ l.sku }}</td>
          <td class="num" :class="{ 'fw-bold': Number(l.qteCommandee) !== Number(detail.avant.lignes[i].qteCommandee) }">{{ qte(detail.avant.lignes[i].qteCommandee) }} → {{ qte(l.qteCommandee) }}</td>
          <td class="num" :class="{ 'fw-bold': Number(l.prixUnitaireHt) !== Number(detail.avant.lignes[i].prixUnitaireHt) }">{{ ariary(detail.avant.lignes[i].prixUnitaireHt) }} → {{ ariary(l.prixUnitaireHt) }}</td>
        </tr>
      </tbody>
    </table>
  </Modal>
</template>
