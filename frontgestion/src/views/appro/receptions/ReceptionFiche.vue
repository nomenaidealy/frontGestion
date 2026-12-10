<script setup>
// Fiche réception (P4, RG-REC-01..09) : contrôle qualité, validation idempotente (@Version), requalification de
// quarantaine, réclamations et bons de retour liés. Les boutons suivent f.actions renvoyé par le back.
import { computed, onMounted, ref, watch } from 'vue'
import { receptionsApi } from '@/api/appro/receptions'
import { reclamationsApi, TYPES_RECLAMATION } from '@/api/appro/reclamations'
import { retoursApi, SUITES_RETOUR } from '@/api/appro/retours'
import { qte } from '@/api/appro/stocks'
import { useToast } from '@/composables/useToast'
import { dateFr, dateHeure } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const props = defineProps({ id: { type: [String, Number], required: true } })
const toast = useToast()
const f = ref(null)          // { entete, motifSurplus, lignes, actions }
const reclamations = ref([])
const retours = ref([])
const erreur = ref('')
const envoi = ref(false)

async function charger() {
  try {
    const [fiche, rc, rt] = await Promise.all([
      receptionsApi.lire(props.id),
      reclamationsApi.lister({ idReception: props.id, size: 50 }).catch(() => ({ content: [] })),
      retoursApi.lister({ idReception: props.id, size: 50 }).catch(() => ({ content: [] })),
    ])
    f.value = fiche
    reclamations.value = rc.content || []
    retours.value = rt.content || []
    erreur.value = ''
  } catch (e) { erreur.value = e.message }
}
watch(() => props.id, charger)
onMounted(charger)

const e = computed(() => f.value?.entete || {})
const actions = computed(() => f.value?.actions || {})
const n = (v) => Number(v || 0)
// Valeurs dérivées des cumuls de la ligne
const quarantaine = (l) => Math.max(0, n(l.qteRefusee) - n(l.qteRequalifiee) - n(l.qteRetournee))
const reliquat = (l) => Math.max(0, n(l.qteCommandee) - n(l.qteAccepteeCumulee))
const manquant = (l) => n(l.qteBl) > n(l.qteRecue)
const totalAccepte = computed(() => (f.value?.lignes || []).reduce((s, l) => s + n(l.qteAcceptee), 0))
const totalRefuse = computed(() => (f.value?.lignes || []).reduce((s, l) => s + n(l.qteRefusee), 0))

/** Erreur du back telle quelle ; sur un 409 (modifiée entre-temps, déjà validée…), on recharge. */
function echec(err) {
  toast.erreur(err)
  if (err.status === 409) charger()
}

async function envoyerAuControle() {
  envoi.value = true
  try {
    f.value = await receptionsApi.envoyerAuControle(e.value.id, e.value.version)
    toast.ok('Réception transmise au contrôle qualité')
  } catch (err) { echec(err) } finally { envoi.value = false }
}

async function valider() {
  if (!confirm(`Valider la réception ${e.value.reference} ?\n+${qte(totalAccepte.value)} en stock disponible, +${qte(totalRefuse.value)} en quarantaine. Cette opération impacte le stock et ne peut pas être refaite.`)) return
  envoi.value = true
  try {
    f.value = await receptionsApi.valider(e.value.id, e.value.version)
    toast.ok('Réception validée : stock mis à jour')
  } catch (err) { echec(err) } finally { envoi.value = false }
}

// Annulation
const annul = ref(null)
async function annuler() {
  const a = annul.value
  if (!a.motif.trim()) { a.erreur = 'Le motif est obligatoire.'; return }
  a.envoi = true
  try {
    f.value = await receptionsApi.annuler(e.value.id, e.value.version, a.motif.trim())
    toast.ok('Réception annulée')
    annul.value = null
  } catch (err) { a.erreur = err.message; a.envoi = false; if (err.status === 409) charger() }
}

// Requalification quarantaine → disponible (RG-REC-08)
const requal = ref(null)
function ouvrirRequal(l) { requal.value = { ligne: l, max: quarantaine(l), quantite: quarantaine(l), motif: '', erreur: '', envoi: false } }
async function requalifier() {
  const q = requal.value
  if (!(n(q.quantite) > 0) || n(q.quantite) > q.max) { q.erreur = `Quantité entre 0 et ${qte(q.max)}.`; return }
  if (!q.motif.trim()) { q.erreur = 'Le motif est obligatoire.'; return }
  q.envoi = true
  try {
    f.value = await receptionsApi.requalifier(q.ligne.id, n(q.quantite), q.motif.trim())
    toast.ok(`${qte(q.quantite)} ${q.ligne.unite} requalifiée(s) en stock disponible`)
    requal.value = null
  } catch (err) { q.erreur = err.message; q.envoi = false; if (err.status === 409) charger() }
}

// Réclamation fournisseur (RG-RET-01)
const recl = ref(null)
function ouvrirReclamation() { recl.value = { idReceptionLigne: null, type: '', description: '', preuve: null, erreur: '', envoi: false } }
async function reclamer() {
  const c = recl.value
  if (!c.type || !c.description.trim()) { c.erreur = 'Le type et la description sont obligatoires.'; return }
  c.envoi = true
  try {
    const res = await reclamationsApi.creer({ idReception: e.value.id, idReceptionLigne: c.idReceptionLigne, type: c.type, description: c.description.trim() }, c.preuve)
    toast.ok(`Réclamation ${res.reference} enregistrée`)
    recl.value = null
    charger()
  } catch (err) { c.erreur = err.message; c.envoi = false }
}
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!f" />
  <template v-else>
    <PageHeader :titre="`Réception ${e.reference}`" retour="/appro/receptions" retour-libelle="Réceptions">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <Statut type="reception" :valeur="e.etat" />
          {{ e.fournisseur }} — BL {{ e.numBl }} du {{ dateFr(e.dateReception) }}
        </p>
      </template>
      <button v-if="actions.peutAnnuler" type="button" class="btn btn-outline-danger" :disabled="envoi" @click="annul = { motif: '', erreur: '', envoi: false }">Annuler</button>
      <button v-if="actions.peutReclamer" type="button" class="btn btn-light" @click="ouvrirReclamation"><Icon name="alert" /> Réclamation</button>
      <RouterLink v-if="actions.peutRetourner" :to="{ path: '/appro/retours/nouveau', query: { idReception: e.id } }" class="btn btn-light"><Icon name="swap" /> Bon de retour</RouterLink>
      <RouterLink v-if="actions.peutModifier" :to="`/appro/receptions/${e.id}/modifier`" class="btn btn-light"><Icon name="edit" /> Modifier</RouterLink>
      <button v-if="actions.peutEnvoyerAuControle" type="button" class="btn btn-primary" :disabled="envoi" @click="envoyerAuControle"><Icon name="send" /> Soumettre au CQ</button>
      <button v-if="actions.peutValider" type="button" class="btn btn-primary" :disabled="envoi" @click="valider"><Icon name="check" /> Valider</button>
    </PageHeader>

    <div v-if="e.autoriserSurplus" class="alert alert-info"><b>Surplus autorisé</b> : {{ f.motifSurplus }}</div>

    <div class="split">
      <div>
        <section class="panel">
          <div class="panel-head"><h2>Lignes</h2></div>
          <div class="table-responsive">
            <table class="table">
              <thead>
                <tr><th>Article</th><th class="num">BL</th><th class="num">Reçue</th><th class="num">Acceptée</th><th class="num">Refusée</th><th class="num">Quarantaine</th><th class="num">Retournée</th><th class="num">Requalifiée</th><th class="num">Reliquat BC</th><th></th></tr>
              </thead>
              <tbody>
                <tr v-for="l in f.lignes" :key="l.id">
                  <td>
                    <span class="cell-main">{{ l.article }}</span>
                    <span class="cell-sub">{{ l.sku }} · {{ l.unite }}</span>
                    <span v-if="manquant(l)" class="status wait">Manquant</span>
                    <span v-if="l.numeroLot" class="cell-sub">Lot {{ l.numeroLot }}<template v-if="l.dateExpiration"> · exp. {{ dateFr(l.dateExpiration) }}</template></span>
                    <span v-if="l.motifRefus" class="cell-sub">Refus : {{ l.motifRefus }}</span>
                  </td>
                  <td class="num">{{ qte(l.qteBl) }}</td>
                  <td class="num">{{ qte(l.qteRecue) }}</td>
                  <td class="num"><b>{{ qte(l.qteAcceptee) }}</b></td>
                  <td class="num">{{ qte(l.qteRefusee) }}</td>
                  <td class="num">{{ qte(quarantaine(l)) }}</td>
                  <td class="num">{{ qte(l.qteRetournee) }}</td>
                  <td class="num">{{ qte(l.qteRequalifiee) }}</td>
                  <td class="num">{{ qte(reliquat(l)) }}</td>
                  <td class="right">
                    <button v-if="actions.peutRequalifier && quarantaine(l) > 0" type="button" class="btn btn-sm btn-light" @click="ouvrirRequal(l)">Requalifier</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <div class="grid-2" style="margin-top:18px">
          <section class="panel">
            <div class="panel-head"><h2>Réclamations</h2></div>
            <div v-if="!reclamations.length" class="panel-body"><p class="muted small mb-0">Aucune réclamation.</p></div>
            <ul v-else class="list-group list-group-flush">
              <li v-for="d in reclamations" :key="d.id" class="list-group-item d-flex justify-content-between align-items-center gap-2">
                <span><b>{{ d.reference }}</b><span class="cell-sub">{{ TYPES_RECLAMATION[d.type] || d.type }}<template v-if="d.article"> · {{ d.article }}</template> · {{ dateHeure(d.dateCreation) }}</span></span>
                <Statut type="reclamation" :valeur="d.statut" />
              </li>
            </ul>
          </section>
          <section class="panel">
            <div class="panel-head"><h2>Bons de retour</h2></div>
            <div v-if="!retours.length" class="panel-body"><p class="muted small mb-0">Aucun bon de retour.</p></div>
            <ul v-else class="list-group list-group-flush">
              <li v-for="d in retours" :key="d.id" class="list-group-item d-flex justify-content-between align-items-center gap-2">
                <span><RouterLink :to="`/appro/retours/${d.id}`"><b>{{ d.reference }}</b></RouterLink><span class="cell-sub">Suite : {{ SUITES_RETOUR[d.suite] || d.suite }} · {{ dateFr(d.dateRetour) }}</span></span>
                <Statut type="retour" :valeur="d.etat" />
              </li>
            </ul>
          </section>
        </div>
      </div>

      <section class="panel">
        <div class="panel-head"><h2>Réception</h2></div>
        <div class="panel-body">
          <dl class="facts" style="grid-template-columns:1fr">
            <div><dt>Bon de commande</dt><dd><RouterLink :to="`/appro/commandes/${e.idBc}`">{{ e.referenceBc }}</RouterLink></dd></div>
            <div><dt>Fournisseur</dt><dd>{{ e.fournisseur }}</dd></div>
            <div><dt>Dépôt</dt><dd>{{ e.depot }}</dd></div>
            <div><dt>Bon de livraison</dt><dd>{{ e.numBl }}</dd></div>
            <div><dt>Magasinier</dt><dd>{{ e.magasinier || '—' }}</dd></div>
            <div><dt>Contrôleur qualité</dt><dd>{{ e.controleurQualite || '—' }}</dd></div>
            <div><dt>Validée le</dt><dd>{{ e.dateValidation ? dateHeure(e.dateValidation) : '—' }}</dd></div>
          </dl>
        </div>
      </section>
    </div>

    <Modal v-if="annul" titre="Annuler la réception" @fermer="annul = null">
      <div v-if="annul.erreur" class="alert alert-danger">{{ annul.erreur }}</div>
      <label class="form-label" for="an-motif">Motif (obligatoire)</label>
      <textarea id="an-motif" v-model="annul.motif" rows="3" class="form-control"></textarea>
      <template #pied>
        <button type="button" class="btn btn-light" @click="annul = null">Fermer</button>
        <button type="button" class="btn btn-danger" :disabled="annul.envoi" @click="annuler">Annuler la réception</button>
      </template>
    </Modal>

    <Modal v-if="requal" titre="Requalifier la quarantaine" @fermer="requal = null">
      <div v-if="requal.erreur" class="alert alert-danger">{{ requal.erreur }}</div>
      <p class="small">
        <b>{{ requal.ligne.article }}</b> : {{ qte(requal.max) }} {{ requal.ligne.unite }} en quarantaine.
        La quantité requalifiée passe en stock disponible au prix du BC et augmente le cumul accepté (RG-REC-08).
      </p>
      <div class="form-grid">
        <div><label class="form-label" for="rq-q">Quantité</label><input id="rq-q" v-model.number="requal.quantite" type="number" min="0" :max="requal.max" step="any" class="form-control"></div>
        <div class="full"><label class="form-label" for="rq-m">Motif (obligatoire)</label><textarea id="rq-m" v-model="requal.motif" rows="2" class="form-control"></textarea></div>
      </div>
      <template #pied>
        <button type="button" class="btn btn-light" @click="requal = null">Fermer</button>
        <button type="button" class="btn btn-primary" :disabled="requal.envoi" @click="requalifier">Requalifier</button>
      </template>
    </Modal>

    <Modal v-if="recl" titre="Nouvelle réclamation fournisseur" @fermer="recl = null">
      <div v-if="recl.erreur" class="alert alert-danger">{{ recl.erreur }}</div>
      <div class="form-grid">
        <div>
          <label class="form-label" for="rc-type">Type</label>
          <select id="rc-type" v-model="recl.type" class="form-select">
            <option value="" disabled>Choisir…</option>
            <option v-for="(lib, k) in TYPES_RECLAMATION" :key="k" :value="k">{{ lib }}</option>
          </select>
        </div>
        <div>
          <label class="form-label" for="rc-ligne">Ligne concernée</label>
          <select id="rc-ligne" v-model="recl.idReceptionLigne" class="form-select">
            <option :value="null">Toute la réception</option>
            <option v-for="l in f.lignes" :key="l.id" :value="l.id">{{ l.article }}</option>
          </select>
        </div>
        <div class="full"><label class="form-label" for="rc-desc">Description (obligatoire)</label><textarea id="rc-desc" v-model="recl.description" rows="3" class="form-control"></textarea></div>
        <div class="full"><label class="form-label" for="rc-pj">Preuve (photo, PDF — facultatif)</label><input id="rc-pj" type="file" accept="application/pdf,image/*" class="form-control" @change="(ev) => (recl.preuve = ev.target.files[0] || null)"></div>
      </div>
      <p class="small muted mt-2 mb-0">Chaque réclamation fait baisser la note qualité du fournisseur (RG-RET-05).</p>
      <template #pied>
        <button type="button" class="btn btn-light" @click="recl = null">Fermer</button>
        <button type="button" class="btn btn-primary" :disabled="recl.envoi" @click="reclamer">Enregistrer</button>
      </template>
    </Modal>
  </template>
</template>
