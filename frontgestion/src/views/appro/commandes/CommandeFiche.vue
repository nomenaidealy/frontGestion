<script setup>
// Fiche bon de commande (P4, RG-BC-01..07) : validation, envoi, annulation, clôture, PDF et réceptions liées.
// Les boutons suivent bc.actions : le back reste seul juge (séparation des tâches RG-DRT-A02 n°4, budget…).
import { onMounted, ref, watch } from 'vue'
import { commandesApi } from '@/api/appro/commandes'
import { qte } from '@/api/appro/stocks'
import { useToast } from '@/composables/useToast'
import { dateFr, ariary } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const props = defineProps({ id: { type: [String, Number], required: true } })
const toast = useToast()
const bc = ref(null)
const erreur = ref('')
const envoi = ref(false)

async function charger() {
  try { bc.value = await commandesApi.lire(props.id); erreur.value = '' } catch (e) { erreur.value = e.message }
}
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
                  <td><RouterLink :to="`/appro/receptions/${r.id}`" class="cell-main">{{ r.reference }}</RouterLink></td>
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
</template>
