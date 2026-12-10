<script setup>
// Fiche réception (P4, RG-REC-01..09) : contrôle qualité, validation idempotente, requalification de quarantaine,
// réclamations et bons de retour liés. Les boutons suivent r.actions renvoyé par le back.
import { computed, onMounted, ref, watch } from 'vue'
import { receptionsApi } from '@/api/appro/receptions'
import { reclamationsApi, TYPES_RECLAMATION } from '@/api/appro/reclamations'
import { SUITES_RETOUR } from '@/api/appro/retours'
import { qte } from '@/api/appro/stocks'
import { useToast } from '@/composables/useToast'
import { useAuth } from '@/composables/useAuth'
import { dateFr, dateHeure } from '@/utils/format'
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
  try { r.value = await receptionsApi.lireFiche(props.id); erreur.value = '' } catch (e) { erreur.value = e.message }
}
watch(() => props.id, charger)
onMounted(charger)

const actions = computed(() => r.value?.actions || {})
const n = (v) => Number(v || 0)
// Le demandeur (hors service Appro) n'ouvre que le service fait de ses demandes : ni liste des réceptions ni BC
const { peut } = useAuth()
const lecteurAppro = peut('appro.receptions.consulter')
const voitBc = peut('appro.commandes.consulter')
// Un service se constate (« service fait ») : il n'entre ni en stock ni en quarantaine.
const estService = (l) => l.typeArticle === 'SERVICE'
const queDesServices = computed(() => (r.value?.lignes || []).length > 0 && r.value.lignes.every(estService))
const biens = computed(() => (r.value?.lignes || []).filter((l) => !estService(l)))
const totalAccepte = computed(() => biens.value.reduce((s, l) => s + n(l.qteAcceptee), 0))
const totalRefuse = computed(() => biens.value.reduce((s, l) => s + n(l.qteRefusee), 0))

/** Erreur du back telle quelle ; sur un 409 (modifiée entre-temps, déjà validée…), on recharge. */
function echec(e) {
  toast.erreur(e)
  if (e.status === 409) charger()
}

async function soumettre() {
  envoi.value = true
  try {
    await receptionsApi.soumettreControle(r.value.id, r.value.version)
    toast.ok('Réception transmise au contrôle qualité')
    await charger()
  } catch (e) { echec(e) } finally { envoi.value = false }
}

async function valider() {
  const message = queDesServices.value
    ? `Valider le service fait ${r.value.reference} ?\nLes quantités acceptées sont constatées sur le bon de commande. Cette opération ne peut pas être refaite.`
    : `Valider la réception ${r.value.reference} ?\n+${qte(totalAccepte.value)} en stock disponible, +${qte(totalRefuse.value)} en quarantaine. Cette opération impacte le stock et ne peut pas être refaite.`
  if (!confirm(message)) return
  envoi.value = true
  try {
    const res = await receptionsApi.valider(r.value.id, r.value.version)
    toast.ok(`Réception validée : BC ${res.etatBc ? res.etatBc.replaceAll('_', ' ').toLowerCase() : 'mis à jour'}`)
    await charger()
  } catch (e) { echec(e) } finally { envoi.value = false }
}

// Annulation
const annul = ref(null)
async function annuler() {
  const a = annul.value
  if (!a.motif.trim()) { a.erreur = 'Le motif est obligatoire.'; return }
  a.envoi = true
  try {
    await receptionsApi.annuler(r.value.id, r.value.version, a.motif.trim())
    toast.ok('Réception annulée')
    annul.value = null
    charger()
  } catch (e) { a.erreur = e.message; a.envoi = false; if (e.status === 409) charger() }
}

// Requalification quarantaine → disponible (RG-REC-08)
const requal = ref(null)
function ouvrirRequal(l) { requal.value = { ligne: l, quantite: n(l.qteRequalifiable), motif: '', erreur: '', envoi: false } }
async function requalifier() {
  const q = requal.value
  if (!(n(q.quantite) > 0) || n(q.quantite) > n(q.ligne.qteRequalifiable)) { q.erreur = `Quantité entre 0 et ${qte(q.ligne.qteRequalifiable)}.`; return }
  if (!q.motif.trim()) { q.erreur = 'Le motif est obligatoire.'; return }
  q.envoi = true
  try {
    await receptionsApi.requalifier(q.ligne.id, n(q.quantite), q.motif.trim())
    toast.ok(`${qte(q.quantite)} ${q.ligne.unite} requalifiée(s) en stock disponible`)
    requal.value = null
    charger()
  } catch (e) { q.erreur = e.message; q.envoi = false; if (e.status === 409) charger() }
}

// Réclamation fournisseur (RG-RET-01)
const recl = ref(null)
function ouvrirReclamation() { recl.value = { idReceptionLigne: null, type: '', description: '', preuve: null, erreur: '', envoi: false } }
async function reclamer() {
  const c = recl.value
  if (!c.type || !c.description.trim()) { c.erreur = 'Le type et la description sont obligatoires.'; return }
  c.envoi = true
  try {
    const res = await reclamationsApi.creer({ idReception: r.value.id, idReceptionLigne: c.idReceptionLigne, type: c.type, description: c.description.trim() }, c.preuve)
    toast.ok(`Réclamation ${res.reference} enregistrée`)
    recl.value = null
    charger()
  } catch (e) { c.erreur = e.message; c.envoi = false }
}
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!r" />
  <template v-else>
    <PageHeader :titre="`Réception ${r.reference}`" :retour="lecteurAppro ? '/appro/receptions' : '/appro/demandes'" :retour-libelle="lecteurAppro ? 'Réceptions' : 'Mes demandes'">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <Statut type="reception" :valeur="r.etat" />
          {{ r.fournisseur }} — {{ queDesServices ? 'service fait' : 'BL' }} {{ queDesServices && r.numBl === 'Service fait' ? '' : r.numBl }} du {{ dateFr(r.dateReception) }}
        </p>
      </template>
      <button v-if="actions.peutAnnuler" type="button" class="btn btn-outline-danger" :disabled="envoi" @click="annul = { motif: '', erreur: '', envoi: false }">Annuler</button>
      <button v-if="actions.peutReclamer" type="button" class="btn btn-light" @click="ouvrirReclamation"><Icon name="alert" /> Réclamation</button>
      <RouterLink v-if="actions.peutRetourner" :to="{ path: '/appro/retours/nouveau', query: { idReception: r.id } }" class="btn btn-light"><Icon name="swap" /> Bon de retour</RouterLink>
      <RouterLink v-if="actions.peutModifier" :to="`/appro/receptions/${r.id}/modifier`" class="btn btn-light"><Icon name="edit" /> Modifier</RouterLink>
      <button v-if="actions.peutSoumettre" type="button" class="btn btn-primary" :disabled="envoi" @click="soumettre"><Icon name="send" /> Soumettre au CQ</button>
      <button v-if="actions.peutValider" type="button" class="btn btn-primary" :disabled="envoi" @click="valider"><Icon name="check" /> Valider</button>
    </PageHeader>

    <div v-if="r.autoriserSurplus" class="alert alert-info"><b>Surplus autorisé</b> (plafond +{{ qte(r.plafondSurplusPct) }} %) : {{ r.motifSurplus }}</div>

    <div class="split">
      <div>
        <section class="panel">
          <div class="panel-head"><h2>Lignes</h2></div>
          <div class="table-responsive">
            <table class="table">
              <thead>
                <tr v-if="queDesServices"><th>Service</th><th class="num">Réalisée</th><th class="num">Acceptée</th><th class="num">Non conforme</th><th class="num">Reste à réaliser</th><th></th></tr>
                <tr v-else><th>Article</th><th class="num">BL</th><th class="num">Reçue</th><th class="num">Acceptée</th><th class="num">Refusée</th><th class="num">Quarantaine</th><th class="num">Retournée</th><th class="num">Requalifiée</th><th class="num">Reliquat BC</th><th></th></tr>
              </thead>
              <tbody>
                <tr v-for="l in r.lignes" :key="l.id">
                  <td>
                    <span class="cell-main">{{ l.article }}</span>
                    <span class="cell-sub">{{ l.sku }} · {{ l.unite }}<template v-if="estService(l)"> · service</template></span>
                    <span v-if="l.manquant" class="status wait">Manquant</span>
                    <span v-if="l.numeroLot" class="cell-sub">Lot {{ l.numeroLot }}<template v-if="l.dateExpiration"> · exp. {{ dateFr(l.dateExpiration) }}</template></span>
                    <span v-if="l.numerosSerie" class="cell-sub">Séries : {{ l.numerosSerie }}</span>
                    <span v-if="l.motifRefus" class="cell-sub">{{ estService(l) ? 'Non conforme' : 'Refus' }} : {{ l.motifRefus }}</span>
                  </td>
                  <td v-if="!queDesServices" class="num">{{ estService(l) ? '—' : qte(l.qteBl) }}</td>
                  <td class="num">{{ qte(l.qteRecue) }}</td>
                  <td class="num"><b>{{ qte(l.qteAcceptee) }}</b></td>
                  <td class="num">{{ qte(l.qteRefusee) }}</td>
                  <template v-if="queDesServices" />
                  <template v-else-if="estService(l)"><td class="num muted">—</td><td class="num muted">—</td><td class="num muted">—</td></template>
                  <template v-else>
                    <td class="num">{{ qte(l.qteEnQuarantaine) }}</td>
                    <td class="num">{{ qte(l.qteRetournee) }}</td>
                    <td class="num">{{ qte(l.qteRequalifiee) }}</td>
                  </template>
                  <td class="num">{{ qte(l.reliquatBc) }}</td>
                  <td class="right">
                    <button v-if="actions.peutRequalifier && n(l.qteRequalifiable) > 0" type="button" class="btn btn-sm btn-light" @click="ouvrirRequal(l)">Requalifier</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <div :class="{ 'grid-2': !queDesServices }" style="margin-top:18px">
          <section class="panel">
            <div class="panel-head"><h2>Réclamations</h2></div>
            <div v-if="!r.reclamations?.length" class="panel-body"><p class="muted small mb-0">Aucune réclamation.</p></div>
            <ul v-else class="list-group list-group-flush">
              <li v-for="d in r.reclamations" :key="d.id" class="list-group-item d-flex justify-content-between align-items-center gap-2">
                <span><b>{{ d.reference }}</b><span class="cell-sub">{{ TYPES_RECLAMATION[d.type] || d.type }} · {{ dateHeure(d.date) }}</span></span>
                <Statut type="reclamation" :valeur="d.etat" />
              </li>
            </ul>
          </section>
          <section v-if="!queDesServices" class="panel">
            <div class="panel-head"><h2>Bons de retour</h2></div>
            <div v-if="!r.retours?.length" class="panel-body"><p class="muted small mb-0">Aucun bon de retour.</p></div>
            <ul v-else class="list-group list-group-flush">
              <li v-for="d in r.retours" :key="d.id" class="list-group-item d-flex justify-content-between align-items-center gap-2">
                <span><RouterLink :to="`/appro/retours/${d.id}`"><b>{{ d.reference }}</b></RouterLink><span class="cell-sub">Suite : {{ SUITES_RETOUR[d.type] || d.type }} · {{ dateFr(d.date) }}</span></span>
                <Statut type="retour" :valeur="d.etat" />
              </li>
            </ul>
          </section>
        </div>
      </div>

      <section class="panel">
        <div class="panel-head"><h2>{{ queDesServices ? 'Service fait' : 'Réception' }}</h2></div>
        <div class="panel-body">
          <dl class="facts" style="grid-template-columns:1fr">
            <div><dt>Bon de commande</dt><dd><RouterLink v-if="voitBc" :to="`/appro/commandes/${r.idBc}`">{{ r.refBc }}</RouterLink><template v-else>{{ r.refBc }}</template> <Statut v-if="r.etatBc" type="bc" :valeur="r.etatBc" /></dd></div>
            <div><dt>Fournisseur</dt><dd>{{ r.fournisseur }}</dd></div>
            <div v-if="!queDesServices"><dt>Dépôt</dt><dd>{{ r.depot }}</dd></div>
            <div><dt>{{ queDesServices ? 'Référence' : 'Bon de livraison' }}</dt><dd>{{ r.numBl }}<template v-if="r.idDocumentBl"> · BL scanné joint</template></dd></div>
            <div><dt>{{ queDesServices ? 'Saisi par' : 'Magasinier' }}</dt><dd>{{ r.magasinier || '—' }}</dd></div>
            <div><dt>Contrôleur qualité</dt><dd>{{ r.controleurQualite || '—' }}</dd></div>
            <div><dt>Validée le</dt><dd>{{ r.dateValidation ? dateHeure(r.dateValidation) : '—' }}</dd></div>
            <div><dt>Stock impacté</dt><dd>{{ r.stockImpacte ? 'Oui' : 'Non' }}</dd></div>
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
        <b>{{ requal.ligne.article }}</b> : {{ qte(requal.ligne.qteRequalifiable) }} {{ requal.ligne.unite }} requalifiable(s).
        La quantité requalifiée passe en stock disponible au prix du BC et augmente le cumul accepté (RG-REC-08).
      </p>
      <div class="form-grid">
        <div><label class="form-label" for="rq-q">Quantité</label><input id="rq-q" v-model.number="requal.quantite" type="number" min="0" :max="requal.ligne.qteRequalifiable" step="any" class="form-control"></div>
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
            <option v-for="l in r.lignes" :key="l.id" :value="l.id">{{ l.article }}</option>
          </select>
        </div>
        <div class="full"><label class="form-label" for="rc-desc">Description (obligatoire)</label><textarea id="rc-desc" v-model="recl.description" rows="3" class="form-control"></textarea></div>
        <div class="full"><label class="form-label" for="rc-pj">Preuve (photo, PDF — facultatif)</label><input id="rc-pj" type="file" accept="application/pdf,image/*" class="form-control" @change="(e) => (recl.preuve = e.target.files[0] || null)"></div>
      </div>
      <p class="small muted mt-2 mb-0">Chaque réclamation fait baisser la note qualité du fournisseur (RG-RET-05).</p>
      <template #pied>
        <button type="button" class="btn btn-light" @click="recl = null">Fermer</button>
        <button type="button" class="btn btn-primary" :disabled="recl.envoi" @click="reclamer">Enregistrer</button>
      </template>
    </Modal>
  </template>
</template>
