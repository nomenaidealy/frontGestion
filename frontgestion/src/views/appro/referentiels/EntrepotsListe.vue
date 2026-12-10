<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { articlesApi, entrepotsApi } from '@/api/appro/referentiels'
import { qte } from '@/api/appro/stocks'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import PageHeader from '@/components/ui/PageHeader.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const { peut } = useAuth()
const toast = useToast()
const peutEcrire = peut('appro.entrepots.gerer')
const peutGererEntites = peut('appro.entites.gerer')
const TYPES_EMPL = { DISPONIBLE: 'Disponible', QUARANTAINE: 'Quarantaine', TRANSIT: 'Transit', REBUT: 'Rebut' }
const TONS_EMPL = { DISPONIBLE: 'ok', QUARANTAINE: 'wait', TRANSIT: 'info', REBUT: 'ko' }

const entites = ref([])
const sites = ref([])
const depots = ref(null)
const emplacements = ref([])
const depotChoisi = ref(null)
const erreur = ref('')
const edition = ref(null) // { objet: 'entite'|'site'|'depot'|'emplacement', ...champs }
const erreurEdition = ref('')
const onglet = ref('emplacements') // emplacements | seuils
const seuils = ref(null)
const articles = ref([])

const emplacementsDuDepot = computed(() => emplacements.value.filter((e) => e.idDepot === depotChoisi.value?.id))
const manque = (d) => {
  const types = new Set(emplacements.value.filter((e) => e.idDepot === d.id && e.actif).map((e) => e.type))
  return ['DISPONIBLE', 'QUARANTAINE'].filter((t) => !types.has(t))
}

async function charger() {
  try {
    ;[entites.value, sites.value, depots.value, emplacements.value] = await Promise.all([
      entrepotsApi.entites(), entrepotsApi.sites(), entrepotsApi.depots(), entrepotsApi.emplacements(),
    ])
    if (depotChoisi.value) depotChoisi.value = depots.value.find((d) => d.id === depotChoisi.value.id) || null
    if (!depotChoisi.value && depots.value.length) depotChoisi.value = depots.value[0]
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    depots.value = []
  }
}
onMounted(charger)

// Seuils de stock par (article, dépôt) : mini ≤ alerte ≤ maxi ; alerte utilisée par le job 00:30
async function chargerSeuils() {
  if (!depotChoisi.value) { seuils.value = []; return }
  seuils.value = null
  try {
    seuils.value = await entrepotsApi.seuils({ idDepot: depotChoisi.value.id })
  } catch (e) {
    toast.erreur(e)
    seuils.value = []
  }
}
watch([depotChoisi, onglet], () => { if (onglet.value === 'seuils') chargerSeuils() })

async function chargerArticles() {
  if (articles.value.length) return
  const page = await articlesApi.lister({ actif: true, taille: 100 })
  articles.value = (page.items || []).filter((a) => a.estStockable)
}

const TITRES = { entite: 'Nouvelle entité légale', site: 'Nouveau site', depot: 'Nouveau dépôt', emplacement: 'Nouvel emplacement', seuil: 'Seuil de stock' }
async function ouvrir(objet) {
  erreurEdition.value = ''
  if (objet === 'seuil') {
    try { await chargerArticles() } catch (e) { erreurEdition.value = e.message }
    edition.value = { objet, idDepot: depotChoisi.value?.id ?? null, idArticle: null, mini: 0, alerte: 0, maxi: null }
    return
  }
  edition.value = {
    entite: { objet, code: '', libelle: '', nif: '', stat: '', actif: true },
    site: { objet, idEntiteLegale: entites.value[0]?.id ?? null, code: '', libelle: '', adresse: '', actif: true },
    depot: { objet, idSite: sites.value[0]?.id ?? null, code: '', libelle: '', actif: true },
    emplacement: { objet, idDepot: depotChoisi.value?.id ?? null, code: '', libelle: '', type: 'DISPONIBLE', actif: true },
  }[objet]
}

function ouvrirDepot(d) {
  erreurEdition.value = ''
  edition.value = { objet: 'depot', id: d.id, idSite: d.idSite, code: d.code, libelle: d.libelle, actif: d.actif }
}

async function ouvrirSeuil(x) {
  erreurEdition.value = ''
  try { await chargerArticles() } catch (e) { erreurEdition.value = e.message }
  edition.value = { objet: 'seuil', id: x.id, idDepot: x.idDepot, idArticle: x.idArticle, articleLibelle: x.articleLibelle, mini: x.mini, alerte: x.alerte, maxi: x.maxi }
}

const erreurSeuil = computed(() => {
  const e = edition.value
  if (e?.objet !== 'seuil') return ''
  const [mi, al, ma] = [Number(e.mini), Number(e.alerte), e.maxi === null || e.maxi === '' ? null : Number(e.maxi)]
  if (!(mi >= 0) || !(al >= 0)) return 'Les seuils doivent être positifs ou nuls.'
  if (al < mi) return "Le seuil d'alerte doit être supérieur ou égal au minimum."
  if (ma !== null && ma < al) return "Le maximum doit être supérieur ou égal au seuil d'alerte."
  return ''
})

async function enregistrer() {
  const { objet, id, articleLibelle, ...corps } = edition.value
  if (objet === 'seuil') {
    if (erreurSeuil.value) { erreurEdition.value = erreurSeuil.value; return }
    try {
      const c = { ...corps, maxi: corps.maxi === '' ? null : corps.maxi }
      if (id) await entrepotsApi.modifierSeuil(id, c)
      else await entrepotsApi.creerSeuil(c)
      toast.ok(id ? 'Seuil modifié' : 'Seuil enregistré')
      edition.value = null
      chargerSeuils()
    } catch (e) { erreurEdition.value = e.message }
    return
  }
  if (objet === 'depot' && id) {
    try {
      await entrepotsApi.modifierDepot(id, corps)
      toast.ok('Dépôt modifié')
      edition.value = null
      charger()
    } catch (e) { erreurEdition.value = e.message }
    return
  }
  try {
    await { entite: entrepotsApi.creerEntite, site: entrepotsApi.creerSite, depot: entrepotsApi.creerDepot, emplacement: entrepotsApi.creerEmplacement }[objet](corps)
    toast.ok({ entite: 'Entité légale créée', site: 'Site créé', depot: 'Dépôt créé', emplacement: 'Emplacement créé' }[objet])
    edition.value = null
    charger()
  } catch (e) { erreurEdition.value = e.message }
}

async function supprimerSeuil(x) {
  if (!window.confirm(`Supprimer le seuil de ${x.articleLibelle} ?`)) return
  try {
    await entrepotsApi.supprimerSeuil(x.id)
    toast.ok('Seuil supprimé')
    chargerSeuils()
  } catch (e) { toast.erreur(e) }
}

async function basculerEmplacement(e) {
  try {
    await entrepotsApi.modifierEmplacement(e.id, { idDepot: e.idDepot, code: e.code, libelle: e.libelle, type: e.type, actif: !e.actif })
    charger()
  } catch (err) { toast.erreur(err) }
}
</script>

<template>
  <PageHeader titre="Dépôts & emplacements" sous-titre="Chaque dépôt doit avoir au moins un emplacement Disponible et un emplacement Quarantaine pour recevoir des marchandises.">
    <template v-if="peutEcrire">
      <button v-if="peutGererEntites" type="button" class="btn btn-light" @click="ouvrir('entite')">Entité légale</button>
      <button type="button" class="btn btn-light" :disabled="!entites.length" @click="ouvrir('site')">Site</button>
      <button type="button" class="btn btn-primary" :disabled="!sites.length" @click="ouvrir('depot')"><Icon name="plus" /> Dépôt</button>
    </template>
  </PageHeader>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-if="depots === null" />
  <Vide v-else-if="!depots.length" titre="Aucun dépôt" texte="Créez une entité légale, un site puis un dépôt." />
  <div v-else class="depots-split">
    <section class="panel">
      <div class="panel-head"><h2>Dépôts <span class="muted small">({{ depots.length }})</span></h2></div>
      <div class="list-group list-group-flush">
        <button v-for="d in depots" :key="d.id" type="button" class="list-group-item list-group-item-action depot-item"
                :class="{ active: depotChoisi?.id === d.id }" :aria-pressed="depotChoisi?.id === d.id" @click="depotChoisi = d">
          <span class="depot-texte">
            <span class="depot-nom">{{ d.libelle }} <code class="depot-code">{{ d.code }}</code></span>
            <span class="depot-lieu">{{ d.siteLibelle }} · {{ d.entiteLegaleLibelle }}</span>
          </span>
          <span class="depot-etats">
            <span v-if="manque(d).length" class="status ko" :title="`Manque : ${manque(d).join(', ')}`">Incomplet</span>
            <span v-if="!d.actif" class="status">Inactif</span>
          </span>
        </button>
      </div>
    </section>

    <section v-if="depotChoisi" class="panel">
      <div class="panel-head">
        <div>
          <h2>{{ depotChoisi.libelle }} <span class="muted small">{{ depotChoisi.code }}</span></h2>
          <p v-if="manque(depotChoisi).length" class="text-warning">Il manque un emplacement {{ manque(depotChoisi).map((t) => TYPES_EMPL[t]).join(' et ') }}.</p>
        </div>
        <div class="d-flex gap-1">
          <button v-if="peutEcrire" type="button" class="btn btn-sm btn-light" @click="ouvrirDepot(depotChoisi)"><Icon name="edit" /> Dépôt</button>
          <button v-if="peutEcrire && onglet === 'emplacements'" type="button" class="btn btn-sm btn-light" @click="ouvrir('emplacement')"><Icon name="plus" /> Emplacement</button>
          <button v-if="peutEcrire && onglet === 'seuils'" type="button" class="btn btn-sm btn-light" @click="ouvrir('seuil')"><Icon name="plus" /> Seuil</button>
        </div>
      </div>
      <div class="panel-body pb-0">
        <div class="segment" role="tablist">
          <button type="button" role="tab" :class="{ on: onglet === 'emplacements' }" @click="onglet = 'emplacements'">Emplacements</button>
          <button type="button" role="tab" :class="{ on: onglet === 'seuils' }" @click="onglet = 'seuils'">Seuils de stock</button>
        </div>
      </div>
      <template v-if="onglet === 'seuils'">
        <Chargement v-if="seuils === null" />
        <Vide v-else-if="!seuils.length" titre="Aucun seuil" texte="Définissez un minimum, un seuil d'alerte et un maximum par article pour déclencher les alertes de stock bas." />
        <div v-else class="table-responsive"><table class="table">
          <thead><tr><th>Article</th><th class="num">Mini</th><th class="num">Alerte</th><th class="num">Maxi</th><th></th></tr></thead>
          <tbody>
            <tr v-for="x in seuils" :key="x.id">
              <td><span class="cell-main">{{ x.articleLibelle }}</span><span class="cell-sub">{{ x.articleSku }}</span></td>
              <td class="num">{{ qte(x.mini) }} {{ x.uniteBaseCode }}</td>
              <td class="num">{{ qte(x.alerte) }} {{ x.uniteBaseCode }}</td>
              <td class="num">{{ x.maxi === null ? '—' : `${qte(x.maxi)} ${x.uniteBaseCode || ''}` }}</td>
              <td class="right nowrap">
                <template v-if="peutEcrire">
                  <button type="button" class="btn btn-sm btn-light me-1" @click="ouvrirSeuil(x)">Modifier</button>
                  <button type="button" class="btn btn-sm btn-light" @click="supprimerSeuil(x)"><Icon name="trash" /></button>
                </template>
              </td>
            </tr>
          </tbody>
        </table></div>
      </template>
      <Vide v-else-if="!emplacementsDuDepot.length" titre="Aucun emplacement" texte="Ajoutez au moins un emplacement Disponible et un Quarantaine." />
      <div v-else-if="onglet === 'emplacements'" class="table-responsive"><table class="table">
        <thead><tr><th>Code</th><th>Libellé</th><th>Type</th><th>Statut</th><th></th></tr></thead>
        <tbody>
          <tr v-for="e in emplacementsDuDepot" :key="e.id">
            <td>{{ e.code }}</td>
            <td>{{ e.libelle }}</td>
            <td><span class="status" :class="TONS_EMPL[e.type]">{{ TYPES_EMPL[e.type] }}</span></td>
            <td><span class="status" :class="e.actif ? 'ok' : ''">{{ e.actif ? 'Actif' : 'Inactif' }}</span></td>
            <td class="right"><button v-if="peutEcrire" type="button" class="btn btn-sm btn-light" @click="basculerEmplacement(e)">{{ e.actif ? 'Désactiver' : 'Réactiver' }}</button></td>
          </tr>
        </tbody>
      </table></div>
    </section>
  </div>

  <Modal v-if="edition" :titre="edition.id ? (edition.objet === 'depot' ? 'Modifier le dépôt' : 'Modifier le seuil') : TITRES[edition.objet]" @fermer="edition = null">
    <div v-if="erreurEdition" class="alert alert-danger">{{ erreurEdition }}</div>
    <div v-if="edition.objet === 'seuil'" class="form-grid">
      <div class="full">
        <label class="form-label" for="se-a">Article stockable</label>
        <select id="se-a" v-model="edition.idArticle" class="form-select" :disabled="!!edition.id">
          <option :value="null" disabled>Choisir…</option>
          <option v-if="edition.id && !articles.some((x) => x.id === edition.idArticle)" :value="edition.idArticle">{{ edition.articleLibelle }}</option>
          <option v-for="x in articles" :key="x.id" :value="x.id">{{ x.sku }} — {{ x.libelle }} ({{ x.uniteBaseCode }})</option>
        </select>
      </div>
      <div><label class="form-label" for="se-mi">Minimum</label><input id="se-mi" v-model.number="edition.mini" type="number" min="0" step="any" class="form-control"></div>
      <div><label class="form-label" for="se-al">Alerte</label><input id="se-al" v-model.number="edition.alerte" type="number" min="0" step="any" class="form-control"></div>
      <div><label class="form-label" for="se-ma">Maximum (facultatif)</label><input id="se-ma" v-model.number="edition.maxi" type="number" min="0" step="any" class="form-control"></div>
      <div class="full small" :class="erreurSeuil ? 'text-danger' : 'muted'">{{ erreurSeuil || "Une alerte est émise quand le disponible passe sous le seuil d'alerte (unité de base)." }}</div>
    </div>
    <div v-else class="form-grid">
      <div v-if="edition.objet === 'site'" class="full">
        <label class="form-label" for="el">Entité légale</label>
        <select id="el" v-model="edition.idEntiteLegale" class="form-select"><option v-for="x in entites" :key="x.id" :value="x.id">{{ x.libelle }}</option></select>
      </div>
      <div v-if="edition.objet === 'depot'" class="full">
        <label class="form-label" for="si">Site</label>
        <select id="si" v-model="edition.idSite" class="form-select"><option v-for="x in sites" :key="x.id" :value="x.id">{{ x.libelle }} — {{ x.entiteLegaleLibelle }}</option></select>
      </div>
      <div v-if="edition.objet === 'emplacement'" class="full">
        <label class="form-label" for="de">Dépôt</label>
        <select id="de" v-model="edition.idDepot" class="form-select"><option v-for="x in depots" :key="x.id" :value="x.id">{{ x.libelle }}</option></select>
      </div>
      <div><label class="form-label" for="c">Code</label><input id="c" v-model="edition.code" class="form-control" maxlength="30"></div>
      <div><label class="form-label" for="l">Libellé</label><input id="l" v-model="edition.libelle" class="form-control"></div>
      <template v-if="edition.objet === 'entite'">
        <div><label class="form-label" for="n">NIF</label><input id="n" v-model="edition.nif" class="form-control"></div>
        <div><label class="form-label" for="s">STAT</label><input id="s" v-model="edition.stat" class="form-control"></div>
      </template>
      <div v-if="edition.objet === 'site'" class="full"><label class="form-label" for="ad">Adresse</label><input id="ad" v-model="edition.adresse" class="form-control"></div>
      <div v-if="edition.objet === 'depot' && edition.id" class="form-check align-self-center mt-3">
        <input id="da" v-model="edition.actif" type="checkbox" class="form-check-input">
        <label class="form-check-label" for="da">Dépôt actif</label>
      </div>
      <div v-if="edition.objet === 'emplacement'">
        <label class="form-label" for="t">Type</label>
        <select id="t" v-model="edition.type" class="form-select"><option v-for="(l, k) in TYPES_EMPL" :key="k" :value="k">{{ l }}</option></select>
      </div>
    </div>
    <template #pied>
      <button type="button" class="btn btn-light" @click="edition = null">Annuler</button>
      <button v-if="edition.objet === 'seuil'" type="button" class="btn btn-primary" :disabled="!edition.idArticle || !!erreurSeuil" @click="enregistrer">Enregistrer</button>
      <button v-else type="button" class="btn btn-primary" :disabled="!edition.code || !edition.libelle" @click="enregistrer">{{ edition.id ? 'Enregistrer' : 'Créer' }}</button>
    </template>
  </Modal>
</template>

<style scoped>
/* Liste étroite à gauche, fiche du dépôt (tableaux) dans la colonne large. */
.depots-split { display: grid; grid-template-columns: minmax(240px, 320px) minmax(0, 1fr); gap: 18px; align-items: start; }
.depots-split > .panel + .panel { margin-top: 0; }
@media (max-width: 1000px) { .depots-split { grid-template-columns: minmax(0, 1fr); } }
.depot-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; text-align: left; border-left: 0; border-right: 0; border-top: 0; }
.depot-texte { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.depot-nom { font-weight: 600; color: var(--sirh-ink); }
.depot-code { font-size: var(--fs-xs); color: var(--sirh-muted); background: none; padding: 0; margin-left: 4px; }
.depot-lieu { font-size: var(--fs-xs); color: var(--sirh-muted); overflow-wrap: anywhere; }
.depot-etats { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; flex: none; }
</style>
