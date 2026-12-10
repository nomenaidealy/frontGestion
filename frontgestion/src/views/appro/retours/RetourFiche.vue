<script setup>
// Fiche bon de retour (P4, RG-RET-02..04) : validation (sortie de quarantaine RETOUR_FOURNISSEUR),
// puis suite AVOIR (avoir reçu) ou REMPLACEMENT (réception de remplacement). Boutons selon r.actions.
import { computed, onMounted, ref, watch } from 'vue'
import { retoursApi, SUITES_RETOUR } from '@/api/appro/retours'
import { receptionsApi } from '@/api/appro/receptions'
import { qte } from '@/api/appro/stocks'
import { useToast } from '@/composables/useToast'
import { dateFr } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const props = defineProps({ id: { type: [String, Number], required: true } })
const toast = useToast()
const r = ref(null)
const erreur = ref('')
const envoi = ref(false)

async function charger() {
  try { r.value = await retoursApi.lire(props.id); erreur.value = '' } catch (e) { erreur.value = e.message }
}
watch(() => props.id, charger)
onMounted(charger)

const actions = computed(() => r.value?.actions || {})

function echec(e) {
  toast.erreur(e)
  if (e.status === 409) charger()
}

async function valider() {
  if (!confirm(`Valider le bon de retour ${r.value.reference} ? Les quantités sortent de la quarantaine (retour fournisseur).`)) return
  envoi.value = true
  try {
    await retoursApi.valider(r.value.id, r.value.version)
    toast.ok('Bon de retour validé : quarantaine mise à jour')
    await charger()
  } catch (e) { echec(e) } finally { envoi.value = false }
}

async function avoirRecu() {
  if (!confirm('Confirmer la réception de l’avoir fournisseur pour ce retour ?')) return
  envoi.value = true
  try {
    await retoursApi.avoirRecu(r.value.id)
    toast.ok('Retour marqué « Avoir reçu »')
    await charger()
  } catch (e) { echec(e) } finally { envoi.value = false }
}

// Remplacement : choix d'une réception validée du même BC
const rempl = ref(null)
async function ouvrirRemplacement() {
  rempl.value = { idReception: null, options: [], erreur: '', envoi: false, chargement: true }
  try {
    const page = await receptionsApi.lister({ idBc: r.value.idBc, etat: 'VALIDEE', size: 100 })
    rempl.value.options = page.content.filter((x) => x.id !== r.value.idReception)
  } catch (e) { rempl.value.erreur = e.message }
  rempl.value.chargement = false
}
async function marquerRemplace() {
  const m = rempl.value
  if (!m.idReception) { m.erreur = 'Choisissez la réception de remplacement.'; return }
  m.envoi = true
  try {
    await retoursApi.remplacement(r.value.id, m.idReception)
    toast.ok('Retour marqué « Remplacé »')
    rempl.value = null
    charger()
  } catch (e) { m.erreur = e.message; m.envoi = false; if (e.status === 409) charger() }
}
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!r" />
  <template v-else>
    <PageHeader :titre="`Bon de retour ${r.reference}`" retour="/appro/retours" retour-libelle="Retours fournisseur">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <Statut type="retour" :valeur="r.etat" />
          {{ r.fournisseur }} — suite : {{ SUITES_RETOUR[r.suite] || r.suite }} · {{ dateFr(r.dateRetour) }}
        </p>
      </template>
      <button v-if="actions.peutMarquerRemplace" type="button" class="btn btn-light" :disabled="envoi" @click="ouvrirRemplacement">Marquer remplacé</button>
      <button v-if="actions.peutMarquerAvoirRecu" type="button" class="btn btn-light" :disabled="envoi" @click="avoirRecu">Avoir reçu</button>
      <button v-if="actions.peutValider" type="button" class="btn btn-primary" :disabled="envoi" @click="valider"><Icon name="check" /> Valider</button>
    </PageHeader>

    <div class="split">
      <section class="panel">
        <div class="panel-head"><h2>Lignes retournées</h2></div>
        <div class="table-responsive">
          <table class="table">
            <thead><tr><th>Article</th><th>Lot</th><th class="num">Quantité</th></tr></thead>
            <tbody>
              <tr v-for="l in r.lignes" :key="l.id">
                <td><span class="cell-main">{{ l.article }}</span><span class="cell-sub">{{ l.sku }}</span></td>
                <td>{{ l.numeroLot || '—' }}</td>
                <td class="num">{{ qte(l.quantite) }} {{ l.unite }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head"><h2>Retour</h2></div>
        <div class="panel-body">
          <dl class="facts" style="grid-template-columns:1fr">
            <div><dt>Réception</dt><dd><RouterLink :to="`/appro/receptions/${r.idReception}`">{{ r.refReception }}</RouterLink></dd></div>
            <div><dt>Bon de commande</dt><dd><RouterLink :to="`/appro/commandes/${r.idBc}`">{{ r.refBc }}</RouterLink></dd></div>
            <div><dt>Réclamation</dt><dd>{{ r.refReclamation || '—' }}</dd></div>
            <div v-if="r.refReceptionRemplacement"><dt>Réception de remplacement</dt><dd><RouterLink :to="`/appro/receptions/${r.idReceptionRemplacement}`">{{ r.refReceptionRemplacement }}</RouterLink></dd></div>
            <div><dt>Motif</dt><dd>{{ r.motif }}</dd></div>
            <div><dt>Auteur</dt><dd>{{ r.auteur || '—' }}</dd></div>
            <div><dt>Stock impacté</dt><dd>{{ r.stockImpacte ? 'Oui (sortie de quarantaine)' : 'Non' }}</dd></div>
          </dl>
        </div>
      </section>
    </div>

    <Modal v-if="rempl" titre="Marquer le retour comme remplacé" @fermer="rempl = null">
      <div v-if="rempl.erreur" class="alert alert-danger">{{ rempl.erreur }}</div>
      <p class="small">Choisissez la réception validée qui a apporté la marchandise de remplacement (même bon de commande).</p>
      <p v-if="rempl.chargement" class="small muted">Chargement…</p>
      <p v-else-if="!rempl.options.length" class="small text-warning">Aucune autre réception validée sur ce BC : saisissez d'abord la livraison de remplacement.</p>
      <select v-else v-model="rempl.idReception" class="form-select" aria-label="Réception de remplacement">
        <option :value="null" disabled>Choisir…</option>
        <option v-for="o in rempl.options" :key="o.id" :value="o.id">{{ o.reference }} — BL {{ o.numBl }} du {{ dateFr(o.dateReception) }}</option>
      </select>
      <template #pied>
        <button type="button" class="btn btn-light" @click="rempl = null">Fermer</button>
        <button type="button" class="btn btn-primary" :disabled="rempl.envoi || !rempl.idReception" @click="marquerRemplace">Confirmer</button>
      </template>
    </Modal>
  </template>
</template>
