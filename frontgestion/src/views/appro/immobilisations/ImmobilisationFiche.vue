<script setup>
// Fiche immobilisation (P2, bonus) : plan d'amortissement, courbe de VNC, historique d'affectation.
// Les boutons suivent fiche.actions (back = autorité). Les messages 400/403/409 sont affichés tels quels.
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { immobilisationsApi, STATUTS_IMMO } from '@/api/appro/immobilisations'
import { articlesApi, entrepotsApi } from '@/api/appro/referentiels'
import { demandesApi } from '@/api/appro/demandes'
import { useToast } from '@/composables/useToast'
import { ariary, dateFr, aujourdhui } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const props = defineProps({ id: { type: [String, Number], required: true } })
const toast = useToast()
const fiche = ref(null)
const erreur = ref('')
const unites = ref([])
const sites = ref([])
const employes = ref([])
const dureeArticle = ref(null)
const modale = ref(null) // { type: 'service'|'affecter'|'statut'|'reformer'|'ceder', ...champs, erreur, envoi }

const imm = computed(() => fiche.value?.immobilisation)
const actions = computed(() => fiche.value?.actions || {})
const nomUnite = (id) => unites.value.find((u) => u.id === id)?.libelle || (id ? `Unité #${id}` : '—')
const nomSite = (id) => sites.value.find((s) => s.id === id)?.libelle || (id ? `Site #${id}` : '—')
const nomEmploye = (id) => employes.value.find((e) => e.id === id)?.nomComplet || (id ? `Employé #${id}` : '—')

async function charger() {
  try {
    fiche.value = await immobilisationsApi.lire(props.id)
    erreur.value = ''
    articlesApi.lire(fiche.value.immobilisation.idArticle).then((a) => { dureeArticle.value = a.dureeVieMois }).catch(() => {})
  } catch (e) { erreur.value = e.message }
}
onMounted(() => {
  charger()
  demandesApi.options().then((o) => { unites.value = o.unitesOrga || [] }).catch(() => {})
  entrepotsApi.sites({ actif: true }).then((s) => { sites.value = s }).catch(() => {})
  immobilisationsApi.employes().then((e) => { employes.value = e }).catch(() => {})
})
watch(() => props.id, charger)

// --- Courbe de VNC : point de départ (valeur brute) puis VNC à la fin de chaque période du plan.
const courbe = computed(() => {
  const plan = fiche.value?.plan || []
  if (!plan.length) return null
  const pts = [Number(imm.value.valeur), ...plan.map((l) => Number(l.vnc))]
  const max = Math.max(...pts, 1)
  const W = 640, H = 200, g = 44, d = 14
  const x = (i) => g + (i * (W - g - d)) / Math.max(pts.length - 1, 1)
  const y = (v) => d + (1 - v / max) * (H - d - 24)
  return {
    W, H, max,
    ligne: pts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '),
    aire: `${x(0)},${y(0)} ${pts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} ${x(pts.length - 1)},${y(0)}`,
    base: y(0), haut: y(max), x0: g, x1: W - d,
    comptabilises: plan.filter((l) => l.comptabilise).length,
    marque: (() => { const n = plan.filter((l) => l.comptabilise).length; return { cx: x(n), cy: y(pts[n]) } })(),
  }
})

// --- Modales
function ouvrir(type) {
  const base = { type, erreur: '', envoi: false }
  if (type === 'service') {
    Object.assign(base, { dateMiseService: aujourdhui(), dureeMois: imm.value.dureeMois || dureeArticle.value || null, valeurResiduelle: imm.value.valeurResiduelle ?? 0,
      idUniteOrga: imm.value.idUniteOrga, idSite: imm.value.idSite, idEmploye: imm.value.idEmploye })
  } else if (type === 'affecter') {
    Object.assign(base, { idUniteOrga: imm.value.idUniteOrga, idSite: imm.value.idSite, idEmploye: imm.value.idEmploye, commentaire: '' })
  } else if (type === 'statut') {
    Object.assign(base, { statut: imm.value.statut === 'EN_MAINTENANCE' ? 'EN_SERVICE' : 'EN_MAINTENANCE', commentaire: '' })
  } else {
    Object.assign(base, { motif: '', dateSortie: aujourdhui() })
  }
  modale.value = base
}
const TITRES = { service: 'Mise en service', affecter: 'Affecter', statut: 'Changer le statut', reformer: 'Réformer', ceder: 'Céder' }

async function valider() {
  const m = modale.value
  m.erreur = ''
  const nul = (v) => (v === '' || v === undefined ? null : v)
  try {
    if (m.type === 'service') {
      if (!(Number(m.dureeMois) > 0)) { m.erreur = 'La durée d\'amortissement (en mois) est obligatoire.'; return }
      m.envoi = true
      await immobilisationsApi.miseEnService(props.id, {
        dateMiseService: m.dateMiseService, dureeMois: Number(m.dureeMois), valeurResiduelle: Number(m.valeurResiduelle || 0),
        idUniteOrga: nul(m.idUniteOrga), idSite: nul(m.idSite), idEmploye: nul(m.idEmploye),
      })
    } else if (m.type === 'affecter') {
      m.envoi = true
      await immobilisationsApi.affecter(props.id, { idUniteOrga: nul(m.idUniteOrga), idSite: nul(m.idSite), idEmploye: nul(m.idEmploye), commentaire: m.commentaire || null })
    } else if (m.type === 'statut') {
      m.envoi = true
      await immobilisationsApi.changerStatut(props.id, m.statut, m.commentaire || null)
    } else {
      if (!m.motif.trim()) { m.erreur = 'Le motif est obligatoire.'; return }
      m.envoi = true
      await (m.type === 'reformer' ? immobilisationsApi.reformer : immobilisationsApi.ceder)(props.id, m.motif.trim(), m.dateSortie)
    }
    toast.ok(`${TITRES[m.type]} enregistré(e)`)
    modale.value = null
    await charger()
  } catch (e) {
    m.erreur = e.message
    m.envoi = false
    if (e.status === 409) charger() // conflit de version : on recharge l'état réel
  }
}
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!fiche" />
  <template v-else>
    <PageHeader :titre="imm.reference" retour="/appro/immobilisations" retour-libelle="Parc immobilisé">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2"><Statut type="immo" :valeur="imm.statut" />{{ imm.libelle }}<template v-if="imm.numeroSerie"> · S/N {{ imm.numeroSerie }}</template></p>
      </template>
      <button v-if="actions.peutMettreEnService" type="button" class="btn btn-primary" @click="ouvrir('service')"><Icon name="check" /> Mettre en service</button>
      <button v-if="actions.peutAffecter" type="button" class="btn btn-light" @click="ouvrir('affecter')"><Icon name="user" /> Affecter</button>
      <button v-if="actions.peutChangerStatut" type="button" class="btn btn-light" @click="ouvrir('statut')"><Icon name="swap" /> Statut</button>
      <template v-if="actions.peutSortir">
        <button type="button" class="btn btn-outline-danger" @click="ouvrir('reformer')">Réformer</button>
        <button type="button" class="btn btn-outline-danger" @click="ouvrir('ceder')">Céder</button>
      </template>
    </PageHeader>

    <div class="kpis">
      <div class="kpi"><div class="kpi-label">Valeur d'acquisition</div><div class="kpi-value">{{ ariary(imm.valeur) }}</div><div class="kpi-note">acquise le {{ dateFr(imm.dateAcquisition) }}</div></div>
      <div class="kpi"><div class="kpi-label">Amortissement cumulé</div><div class="kpi-value">{{ ariary(imm.amortissementCumule) }}</div></div>
      <div class="kpi"><div class="kpi-label">Valeur nette comptable</div><div class="kpi-value">{{ ariary(imm.valeurNetteComptable) }}</div><div v-if="imm.valeurResiduelle" class="kpi-note">résiduelle {{ ariary(imm.valeurResiduelle) }}</div></div>
    </div>

    <div class="split">
      <div>
        <section class="panel">
          <div class="panel-head"><h2>Évolution de la VNC</h2></div>
          <div class="panel-body">
            <p v-if="!courbe" class="text-muted mb-0">Le plan d'amortissement est généré à la mise en service.</p>
            <template v-else>
              <svg :viewBox="`0 0 ${courbe.W} ${courbe.H}`" role="img" :aria-label="`Courbe de la valeur nette comptable de ${ariary(imm.valeur)} à ${ariary(fiche.plan[fiche.plan.length - 1].vnc)}`" style="width:100%;height:auto;max-height:240px">
                <line :x1="courbe.x0" :x2="courbe.x1" :y1="courbe.base" :y2="courbe.base" stroke="currentColor" stroke-opacity=".25" />
                <line :x1="courbe.x0" :x2="courbe.x1" :y1="courbe.haut" :y2="courbe.haut" stroke="currentColor" stroke-opacity=".12" stroke-dasharray="3 3" />
                <text :x="courbe.x0 - 6" :y="courbe.haut + 4" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".6">{{ ariary(courbe.max) }}</text>
                <text :x="courbe.x0 - 6" :y="courbe.base + 4" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".6">0</text>
                <polygon :points="courbe.aire" fill="var(--sirh-primary, #2563eb)" fill-opacity=".1" />
                <polyline :points="courbe.ligne" fill="none" stroke="var(--sirh-primary, #2563eb)" stroke-width="2" stroke-linejoin="round" />
                <circle v-if="courbe.comptabilises" :cx="courbe.marque.cx" :cy="courbe.marque.cy" r="4.5" fill="var(--sirh-primary, #2563eb)" stroke="#fff" stroke-width="2" />
              </svg>
              <p class="form-text mb-0">{{ courbe.comptabilises }} période(s) sur {{ fiche.plan.length }} déjà comptabilisée(s) — le point marque la situation actuelle.</p>
            </template>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Plan d'amortissement</h2></div>
          <div v-if="!fiche.plan.length" class="panel-body text-muted">Aucun plan : l'immobilisation n'est pas encore mise en service.</div>
          <div v-else class="table-responsive" style="max-height:420px;overflow:auto">
            <table class="table">
              <thead><tr><th>Période</th><th class="num">Dotation</th><th class="num">Cumul</th><th class="num">VNC</th><th></th></tr></thead>
              <tbody>
                <tr v-for="l in fiche.plan" :key="l.id">
                  <td>{{ dateFr(l.periode) }}</td>
                  <td class="num">{{ ariary(l.dotation) }}</td>
                  <td class="num">{{ ariary(l.cumul) }}</td>
                  <td class="num">{{ ariary(l.vnc) }}</td>
                  <td><span class="status" :class="l.comptabilise ? 'ok' : ''">{{ l.comptabilise ? 'Comptabilisée' : 'À venir' }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <aside>
        <section class="panel">
          <div class="panel-head"><h2>Fiche</h2></div>
          <div class="panel-body">
            <dl class="facts">
              <div><dt>Article</dt><dd>{{ imm.articleSku }}</dd></div>
              <div><dt>Durée</dt><dd>{{ imm.dureeMois ? `${imm.dureeMois} mois` : '—' }}</dd></div>
              <div><dt>Mise en service</dt><dd>{{ dateFr(imm.dateMiseService) }}</dd></div>
              <div><dt>Fin d'amortissement</dt><dd>{{ dateFr(imm.dateFinAmortissement) }}</dd></div>
              <div><dt>Unité</dt><dd>{{ nomUnite(imm.idUniteOrga) }}</dd></div>
              <div><dt>Site</dt><dd>{{ nomSite(imm.idSite) }}</dd></div>
              <div><dt>Employé</dt><dd>{{ nomEmploye(imm.idEmploye) }}</dd></div>
            </dl>
            <p v-if="imm.commentaire" class="mt-2 mb-0">{{ imm.commentaire }}</p>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Historique d'affectation</h2></div>
          <div v-if="!fiche.affectations.length" class="panel-body text-muted">Aucune affectation.</div>
          <ul v-else class="list-unstyled mb-0 panel-body">
            <li v-for="a in fiche.affectations" :key="a.id" class="mb-2">
              <span class="cell-main">{{ nomUnite(a.idUniteOrga) }}<template v-if="a.idEmploye"> · {{ nomEmploye(a.idEmploye) }}</template></span>
              <span class="cell-sub">{{ dateFr(a.dateDebut) }} → {{ a.dateFin ? dateFr(a.dateFin) : 'en cours' }}<template v-if="a.idSite"> · {{ nomSite(a.idSite) }}</template></span>
              <span v-if="a.commentaire" class="cell-sub">{{ a.commentaire }}</span>
            </li>
          </ul>
        </section>
      </aside>
    </div>

    <Modal v-if="modale" :titre="TITRES[modale.type]" @fermer="modale = null">
      <div v-if="modale.erreur" class="alert alert-danger">{{ modale.erreur }}</div>

      <div v-if="modale.type === 'service'" class="form-grid">
        <div><label class="form-label" for="ms-date">Date de mise en service</label><input id="ms-date" v-model="modale.dateMiseService" type="date" class="form-control"></div>
        <div>
          <label class="form-label" for="ms-duree">Durée d'amortissement (mois) *</label>
          <input id="ms-duree" v-model.number="modale.dureeMois" type="number" min="1" step="1" class="form-control">
          <div v-if="dureeArticle" class="form-text">Durée de vie de l'article : {{ dureeArticle }} mois.</div>
        </div>
        <div><label class="form-label" for="ms-res">Valeur résiduelle (Ar)</label><input id="ms-res" v-model.number="modale.valeurResiduelle" type="number" min="0" step="0.01" class="form-control"></div>
      </div>

      <div v-if="['service', 'affecter'].includes(modale.type)" class="form-grid" :class="{ 'mt-3': modale.type === 'service' }">
        <div>
          <label class="form-label" for="m-unite">Unité</label>
          <select id="m-unite" v-model="modale.idUniteOrga" class="form-select"><option :value="null">—</option><option v-for="u in unites" :key="u.id" :value="u.id">{{ u.libelle }}</option></select>
        </div>
        <div>
          <label class="form-label" for="m-site">Site</label>
          <select id="m-site" v-model="modale.idSite" class="form-select"><option :value="null">—</option><option v-for="s in sites" :key="s.id" :value="s.id">{{ s.libelle }}</option></select>
        </div>
        <div>
          <label class="form-label" for="m-emp">Employé</label>
          <select id="m-emp" v-model="modale.idEmploye" class="form-select"><option :value="null">—</option><option v-for="e in employes" :key="e.id" :value="e.id">{{ e.nomComplet }} ({{ e.matricule }})</option></select>
        </div>
      </div>
      <div v-if="modale.type === 'affecter'" class="mt-3"><label class="form-label" for="m-com">Commentaire</label><input id="m-com" v-model="modale.commentaire" class="form-control"></div>

      <div v-if="modale.type === 'statut'">
        <label class="form-label" for="st-s">Nouveau statut</label>
        <select id="st-s" v-model="modale.statut" class="form-select"><option v-for="k in ['EN_SERVICE', 'EN_MAINTENANCE']" :key="k" :value="k">{{ STATUTS_IMMO[k] }}</option></select>
        <label class="form-label mt-3" for="st-c">Commentaire</label><input id="st-c" v-model="modale.commentaire" class="form-control">
      </div>

      <div v-if="['reformer', 'ceder'].includes(modale.type)" class="form-grid">
        <div><label class="form-label" for="so-date">Date</label><input id="so-date" v-model="modale.dateSortie" type="date" class="form-control"></div>
        <div style="grid-column:1/-1"><label class="form-label" for="so-motif">Motif *</label><textarea id="so-motif" v-model="modale.motif" class="form-control" rows="3"></textarea></div>
      </div>

      <template #pied>
        <button type="button" class="btn btn-light" @click="modale = null">Annuler</button>
        <button type="button" class="btn" :class="['reformer', 'ceder'].includes(modale.type) ? 'btn-danger' : 'btn-primary'" :disabled="modale.envoi" @click="valider">Valider</button>
      </template>
    </Modal>
  </template>
</template>
