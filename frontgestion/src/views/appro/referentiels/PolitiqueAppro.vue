<script setup>
import { computed, onMounted, ref } from 'vue'
import { politiqueApi } from '@/api/appro/politique'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { ariary, dateHeure, CATEGORIES_ARTICLE, PARAMETRES_POLITIQUE } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Vide from '@/components/ui/Vide.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const { peut, a } = useAuth()
const toast = useToast()
const peutModifier = peut('appro.politique.gerer')
const estDg = a('DG')
const estAdmin = a('ADMIN')
const estFinance = a('Finance')

const AXES_POIDS = ['Prix', 'Délai', 'Paiement', 'Qualité']
const def = (cle) => PARAMETRES_POLITIQUE[cle] || { libelle: cle, type: 'texte' }

// RG-REF-A08 : paramètres encadrant le DG → DG seul ; ADMIN limité aux paramètres techniques (postes)
function modifiable(p) {
  if (!peutModifier) return false
  const d = def(p.cle)
  if (d.dgSeul) return estDg
  if (estAdmin && !estDg && !estFinance) return d.type === 'poste'
  return true
}
function raisonBlocage(p) {
  const d = def(p.cle)
  if (d.dgSeul) return 'DG uniquement'
  return 'Paramètre métier (DG ou Finance)'
}

function affichage(p) {
  const d = def(p.cle)
  const v = p.valeur
  if (v === null || v === undefined || v === '') return '—'
  if (d.type === 'montant') return ariary(v)
  if (d.type === 'pct') return `${v} %`
  if (d.type === 'poste') return `Poste n° ${v}`
  if (d.type === 'categories') return v.split(',').map((c) => CATEGORIES_ARTICLE[c.trim()] || c.trim()).join(', ')
  if (d.type === 'poids') return v.split('/').map((w, i) => `${AXES_POIDS[i] || '?'} ${w.trim()}`).join(' · ')
  return v
}

const parametres = ref(null)
const erreur = ref('')
const edition = ref(null) // { cle, def, description, valeur, categories[], poids[] }
const erreurEdition = ref('')
const envoi = ref(false)

const connus = computed(() => (parametres.value || []).filter((p) => PARAMETRES_POLITIQUE[p.cle]))
const autres = computed(() => (parametres.value || []).filter((p) => !PARAMETRES_POLITIQUE[p.cle]))

async function charger() {
  parametres.value = null
  try {
    parametres.value = await politiqueApi.lister()
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    parametres.value = []
  }
}
onMounted(charger)

function ouvrir(p) {
  erreurEdition.value = ''
  const d = def(p.cle)
  const v = p.valeur ?? ''
  edition.value = {
    cle: p.cle,
    def: d,
    description: p.description,
    valeur: v,
    categories: d.type === 'categories' ? v.split(',').map((c) => c.trim()).filter(Boolean) : [],
    poids: d.type === 'poids' ? [0, 1, 2, 3].map((i) => Number(v.split('/')[i]) || 0) : [],
  }
}

const sommePoids = computed(() => (edition.value?.poids || []).reduce((s, w) => s + (Number(w) || 0), 0))

/** Valeur à envoyer, ou message d'erreur (le serveur refait le contrôle : 400). */
function valeurSaisie() {
  const e = edition.value
  const d = e.def
  if (d.type === 'categories') {
    if (!e.categories.length) return { erreur: 'Choisissez au moins une catégorie.' }
    return { valeur: e.categories.join(',') }
  }
  if (d.type === 'poids') {
    if (e.poids.some((w) => !(Number(w) >= 0 && Number(w) <= 100))) return { erreur: 'Chaque poids doit être compris entre 0 et 100.' }
    if (Math.abs(sommePoids.value - 100) > 1e-9) return { erreur: `La somme des poids doit faire 100 (actuellement ${sommePoids.value}).` }
    return { valeur: e.poids.map(Number).join('/') }
  }
  const brut = String(e.valeur ?? '').trim()
  if (!brut) return { erreur: 'La valeur est obligatoire.' }
  const n = Number(brut)
  if (['entier', 'poste'].includes(d.type)) {
    const min = d.type === 'poste' ? 1 : d.min
    if (!Number.isInteger(n) || n < min || (d.max !== undefined && n > d.max)) {
      return { erreur: d.max !== undefined ? `Entier entre ${min} et ${d.max} attendu.` : `Entier ≥ ${min} attendu.` }
    }
  }
  if (d.type === 'decimal' && !(n >= d.min && n <= d.max)) return { erreur: `Valeur entre ${d.min} et ${d.max} attendue.` }
  if (d.type === 'pct' && !(n >= 0 && n <= 100)) return { erreur: 'Pourcentage entre 0 et 100 attendu.' }
  if (d.type === 'montant' && !(n >= 0)) return { erreur: 'Montant positif ou nul attendu.' }
  return { valeur: brut }
}

async function enregistrer() {
  if (!edition.value) return
  const r = valeurSaisie()
  if (r.erreur) { erreurEdition.value = r.erreur; return }
  erreurEdition.value = ''
  envoi.value = true
  try {
    await politiqueApi.modifier(edition.value.cle, r.valeur)
    toast.ok(`${edition.value.def.libelle} mis à jour`)
    edition.value = null
    await charger()
  } catch (e) {
    erreurEdition.value = e.message
  } finally {
    envoi.value = false
  }
}
</script>

<template>
  <PageHeader titre="Politique & seuils d'approvisionnement"
              sous-titre="Seuils d'arbitrage, catégories sensibles, tolérances de contrôle et postes d'autorité (RG-REF-A08). Chaque modification est tracée dans le journal d'audit et ne s'applique qu'aux actes futurs." />

  <div v-if="!peutModifier" class="alert alert-light small">
    <Icon name="eye" /> Consultation seule : le Responsable Approvisionnement consulte et propose les ajustements ; la Direction générale ou la Finance les applique.
  </div>
  <div v-else-if="!estDg" class="alert alert-light small">
    Les seuils qui encadrent l'intervention du DG (seuil d'arbitrage, catégories sensibles, seuil d'écart d'inventaire) ne sont modifiables que par le DG.
  </div>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>

  <section class="panel">
    <Chargement v-if="parametres === null" />
    <Vide v-else-if="!parametres.length" titre="Aucun paramètre" texte="La table politique_appro ne contient aucun paramètre." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Paramètre</th><th>Valeur</th><th>Dernière mise à jour</th><th v-if="peutModifier"></th></tr></thead>
        <tbody>
          <tr v-for="p in [...connus, ...autres]" :key="p.id">
            <td>
              <span class="cell-main">{{ def(p.cle).libelle }}</span>
              <span class="cell-sub"><code>{{ p.cle }}</code><template v-if="p.description"> · {{ p.description }}</template></span>
            </td>
            <td><b>{{ affichage(p) }}</b></td>
            <td class="nowrap small muted">{{ dateHeure(p.dateModification) }}</td>
            <td v-if="peutModifier" class="right nowrap">
              <button v-if="modifiable(p)" type="button" class="btn btn-sm btn-light" @click="ouvrir(p)"><Icon name="edit" /> Modifier</button>
              <span v-else class="small muted">{{ raisonBlocage(p) }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <Modal v-if="edition" :titre="edition.def.libelle" @fermer="edition = null">
    <div v-if="erreurEdition" class="alert alert-danger">{{ erreurEdition }}</div>
    <p class="small muted"><code>{{ edition.cle }}</code><template v-if="edition.description"> — {{ edition.description }}</template></p>

    <template v-if="edition.def.type === 'categories'">
      <p class="form-label">Catégories d'articles toujours soumises à l'arbitrage DG</p>
      <div v-for="(l, k) in CATEGORIES_ARTICLE" :key="k" class="form-check">
        <input :id="`cat-${k}`" v-model="edition.categories" type="checkbox" class="form-check-input" :value="k">
        <label class="form-check-label" :for="`cat-${k}`">{{ l }}</label>
      </div>
    </template>

    <template v-else-if="edition.def.type === 'poids'">
      <div class="form-grid">
        <div v-for="(axe, i) in AXES_POIDS" :key="axe">
          <label class="form-label" :for="`pd-${i}`">{{ axe }}</label>
          <input :id="`pd-${i}`" v-model.number="edition.poids[i]" type="number" min="0" max="100" step="1" class="form-control">
        </div>
      </div>
      <p class="small mt-2 mb-0" :class="sommePoids === 100 ? 'text-success' : 'text-danger'">Somme : {{ sommePoids }} / 100</p>
    </template>

    <template v-else-if="edition.def.type === 'choix'">
      <div class="segment">
        <button v-for="c in edition.def.choix" :key="c" type="button" :class="{ on: edition.valeur === c }" @click="edition.valeur = c">{{ c }}</button>
      </div>
    </template>

    <template v-else>
      <label class="form-label" for="val-pol">
        Valeur<template v-if="edition.def.type === 'montant'"> (Ar)</template><template v-else-if="edition.def.type === 'pct'"> (%)</template>
      </label>
      <input id="val-pol" v-model="edition.valeur" :type="edition.def.type === 'texte' ? 'text' : 'number'"
             :min="edition.def.min ?? 0" :max="edition.def.max" :step="['entier', 'poste'].includes(edition.def.type) ? 1 : 'any'"
             class="form-control" maxlength="255">
      <div v-if="edition.def.type === 'poste'" class="form-text">Identifiant du poste (jamais lu par libellé — RG-DRT-A03).</div>
      <div v-if="edition.def.type === 'montant' && edition.valeur !== ''" class="form-text">{{ ariary(edition.valeur) }}</div>
    </template>

    <template #pied>
      <button type="button" class="btn btn-light" @click="edition = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="envoi" @click="enregistrer">Enregistrer</button>
    </template>
  </Modal>
</template>
