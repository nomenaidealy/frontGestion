<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { fournisseursApi } from '@/api/appro/referentiels'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const { peut } = useAuth()
const toast = useToast()
const peutEcrire = peut('appro.fournisseurs.gerer')
const TYPES = { FOURNISSEUR: 'Fournisseur', CLIENT: 'Client', MIXTE: 'Fournisseur et client' }

const filtres = reactive({ q: '', type: '', statut: '' })
const tiers = ref(null)
const erreur = ref('')
const edition = ref(null)
const erreurEdition = ref('')

async function charger() {
  tiers.value = null
  try {
    tiers.value = await fournisseursApi.lister(filtres)
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    tiers.value = []
  }
}
let minuteur
watch(() => [filtres.type, filtres.statut], charger)
watch(() => filtres.q, () => { clearTimeout(minuteur); minuteur = setTimeout(charger, 300) })
onMounted(charger)

function ouvrir(t = null) {
  erreurEdition.value = ''
  edition.value = t
    ? { id: t.id, code: t.code, type: t.type, raisonSociale: t.raisonSociale, nif: t.nif, stat: t.stat, adresse: t.adresse, email: t.email,
        telephone: t.telephone, delaiPaiement: t.delaiPaiement, devise: t.devise, noteQualite: t.noteQualite, statut: t.statut }
    : { code: '', type: 'FOURNISSEUR', raisonSociale: '', nif: '', stat: '', adresse: '', email: '', telephone: '', delaiPaiement: 30,
        devise: 'MGA', noteQualite: 12, statut: 'ACTIF' }
}

async function enregistrer() {
  const { id, ...corps } = edition.value
  try {
    const t = id ? await fournisseursApi.modifier(id, corps) : await fournisseursApi.creer(corps)
    toast.ok(id ? `${t.raisonSociale} modifié` : `${t.raisonSociale} créé`)
    edition.value = null
    charger()
  } catch (e) { erreurEdition.value = e.message }
}

async function basculer(t) {
  try {
    await fournisseursApi.changerStatut(t.id, t.statut === 'ACTIF' ? 'INACTIF' : 'ACTIF')
    charger()
  } catch (e) { toast.erreur(e) }
}
</script>

<template>
  <PageHeader titre="Fournisseurs" sous-titre="Tiers consultés et commandés. La note qualité (sur 20) alimente le comparateur des pro-formas.">
    <button v-if="peutEcrire" type="button" class="btn btn-primary" @click="ouvrir()"><Icon name="plus" /> Nouveau fournisseur</button>
  </PageHeader>

  <div class="filters">
    <input v-model="filtres.q" type="search" class="form-control form-control-sm search" placeholder="Code, raison sociale, NIF…" aria-label="Rechercher">
    <select v-model="filtres.type" class="form-select form-select-sm w-auto" aria-label="Type">
      <option value="">Tous types</option>
      <option v-for="(l, k) in TYPES" :key="k" :value="k">{{ l }}</option>
    </select>
    <select v-model="filtres.statut" class="form-select form-select-sm w-auto" aria-label="Statut">
      <option value="">Tous statuts</option><option value="ACTIF">Actifs</option><option value="INACTIF">Inactifs</option>
    </select>
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="tiers === null" />
    <Vide v-else-if="!tiers.length" titre="Aucun fournisseur" texte="Modifiez les filtres ou créez un fournisseur." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Fournisseur</th><th>Contact</th><th>NIF / STAT</th><th class="num">Paiement</th><th class="num">Note qualité</th><th>Statut</th><th></th></tr></thead>
        <tbody>
          <tr v-for="t in tiers" :key="t.id" :class="{ cliquable: peutEcrire }" @click="peutEcrire && ouvrir(t)">
            <td><span class="cell-main">{{ t.raisonSociale }}</span><span class="cell-sub">{{ t.code }} · {{ TYPES[t.type] }}</span></td>
            <td>{{ t.email || '—' }}<span class="cell-sub">{{ t.telephone }}</span></td>
            <td>{{ t.nif || '—' }}<span class="cell-sub">{{ t.stat }}</span></td>
            <td class="num">{{ t.delaiPaiement }} j</td>
            <td class="num">{{ t.noteQualite }} / 20</td>
            <td><Statut type="tiers" :valeur="t.statut" /></td>
            <td class="right">
              <button v-if="peutEcrire" type="button" class="btn btn-sm btn-light" @click.stop="basculer(t)">{{ t.statut === 'ACTIF' ? 'Désactiver' : 'Réactiver' }}</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <Modal v-if="edition" :titre="edition.id ? edition.raisonSociale : 'Nouveau fournisseur'" large @fermer="edition = null">
    <div v-if="erreurEdition" class="alert alert-danger">{{ erreurEdition }}</div>
    <div class="form-grid">
      <div><label class="form-label" for="code">Code</label><input id="code" v-model="edition.code" class="form-control" maxlength="30"></div>
      <div>
        <label class="form-label" for="type">Type</label>
        <select id="type" v-model="edition.type" class="form-select"><option v-for="(l, k) in TYPES" :key="k" :value="k">{{ l }}</option></select>
      </div>
      <div class="full"><label class="form-label" for="rs">Raison sociale</label><input id="rs" v-model="edition.raisonSociale" class="form-control"></div>
      <div><label class="form-label" for="nif">NIF</label><input id="nif" v-model="edition.nif" class="form-control"></div>
      <div><label class="form-label" for="stat">STAT</label><input id="stat" v-model="edition.stat" class="form-control"></div>
      <div class="full"><label class="form-label" for="adr">Adresse</label><input id="adr" v-model="edition.adresse" class="form-control"></div>
      <div><label class="form-label" for="em">E-mail</label><input id="em" v-model="edition.email" type="email" class="form-control"></div>
      <div><label class="form-label" for="tel">Téléphone</label><input id="tel" v-model="edition.telephone" class="form-control"></div>
      <div><label class="form-label" for="dp">Délai de paiement (jours)</label><input id="dp" v-model.number="edition.delaiPaiement" type="number" min="0" class="form-control"></div>
      <div><label class="form-label" for="nq">Note qualité (/20)</label><input id="nq" v-model.number="edition.noteQualite" type="number" min="0" max="20" step="0.5" class="form-control"></div>
    </div>
    <p class="small muted mt-2 mb-0">Les coordonnées bancaires sont saisies par la Finance uniquement.</p>
    <template #pied>
      <button type="button" class="btn btn-light" @click="edition = null">Fermer</button>
      <button type="button" class="btn btn-primary" @click="enregistrer">Enregistrer</button>
    </template>
  </Modal>
</template>
