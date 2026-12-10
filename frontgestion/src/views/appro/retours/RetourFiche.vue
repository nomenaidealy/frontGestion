<script setup>
// Fiche bon de retour (P4, RG-RET-02..04). Validation = sortie de quarantaine (RETOUR_FOURNISSEUR) ;
// suite AVOIR : l'avoir QUANTITE est créé automatiquement (C7) et le bon passe « Avoir reçu » ;
// suite REMPLACEMENT : on rattache la réception de remplacement (validée, même BC).
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { retoursApi, SUITES_RETOUR } from '@/api/appro/retours'
import { receptionsApi } from '@/api/appro/receptions'
import { qte } from '@/api/appro/stocks'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { ariary, dateFr } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const props = defineProps({ id: { type: [String, Number], required: true } })
const router = useRouter()
const { peut } = useAuth()
const toast = useToast()
const gerer = peut('appro.retours.gerer')
const voirAvoirs = peut('appro.avoirs.consulter')

const r = ref(null) // { entete, lignes }
const idBc = ref(null)
const erreur = ref('')
const envoi = ref(false)

async function charger() {
  try {
    r.value = await retoursApi.lire(props.id)
    erreur.value = ''
    receptionsApi.lire(r.value.entete.idReception).then((x) => { idBc.value = x.entete.idBc }).catch(() => {})
  } catch (e) { erreur.value = e.message }
}
watch(() => props.id, charger)
onMounted(charger)

const e = computed(() => r.value?.entete || {})
const valeurHt = computed(() => (r.value?.lignes || []).reduce((s, l) => s + Number(l.quantite || 0) * Number(l.prixUnitaireHt || 0), 0))
const actions = computed(() => ({
  peutValider: gerer && e.value.etat === 'BROUILLON',
  peutSupprimer: gerer && e.value.etat === 'BROUILLON',
  peutMarquerRemplace: gerer && e.value.etat === 'VALIDE' && e.value.suite === 'REMPLACEMENT',
}))

function echec(err) {
  toast.erreur(err)
  if (err.status === 409) charger()
}

const confirmation = ref(false)
async function valider() {
  envoi.value = true
  try {
    r.value = await retoursApi.valider(e.value.id, e.value.version)
    confirmation.value = false
    toast.ok(r.value.entete.referenceAvoir
      ? `Retour validé : avoir ${r.value.entete.referenceAvoir} créé`
      : 'Bon de retour validé : quarantaine mise à jour')
  } catch (err) { confirmation.value = false; echec(err) } finally { envoi.value = false }
}

async function supprimer() {
  if (!confirm(`Supprimer le brouillon ${e.value.reference} ?`)) return
  envoi.value = true
  try {
    await retoursApi.supprimer(e.value.id)
    toast.ok('Brouillon supprimé')
    router.push('/appro/retours')
  } catch (err) { echec(err) } finally { envoi.value = false }
}

// Remplacement : choix d'une réception validée du même BC
const rempl = ref(null)
async function ouvrirRemplacement() {
  rempl.value = { idReception: null, options: [], erreur: '', envoi: false, chargement: true }
  try {
    if (!idBc.value) idBc.value = (await receptionsApi.lire(e.value.idReception)).entete.idBc
    const page = await receptionsApi.lister({ idBc: idBc.value, etat: 'VALIDEE', size: 100 })
    rempl.value.options = page.content.filter((x) => x.id !== e.value.idReception)
  } catch (err) { rempl.value.erreur = err.message }
  rempl.value.chargement = false
}
async function marquerRemplace() {
  const m = rempl.value
  if (!m.idReception) { m.erreur = 'Choisissez la réception de remplacement.'; return }
  m.envoi = true
  try {
    r.value = await retoursApi.remplacement(e.value.id, m.idReception)
    toast.ok('Retour marqué « Remplacé »')
    rempl.value = null
  } catch (err) { m.erreur = err.message; m.envoi = false; if (err.status === 409) charger() }
}
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!r" />
  <template v-else>
    <PageHeader :titre="`Bon de retour ${e.reference}`" retour="/appro/retours" retour-libelle="Retours fournisseur">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <Statut type="retour" :valeur="e.etat" />
          {{ e.fournisseur }} — suite : {{ SUITES_RETOUR[e.suite] || e.suite }} · {{ dateFr(e.dateRetour) }}
        </p>
      </template>
      <a :href="retoursApi.pdfUrl(e.id)" target="_blank" rel="noopener" class="btn btn-light"><Icon name="download" /> PDF</a>
      <button v-if="actions.peutSupprimer" type="button" class="btn btn-light" :disabled="envoi" @click="supprimer"><Icon name="trash" /> Supprimer</button>
      <button v-if="actions.peutMarquerRemplace" type="button" class="btn btn-light" :disabled="envoi" @click="ouvrirRemplacement">Marquer remplacé</button>
      <button v-if="actions.peutValider" type="button" class="btn btn-primary" :disabled="envoi" @click="confirmation = true"><Icon name="check" /> Valider</button>
    </PageHeader>

    <div v-if="e.etat === 'BROUILLON'" class="alert alert-light small">
      La validation sort les quantités de la quarantaine (mouvement <code>RETOUR_FOURNISSEUR</code>) sans modifier le reliquat du BC.
      <template v-if="e.suite === 'AVOIR'"> Un avoir « quantité » sera créé automatiquement pour la Finance.</template>
    </div>
    <div v-if="e.referenceAvoir" class="alert alert-success d-flex align-items-center gap-2">
      <Icon name="link" />
      <span class="flex-grow-1">Avoir <b>{{ e.referenceAvoir }}</b> créé depuis ce retour : la Finance l'impute sur la facture du fournisseur.</span>
      <RouterLink v-if="voirAvoirs" :to="{ path: '/appro/avoirs', query: { id: e.idAvoir } }" class="btn btn-sm btn-light">Voir l'avoir</RouterLink>
    </div>

    <div class="split">
      <section class="panel">
        <div class="panel-head"><h2>Lignes retournées</h2></div>
        <div class="table-responsive">
          <table class="table">
            <thead><tr><th>Article</th><th>Lot</th><th class="num">Quantité</th><th class="num">PU HT</th><th class="num">Valeur HT</th></tr></thead>
            <tbody>
              <tr v-for="l in r.lignes" :key="l.id">
                <td><span class="cell-main">{{ l.article }}</span><span class="cell-sub">{{ l.sku }}</span></td>
                <td>{{ l.numeroLot || '—' }}</td>
                <td class="num">{{ qte(l.quantite) }} {{ l.unite }}</td>
                <td class="num">{{ ariary(l.prixUnitaireHt) }}</td>
                <td class="num">{{ ariary(Number(l.quantite) * Number(l.prixUnitaireHt || 0)) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="panel-foot" style="justify-content:flex-end"><span class="small">Valeur du retour : <b>{{ ariary(valeurHt) }} HT</b></span></div>
      </section>

      <section class="panel">
        <div class="panel-head"><h2>Retour</h2></div>
        <div class="panel-body">
          <dl class="facts" style="grid-template-columns:1fr">
            <div><dt>Réception</dt><dd><RouterLink :to="`/appro/receptions/${e.idReception}`">{{ e.referenceReception }}</RouterLink></dd></div>
            <div><dt>Bon de commande</dt><dd><RouterLink v-if="idBc" :to="`/appro/commandes/${idBc}`">{{ e.referenceBc }}</RouterLink><template v-else>{{ e.referenceBc }}</template></dd></div>
            <div><dt>Réclamation</dt><dd><RouterLink v-if="e.idReclamation" :to="{ path: '/appro/reclamations', query: { id: e.idReclamation } }">{{ e.referenceReclamation }}</RouterLink><template v-else>—</template></dd></div>
            <div v-if="e.referenceReceptionRemplacement"><dt>Réception de remplacement</dt><dd>{{ e.referenceReceptionRemplacement }}</dd></div>
            <div><dt>Motif</dt><dd>{{ e.motif }}</dd></div>
            <div><dt>Auteur</dt><dd>{{ e.auteur || '—' }}</dd></div>
            <div><dt>Stock impacté</dt><dd>{{ e.etat === 'BROUILLON' ? 'Non' : 'Oui (sortie de quarantaine)' }}</dd></div>
          </dl>
        </div>
      </section>
    </div>

    <Modal v-if="confirmation" titre="Valider le bon de retour" @fermer="confirmation = false">
      <p>Valider <b>{{ e.reference }}</b> ? Les quantités ci-dessous sortent de la quarantaine et partent chez {{ e.fournisseur }}.</p>
      <ul class="small">
        <li v-for="l in r.lignes" :key="l.id">{{ l.article }} — {{ qte(l.quantite) }} {{ l.unite }}</li>
      </ul>
      <p v-if="e.suite === 'AVOIR'" class="small mb-0">Un avoir de <b>{{ ariary(valeurHt) }} HT</b> (hors TVA) sera créé automatiquement.</p>
      <template #pied>
        <button type="button" class="btn btn-light" @click="confirmation = false">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="envoi" @click="valider"><Icon name="check" /> Valider le retour</button>
      </template>
    </Modal>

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
