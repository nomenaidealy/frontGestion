<script setup>
import { computed, onMounted, ref } from 'vue'
import { entrepotsApi } from '@/api/appro/referentiels'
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

const TITRES = { entite: 'Nouvelle entité légale', site: 'Nouveau site', depot: 'Nouveau dépôt', emplacement: 'Nouvel emplacement' }
function ouvrir(objet) {
  erreurEdition.value = ''
  edition.value = {
    entite: { objet, code: '', libelle: '', nif: '', stat: '', actif: true },
    site: { objet, idEntiteLegale: entites.value[0]?.id ?? null, code: '', libelle: '', adresse: '', actif: true },
    depot: { objet, idSite: sites.value[0]?.id ?? null, code: '', libelle: '', actif: true },
    emplacement: { objet, idDepot: depotChoisi.value?.id ?? null, code: '', libelle: '', type: 'DISPONIBLE', actif: true },
  }[objet]
}

async function enregistrer() {
  const { objet, ...corps } = edition.value
  try {
    await { entite: entrepotsApi.creerEntite, site: entrepotsApi.creerSite, depot: entrepotsApi.creerDepot, emplacement: entrepotsApi.creerEmplacement }[objet](corps)
    toast.ok({ entite: 'Entité légale créée', site: 'Site créé', depot: 'Dépôt créé', emplacement: 'Emplacement créé' }[objet])
    edition.value = null
    charger()
  } catch (e) { erreurEdition.value = e.message }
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
  <div v-else class="split">
    <section class="panel">
      <div class="panel-head"><h2>Dépôts</h2></div>
      <div class="list-group list-group-flush">
        <button v-for="d in depots" :key="d.id" type="button" class="list-group-item list-group-item-action d-flex justify-content-between align-items-center"
                :class="{ 'list-group-item-primary': depotChoisi?.id === d.id }" @click="depotChoisi = d">
          <span>
            <b>{{ d.libelle }}</b> <span class="muted small">{{ d.code }}</span>
            <span class="cell-sub">{{ d.siteLibelle }} · {{ d.entiteLegaleLibelle }}</span>
          </span>
          <span class="d-flex gap-1">
            <span v-if="manque(d).length" class="status ko" :title="`Manque : ${manque(d).join(', ')}`">Incomplet</span>
            <span v-if="!d.actif" class="status">Inactif</span>
          </span>
        </button>
      </div>
    </section>

    <section v-if="depotChoisi" class="panel">
      <div class="panel-head">
        <div><h2>Emplacements — {{ depotChoisi.libelle }}</h2><p v-if="manque(depotChoisi).length" class="text-warning">Il manque un emplacement {{ manque(depotChoisi).map((t) => TYPES_EMPL[t]).join(' et ') }}.</p></div>
        <button v-if="peutEcrire" type="button" class="btn btn-sm btn-light" @click="ouvrir('emplacement')"><Icon name="plus" /> Emplacement</button>
      </div>
      <Vide v-if="!emplacementsDuDepot.length" titre="Aucun emplacement" texte="Ajoutez au moins un emplacement Disponible et un Quarantaine." />
      <table v-else class="table">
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
      </table>
    </section>
  </div>

  <Modal v-if="edition" :titre="TITRES[edition.objet]" @fermer="edition = null">
    <div v-if="erreurEdition" class="alert alert-danger">{{ erreurEdition }}</div>
    <div class="form-grid">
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
      <div v-if="edition.objet === 'emplacement'">
        <label class="form-label" for="t">Type</label>
        <select id="t" v-model="edition.type" class="form-select"><option v-for="(l, k) in TYPES_EMPL" :key="k" :value="k">{{ l }}</option></select>
      </div>
    </div>
    <template #pied>
      <button type="button" class="btn btn-light" @click="edition = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="!edition.code || !edition.libelle" @click="enregistrer">Créer</button>
    </template>
  </Modal>
</template>
