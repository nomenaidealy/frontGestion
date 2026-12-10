<script setup>
// Défauts découverts par les demandeurs après avoir été servis : reprise en quarantaine (besoin rouvert,
// réclamation fournisseur si l'origine est une réception) ou classement sans suite.
import { onMounted, ref, watch } from 'vue'
import { signalementsApi } from '@/api/appro/signalements'
import { qte } from '@/api/appro/stocks'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { dateFr } from '@/utils/format'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Pagination from '@/components/ui/Pagination.vue'
import Modal from '@/components/ui/Modal.vue'

const emit = defineEmits(['compteur'])
const { peut } = useAuth()
const toast = useToast()
const peutTraiter = peut('appro.reclamations.gerer')

const STATUTS = [['SIGNALE', 'À traiter'], ['REINTEGRE', 'Repris'], ['CLASSE', 'Classés sans suite'], ['', 'Tous']]
const statut = ref('SIGNALE')
const q = ref('')
const page = ref(0)
const res = ref(null)
const erreur = ref('')

async function charger() {
  res.value = null
  try {
    res.value = await signalementsApi.lister({ statut: statut.value, q: q.value, page: page.value, size: 20 })
    if (statut.value === 'SIGNALE' && !q.value) emit('compteur', res.value.totalElements)
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    res.value = { content: [], page: 0, totalPages: 0, totalElements: 0 }
  }
}
let minuteur
watch(statut, () => { page.value = 0; charger() })
watch(q, () => { clearTimeout(minuteur); minuteur = setTimeout(() => { page.value = 0; charger() }, 300) })
onMounted(charger)

// ------------------------------------------------------------------ Reprise en quarantaine
const reprise = ref(null) // { sd, origines, idReceptionLigne, reclamer, commentaire, erreur, envoi }

async function ouvrirReprise(sd) {
  reprise.value = { sd, origines: null, idReceptionLigne: null, reclamer: false, commentaire: '', erreur: '', envoi: false }
  try {
    const o = await signalementsApi.origines(sd.id)
    reprise.value.origines = o
    // Article acheté pour cette demande : origine présélectionnée, réclamation proposée
    if (o.length && o[0].lieeALaDemande) { reprise.value.idReceptionLigne = o[0].idReceptionLigne; reprise.value.reclamer = true }
  } catch (e) { reprise.value.origines = []; reprise.value.erreur = e.message }
}
watch(() => reprise.value?.idReceptionLigne, (v) => { if (reprise.value && !v) reprise.value.reclamer = false })

async function confirmerReprise() {
  const r = reprise.value
  r.envoi = true
  r.erreur = ''
  try {
    const dto = await signalementsApi.reintegrer(r.sd.id, {
      idReceptionLigne: r.idReceptionLigne, reclamer: r.reclamer, commentaire: r.commentaire.trim() || null,
    })
    toast.ok(`${dto.reference} repris en quarantaine${r.reclamer ? ', réclamation ouverte' : ''}`)
    reprise.value = null
    charger()
  } catch (e) { r.erreur = e.message } finally { if (reprise.value) reprise.value.envoi = false }
}

// ------------------------------------------------------------------ Classement sans suite
const classement = ref(null) // { sd, motif, erreur, envoi }

async function confirmerClassement() {
  const c = classement.value
  if (!c.motif.trim()) { c.erreur = 'Le motif est obligatoire.'; return }
  c.envoi = true
  try {
    const dto = await signalementsApi.classer(c.sd.id, c.motif.trim())
    toast.ok(`${dto.reference} classé sans suite`)
    classement.value = null
    charger()
  } catch (e) { c.erreur = e.message } finally { if (classement.value) classement.value.envoi = false }
}
</script>

<template>
  <div class="filters">
    <select v-model="statut" class="form-select form-select-sm w-auto" aria-label="Statut"><option v-for="[k, l] in STATUTS" :key="k" :value="k">{{ l }}</option></select>
    <input v-model="q" type="search" class="form-control form-control-sm search" placeholder="Référence, demande, article…" aria-label="Rechercher">
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="res === null" />
    <Vide v-else-if="!res.content.length" titre="Aucun défaut signalé" texte="Les défauts signalés par les demandeurs sur les articles reçus apparaîtront ici." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Signalement</th><th>Demande</th><th>Article</th><th class="num">Quantité</th><th>Défaut</th><th>Suite</th><th></th></tr></thead>
        <tbody>
          <tr v-for="x in res.content" :key="x.id">
            <td><span class="cell-main">{{ x.reference }}</span><span class="cell-sub">{{ dateFr(x.dateSignalement) }}</span></td>
            <td><RouterLink :to="`/appro/demandes/${x.idDa}`" class="cell-main">{{ x.referenceDa }}</RouterLink><span class="cell-sub">{{ x.demandeur }}</span></td>
            <td style="min-width:9rem"><span class="cell-main">{{ x.article }}</span><span class="cell-sub">{{ x.sku }}</span></td>
            <td class="num">{{ qte(x.quantite) }} {{ x.uniteBase }}</td>
            <td class="small" style="min-width:10rem">{{ x.description }}</td>
            <td>
              <Statut type="signalement" :valeur="x.statut" />
              <div v-if="x.statut !== 'SIGNALE'" class="small muted mt-1">
                {{ x.traitePar }}<template v-if="x.commentaireTraitement"> · {{ x.commentaireTraitement }}</template>
              </div>
              <RouterLink v-if="x.idReception" :to="`/appro/receptions/${x.idReception}`" class="small">{{ x.referenceReception }}</RouterLink>
            </td>
            <td class="right nowrap">
              <template v-if="peutTraiter && x.statut === 'SIGNALE'">
                <button type="button" class="btn btn-sm btn-primary me-1" @click="ouvrirReprise(x)">Reprendre</button>
                <button type="button" class="btn btn-sm btn-light" @click="classement = { sd: x, motif: '', erreur: '', envoi: false }">Classer</button>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
      <Pagination :page="res.page" :total-pages="res.totalPages" :total-elements="res.totalElements" @changer="(p) => { page = p; charger() }" />
    </div>
  </section>

  <Modal v-if="reprise" :titre="`Reprendre l'article — ${reprise.sd.reference}`" large @fermer="reprise = null">
    <p class="small">
      {{ qte(reprise.sd.quantite) }} {{ reprise.sd.uniteBase }} de <b>{{ reprise.sd.article }}</b> rapporté(s) par {{ reprise.sd.demandeur }}.
      L'article entre en quarantaine et le besoin du demandeur est rouvert pour le lui remplacer.
    </p>
    <label class="form-label">Réception d'origine</label>
    <Chargement v-if="reprise.origines === null" />
    <div v-else class="choice">
      <label v-for="o in reprise.origines" :key="o.idReceptionLigne">
        <input v-model="reprise.idReceptionLigne" type="radio" name="origine" :value="o.idReceptionLigne">
        <span>
          <b>{{ o.referenceReception }}</b> · {{ o.fournisseur }} · BC {{ o.referenceBc }} · {{ dateFr(o.dateReception) }}<template v-if="o.numeroLot"> · lot {{ o.numeroLot }}</template>
          <span v-if="o.lieeALaDemande" class="status ok ms-1">Achetée pour cette demande</span>
        </span>
      </label>
      <label>
        <input v-model="reprise.idReceptionLigne" type="radio" name="origine" :value="null">
        <span>Origine inconnue <span class="muted">— pas de réclamation possible, l'article pourra seulement être mis au rebut</span></span>
      </label>
    </div>
    <label v-if="reprise.origines?.length" class="form-check mt-2">
      <input v-model="reprise.reclamer" type="checkbox" class="form-check-input" :disabled="!reprise.idReceptionLigne">
      <span class="form-check-label">Ouvrir une réclamation fournisseur (défaut) sur cette réception</span>
    </label>
    <label class="form-label mt-2" for="rc">Commentaire (facultatif)</label>
    <textarea id="rc" v-model="reprise.commentaire" rows="2" class="form-control"></textarea>
    <div v-if="reprise.erreur" class="alert alert-danger small py-2 mt-2 mb-0">{{ reprise.erreur }}</div>
    <template #pied>
      <button type="button" class="btn btn-light" @click="reprise = null">Fermer</button>
      <button type="button" class="btn btn-primary" :disabled="reprise.envoi || reprise.origines === null" @click="confirmerReprise">Reprendre en quarantaine</button>
    </template>
  </Modal>

  <Modal v-if="classement" :titre="`Classer sans suite — ${classement.sd.reference}`" @fermer="classement = null">
    <p class="small">{{ classement.sd.article }} — {{ classement.sd.description }}</p>
    <label class="form-label" for="cm">Motif (communiqué au demandeur)</label>
    <textarea id="cm" v-model="classement.motif" rows="3" class="form-control"></textarea>
    <div v-if="classement.erreur" class="alert alert-danger small py-2 mt-2 mb-0">{{ classement.erreur }}</div>
    <template #pied>
      <button type="button" class="btn btn-light" @click="classement = null">Fermer</button>
      <button type="button" class="btn btn-primary" :disabled="classement.envoi" @click="confirmerClassement">Classer</button>
    </template>
  </Modal>
</template>
