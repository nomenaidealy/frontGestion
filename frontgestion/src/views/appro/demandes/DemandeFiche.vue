<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { demandesApi } from '@/api/appro/demandes'
import { qte } from '@/api/appro/stocks'
import { useToast } from '@/composables/useToast'
import { dateFr, dateHeure, ariary } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const props = defineProps({ id: { type: [String, Number], required: true } })
const toast = useToast()

const da = ref(null)
const erreur = ref('')
const dialogue = ref(null) // { action: 'valider'|'refuser'|'annuler'|'annulerLigne', ligne? }
const texte = ref('')
const erreurDialogue = ref('')
const envoi = ref(false)

const NATURES = { MATIERE_PREMIERE: 'Matière première', HORS_MATIERE_PREMIERE: 'Hors matière première' }
const TITRES = {
  valider: 'Valider la demande', refuser: 'Refuser la demande', annuler: 'Annuler la demande', annulerLigne: 'Annuler la ligne',
}
const texteObligatoire = computed(() => dialogue.value && dialogue.value.action !== 'valider')

async function charger() {
  try {
    da.value = await demandesApi.lire(props.id)
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
  }
}
watch(() => props.id, charger)
onMounted(charger)

function ouvrir(action, ligne = null) {
  dialogue.value = { action, ligne }
  texte.value = ''
  erreurDialogue.value = ''
}

async function soumettre() {
  envoi.value = true
  try {
    da.value = await demandesApi.soumettre(da.value.id)
    toast.ok(`Demande soumise : ${da.value.reference}`)
  } catch (e) { toast.erreur(e) } finally { envoi.value = false }
}

async function confirmer() {
  const { action, ligne } = dialogue.value
  if (texteObligatoire.value && !texte.value.trim()) {
    erreurDialogue.value = 'Le motif est obligatoire.'
    return
  }
  envoi.value = true
  try {
    const id = da.value.id
    da.value = await ({
      valider: () => demandesApi.valider(id, texte.value || null),
      refuser: () => demandesApi.refuser(id, texte.value),
      annuler: () => demandesApi.annuler(id, texte.value),
      annulerLigne: () => demandesApi.annulerLigne(id, ligne.id, texte.value),
    }[action])()
    toast.ok({ valider: 'Demande validée', refuser: 'Demande refusée', annuler: 'Demande annulée', annulerLigne: 'Ligne annulée' }[action])
    dialogue.value = null
  } catch (e) {
    erreurDialogue.value = e.message
  } finally {
    envoi.value = false
  }
}
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!da" />
  <template v-else>
    <PageHeader :titre="`Demande ${da.reference}`" retour="/appro/demandes" retour-libelle="Demandes d'achat">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <Statut type="da" :valeur="da.etat" />
          {{ NATURES[da.nature] || da.nature }} — demandée par {{ da.demandeur }} ({{ da.uniteEmettrice }}) le {{ dateFr(da.dateCreation) }}
        </p>
      </template>
      <RouterLink v-if="da.actions.peutModifier" :to="{ path: '/appro/demandes/nouvelle', query: { id: da.id } }" class="btn btn-light"><Icon name="edit" /> Modifier</RouterLink>
      <button v-if="da.actions.peutSoumettre" type="button" class="btn btn-primary" :disabled="envoi" @click="soumettre"><Icon name="send" /> Soumettre</button>
      <button v-if="da.actions.peutRefuserN1" type="button" class="btn btn-outline-danger" @click="ouvrir('refuser')">Refuser</button>
      <button v-if="da.actions.peutValiderN1" type="button" class="btn btn-primary" @click="ouvrir('valider')"><Icon name="check" /> Valider</button>
      <button v-if="da.actions.peutAnnuler" type="button" class="btn btn-light" @click="ouvrir('annuler')">Annuler la demande</button>
    </PageHeader>

    <div v-if="da.actions.peutValiderN1" class="alert alert-warning">Cette demande attend votre validation N+1.</div>
    <div v-if="da.motifRefusAnnulation" class="alert alert-light"><b>Motif :</b> {{ da.motifRefusAnnulation }}</div>

    <div class="split">
      <div class="stack">
        <section class="panel">
          <div class="panel-head"><div><h2>Articles</h2><p>Quantités en unité de base ; le stock affiché est celui du dépôt de livraison.</p></div></div>
          <div class="table-responsive">
            <table class="table">
              <thead><tr><th>Article</th><th class="num">Demandé</th><th class="num">Servi sur stock</th><th class="num">À acheter</th><th class="num">Stock net</th><th class="num">Prix indicatif</th><th>État</th><th></th></tr></thead>
              <tbody>
                <tr v-for="l in da.lignes" :key="l.id">
                  <td>
                    <span class="cell-main">{{ l.articleLibelle }}</span>
                    <span class="cell-sub">{{ l.articleSku }}<template v-if="l.commentaire"> · {{ l.commentaire }}</template></span>
                  </td>
                  <td class="num">
                    {{ qte(l.qteBaseDemandee) }} {{ l.uniteBaseLibelle }}
                    <span v-if="l.idUnite !== l.idUniteBase" class="cell-sub">{{ qte(l.qteDemandee) }} {{ l.uniteLibelle }}</span>
                  </td>
                  <td class="num">{{ qte(l.qteServieStock) }}</td>
                  <td class="num">{{ qte(l.qteAAcheter) }}</td>
                  <td class="num">{{ l.stockNetDisponible === null ? '—' : qte(l.stockNetDisponible) }}</td>
                  <td class="num">{{ ariary(l.prixIndicatif) }}</td>
                  <td><Statut type="daLigne" :valeur="l.etat" /></td>
                  <td class="right">
                    <button v-if="l.peutAnnuler" type="button" class="btn btn-sm btn-light" title="Annuler cette ligne" @click="ouvrir('annulerLigne', l)"><Icon name="x" /></button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="panel-foot" style="justify-content:flex-end">
            <span class="small">Montant indicatif total : <b>{{ ariary(da.montantIndicatifTotal) }}</b></span>
          </div>
        </section>
      </div>

      <div class="stack">
        <section class="panel">
          <div class="panel-head"><h2>Demande</h2></div>
          <div class="panel-body">
            <dl class="facts" style="grid-template-columns:1fr">
              <div><dt>Unité d'imputation</dt><dd>{{ da.uniteImputation }}</dd></div>
              <div><dt>Valideur N+1</dt><dd>{{ da.posteValideurN1 || 'Transmission directe au Service Achat' }}</dd></div>
              <div><dt>Dépôt de livraison</dt><dd>{{ da.depotCible || '—' }}</dd></div>
              <div><dt>Date souhaitée</dt><dd>{{ dateFr(da.dateSouhaitee) }}</dd></div>
              <div><dt>Justification</dt><dd>{{ da.justification }}</dd></div>
              <div v-if="da.dateServieStock"><dt>Servie sur stock le</dt><dd>{{ dateHeure(da.dateServieStock) }}</dd></div>
              <div v-if="da.dateReceptionInterne"><dt>Réception confirmée le</dt><dd>{{ dateHeure(da.dateReceptionInterne) }}</dd></div>
            </dl>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Historique</h2></div>
          <div class="panel-body">
            <p v-if="!da.historique.length" class="small muted mb-0">Aucun événement.</p>
            <ul v-else class="timeline">
              <li v-for="h in da.historique" :key="h.id" :class="{ danger: ['REFUSEE', 'ANNULEE'].includes(h.etatApres) }">
                <div class="tl-head">{{ h.action }}<template v-if="h.idLigne"> (ligne)</template></div>
                <div class="tl-meta">{{ dateHeure(h.dateAction) }} · {{ h.auteur }}<template v-if="h.mentionDelegation"> · {{ h.mentionDelegation }}</template></div>
                <div v-if="h.commentaire" class="tl-body">{{ h.commentaire }}</div>
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>

    <Modal v-if="dialogue" :titre="TITRES[dialogue.action]" @fermer="dialogue = null">
      <p v-if="dialogue.ligne" class="small">{{ dialogue.ligne.articleLibelle }} — {{ qte(dialogue.ligne.qteBaseDemandee) }} {{ dialogue.ligne.uniteBaseLibelle }}</p>
      <label class="form-label" for="txt">{{ texteObligatoire ? 'Motif (obligatoire)' : 'Commentaire (facultatif)' }}</label>
      <textarea id="txt" v-model="texte" rows="3" class="form-control" :class="{ 'is-invalid': erreurDialogue }"></textarea>
      <div class="invalid-feedback">{{ erreurDialogue }}</div>
      <template #pied>
        <button type="button" class="btn btn-light" @click="dialogue = null">Fermer</button>
        <button type="button" class="btn" :class="dialogue.action === 'valider' ? 'btn-primary' : 'btn-danger'" :disabled="envoi" @click="confirmer">Confirmer</button>
      </template>
    </Modal>
  </template>
</template>
