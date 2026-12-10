<script setup>
// Fiche bon de commande (P4, RG-BC-01..07) : validation, envoi, annulation, clôture, PDF, réceptions liées et avenants.
// Les boutons du BC suivent bc.actions : le back reste seul juge (séparation des tâches RG-DRT-A02 n°4, budget…).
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

const props = defineProps({ id: { type: [String, Number], required: true } })
const { peut, currentUser } = useAuth()
const toast = useToast()
const bc = ref(null)
// État des reliquats : utile dès l'envoi au fournisseur, tant qu'une ligne n'est pas entièrement acceptée
const reliquatEditable = computed(() => bc.value
  && ['ENVOYE', 'PARTIELLEMENT_RECU', 'CLOTURE'].includes(bc.value.entete.etat)
  && bc.value.lignes.some((l) => Number(l.qteCommandee) > Number(l.qteAccepteeCumulee || 0)))
const erreur = ref('')
const envoi = ref(false)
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
const peutVoirReceptions = peut('appro.receptions.consulter')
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

/** Erreur du back affichée telle quelle ; un conflit de version recharge la fiche. */
function echec(e) {
  toast.erreur(e)
  if (e.status === 409) charger()
}

async function transition(appel, message) {
  envoi.value = true
  try {
    const r = await appel()
    toast.ok(r?.mentionDelegation ? `${message} (${r.mentionDelegation})` : message)
    await charger()
  } catch (e) { echec(e) } finally { envoi.value = false }
}
const valider = () => transition(() => commandesApi.valider(bc.value.entete.id), 'Bon de commande validé : budget engagé')
const envoyer = () => transition(() => commandesApi.envoyer(bc.value.entete.id), 'Bon de commande envoyé au fournisseur')

// Annulation / clôture avec motif
const motif = ref(null) // { action: 'annuler'|'cloturer', texte, obligatoire, erreur, envoi }
function ouvrirMotif(action) {
  motif.value = { action, texte: '', obligatoire: action === 'annuler' || bc.value.entete.etat === 'PARTIELLEMENT_RECU', erreur: '', envoi: false }
}
async function confirmerMotif() {
  const m = motif.value
  if (m.obligatoire && !m.texte.trim()) { m.erreur = 'Le motif est obligatoire.'; return }
  m.envoi = true
  try {
    const id = bc.value.entete.id
    if (m.action === 'annuler') await commandesApi.annuler(id, m.texte.trim() || null)
    else await commandesApi.cloturer(id, m.texte.trim() || null)
    toast.ok(m.action === 'annuler' ? 'Bon de commande annulé' : 'Bon de commande clôturé')
    motif.value = null
    charger()
  } catch (e) {
    m.erreur = e.message
    m.envoi = false
    if (e.status === 409) charger()
  }
}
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
      <a :href="commandesApi.pdfUrl(bc.entete.id)" target="_blank" rel="noopener" class="btn btn-light"><Icon name="download" /> PDF</a>
      <a v-if="reliquatEditable" :href="commandesApi.reliquatsPdfUrl(bc.entete.id)" target="_blank" rel="noopener" class="btn btn-light"><Icon name="download" /> Reliquats (PDF)</a>
      <button v-if="bc.actions?.peutAnnuler" type="button" class="btn btn-outline-danger" :disabled="envoi" @click="ouvrirMotif('annuler')">Annuler</button>
      <button v-if="bc.actions?.peutCloturer" type="button" class="btn btn-light" :disabled="envoi" @click="ouvrirMotif('cloturer')">Clôturer</button>
      <button v-if="bc.actions?.peutValider" type="button" class="btn btn-primary" :disabled="envoi" @click="valider"><Icon name="check" /> Valider</button>
      <button v-if="bc.actions?.peutEnvoyer" type="button" class="btn btn-primary" :disabled="envoi" @click="envoyer"><Icon name="send" /> Envoyer</button>
      <RouterLink v-if="bc.actions?.peutReceptionner" :to="{ path: '/appro/receptions/nouvelle', query: { idBc: bc.entete.id } }" class="btn btn-primary">
        <Icon name="truck" /> Réceptionner
      </RouterLink>
    </PageHeader>

    <div v-if="bc.actions?.validationParDg" class="alert alert-info">
      Vous êtes l'auteur : validation par un autre Resp. Appro ou le DG.
    </div>
    <div v-if="bc.actions?.motifBlocage" class="alert alert-warning">{{ bc.actions.motifBlocage }}</div>
    <div v-if="bc.motifClotureAnnulation" class="alert alert-light"><b>Motif :</b> {{ bc.motifClotureAnnulation }}</div>

    <div class="split">
      <div>
        <section class="panel">
          <div class="panel-head"><h2>Lignes</h2></div>
          <div class="table-responsive">
            <table class="table">
              <thead><tr><th>Article</th><th class="num">Commandé</th><th class="num">PU HT</th><th class="num">TVA</th><th class="num">Montant HT</th><th class="num">Accepté</th><th class="num">Reliquat</th><th class="num">Facturé</th></tr></thead>
              <tbody>
                <tr v-for="l in bc.lignes" :key="l.id">
                  <td><span class="cell-main">{{ l.article }}</span><span class="cell-sub">{{ l.sku }}<template v-if="l.refDa"> · {{ l.refDa }}</template></span></td>
                  <td class="num">{{ qte(l.qteCommandee) }} {{ l.unite }}</td>
                  <td class="num">{{ ariary(l.prixUnitaireHt) }}</td>
                  <td class="num">{{ l.tauxTva }} %</td>
                  <td class="num">{{ ariary(l.montantHt) }}</td>
                  <td class="num">{{ qte(l.qteAccepteeCumulee) }}</td>
                  <td class="num">{{ qte(Math.max(0, Number(l.qteCommandee) - Number(l.qteAccepteeCumulee))) }}</td>
                  <td class="num">{{ qte(l.qteFactureeCumulee) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="panel" style="margin-top:18px">
          <div class="panel-head"><h2>Réceptions</h2></div>
          <div v-if="!bc.receptions?.length" class="panel-body"><p class="muted small mb-0">Aucune réception pour ce bon de commande.</p></div>
          <div v-else class="table-responsive">
            <table class="table">
              <thead><tr><th>Référence</th><th>BL</th><th>Date</th><th>État</th></tr></thead>
              <tbody>
                <tr v-for="r in bc.receptions" :key="r.id">
                  <td><RouterLink v-if="peutVoirReceptions" :to="`/appro/receptions/${r.id}`" class="cell-main">{{ r.reference }}</RouterLink><span v-else class="cell-main">{{ r.reference }}</span></td>
                  <td>{{ r.numBl }}</td>
                  <td>{{ dateFr(r.dateReception) }}</td>
                  <td><Statut type="reception" :valeur="r.etat" /></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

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
            <div><dt>Montant engagé HT</dt><dd><b>{{ ariary(bc.montantEngageHt) }}</b></dd></div>
          </dl>
        </div>
      </section>
    </div>

    <section class="panel" style="margin-top:18px">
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

    <Modal v-if="motif" :titre="motif.action === 'annuler' ? 'Annuler le bon de commande' : 'Clôturer le bon de commande'" @fermer="motif = null">
      <div v-if="motif.erreur" class="alert alert-danger">{{ motif.erreur }}</div>
      <p v-if="motif.action === 'cloturer'" class="small">
        La clôture abandonne le reliquat : l'engagement est ramené aux quantités acceptées (RG-ENG-05).
      </p>
      <p v-else class="small">Annulation impossible s'il existe une réception validée ou une facture non annulée.</p>
      <label class="form-label" for="bc-motif">Motif {{ motif.obligatoire ? '(obligatoire)' : '(facultatif)' }}</label>
      <textarea id="bc-motif" v-model="motif.texte" rows="3" class="form-control"></textarea>
      <template #pied>
        <button type="button" class="btn btn-light" @click="motif = null">Fermer</button>
        <button type="button" class="btn" :class="motif.action === 'annuler' ? 'btn-danger' : 'btn-primary'" :disabled="motif.envoi" @click="confirmerMotif">
          {{ motif.action === 'annuler' ? 'Annuler le BC' : 'Clôturer' }}
        </button>
      </template>
    </Modal>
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
