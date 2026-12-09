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

// Modale Servir sur stock / Arbitrage (RG-DA-05..06)
const serviceStock = ref(null) // { ligne, emplacements: null | [], idEmplacementSource, qteAServir, passerReliquatAAcheter, commentaire, besoinRestant }
const erreurService = ref('')

const NATURES = { MATIERE_PREMIERE: 'Matière première', HORS_MATIERE_PREMIERE: 'Hors matière première' }
const TITRES = {
  valider: 'Valider la demande', refuser: 'Refuser la demande', annuler: 'Annuler la demande', annulerLigne: 'Annuler la ligne',
}
// Ligne déjà servie en partie : l'annulation n'abandonne que le reliquat (la sortie de stock reste tracée)
const abandonReliquat = (l) => Number(l?.qteServieStock || 0) > 0
const titreDialogue = computed(() => dialogue.value?.action === 'annulerLigne' && abandonReliquat(dialogue.value.ligne)
  ? 'Abandonner le reliquat' : TITRES[dialogue.value?.action])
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
    toast.ok({ valider: 'Demande validée', refuser: 'Demande refusée', annuler: 'Demande annulée', annulerLigne: abandonReliquat(ligne) ? 'Reliquat abandonné' : 'Ligne annulée' }[action])
    dialogue.value = null
  } catch (e) {
    erreurDialogue.value = e.message
  } finally {
    envoi.value = false
  }
}

const emplacementSelectionne = computed(() =>
  serviceStock.value?.emplacements?.find((e) => e.idEmplacement === serviceStock.value.idEmplacementSource) || null
)
const reliquatApercu = computed(() => {
  if (!serviceStock.value) return 0
  return Math.max(0, Number(serviceStock.value.besoinRestant) - (Number(serviceStock.value.qteAServir) || 0))
})

async function ouvrirServiceStock(ligne) {
  erreurService.value = ''
  const besoinRestant = Math.max(0, Number(ligne.qteBaseDemandee) - Number(ligne.qteServieStock || 0))
  serviceStock.value = {
    ligne,
    besoinRestant,
    emplacements: null,
    idEmplacementSource: null,
    qteAServir: 0,
    passerReliquatAAcheter: true,
    commentaire: '',
  }
  try {
    const empls = await demandesApi.emplacementsStock(da.value.id, ligne.id)
    serviceStock.value.emplacements = empls
    const premierDispo = empls.find((e) => Number(e.netDisponible) > 0) || empls[0] || null
    if (premierDispo) {
      serviceStock.value.idEmplacementSource = premierDispo.idEmplacement
      serviceStock.value.qteAServir = Math.min(besoinRestant, Number(premierDispo.netDisponible))
    }
  } catch (e) {
    erreurService.value = e.message
    serviceStock.value.emplacements = []
  }
}

function choisirEmplacementStock() {
  if (!serviceStock.value || !emplacementSelectionne.value) return
  serviceStock.value.qteAServir = Math.min(serviceStock.value.besoinRestant, Number(emplacementSelectionne.value.netDisponible))
}

async function confirmerServiceStock() {
  if (!serviceStock.value) return
  erreurService.value = ''
  envoi.value = true
  try {
    const s = serviceStock.value
    da.value = await demandesApi.servirStock(da.value.id, s.ligne.id, {
      idEmplacementSource: Number(s.qteAServir) > 0 ? s.idEmplacementSource : null,
      qteAServir: Number(s.qteAServir) || 0,
      passerReliquatAAcheter: s.passerReliquatAAcheter,
      commentaire: s.commentaire?.trim() || null,
    })
    toast.ok(Number(s.qteAServir) > 0 ? 'Sortie de stock enregistrée' : 'Ligne transmise à l’achat')
    serviceStock.value = null
  } catch (e) {
    erreurService.value = e.message
  } finally {
    envoi.value = false
  }
}

async function confirmerReception() {
  envoi.value = true
  try {
    da.value = await demandesApi.confirmerReception(da.value.id)
    toast.ok(`Réception confirmée — ${da.value.reference} clôturée`)
  } catch (e) { toast.erreur(e) } finally { envoi.value = false }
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
      <button v-if="da.actions.peutConfirmerReception" type="button" class="btn btn-primary" :disabled="envoi" @click="confirmerReception"><Icon name="check" /> Confirmer la réception</button>
      <button v-if="da.actions.peutAnnuler" type="button" class="btn btn-light" @click="ouvrir('annuler')">Annuler la demande</button>
    </PageHeader>

    <div v-if="da.actions.peutValiderN1" class="alert alert-warning">Cette demande attend votre validation N+1.</div>
    <div v-if="da.motifRefusAnnulation" class="alert alert-light"><b>Motif :</b> {{ da.motifRefusAnnulation }}</div>

    <div class="split">
      <div class="stack">
        <section class="panel">
          <div class="panel-head"><div><h2>Articles</h2><p>Quantités en unité de base ; le stock affiché est celui du dépôt cible (ou l'ensemble des dépôts actifs si non précisé).</p></div></div>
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
                  <td class="right nowrap">
                    <button v-if="l.peutServirStock" type="button" class="btn btn-sm me-1" :class="l.etat === 'A_TRAITER' ? 'btn-primary' : 'btn-light'" @click="ouvrirServiceStock(l)">
                      {{ l.etat === 'A_TRAITER' ? 'Servir / Arbitrer' : 'Servir sur stock' }}
                    </button>
                    <button v-if="l.peutAnnuler" type="button" class="btn btn-sm btn-light" :title="abandonReliquat(l) ? 'Abandonner le reliquat (le déjà-servi reste acquis)' : 'Annuler cette ligne'" @click="ouvrir('annulerLigne', l)"><Icon name="x" /></button>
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

    <Modal v-if="dialogue" :titre="titreDialogue" @fermer="dialogue = null">
      <p v-if="dialogue.ligne" class="small">{{ dialogue.ligne.articleLibelle }} — {{ qte(dialogue.ligne.qteBaseDemandee) }} {{ dialogue.ligne.uniteBaseLibelle }}</p>
      <div v-if="dialogue.action === 'annulerLigne' && abandonReliquat(dialogue.ligne)" class="alert alert-light small py-2">
        Seul le reliquat non servi (<b>{{ qte(Number(dialogue.ligne.qteBaseDemandee) - Number(dialogue.ligne.qteServieStock)) }} {{ dialogue.ligne.uniteBaseLibelle }}</b>) sera abandonné ;
        les <b>{{ qte(dialogue.ligne.qteServieStock) }} {{ dialogue.ligne.uniteBaseLibelle }}</b> déjà remis sur stock restent acquis.
      </div>
      <label class="form-label" for="txt">{{ texteObligatoire ? 'Motif (obligatoire)' : 'Commentaire (facultatif)' }}</label>
      <textarea id="txt" v-model="texte" rows="3" class="form-control" :class="{ 'is-invalid': erreurDialogue }"></textarea>
      <div class="invalid-feedback">{{ erreurDialogue }}</div>
      <template #pied>
        <button type="button" class="btn btn-light" @click="dialogue = null">Fermer</button>
        <button type="button" class="btn" :class="dialogue.action === 'valider' ? 'btn-primary' : 'btn-danger'" :disabled="envoi" @click="confirmer">Confirmer</button>
      </template>
    </Modal>

    <Modal v-if="serviceStock" :titre="`Servir sur stock — ${serviceStock.ligne.articleLibelle}`" @fermer="serviceStock = null">
      <div v-if="erreurService" class="alert alert-danger">{{ erreurService }}</div>
      <Chargement v-if="serviceStock.emplacements === null" />
      <template v-else>
        <p class="small mb-2">
          Besoin restant à satisfaire : <b>{{ qte(serviceStock.besoinRestant) }} {{ serviceStock.ligne.uniteBaseLibelle }}</b>
          (demandé {{ qte(serviceStock.ligne.qteBaseDemandee) }}, déjà servi {{ qte(serviceStock.ligne.qteServieStock) }}).
        </p>
        <div class="form-grid">
          <div class="full">
            <label class="form-label" for="ss-empl">Emplacement disponible</label>
            <select id="ss-empl" v-model="serviceStock.idEmplacementSource" class="form-select" @change="choisirEmplacementStock">
              <option :value="null" disabled>Choisir un emplacement…</option>
              <option v-for="e in serviceStock.emplacements" :key="e.idEmplacement" :value="e.idEmplacement">
                {{ e.codeDepot }} / {{ e.libelleEmplacement }} — dispo {{ qte(e.netDisponible) }} {{ serviceStock.ligne.uniteBaseLibelle }}<template v-if="e.estDepotCible"> (dépôt cible)</template>
              </option>
            </select>
          </div>
          <div>
            <label class="form-label" for="ss-qte">Quantité à servir sur stock</label>
            <input id="ss-qte" v-model.number="serviceStock.qteAServir" type="number" min="0" :max="serviceStock.besoinRestant" step="any" class="form-control">
            <div v-if="emplacementSelectionne" class="form-text">Disponible sur cet emplacement : {{ qte(emplacementSelectionne.netDisponible) }}</div>
          </div>
          <div v-if="serviceStock.ligne.etat !== 'COMMANDEE'" class="form-check align-self-center mt-3">
            <input id="ss-achat" v-model="serviceStock.passerReliquatAAcheter" type="checkbox" class="form-check-input">
            <label class="form-check-label" for="ss-achat">Envoyer le reliquat à l'achat ({{ qte(reliquatApercu) }})</label>
          </div>
          <div class="full">
            <label class="form-label" for="ss-com">Commentaire {{ Number(serviceStock.qteAServir) === 0 ? '(obligatoire si stock disponible non servi)' : '(facultatif)' }}</label>
            <input id="ss-com" v-model="serviceStock.commentaire" type="text" class="form-control" maxlength="255">
          </div>
        </div>
        <div class="alert alert-light small mt-2 mb-0">
          Aperçu : <b>{{ qte(serviceStock.qteAServir) }}</b> servi(s) en <code>SORTIE_INTERNE</code> ·
          <b>{{ qte(reliquatApercu) }}</b> {{ reliquatApercu > 0 ? (serviceStock.ligne.etat === 'COMMANDEE' ? 'restant(s) commandé(s)' : (serviceStock.passerReliquatAAcheter ? 'passé(s) À acheter' : 'restant(s) À traiter')) : '→ ligne Servie sur stock' }}.
        </div>
      </template>
      <template #pied>
        <button type="button" class="btn btn-light" @click="serviceStock = null">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="envoi || serviceStock.emplacements === null" @click="confirmerServiceStock">Confirmer</button>
      </template>
    </Modal>
  </template>
</template>
